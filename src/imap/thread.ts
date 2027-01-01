import type { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { ParsedMail } from "mailparser";
import { mapParsedMessageDetail } from "./mappers.js";
import type { GetThreadInput, GetThreadResult, MessageDetail } from "./types.js";

const MAX_REFERENCE_IDS = 20;
const SUBJECT_PREFIX_RE = /^(?:\s*(?:re|fwd?|aw|wg)(?:\s*(?:\[\d+\]|\(\d+\)))?\s*:\s*)+/i;

export function normalizeSubject(subject: string): string {
  return subject.replace(SUBJECT_PREFIX_RE, "").replace(/\s+/g, " ").trim();
}

function addNormalizedIds(target: Set<string>, value: unknown): void {
  if (typeof value === "string") {
    for (const token of value.split(/\s+/)) {
      const trimmed = token.trim();
      if (trimmed.length > 0) {
        target.add(trimmed);
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      addNormalizedIds(target, item);
    }
  }
}

export function extractReferenceIds(parsed: ParsedMail): string[] {
  const ids = new Set<string>();
  addNormalizedIds(ids, parsed.messageId);
  addNormalizedIds(ids, parsed.inReplyTo);
  addNormalizedIds(ids, parsed.references);
  return [...ids];
}

async function safeHeaderSearch(
  client: ImapFlow,
  header: Record<string, string>,
): Promise<number[]> {
  try {
    const result = await client.search({ header }, { uid: true });
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}

function compareMessagesChronologically(a: MessageDetail, b: MessageDetail): number {
  const timeA = a.date ? Date.parse(a.date) : Number.NaN;
  const timeB = b.date ? Date.parse(b.date) : Number.NaN;
  const validA = !Number.isNaN(timeA);
  const validB = !Number.isNaN(timeB);

  if (validA && validB && timeA !== timeB) {
    return timeA - timeB;
  }
  if (validA !== validB) {
    return validA ? -1 : 1;
  }
  return a.uid - b.uid;
}

export async function getThreadWithClient(
  client: ImapFlow,
  input: GetThreadInput,
): Promise<GetThreadResult | null> {
  const lock = await client.getMailboxLock(input.folder, { readOnly: true });
  try {
    const anchorFetched = await client.fetchOne(
      String(input.uid),
      { uid: true, flags: true, internalDate: true, source: true },
      { uid: true },
    );

    if (!anchorFetched || !anchorFetched.source) {
      return null;
    }

    const anchorParsed = await simpleParser(anchorFetched.source, {
      skipImageLinks: true,
    });

    const anchorDetail = mapParsedMessageDetail({
      uid: anchorFetched.uid,
      folder: input.folder,
      flags: anchorFetched.flags,
      internalDate: anchorFetched.internalDate,
      parsed: anchorParsed,
      maxBodyChars: input.maxBodyChars,
      includeHtml: input.includeHtml,
    });

    const normalizedAnchorSubject = normalizeSubject(anchorParsed.subject ?? "");
    const normalizedAnchorSubjectLower = normalizedAnchorSubject.toLowerCase();
    const anchorRefIds = extractReferenceIds(anchorParsed);
    const anchorRefSet = new Set(anchorRefIds.map((id) => id.toLowerCase()));

    const candidateUids = new Set<number>([input.uid]);

    const searchIds = anchorRefIds.slice(0, MAX_REFERENCE_IDS);
    for (const id of searchIds) {
      // IMAP searches share one connection and must run sequentially.
      // oxlint-disable-next-line no-await-in-loop
      const byMessageId = await safeHeaderSearch(client, { "message-id": id });
      for (const uid of byMessageId) {
        candidateUids.add(uid);
      }

      // oxlint-disable-next-line no-await-in-loop
      const byInReplyTo = await safeHeaderSearch(client, { "in-reply-to": id });
      for (const uid of byInReplyTo) {
        candidateUids.add(uid);
      }

      // oxlint-disable-next-line no-await-in-loop
      const byReferences = await safeHeaderSearch(client, { references: id });
      for (const uid of byReferences) {
        candidateUids.add(uid);
      }
    }

    if (normalizedAnchorSubject.length > 0 && candidateUids.size < input.maxMessages) {
      try {
        const bySubject = await client.search({ subject: normalizedAnchorSubject }, { uid: true });
        if (Array.isArray(bySubject)) {
          for (const uid of bySubject) {
            candidateUids.add(uid);
          }
        }
      } catch {
        // Ignore subject search quirks on servers that reject specific queries.
      }
    }

    const matchedMessages: MessageDetail[] = [anchorDetail];
    const otherUids = [...candidateUids].filter((uid) => uid !== input.uid);

    if (otherUids.length > 0) {
      for await (const fetched of client.fetch(
        otherUids,
        { uid: true, flags: true, internalDate: true, source: true },
        { uid: true },
      )) {
        if (!fetched.source) {
          continue;
        }

        const parsed = await simpleParser(fetched.source, {
          skipImageLinks: true,
        });

        const candidateRefs = extractReferenceIds(parsed);
        const sharesRef = candidateRefs.some((id) => anchorRefSet.has(id.toLowerCase()));
        const candidateSubjectNorm = normalizeSubject(parsed.subject ?? "");
        const matchesSubject =
          normalizedAnchorSubjectLower.length > 0 &&
          candidateSubjectNorm.toLowerCase() === normalizedAnchorSubjectLower;

        if (!sharesRef && !matchesSubject) {
          continue;
        }

        matchedMessages.push(
          mapParsedMessageDetail({
            uid: fetched.uid,
            folder: input.folder,
            flags: fetched.flags,
            internalDate: fetched.internalDate,
            parsed,
            maxBodyChars: input.maxBodyChars,
            includeHtml: input.includeHtml,
          }),
        );
      }
    }

    matchedMessages.sort(compareMessagesChronologically);

    const totalFound = matchedMessages.length;
    let messages = matchedMessages;
    let truncated = false;

    if (totalFound > input.maxMessages) {
      truncated = true;
      const recent = matchedMessages.slice(-input.maxMessages);
      if (recent.some((msg) => msg.uid === input.uid)) {
        messages = recent;
      } else {
        const anchorMsg = matchedMessages.find((msg) => msg.uid === input.uid);
        if (anchorMsg) {
          messages =
            input.maxMessages === 1
              ? [anchorMsg]
              : [anchorMsg, ...matchedMessages.slice(-(input.maxMessages - 1))];
        } else {
          messages = recent;
        }
      }
    }

    return {
      folder: input.folder,
      anchorUid: input.uid,
      subject: normalizedAnchorSubject || anchorDetail.subject,
      totalFound,
      returnedCount: messages.length,
      truncated,
      messages,
    };
  } finally {
    lock.release();
  }
}

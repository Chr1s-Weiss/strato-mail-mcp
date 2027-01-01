import type { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { mapParsedMessageDetail } from "./mappers.js";
import type { GetMessagesInput, GetMessagesResult, MessageDetail } from "./types.js";

export async function getMessagesWithClient(
  client: ImapFlow,
  input: GetMessagesInput,
): Promise<GetMessagesResult> {
  const uniqueUids = [...new Set(input.uids)];
  if (uniqueUids.length === 0) {
    return {
      folder: input.folder,
      requestedCount: 0,
      returnedCount: 0,
      missingUids: [],
      messages: [],
    };
  }

  const lock = await client.getMailboxLock(input.folder, { readOnly: true });
  try {
    if (!client.mailbox || client.mailbox.exists === 0) {
      return {
        folder: input.folder,
        requestedCount: uniqueUids.length,
        returnedCount: 0,
        missingUids: uniqueUids,
        messages: [],
      };
    }

    const fetchedByUid = new Map<number, MessageDetail>();
    for await (const fetched of client.fetch(
      uniqueUids,
      { uid: true, flags: true, internalDate: true, source: true },
      { uid: true },
    )) {
      if (!fetched.source) {
        continue;
      }
      const parsed = await simpleParser(fetched.source, { skipImageLinks: true });
      fetchedByUid.set(
        fetched.uid,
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

    const messages: MessageDetail[] = [];
    const missingUids: number[] = [];
    for (const uid of uniqueUids) {
      const detail = fetchedByUid.get(uid);
      if (detail) {
        messages.push(detail);
      } else {
        missingUids.push(uid);
      }
    }

    return {
      folder: input.folder,
      requestedCount: uniqueUids.length,
      returnedCount: messages.length,
      missingUids,
      messages,
    };
  } finally {
    lock.release();
  }
}

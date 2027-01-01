import type { ImapFlow, SearchObject } from "imapflow";
import { mapMessageSummary } from "./mappers.js";
import type { MessageSummary, SearchMessagesInput, SearchMessagesResult } from "./types.js";

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function isValidTimezoneOffset(offset: string): boolean {
  if (offset === "Z") {
    return true;
  }
  const hours = Number(offset.slice(1, 3));
  const minutes = Number(offset.slice(4, 6));
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export function parseDateBound(value: string, bound: "start" | "end"): Date {
  const trimmed = value.trim();

  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      throw new Error(`Invalid calendar date "${value}".`);
    }
    const iso = bound === "start" ? `${trimmed}T00:00:00.000Z` : `${trimmed}T23:59:59.999Z`;
    return new Date(iso);
  }

  const dateTimeMatch = ISO_DATETIME_PATTERN.exec(trimmed);
  if (dateTimeMatch) {
    const year = Number(dateTimeMatch[1]);
    const month = Number(dateTimeMatch[2]);
    const day = Number(dateTimeMatch[3]);
    const hour = Number(dateTimeMatch[4]);
    const minute = Number(dateTimeMatch[5]);
    const second = dateTimeMatch[6] !== undefined ? Number(dateTimeMatch[6]) : 0;
    const timezone = dateTimeMatch[8] ?? "";

    if (
      !isValidCalendarDate(year, month, day) ||
      hour > 23 ||
      minute > 59 ||
      second > 59 ||
      !isValidTimezoneOffset(timezone)
    ) {
      throw new Error(`Invalid ISO-8601 timestamp "${value}".`);
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid ISO-8601 timestamp "${value}".`);
    }
    return parsed;
  }

  throw new Error(
    `Invalid date "${value}". Expected YYYY-MM-DD or an ISO-8601 timestamp with timezone.`,
  );
}

export function buildImapSearchQuery(input: SearchMessagesInput): SearchObject {
  const query: SearchObject = {};

  if (input.from !== undefined) {
    query.from = input.from;
  }
  if (input.to !== undefined) {
    query.to = input.to;
  }
  if (input.subject !== undefined) {
    query.subject = input.subject;
  }
  if (input.query !== undefined) {
    query.body = input.query;
  }
  if (input.unseenOnly) {
    query.seen = false;
  }
  if (input.flaggedOnly) {
    query.flagged = true;
  }
  if (input.startDate !== undefined) {
    const start = parseDateBound(input.startDate, "start");
    // Pad by -1 day (UTC) because IMAP SINCE is day-granular and timezone offsets vary.
    query.since = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() - 1),
    );
  }
  if (input.endDate !== undefined) {
    const end = parseDateBound(input.endDate, "end");
    // Pad by +2 days (UTC) because IMAP BEFORE is day-granular and exclusive (<).
    query.before = new Date(
      Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() + 2),
    );
  }

  if (Object.keys(query).length === 0) {
    return { all: true };
  }

  return query;
}

export function filterMessagesByDateRange(
  messages: readonly MessageSummary[],
  startDate?: string,
  endDate?: string,
): MessageSummary[] {
  const startMs = startDate !== undefined ? parseDateBound(startDate, "start").getTime() : null;
  const endMs = endDate !== undefined ? parseDateBound(endDate, "end").getTime() : null;

  if (startMs === null && endMs === null) {
    return [...messages];
  }

  return messages.filter((message) => {
    if (message.date === null) {
      return false;
    }
    const timestamp = new Date(message.date).getTime();
    if (Number.isNaN(timestamp)) {
      return false;
    }
    if (startMs !== null && timestamp < startMs) {
      return false;
    }
    if (endMs !== null && timestamp > endMs) {
      return false;
    }
    return true;
  });
}

const FETCH_SUMMARY_QUERY = {
  uid: true,
  envelope: true,
  flags: true,
  internalDate: true,
  size: true,
} as const;

export async function searchMessagesWithClient(
  client: ImapFlow,
  input: SearchMessagesInput,
): Promise<SearchMessagesResult> {
  const startDate = input.startDate ?? null;
  const endDate = input.endDate ?? null;

  const lock = await client.getMailboxLock(input.folder, { readOnly: true });
  try {
    const mailbox = client.mailbox;
    if (!mailbox || mailbox.exists === 0) {
      return {
        folder: input.folder,
        startDate,
        endDate,
        totalMatched: 0,
        returnedCount: 0,
        hasMore: false,
        messages: [],
      };
    }

    const matchedUids = await client.search(buildImapSearchQuery(input), { uid: true });
    if (!matchedUids || matchedUids.length === 0) {
      return {
        folder: input.folder,
        startDate,
        endDate,
        totalMatched: 0,
        returnedCount: 0,
        hasMore: false,
        messages: [],
      };
    }

    const sortedUids = matchedUids.toSorted((a, b) => b - a);
    const hasDateBounds = input.startDate !== undefined || input.endDate !== undefined;

    if (hasDateBounds) {
      const fetched: MessageSummary[] = [];
      for await (const message of client.fetch(sortedUids, FETCH_SUMMARY_QUERY, { uid: true })) {
        fetched.push(mapMessageSummary(message));
      }

      const ordered = fetched.toSorted((a, b) => b.uid - a.uid);
      const filtered = filterMessagesByDateRange(ordered, input.startDate, input.endDate);
      const page = filtered.slice(input.offset, input.offset + input.limit);

      return {
        folder: input.folder,
        startDate,
        endDate,
        totalMatched: filtered.length,
        returnedCount: page.length,
        hasMore: input.offset + page.length < filtered.length,
        messages: page,
      };
    }

    const totalMatched = sortedUids.length;
    const pageUids = sortedUids.slice(input.offset, input.offset + input.limit);
    if (pageUids.length === 0) {
      return {
        folder: input.folder,
        startDate,
        endDate,
        totalMatched,
        returnedCount: 0,
        hasMore: false,
        messages: [],
      };
    }

    const fetched: MessageSummary[] = [];
    for await (const message of client.fetch(pageUids, FETCH_SUMMARY_QUERY, { uid: true })) {
      fetched.push(mapMessageSummary(message));
    }

    const page = fetched.toSorted((a, b) => b.uid - a.uid);
    return {
      folder: input.folder,
      startDate,
      endDate,
      totalMatched,
      returnedCount: page.length,
      hasMore: input.offset + page.length < totalMatched,
      messages: page,
    };
  } finally {
    lock.release();
  }
}

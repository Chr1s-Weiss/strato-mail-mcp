import type { FetchMessageObject, ImapFlow, MailboxLockObject } from "imapflow";
import { describe, expect, it, vi } from "vitest";
import {
  buildImapSearchQuery,
  filterMessagesByDateRange,
  parseDateBound,
  searchMessagesWithClient,
} from "../../src/imap/search.js";
import type { MessageSummary, SearchMessagesInput } from "../../src/imap/types.js";

function makeInput(overrides: Partial<SearchMessagesInput> = {}): SearchMessagesInput {
  return {
    folder: "INBOX",
    unseenOnly: false,
    flaggedOnly: false,
    limit: 20,
    offset: 0,
    ...overrides,
  };
}

function makeSummary(uid: number, date: string | null): MessageSummary {
  return {
    uid,
    subject: `Msg ${uid}`,
    from: [{ name: "Sender", address: "sender@example.de" }],
    to: [{ name: null, address: "user@example.de" }],
    date,
    flags: [],
    size: 512,
  };
}

function makeFetchObject(uid: number, date: Date | undefined): FetchMessageObject {
  return {
    uid,
    seq: uid,
    envelope: {
      subject: `Subject ${uid}`,
      from: [{ name: "Sender", address: "sender@example.de" }],
      to: [{ address: "user@example.de" }],
      date,
    },
    flags: new Set(["\\Seen"]),
    size: 256,
  };
}

function createFakeImapClient(options: {
  exists: number;
  searchUids: number[] | false;
  messages: FetchMessageObject[];
}): {
  client: ImapFlow;
  lockRelease: ReturnType<typeof vi.fn>;
  getMailboxLock: ReturnType<typeof vi.fn>;
  search: ReturnType<typeof vi.fn>;
  fetch: ReturnType<typeof vi.fn>;
} {
  const lockRelease = vi.fn();
  const getMailboxLock = vi
    .fn()
    .mockResolvedValue({ release: lockRelease } as unknown as MailboxLockObject);
  const search = vi.fn().mockResolvedValue(options.searchUids);
  const fetch = vi.fn().mockImplementation(async function* (uids: number[]) {
    const allowed = new Set(uids);
    for (const msg of options.messages) {
      if (allowed.has(msg.uid)) {
        yield msg;
      }
    }
  });

  const client = {
    mailbox: options.exists > 0 ? { exists: options.exists } : false,
    getMailboxLock,
    search,
    fetch,
  } as unknown as ImapFlow;

  return { client, lockRelease, getMailboxLock, search, fetch };
}

describe("parseDateBound", () => {
  it("parses YYYY-MM-DD as UTC start and end of day", () => {
    expect(parseDateBound("2026-12-25", "start").toISOString()).toBe("2026-12-25T00:00:00.000Z");
    expect(parseDateBound("2026-12-25", "end").toISOString()).toBe("2026-12-25T23:59:59.999Z");
  });

  it("parses full ISO-8601 timestamps with Z and numeric timezone offsets", () => {
    expect(parseDateBound("2026-12-25T10:30:00Z", "start").toISOString()).toBe(
      "2026-12-25T10:30:00.000Z",
    );
    expect(parseDateBound("2026-12-25T10:30:00+01:00", "end").toISOString()).toBe(
      "2026-12-25T09:30:00.000Z",
    );
  });

  it("rejects invalid calendar dates and malformed strings", () => {
    expect(() => parseDateBound("2026-02-30", "start")).toThrow(/Invalid calendar date/);
    expect(() => parseDateBound("2026-02-30T10:00:00Z", "start")).toThrow(
      /Invalid ISO-8601 timestamp/,
    );
    expect(() => parseDateBound("2026-12-25T10:30:00", "start")).toThrow(/Invalid date/);
    expect(() => parseDateBound("not-a-date", "end")).toThrow(/Invalid date/);
  });
});

describe("buildImapSearchQuery", () => {
  it("returns { all: true } when no filters are set", () => {
    expect(buildImapSearchQuery(makeInput())).toEqual({ all: true });
  });

  it("builds criteria for text, flag, and padded date bounds", () => {
    const query = buildImapSearchQuery(
      makeInput({
        from: "alice@example.de",
        to: "bob@example.de",
        subject: "Invoice",
        query: "overdue",
        unseenOnly: true,
        flaggedOnly: true,
        startDate: "2026-12-20",
        endDate: "2026-12-27",
      }),
    );

    expect(query).toEqual({
      from: "alice@example.de",
      to: "bob@example.de",
      subject: "Invoice",
      body: "overdue",
      seen: false,
      flagged: true,
      since: new Date("2026-12-19T00:00:00.000Z"),
      before: new Date("2026-12-29T00:00:00.000Z"),
    });
  });
});

describe("filterMessagesByDateRange", () => {
  const sample = [
    makeSummary(1, "2026-12-19T23:59:59.999Z"),
    makeSummary(2, "2026-12-20T00:00:00.000Z"),
    makeSummary(3, "2026-12-25T12:00:00.000Z"),
    makeSummary(4, "2026-12-27T23:59:59.999Z"),
    makeSummary(5, "2026-12-28T00:00:00.000Z"),
    makeSummary(6, null),
  ];

  it("keeps messages inclusively within startDate and endDate and excludes null dates", () => {
    const filtered = filterMessagesByDateRange(sample, "2026-12-20", "2026-12-27");
    expect(filtered.map((m) => m.uid)).toEqual([2, 3, 4]);
  });

  it("returns all messages unchanged when no bounds are given", () => {
    expect(filterMessagesByDateRange(sample).map((m) => m.uid)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("searchMessagesWithClient", () => {
  it("returns an empty result when mailbox is empty", async () => {
    const fake = createFakeImapClient({ exists: 0, searchUids: [], messages: [] });
    const result = await searchMessagesWithClient(
      fake.client,
      makeInput({ startDate: "2026-12-20", endDate: "2026-12-27" }),
    );

    expect(result).toEqual({
      folder: "INBOX",
      startDate: "2026-12-20",
      endDate: "2026-12-27",
      totalMatched: 0,
      returnedCount: 0,
      hasMore: false,
      messages: [],
    });
    expect(fake.getMailboxLock).toHaveBeenCalledWith("INBOX", { readOnly: true });
    expect(fake.lockRelease).toHaveBeenCalledTimes(1);
    expect(fake.search).not.toHaveBeenCalled();
  });

  it("slices UIDs before fetching when no date bounds are set", async () => {
    const messages = [
      makeFetchObject(1, new Date("2026-12-01T10:00:00.000Z")),
      makeFetchObject(2, new Date("2026-12-02T10:00:00.000Z")),
      makeFetchObject(3, new Date("2026-12-03T10:00:00.000Z")),
      makeFetchObject(4, new Date("2026-12-04T10:00:00.000Z")),
    ];
    const fake = createFakeImapClient({ exists: 4, searchUids: [1, 2, 3, 4], messages });

    const result = await searchMessagesWithClient(fake.client, makeInput({ offset: 1, limit: 2 }));

    expect(fake.fetch).toHaveBeenCalledTimes(1);
    expect(fake.fetch.mock.calls[0]?.[0]).toEqual([3, 2]);
    expect(result.totalMatched).toBe(4);
    expect(result.returnedCount).toBe(2);
    expect(result.hasMore).toBe(true);
    expect(result.messages.map((m) => m.uid)).toEqual([3, 2]);
    expect(fake.lockRelease).toHaveBeenCalledTimes(1);
  });

  it("post-filters by exact date range and paginates matched messages", async () => {
    const messages = [
      makeFetchObject(10, new Date("2026-12-19T23:59:59.999Z")),
      makeFetchObject(11, new Date("2026-12-20T00:00:00.000Z")),
      makeFetchObject(12, new Date("2026-12-22T12:00:00.000Z")),
      makeFetchObject(13, new Date("2026-12-27T23:59:59.999Z")),
      makeFetchObject(14, new Date("2026-12-28T00:00:00.000Z")),
      makeFetchObject(15, undefined),
    ];
    const fake = createFakeImapClient({
      exists: 6,
      searchUids: [10, 11, 12, 13, 14, 15],
      messages,
    });

    const result = await searchMessagesWithClient(
      fake.client,
      makeInput({
        startDate: "2026-12-20",
        endDate: "2026-12-27",
        offset: 0,
        limit: 2,
      }),
    );

    expect(result.totalMatched).toBe(3);
    expect(result.returnedCount).toBe(2);
    expect(result.hasMore).toBe(true);
    expect(result.startDate).toBe("2026-12-20");
    expect(result.endDate).toBe("2026-12-27");
    expect(result.messages.map((m) => m.uid)).toEqual([13, 12]);
    expect(fake.lockRelease).toHaveBeenCalledTimes(1);
  });
});

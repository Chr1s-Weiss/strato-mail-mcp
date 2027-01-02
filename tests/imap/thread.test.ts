import type { ImapFlow } from "imapflow";
import type { ParsedMail } from "mailparser";
import { describe, expect, it, vi } from "vitest";
import {
  extractReferenceIds,
  getThreadWithClient,
  normalizeSubject,
} from "../../src/imap/thread.js";

interface FakeStoredMessage {
  uid: number;
  source: Buffer;
  flags?: ReadonlySet<string>;
  internalDate?: Date;
}

function makeRawEmail(options: {
  messageId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  body: string;
  inReplyTo?: string | undefined;
  references?: string[] | undefined;
}): Buffer {
  const headers = [
    `Message-ID: ${options.messageId}`,
    `Subject: ${options.subject}`,
    `From: ${options.from}`,
    `To: ${options.to}`,
    `Date: ${options.date}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
  ];
  if (options.inReplyTo) {
    headers.push(`In-Reply-To: ${options.inReplyTo}`);
  }
  if (options.references && options.references.length > 0) {
    headers.push(`References: ${options.references.join(" ")}`);
  }
  return Buffer.from(`${headers.join("\r\n")}\r\n\r\n${options.body}\r\n`, "utf-8");
}

function createFakeImapFlow(
  messages: FakeStoredMessage[],
  searchHandler: (query: Record<string, unknown>) => number[] | Promise<number[]>,
) {
  const byUid = new Map<number, FakeStoredMessage>();
  for (const msg of messages) {
    byUid.set(msg.uid, msg);
  }

  const release = vi.fn();
  const getMailboxLock = vi.fn().mockResolvedValue({ release });

  const fetchOne = vi.fn().mockImplementation(async (uidStr: string) => {
    const uid = Number(uidStr);
    const msg = byUid.get(uid);
    if (!msg) {
      return false;
    }
    return {
      uid: msg.uid,
      flags: msg.flags ?? new Set<string>(["\\Seen"]),
      internalDate: msg.internalDate ?? new Date("2027-01-01T10:00:00Z"),
      source: msg.source,
    };
  });

  const search = vi.fn().mockImplementation(async (query: Record<string, unknown>) => {
    return searchHandler(query);
  });

  const fetch = vi.fn().mockImplementation(async function* (uids: number[]) {
    for (const uid of uids) {
      const msg = byUid.get(uid);
      if (msg) {
        yield {
          uid: msg.uid,
          flags: msg.flags ?? new Set<string>(["\\Seen"]),
          internalDate: msg.internalDate ?? new Date("2027-01-01T10:00:00Z"),
          source: msg.source,
        };
      }
    }
  });

  return {
    client: { getMailboxLock, fetchOne, search, fetch } as unknown as ImapFlow,
    release,
    getMailboxLock,
    fetchOne,
    search,
    fetch,
  };
}

describe("normalizeSubject", () => {
  it("strips repeated English and German reply/forward prefixes", () => {
    expect(normalizeSubject("Re: Aw: Wg: Fwd: Fw:   Project   Update  ")).toBe("Project Update");
    expect(normalizeSubject("RE[2]: AW: Invoice #42")).toBe("Invoice #42");
    expect(normalizeSubject("Re(3): Fwd: Re: Hello")).toBe("Hello");
  });

  it("returns plain subjects trimmed and whitespace-collapsed", () => {
    expect(normalizeSubject("  Quarterly   Report  ")).toBe("Quarterly Report");
    expect(normalizeSubject("Re:   ")).toBe("");
  });
});

describe("extractReferenceIds", () => {
  it("deduplicates messageId, inReplyTo, and references in order", () => {
    const parsed = {
      messageId: " <msg-3@example.com> ",
      inReplyTo: "<msg-2@example.com>",
      references: ["<msg-1@example.com>", "<msg-2@example.com>", " <msg-3@example.com> "],
    } as unknown as ParsedMail;

    expect(extractReferenceIds(parsed)).toEqual([
      "<msg-3@example.com>",
      "<msg-2@example.com>",
      "<msg-1@example.com>",
    ]);
  });

  it("handles string references with multiple whitespace-separated IDs", () => {
    const parsed = {
      messageId: "<msg-2@example.com>",
      references: "<msg-1@example.com>  <msg-0@example.com>",
    } as unknown as ParsedMail;

    expect(extractReferenceIds(parsed)).toEqual([
      "<msg-2@example.com>",
      "<msg-1@example.com>",
      "<msg-0@example.com>",
    ]);
  });

  it("omits empty and missing values", () => {
    const parsed = {
      messageId: undefined,
      inReplyTo: "   ",
      references: [],
    } as unknown as ParsedMail;

    expect(extractReferenceIds(parsed)).toEqual([]);
  });
});

describe("getThreadWithClient", () => {
  it("returns null and releases the lock when the anchor message is missing", async () => {
    const fake = createFakeImapFlow([], () => []);

    const result = await getThreadWithClient(fake.client, {
      folder: "INBOX",
      uid: 999,
      maxMessages: 15,
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(result).toBeNull();
    expect(fake.getMailboxLock).toHaveBeenCalledWith("INBOX", { readOnly: true });
    expect(fake.release).toHaveBeenCalledOnce();
  });

  it("matches related messages by headers and sorts chronologically", async () => {
    const msg1 = {
      uid: 10,
      source: makeRawEmail({
        messageId: "<m1@example.com>",
        subject: "Launch Plan",
        from: "alice@example.com",
        to: "bob@example.com",
        date: "Fri, 01 Jan 2027 09:00:00 +0000",
        body: "Initial plan.",
      }),
    };
    const msg2 = {
      uid: 20,
      source: makeRawEmail({
        messageId: "<m2@example.com>",
        subject: "Re: Launch Plan",
        from: "bob@example.com",
        to: "alice@example.com",
        date: "Fri, 01 Jan 2027 10:00:00 +0000",
        body: "Looks good.",
        inReplyTo: "<m1@example.com>",
        references: ["<m1@example.com>"],
      }),
    };
    const msg3 = {
      uid: 30,
      source: makeRawEmail({
        messageId: "<m3@example.com>",
        subject: "Aw: Launch Plan",
        from: "alice@example.com",
        to: "bob@example.com",
        date: "Fri, 01 Jan 2027 11:00:00 +0000",
        body: "Confirmed.",
        inReplyTo: "<m2@example.com>",
        references: ["<m1@example.com>", "<m2@example.com>"],
      }),
    };

    const fake = createFakeImapFlow([msg1, msg2, msg3], (query) => {
      const header = query["header"] as Record<string, string> | undefined;
      if (header?.["message-id"] === "<m1@example.com>") {
        return [10];
      }
      if (header?.["in-reply-to"] === "<m2@example.com>") {
        return [30];
      }
      if (header?.["references"] === "<m1@example.com>") {
        return [20, 30];
      }
      return [];
    });

    const result = await getThreadWithClient(fake.client, {
      folder: "INBOX",
      uid: 20,
      maxMessages: 15,
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(result).not.toBeNull();
    expect(result?.subject).toBe("Launch Plan");
    expect(result?.anchorUid).toBe(20);
    expect(result?.totalFound).toBe(3);
    expect(result?.returnedCount).toBe(3);
    expect(result?.truncated).toBe(false);
    expect(result?.messages.map((m) => m.uid)).toEqual([10, 20, 30]);
    expect(fake.release).toHaveBeenCalledOnce();
  });

  it("falls back to normalized subject matching and excludes unrelated messages", async () => {
    const msg1 = {
      uid: 1,
      source: makeRawEmail({
        messageId: "<a1@example.com>",
        subject: "Aw: Contract Review",
        from: "alice@example.com",
        to: "bob@example.com",
        date: "Fri, 01 Jan 2027 09:00:00 +0000",
        body: "Please check section 2.",
      }),
    };
    const msg2 = {
      uid: 2,
      source: makeRawEmail({
        messageId: "<a2@example.com>",
        subject: "Re: Contract Review",
        from: "bob@example.com",
        to: "alice@example.com",
        date: "Fri, 01 Jan 2027 10:00:00 +0000",
        body: "Section 2 looks fine.",
      }),
    };
    const unrelated = {
      uid: 3,
      source: makeRawEmail({
        messageId: "<u1@example.com>",
        subject: "Contract Review Notes",
        from: "carol@example.com",
        to: "bob@example.com",
        date: "Fri, 01 Jan 2027 10:30:00 +0000",
        body: "Different thread.",
      }),
    };

    const fake = createFakeImapFlow([msg1, msg2, unrelated], (query) => {
      if (query["header"]) {
        throw new Error("HEADER search not supported");
      }
      if (query["subject"] === "Contract Review") {
        return [1, 2, 3];
      }
      return [];
    });

    const result = await getThreadWithClient(fake.client, {
      folder: "Archive",
      uid: 1,
      maxMessages: 15,
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(result?.folder).toBe("Archive");
    expect(result?.subject).toBe("Contract Review");
    expect(result?.totalFound).toBe(2);
    expect(result?.returnedCount).toBe(2);
    expect(result?.messages.map((m) => m.uid)).toEqual([1, 2]);
  });

  it("truncates to maxMessages while keeping the anchor included", async () => {
    const messages = [1, 2, 3, 4].map((index) => ({
      uid: index * 10,
      source: makeRawEmail({
        messageId: `<t${index}@example.com>`,
        subject: index === 1 ? "Long Thread" : "Re: Long Thread",
        from: "alice@example.com",
        to: "bob@example.com",
        date: `Fri, 01 Jan 2027 0${index}:00:00 +0000`,
        body: `Message ${index}`,
        references: index === 1 ? undefined : ["<t1@example.com>"],
      }),
    }));

    const fake = createFakeImapFlow(messages, (query) => {
      const header = query["header"] as Record<string, string> | undefined;
      if (header?.["references"] === "<t1@example.com>") {
        return [20, 30, 40];
      }
      return [];
    });

    const result = await getThreadWithClient(fake.client, {
      folder: "INBOX",
      uid: 10,
      maxMessages: 2,
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(result?.totalFound).toBe(4);
    expect(result?.returnedCount).toBe(2);
    expect(result?.truncated).toBe(true);
    expect(result?.messages.map((m) => m.uid)).toEqual([10, 40]);
  });
});

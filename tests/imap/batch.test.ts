import type { FetchMessageObject, ImapFlow } from "imapflow";
import { describe, expect, it, vi } from "vitest";
import { getMessagesWithClient } from "../../src/imap/batch.js";

function createRawMessage(options: {
  readonly subject: string;
  readonly from: string;
  readonly to: string;
  readonly text: string;
  readonly html?: string;
}): Buffer {
  const headers = [
    `From: ${options.from}`,
    `To: ${options.to}`,
    `Subject: ${options.subject}`,
    "Date: Fri, 01 Jan 2027 10:00:00 +0000",
    "MIME-Version: 1.0",
  ];

  if (options.html) {
    headers.push(
      'Content-Type: multipart/alternative; boundary="boundary-1"',
      "",
      "--boundary-1",
      "Content-Type: text/plain; charset=utf-8",
      "",
      options.text,
      "--boundary-1",
      "Content-Type: text/html; charset=utf-8",
      "",
      options.html,
      "--boundary-1--",
    );
  } else {
    headers.push("Content-Type: text/plain; charset=utf-8", "", options.text);
  }

  return Buffer.from(headers.join("\r\n"), "utf8");
}

function createMockClient(options: {
  readonly exists?: number;
  readonly mailboxPresent?: boolean;
  readonly fetched?: readonly Partial<FetchMessageObject>[];
}): {
  client: ImapFlow;
  getMailboxLock: ReturnType<typeof vi.fn>;
  release: ReturnType<typeof vi.fn>;
  fetch: ReturnType<typeof vi.fn>;
} {
  const release = vi.fn();
  const getMailboxLock = vi.fn().mockResolvedValue({ release });
  const fetch = vi.fn(async function* () {
    for (const item of options.fetched ?? []) {
      yield item;
    }
  });

  const client = {
    mailbox: options.mailboxPresent === false ? false : { exists: options.exists ?? 5 },
    getMailboxLock,
    fetch,
  } as unknown as ImapFlow;

  return { client, getMailboxLock, release, fetch };
}

describe("getMessagesWithClient", () => {
  it("deduplicates UIDs, preserves requested order, and parses messages in a single fetch", async () => {
    const raw10 = createRawMessage({
      subject: "Message 10",
      from: "Alice <alice@example.de>",
      to: "user@example.de",
      text: "Body ten",
      html: "<p>HTML ten</p>",
    });
    const raw20 = createRawMessage({
      subject: "Message 20",
      from: "Bob <bob@example.de>",
      to: "user@example.de",
      text: "Body twenty",
    });

    // Return out of order from IMAP server
    const { client, getMailboxLock, release, fetch } = createMockClient({
      fetched: [
        {
          uid: 10,
          flags: new Set(["\\Seen"]),
          internalDate: new Date("2027-01-01T09:00:00Z"),
          source: raw10,
        },
        {
          uid: 20,
          flags: new Set(),
          internalDate: new Date("2027-01-01T10:00:00Z"),
          source: raw20,
        },
      ],
    });

    const result = await getMessagesWithClient(client, {
      folder: "INBOX",
      uids: [20, 10, 20, 10],
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(getMailboxLock).toHaveBeenCalledTimes(1);
    expect(getMailboxLock).toHaveBeenCalledWith("INBOX", { readOnly: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      [20, 10],
      { uid: true, flags: true, internalDate: true, source: true },
      { uid: true },
    );
    expect(release).toHaveBeenCalledTimes(1);

    expect(result.folder).toBe("INBOX");
    expect(result.requestedCount).toBe(2);
    expect(result.returnedCount).toBe(2);
    expect(result.missingUids).toEqual([]);
    expect(result.messages.map((m) => m.uid)).toEqual([20, 10]);
    expect(result.messages[0]?.subject).toBe("Message 20");
    expect(result.messages[0]?.text).toBe("Body twenty");
    expect(result.messages[1]?.subject).toBe("Message 10");
    expect(result.messages[1]?.html).toBeNull();
  });

  it("includes HTML when includeHtml is true and truncates long bodies", async () => {
    const longText = "A".repeat(350);
    const longHtml = `<p>${"B".repeat(350)}</p>`;
    const raw = createRawMessage({
      subject: "Long Message",
      from: "sender@example.de",
      to: "user@example.de",
      text: longText,
      html: longHtml,
    });

    const { client, release } = createMockClient({
      fetched: [{ uid: 1, flags: new Set(), source: raw }],
    });

    const result = await getMessagesWithClient(client, {
      folder: "Archive",
      uids: [1],
      maxBodyChars: 200,
      includeHtml: true,
    });

    expect(release).toHaveBeenCalledTimes(1);
    expect(result.returnedCount).toBe(1);
    expect(result.messages[0]?.text).toHaveLength(200);
    expect(result.messages[0]?.textTruncated).toBe(true);
    expect(result.messages[0]?.html).toHaveLength(200);
    expect(result.messages[0]?.htmlTruncated).toBe(true);
  });

  it("reports missing UIDs and skips fetched entries without source", async () => {
    const raw1 = createRawMessage({
      subject: "Present",
      from: "a@example.de",
      to: "b@example.de",
      text: "Hello",
    });

    const { client, release } = createMockClient({
      fetched: [
        { uid: 1, flags: new Set(), source: raw1 },
        { uid: 2, flags: new Set() },
      ],
    });

    const result = await getMessagesWithClient(client, {
      folder: "INBOX",
      uids: [3, 1, 2],
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(release).toHaveBeenCalledTimes(1);
    expect(result.requestedCount).toBe(3);
    expect(result.returnedCount).toBe(1);
    expect(result.missingUids).toEqual([3, 2]);
    expect(result.messages.map((m) => m.uid)).toEqual([1]);
  });

  it("returns empty result without fetching when mailbox is empty", async () => {
    const { client, getMailboxLock, release, fetch } = createMockClient({ exists: 0 });

    const result = await getMessagesWithClient(client, {
      folder: "INBOX",
      uids: [5, 5, 6],
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(getMailboxLock).toHaveBeenCalledWith("INBOX", { readOnly: true });
    expect(fetch).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      folder: "INBOX",
      requestedCount: 2,
      returnedCount: 0,
      missingUids: [5, 6],
      messages: [],
    });
  });

  it("returns empty result without locking when uids is empty", async () => {
    const { client, getMailboxLock, fetch } = createMockClient({ exists: 10 });

    const result = await getMessagesWithClient(client, {
      folder: "INBOX",
      uids: [],
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    expect(getMailboxLock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(result).toEqual({
      folder: "INBOX",
      requestedCount: 0,
      returnedCount: 0,
      missingUids: [],
      messages: [],
    });
  });
});

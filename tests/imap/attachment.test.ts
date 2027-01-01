import type { ImapFlow } from "imapflow";
import type { Attachment } from "mailparser";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MAX_ATTACHMENT_BYTES,
  encodeAttachmentContent,
  getAttachmentWithClient,
  isTextMimeType,
  MAX_ALLOWED_ATTACHMENT_BYTES,
  selectAttachment,
} from "../../src/imap/attachment.js";
import { MailClientError } from "../../src/imap/errors.js";

function makeAttachment(overrides: Partial<Attachment> = {}): Attachment {
  const content = overrides.content ?? Buffer.from("hello world", "utf-8");
  return {
    type: "attachment",
    content,
    contentType: "text/plain",
    partId: "2",
    release: null,
    contentDisposition: "attachment",
    filename: "notes.txt",
    size: content.byteLength,
    headers: new Map(),
    checksum: "abc",
    ...overrides,
  };
}

describe("attachment helpers", () => {
  it("exports expected size limit constants", () => {
    expect(DEFAULT_MAX_ATTACHMENT_BYTES).toBe(2 * 1024 * 1024);
    expect(MAX_ALLOWED_ATTACHMENT_BYTES).toBe(5 * 1024 * 1024);
  });

  describe("isTextMimeType", () => {
    it.each([
      "text/plain",
      "text/plain; charset=utf-8",
      "TEXT/CSV; charset=ISO-8859-1",
      "text/calendar",
      "text/html",
      "text/markdown",
      "application/json",
      "application/xml",
      "application/csv",
      "application/x-yaml",
      "application/yaml",
      "application/ics",
      "application/ld+json",
      "application/atom+xml; charset=utf-8",
    ])("returns true for %s", (contentType) => {
      expect(isTextMimeType(contentType)).toBe(true);
    });

    it.each([
      "application/pdf",
      "image/png",
      "application/octet-stream",
      "application/zip",
      "audio/mpeg",
      "",
    ])("returns false for %s", (contentType) => {
      expect(isTextMimeType(contentType)).toBe(false);
    });
  });

  describe("selectAttachment", () => {
    const attachments = [
      makeAttachment({ filename: "Report.PDF", contentType: "application/pdf" }),
      makeAttachment({ filename: "Notes.txt", contentType: "text/plain" }),
    ];

    it("selects by 0-based index", () => {
      const selected = selectAttachment(attachments, { index: 1 });
      expect(selected?.index).toBe(1);
      expect(selected?.attachment.filename).toBe("Notes.txt");
    });

    it("returns null for out-of-range or negative index", () => {
      expect(selectAttachment(attachments, { index: 5 })).toBeNull();
      expect(selectAttachment(attachments, { index: -1 })).toBeNull();
    });

    it("selects by case-insensitive trimmed filename", () => {
      const selected = selectAttachment(attachments, { filename: "  report.pdf  " });
      expect(selected?.index).toBe(0);
      expect(selected?.attachment.filename).toBe("Report.PDF");
    });

    it("returns null when filename does not match or selector is empty", () => {
      expect(selectAttachment(attachments, { filename: "missing.txt" })).toBeNull();
      expect(selectAttachment(attachments, {})).toBeNull();
    });
  });

  describe("encodeAttachmentContent", () => {
    it("encodes text MIME types as utf-8", () => {
      const attachment = makeAttachment({
        contentType: "text/plain; charset=utf-8",
        content: Buffer.from("Hello, Strato!", "utf-8"),
      });

      const encoded = encodeAttachmentContent(attachment, 1_024);
      expect(encoded).toEqual({
        size: 14,
        encoding: "utf-8",
        content: "Hello, Strato!",
      });
    });

    it("encodes binary MIME types as base64", () => {
      const raw = Buffer.from([0x25, 0x50, 0x44, 0x46]);
      const attachment = makeAttachment({
        contentType: "application/pdf",
        content: raw,
      });

      const encoded = encodeAttachmentContent(attachment, 1_024);
      expect(encoded).toEqual({
        size: 4,
        encoding: "base64",
        content: raw.toString("base64"),
      });
    });

    it("throws MailClientError when attachment exceeds maxBytes", () => {
      const attachment = makeAttachment({
        contentType: "text/plain",
        content: Buffer.from("secret-payload-that-must-not-leak", "utf-8"),
      });

      expect(() => encodeAttachmentContent(attachment, 10)).toThrow(MailClientError);
      try {
        encodeAttachmentContent(attachment, 10);
      } catch (error) {
        expect(error).toBeInstanceOf(MailClientError);
        const message = (error as Error).message;
        expect(message).toContain("33");
        expect(message).toContain("10");
        expect(message).not.toContain("secret-payload");
      }
    });
  });
});

function createFakeImapFlow(fetched: { uid: number; source: Buffer } | false) {
  const release = vi.fn();
  const getMailboxLock = vi.fn().mockResolvedValue({ release });
  const fetchOne = vi.fn().mockResolvedValue(fetched);

  return {
    client: { getMailboxLock, fetchOne } as unknown as ImapFlow,
    getMailboxLock,
    fetchOne,
    release,
  };
}

describe("getAttachmentWithClient", () => {
  const rawMessage = [
    "From: sender@example.com",
    "To: recipient@example.com",
    "Subject: Attachments",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="BOUNDARY"',
    "",
    "--BOUNDARY",
    "Content-Type: text/plain; charset=utf-8",
    "",
    "See attached files.",
    "--BOUNDARY",
    'Content-Type: text/plain; charset=utf-8; name="notes.txt"',
    'Content-Disposition: attachment; filename="notes.txt"',
    "",
    "Hello from attachment.",
    "--BOUNDARY",
    'Content-Type: application/pdf; name="doc.pdf"',
    'Content-Disposition: attachment; filename="doc.pdf"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from("%PDF-1.4").toString("base64"),
    "--BOUNDARY--",
    "",
  ].join("\r\n");

  it("acquires a read-only lock, fetches source by UID, and returns UTF-8 text attachment", async () => {
    const fake = createFakeImapFlow({ uid: 42, source: Buffer.from(rawMessage, "utf-8") });

    const result = await getAttachmentWithClient(fake.client, {
      folder: "INBOX",
      uid: 42,
      index: 0,
      maxBytes: DEFAULT_MAX_ATTACHMENT_BYTES,
    });

    expect(fake.getMailboxLock).toHaveBeenCalledWith("INBOX", { readOnly: true });
    expect(fake.fetchOne).toHaveBeenCalledWith("42", { uid: true, source: true }, { uid: true });
    expect(fake.release).toHaveBeenCalledOnce();
    expect(result).toEqual({
      uid: 42,
      folder: "INBOX",
      index: 0,
      filename: "notes.txt",
      contentType: "text/plain",
      size: 22,
      contentDisposition: "attachment",
      encoding: "utf-8",
      content: "Hello from attachment.",
    });
  });

  it("selects binary attachment by filename and returns base64", async () => {
    const fake = createFakeImapFlow({ uid: 42, source: Buffer.from(rawMessage, "utf-8") });

    const result = await getAttachmentWithClient(fake.client, {
      folder: "Archive",
      uid: 42,
      filename: "DOC.PDF",
      maxBytes: DEFAULT_MAX_ATTACHMENT_BYTES,
    });

    expect(fake.release).toHaveBeenCalledOnce();
    expect(result?.index).toBe(1);
    expect(result?.encoding).toBe("base64");
    expect(result?.content).toBe(Buffer.from("%PDF-1.4").toString("base64"));
  });

  it("returns null when message or attachment is missing and always releases lock", async () => {
    const missingMessage = createFakeImapFlow(false);
    expect(
      await getAttachmentWithClient(missingMessage.client, {
        folder: "INBOX",
        uid: 999,
        index: 0,
        maxBytes: DEFAULT_MAX_ATTACHMENT_BYTES,
      }),
    ).toBeNull();
    expect(missingMessage.release).toHaveBeenCalledOnce();

    const missingAttachment = createFakeImapFlow({
      uid: 42,
      source: Buffer.from(rawMessage, "utf-8"),
    });
    expect(
      await getAttachmentWithClient(missingAttachment.client, {
        folder: "INBOX",
        uid: 42,
        filename: "nope.txt",
        maxBytes: DEFAULT_MAX_ATTACHMENT_BYTES,
      }),
    ).toBeNull();
    expect(missingAttachment.release).toHaveBeenCalledOnce();
  });

  it("releases lock when attachment exceeds maxBytes", async () => {
    const fake = createFakeImapFlow({ uid: 42, source: Buffer.from(rawMessage, "utf-8") });

    await expect(
      getAttachmentWithClient(fake.client, {
        folder: "INBOX",
        uid: 42,
        index: 0,
        maxBytes: 5,
      }),
    ).rejects.toThrow(MailClientError);

    expect(fake.release).toHaveBeenCalledOnce();
  });
});

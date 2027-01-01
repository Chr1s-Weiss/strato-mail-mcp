import type { FetchMessageObject } from "imapflow";
import type { ParsedMail } from "mailparser";
import { describe, expect, it } from "vitest";
import {
  mapMessageSummary,
  mapParsedMessageDetail,
  toIsoDate,
  truncateText,
} from "../../src/imap/mappers.js";

describe("IMAP mappers", () => {
  it("normalizes valid dates to ISO-8601 and returns null for invalid dates", () => {
    expect(toIsoDate(new Date("2027-01-01T10:00:00.000Z"))).toBe("2027-01-01T10:00:00.000Z");
    expect(toIsoDate("2027-01-01T10:00:00Z")).toBe("2027-01-01T10:00:00.000Z");
    expect(toIsoDate("not-a-date")).toBeNull();
    expect(toIsoDate(undefined)).toBeNull();
  });

  it("truncates text exceeding maxChars and flags truncation", () => {
    expect(truncateText("hello", 10)).toEqual({ content: "hello", truncated: false });
    expect(truncateText("hello world", 5)).toEqual({ content: "hello", truncated: true });
    expect(truncateText(null, 5)).toEqual({ content: null, truncated: false });
  });

  it("maps FetchMessageObject to MessageSummary with sorted flags and subject fallback", () => {
    const raw = {
      uid: 42,
      envelope: {
        subject: "   ",
        from: [{ name: " Alice ", address: " alice@example.com " }],
        to: [{ name: "", address: "bob@example.com" }],
        date: new Date("2027-01-01T08:00:00.000Z"),
      },
      flags: new Set(["\\Seen", "\\Flagged"]),
      size: 2048,
    } as unknown as FetchMessageObject;

    expect(mapMessageSummary(raw)).toEqual({
      uid: 42,
      subject: "(no subject)",
      from: [{ name: "Alice", address: "alice@example.com" }],
      to: [{ name: null, address: "bob@example.com" }],
      date: "2027-01-01T08:00:00.000Z",
      flags: ["\\Flagged", "\\Seen"],
      size: 2048,
    });
  });

  it("maps ParsedMail to MessageDetail respecting includeHtml, truncation, and attachment metadata", () => {
    const parsed = {
      messageId: "<abc@example.com>",
      subject: "Quarterly Report",
      from: { value: [{ name: "Finance", address: "finance@example.com" }] },
      to: { value: [{ name: "", address: "user@example.com" }] },
      cc: undefined,
      date: new Date("2027-01-01T09:30:00.000Z"),
      text: "1234567890",
      html: "<p>1234567890</p>",
      attachments: [
        {
          filename: "report.pdf",
          contentType: "application/pdf",
          size: 4096,
          contentDisposition: "attachment",
        },
      ],
    } as unknown as ParsedMail;

    const withoutHtml = mapParsedMessageDetail({
      uid: 7,
      folder: "INBOX",
      flags: new Set(["\\Seen"]),
      parsed,
      maxBodyChars: 5,
      includeHtml: false,
    });

    expect(withoutHtml.text).toBe("12345");
    expect(withoutHtml.textTruncated).toBe(true);
    expect(withoutHtml.html).toBeNull();
    expect(withoutHtml.htmlTruncated).toBe(false);
    expect(withoutHtml.attachments).toEqual([
      {
        filename: "report.pdf",
        contentType: "application/pdf",
        size: 4096,
        contentDisposition: "attachment",
      },
    ]);

    const withHtml = mapParsedMessageDetail({
      uid: 7,
      folder: "INBOX",
      flags: new Set(["\\Seen"]),
      parsed,
      maxBodyChars: 5,
      includeHtml: true,
    });

    expect(withHtml.html).toBe("<p>12");
    expect(withHtml.htmlTruncated).toBe(true);
  });
});

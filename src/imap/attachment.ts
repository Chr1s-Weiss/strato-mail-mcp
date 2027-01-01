import type { ImapFlow } from "imapflow";
import { simpleParser, type Attachment } from "mailparser";
import { MailClientError } from "./errors.js";
import type { AttachmentContent, GetAttachmentInput } from "./types.js";

export const DEFAULT_MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export const MAX_ALLOWED_ATTACHMENT_BYTES = 5 * 1024 * 1024;

const TEXT_APPLICATION_MIME_TYPES = new Set([
  "application/json",
  "application/xml",
  "application/csv",
  "application/x-yaml",
  "application/yaml",
  "application/ics",
]);

export function isTextMimeType(contentType: string): boolean {
  const mime = (contentType.split(";")[0] ?? "").trim().toLowerCase();
  if (!mime) {
    return false;
  }
  if (mime.startsWith("text/")) {
    return true;
  }
  if (TEXT_APPLICATION_MIME_TYPES.has(mime)) {
    return true;
  }
  return mime.endsWith("+json") || mime.endsWith("+xml");
}

export function selectAttachment(
  attachments: readonly Attachment[],
  selector: { index?: number | undefined; filename?: string | undefined },
): { readonly index: number; readonly attachment: Attachment } | null {
  if (selector.index !== undefined) {
    if (!Number.isInteger(selector.index) || selector.index < 0) {
      return null;
    }
    const attachment = attachments[selector.index];
    if (!attachment) {
      return null;
    }
    return { index: selector.index, attachment };
  }

  if (selector.filename !== undefined) {
    const target = selector.filename.trim().toLowerCase();
    if (!target) {
      return null;
    }
    for (let index = 0; index < attachments.length; index += 1) {
      const attachment = attachments[index];
      if (attachment?.filename?.trim().toLowerCase() === target) {
        return { index, attachment };
      }
    }
  }

  return null;
}

export function encodeAttachmentContent(
  attachment: Attachment,
  maxBytes: number,
): { readonly size: number; readonly encoding: "utf-8" | "base64"; readonly content: string } {
  const hasBuffer = Buffer.isBuffer(attachment.content);
  const size = hasBuffer ? attachment.content.byteLength : attachment.size;

  if (size > maxBytes) {
    throw new MailClientError(
      `Attachment size (${size} bytes) exceeds maximum allowed limit (${maxBytes} bytes).`,
    );
  }

  const isText = isTextMimeType(attachment.contentType);
  const encoding = isText ? "utf-8" : "base64";
  const content = attachment.content.toString(encoding);

  return { size, encoding, content };
}

export async function getAttachmentWithClient(
  client: ImapFlow,
  input: GetAttachmentInput,
): Promise<AttachmentContent | null> {
  const lock = await client.getMailboxLock(input.folder, { readOnly: true });
  try {
    const fetched = await client.fetchOne(
      String(input.uid),
      { uid: true, source: true },
      { uid: true },
    );
    if (!fetched || !fetched.source) {
      return null;
    }

    const parsed = await simpleParser(fetched.source, { skipImageLinks: true });
    const selected = selectAttachment(parsed.attachments, {
      index: input.index,
      filename: input.filename,
    });
    if (!selected) {
      return null;
    }

    const encoded = encodeAttachmentContent(selected.attachment, input.maxBytes);

    return {
      uid: fetched.uid,
      folder: input.folder,
      index: selected.index,
      filename: selected.attachment.filename ?? null,
      contentType: selected.attachment.contentType,
      size: encoded.size,
      contentDisposition: selected.attachment.contentDisposition ?? null,
      encoding: encoded.encoding,
      content: encoded.content,
    };
  } finally {
    lock.release();
  }
}

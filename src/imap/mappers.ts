import type { FetchMessageObject, MessageAddressObject } from "imapflow";
import type { AddressObject, ParsedMail } from "mailparser";
import type {
  AttachmentMetadata,
  EmailParticipant,
  MessageDetail,
  MessageSummary,
} from "./types.js";

export function mapEnvelopeAddresses(
  addresses?: readonly MessageAddressObject[],
): EmailParticipant[] {
  if (!addresses) {
    return [];
  }
  return addresses.map((entry) => ({
    name: entry.name?.trim() || null,
    address: entry.address?.trim() || null,
  }));
}

export function mapParsedAddresses(
  field: AddressObject | readonly AddressObject[] | undefined,
): EmailParticipant[] {
  if (!field) {
    return [];
  }
  const list = Array.isArray(field) ? field : [field];
  const participants: EmailParticipant[] = [];
  for (const group of list) {
    for (const entry of group.value) {
      participants.push({
        name: entry.name?.trim() || null,
        address: entry.address?.trim() || null,
      });
    }
  }
  return participants;
}

export function toIsoDate(value: Date | string | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function truncateText(
  value: string | null,
  maxChars: number,
): { readonly content: string | null; readonly truncated: boolean } {
  if (value === null) {
    return { content: null, truncated: false };
  }
  if (value.length <= maxChars) {
    return { content: value, truncated: false };
  }
  return {
    content: value.slice(0, maxChars),
    truncated: true,
  };
}

export function mapMessageSummary(message: FetchMessageObject): MessageSummary {
  return {
    uid: message.uid,
    subject: message.envelope?.subject?.trim() || "(no subject)",
    from: mapEnvelopeAddresses(message.envelope?.from),
    to: mapEnvelopeAddresses(message.envelope?.to),
    date: toIsoDate(message.envelope?.date ?? message.internalDate),
    flags: message.flags ? [...message.flags].toSorted() : [],
    size: typeof message.size === "number" ? message.size : null,
  };
}

export interface MapMessageDetailInput {
  readonly uid: number;
  readonly folder: string;
  readonly flags?: ReadonlySet<string> | undefined;
  readonly internalDate?: Date | string | undefined;
  readonly parsed: ParsedMail;
  readonly maxBodyChars: number;
  readonly includeHtml: boolean;
}

export function mapParsedMessageDetail(input: MapMessageDetailInput): MessageDetail {
  const { parsed } = input;
  const textResult = truncateText(parsed.text?.trim() || null, input.maxBodyChars);
  const rawHtml = input.includeHtml && typeof parsed.html === "string" ? parsed.html : null;
  const htmlResult = truncateText(rawHtml, input.maxBodyChars);

  const attachments: AttachmentMetadata[] = parsed.attachments.map((attachment) => ({
    filename: attachment.filename ?? null,
    contentType: attachment.contentType,
    size: attachment.size,
    contentDisposition: attachment.contentDisposition ?? null,
  }));

  return {
    uid: input.uid,
    folder: input.folder,
    messageId: parsed.messageId ?? null,
    subject: parsed.subject?.trim() || "(no subject)",
    from: mapParsedAddresses(parsed.from),
    to: mapParsedAddresses(parsed.to),
    cc: mapParsedAddresses(parsed.cc),
    date: toIsoDate(parsed.date ?? input.internalDate),
    flags: input.flags ? [...input.flags].toSorted() : [],
    text: textResult.content,
    textTruncated: textResult.truncated,
    html: htmlResult.content,
    htmlTruncated: htmlResult.truncated,
    attachments,
  };
}

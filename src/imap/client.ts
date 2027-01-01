import { ImapFlow, type FetchMessageObject, type MessageAddressObject } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import type { StratoConfig } from "../config.js";
import type {
  AttachmentMetadata,
  EmailParticipant,
  FolderSummary,
  GetMessageInput,
  ListMessagesInput,
  MailClient,
  MessageDetail,
  MessageSummary,
} from "./types.js";

export class MailClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailClientError";
  }
}

function mapEnvelopeAddresses(addresses?: readonly MessageAddressObject[]): EmailParticipant[] {
  if (!addresses) {
    return [];
  }
  return addresses.map((entry) => ({
    name: entry.name?.trim() || null,
    address: entry.address?.trim() || null,
  }));
}

function mapParsedAddresses(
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

function toIsoDate(value: Date | string | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function truncateText(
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

function sanitizeImapError(error: unknown, secret: string): MailClientError {
  const rawMessage = error instanceof Error ? error.message : "Unexpected IMAP error";
  const redacted = secret.length > 0 ? rawMessage.split(secret).join("[REDACTED]") : rawMessage;

  const code =
    typeof error === "object" && error !== null && "authenticationFailed" in error
      ? "AUTHENTICATION_FAILED"
      : undefined;

  if (code === "AUTHENTICATION_FAILED") {
    return new MailClientError(
      "IMAP authentication failed. Check STRATO_EMAIL and STRATO_PASSWORD.",
    );
  }

  return new MailClientError(`IMAP operation failed: ${redacted}`);
}

function mapMessageSummary(message: FetchMessageObject): MessageSummary {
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

export class StratoImapClient implements MailClient {
  private readonly config: StratoConfig;

  constructor(config: StratoConfig) {
    this.config = config;
  }

  private createConnection(): ImapFlow {
    return new ImapFlow({
      host: this.config.imapHost,
      port: this.config.imapPort,
      secure: true,
      tls: {
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
      },
      auth: {
        user: this.config.email,
        pass: this.config.password,
      },
      logger: false,
      disableAutoIdle: true,
      connectionTimeout: this.config.timeoutMs,
      greetingTimeout: this.config.timeoutMs,
      socketTimeout: this.config.timeoutMs,
    });
  }

  private async withConnection<T>(operation: (client: ImapFlow) => Promise<T>): Promise<T> {
    const client = this.createConnection();
    try {
      await client.connect();
      return await operation(client);
    } catch (error) {
      throw sanitizeImapError(error, this.config.password);
    } finally {
      try {
        await client.logout();
      } catch {
        client.close();
      }
    }
  }

  async listFolders(): Promise<FolderSummary[]> {
    return this.withConnection(async (client) => {
      const mailboxes = await client.list({
        statusQuery: { messages: true, unseen: true },
      });

      return mailboxes
        .map((mailbox) => ({
          path: mailbox.path,
          name: mailbox.name,
          specialUse: mailbox.specialUse ?? null,
          messages: typeof mailbox.status?.messages === "number" ? mailbox.status.messages : null,
          unseen: typeof mailbox.status?.unseen === "number" ? mailbox.status.unseen : null,
        }))
        .toSorted((a, b) => a.path.localeCompare(b.path));
    });
  }

  async listMessages(input: ListMessagesInput): Promise<MessageSummary[]> {
    return this.withConnection(async (client) => {
      const lock = await client.getMailboxLock(input.folder, { readOnly: true });
      try {
        const mailbox = client.mailbox;
        if (!mailbox || mailbox.exists === 0) {
          return [];
        }

        const results: MessageSummary[] = [];

        if (input.unseenOnly) {
          const matchedUids = await client.search({ seen: false }, { uid: true });
          if (!matchedUids || matchedUids.length === 0) {
            return [];
          }
          const latestUids = matchedUids.slice(-input.limit);
          for await (const message of client.fetch(
            latestUids,
            { uid: true, envelope: true, flags: true, internalDate: true, size: true },
            { uid: true },
          )) {
            results.push(mapMessageSummary(message));
          }
        } else {
          const startSeq = Math.max(1, mailbox.exists - input.limit + 1);
          const range = `${startSeq}:${mailbox.exists}`;
          for await (const message of client.fetch(range, {
            uid: true,
            envelope: true,
            flags: true,
            internalDate: true,
            size: true,
          })) {
            results.push(mapMessageSummary(message));
          }
        }

        return results.toSorted((a, b) => b.uid - a.uid);
      } finally {
        lock.release();
      }
    });
  }

  async getMessage(input: GetMessageInput): Promise<MessageDetail | null> {
    return this.withConnection(async (client) => {
      const lock = await client.getMailboxLock(input.folder, { readOnly: true });
      try {
        const fetched = await client.fetchOne(
          String(input.uid),
          { uid: true, flags: true, internalDate: true, source: true },
          { uid: true },
        );

        if (!fetched || !fetched.source) {
          return null;
        }

        const parsed = await simpleParser(fetched.source, {
          skipImageLinks: true,
        });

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
          uid: fetched.uid,
          folder: input.folder,
          messageId: parsed.messageId ?? null,
          subject: parsed.subject?.trim() || "(no subject)",
          from: mapParsedAddresses(parsed.from),
          to: mapParsedAddresses(parsed.to),
          cc: mapParsedAddresses(parsed.cc),
          date: toIsoDate(parsed.date ?? fetched.internalDate),
          flags: fetched.flags ? [...fetched.flags].toSorted() : [],
          text: textResult.content,
          textTruncated: textResult.truncated,
          html: htmlResult.content,
          htmlTruncated: htmlResult.truncated,
          attachments,
        };
      } finally {
        lock.release();
      }
    });
  }
}

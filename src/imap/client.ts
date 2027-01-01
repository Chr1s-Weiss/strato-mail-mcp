import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { StratoConfig } from "../config.js";
import { getAttachmentWithClient } from "./attachment.js";
import { getMessagesWithClient } from "./batch.js";
import { sanitizeImapError } from "./errors.js";
import { mapMessageSummary, mapParsedMessageDetail } from "./mappers.js";
import { searchMessagesWithClient } from "./search.js";
import { getThreadWithClient } from "./thread.js";
import type {
  AttachmentContent,
  FolderSummary,
  GetAttachmentInput,
  GetMessageInput,
  GetMessagesInput,
  GetMessagesResult,
  GetThreadInput,
  GetThreadResult,
  ListMessagesInput,
  MailClient,
  MessageDetail,
  MessageSummary,
  SearchMessagesInput,
  SearchMessagesResult,
} from "./types.js";

export { MailClientError } from "./errors.js";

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

        return mapParsedMessageDetail({
          uid: fetched.uid,
          folder: input.folder,
          flags: fetched.flags,
          internalDate: fetched.internalDate,
          parsed,
          maxBodyChars: input.maxBodyChars,
          includeHtml: input.includeHtml,
        });
      } finally {
        lock.release();
      }
    });
  }

  async searchMessages(input: SearchMessagesInput): Promise<SearchMessagesResult> {
    return this.withConnection((client) => searchMessagesWithClient(client, input));
  }

  async getMessages(input: GetMessagesInput): Promise<GetMessagesResult> {
    return this.withConnection((client) => getMessagesWithClient(client, input));
  }

  async getThread(input: GetThreadInput): Promise<GetThreadResult | null> {
    return this.withConnection((client) => getThreadWithClient(client, input));
  }

  async getAttachment(input: GetAttachmentInput): Promise<AttachmentContent | null> {
    return this.withConnection((client) => getAttachmentWithClient(client, input));
  }
}

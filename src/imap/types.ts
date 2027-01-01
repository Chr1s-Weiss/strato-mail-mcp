export interface FolderSummary {
  readonly path: string;
  readonly name: string;
  readonly specialUse: string | null;
  readonly messages: number | null;
  readonly unseen: number | null;
}

export interface EmailParticipant {
  readonly name: string | null;
  readonly address: string | null;
}

export interface MessageSummary {
  readonly uid: number;
  readonly subject: string;
  readonly from: readonly EmailParticipant[];
  readonly to: readonly EmailParticipant[];
  readonly date: string | null;
  readonly flags: readonly string[];
  readonly size: number | null;
}

export interface AttachmentMetadata {
  readonly filename: string | null;
  readonly contentType: string;
  readonly size: number;
  readonly contentDisposition: string | null;
}

export interface MessageDetail {
  readonly uid: number;
  readonly folder: string;
  readonly messageId: string | null;
  readonly subject: string;
  readonly from: readonly EmailParticipant[];
  readonly to: readonly EmailParticipant[];
  readonly cc: readonly EmailParticipant[];
  readonly date: string | null;
  readonly flags: readonly string[];
  readonly text: string | null;
  readonly textTruncated: boolean;
  readonly html: string | null;
  readonly htmlTruncated: boolean;
  readonly attachments: readonly AttachmentMetadata[];
}

export interface ListMessagesInput {
  readonly folder: string;
  readonly limit: number;
  readonly unseenOnly: boolean;
}

export interface GetMessageInput {
  readonly folder: string;
  readonly uid: number;
  readonly maxBodyChars: number;
  readonly includeHtml: boolean;
}

export interface MailClient {
  listFolders(): Promise<FolderSummary[]>;
  listMessages(input: ListMessagesInput): Promise<MessageSummary[]>;
  getMessage(input: GetMessageInput): Promise<MessageDetail | null>;
}

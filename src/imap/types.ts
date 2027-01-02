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

export interface SearchMessagesInput {
  readonly folder: string;
  readonly startDate?: string | undefined;
  readonly endDate?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly subject?: string | undefined;
  readonly query?: string | undefined;
  readonly unseenOnly: boolean;
  readonly flaggedOnly: boolean;
  readonly limit: number;
  readonly offset: number;
}

export interface SearchMessagesResult {
  readonly folder: string;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly totalMatched: number;
  readonly returnedCount: number;
  readonly hasMore: boolean;
  readonly messages: readonly MessageSummary[];
}

export interface GetMessagesInput {
  readonly folder: string;
  readonly uids: readonly number[];
  readonly maxBodyChars: number;
  readonly includeHtml: boolean;
}

export interface GetMessagesResult {
  readonly folder: string;
  readonly requestedCount: number;
  readonly returnedCount: number;
  readonly missingUids: readonly number[];
  readonly messages: readonly MessageDetail[];
}

export interface GetThreadInput {
  readonly folder: string;
  readonly uid: number;
  readonly maxMessages: number;
  readonly maxBodyChars: number;
  readonly includeHtml: boolean;
}

export interface GetThreadResult {
  readonly folder: string;
  readonly anchorUid: number;
  readonly subject: string;
  readonly totalFound: number;
  readonly returnedCount: number;
  readonly truncated: boolean;
  readonly messages: readonly MessageDetail[];
}

export interface GetAttachmentInput {
  readonly folder: string;
  readonly uid: number;
  readonly index?: number | undefined;
  readonly filename?: string | undefined;
  readonly maxBytes: number;
}

export interface AttachmentContent {
  readonly uid: number;
  readonly folder: string;
  readonly index: number;
  readonly filename: string | null;
  readonly contentType: string;
  readonly size: number;
  readonly contentDisposition: string | null;
  readonly encoding: "utf-8" | "base64";
  readonly content: string;
}

export interface MailClient {
  listFolders(): Promise<FolderSummary[]>;
  listMessages(input: ListMessagesInput): Promise<MessageSummary[]>;
  getMessage(input: GetMessageInput): Promise<MessageDetail | null>;
  searchMessages(input: SearchMessagesInput): Promise<SearchMessagesResult>;
  getMessages(input: GetMessagesInput): Promise<GetMessagesResult>;
  getThread(input: GetThreadInput): Promise<GetThreadResult | null>;
  getAttachment(input: GetAttachmentInput): Promise<AttachmentContent | null>;
}

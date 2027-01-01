import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_ATTACHMENT_BYTES,
  MAX_ALLOWED_ATTACHMENT_BYTES,
} from "../../src/imap/attachment.js";
import { MailClientError } from "../../src/imap/errors.js";
import type { AttachmentContent } from "../../src/imap/types.js";
import { registerGetAttachmentTool } from "../../src/tools/get-attachment.js";
import {
  createFakeMailClient,
  createTestMcpClient,
  getTextContent,
} from "../helpers/mcp-test-harness.js";

describe("get_attachment tool", () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (close) {
      await close();
      close = null;
    }
  });

  it("fetches an attachment by index with default folder and maxBytes", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerGetAttachmentTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { uid: 101, index: 0 },
    });

    expect(result.isError).toBeFalsy();
    expect(fake.getAttachment).toHaveBeenCalledWith({
      folder: "INBOX",
      uid: 101,
      index: 0,
      filename: undefined,
      maxBytes: DEFAULT_MAX_ATTACHMENT_BYTES,
    });

    const attachment = JSON.parse(getTextContent(result)) as AttachmentContent;
    expect(attachment.filename).toBe("notes.txt");
    expect(attachment.encoding).toBe("utf-8");
  });

  it("fetches an attachment by filename", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerGetAttachmentTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { folder: "Archive", uid: 101, filename: "notes.txt", maxBytes: 4096 },
    });

    expect(result.isError).toBeFalsy();
    expect(fake.getAttachment).toHaveBeenCalledWith({
      folder: "Archive",
      uid: 101,
      index: undefined,
      filename: "notes.txt",
      maxBytes: 4096,
    });
  });

  it("returns an error when neither index nor filename is provided", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerGetAttachmentTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { uid: 101 },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain("index");
    expect(getTextContent(result)).toContain("filename");
    expect(fake.getAttachment).not.toHaveBeenCalled();
  });

  it("returns an error mentioning UID and selector when attachment is not found", async () => {
    const fake = createFakeMailClient();
    fake.getAttachment.mockResolvedValueOnce(null);
    const harness = await createTestMcpClient(fake.client, registerGetAttachmentTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { uid: 555, filename: "missing.pdf" },
    });

    expect(result.isError).toBe(true);
    const text = getTextContent(result);
    expect(text).toContain("555");
    expect(text).toContain("missing.pdf");
  });

  it("rejects control characters in filename", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerGetAttachmentTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { uid: 101, filename: "bad\nfile.txt" },
    });

    expect(result.isError).toBe(true);
    expect(fake.getAttachment).not.toHaveBeenCalled();
  });

  it("enforces maxBytes lower and upper bounds", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerGetAttachmentTool);
    close = harness.close;

    const tooSmall = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { uid: 101, index: 0, maxBytes: 512 },
    });
    expect(tooSmall.isError).toBe(true);

    const tooLarge = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { uid: 101, index: 0, maxBytes: MAX_ALLOWED_ATTACHMENT_BYTES + 1 },
    });
    expect(tooLarge.isError).toBe(true);
    expect(fake.getAttachment).not.toHaveBeenCalled();
  });

  it("returns MailClientError message cleanly as tool error", async () => {
    const fake = createFakeMailClient();
    fake.getAttachment.mockRejectedValueOnce(
      new MailClientError(
        "Attachment size (3000000 bytes) exceeds maximum allowed limit (2097152 bytes).",
      ),
    );
    const harness = await createTestMcpClient(fake.client, registerGetAttachmentTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_attachment",
      arguments: { uid: 101, index: 0 },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain("3000000");
  });
});

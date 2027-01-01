import { afterEach, describe, expect, it } from "vitest";
import type { MessageDetail } from "../../src/imap/types.js";
import {
  createFakeMailClient,
  createTestMcpClient,
  getTextContent,
} from "../helpers/mcp-test-harness.js";

describe("get_message tool", () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (close) {
      await close();
      close = null;
    }
  });

  it("fetches message details by UID with default options", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_message",
      arguments: { uid: 101 },
    });

    expect(result.isError).toBeFalsy();
    expect(fake.getMessage).toHaveBeenCalledWith({
      folder: "INBOX",
      uid: 101,
      maxBodyChars: 20_000,
      includeHtml: false,
    });

    const detail = JSON.parse(getTextContent(result)) as MessageDetail;
    expect(detail.subject).toBe("Welcome to Strato");
  });

  it("returns an error when the requested UID does not exist", async () => {
    const fake = createFakeMailClient();
    fake.getMessage.mockResolvedValueOnce(null);
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_message",
      arguments: { uid: 999 },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain("999");
  });

  it("rejects non-positive UIDs", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_message",
      arguments: { uid: 0 },
    });

    expect(result.isError).toBe(true);
    expect(fake.getMessage).not.toHaveBeenCalled();
  });
});

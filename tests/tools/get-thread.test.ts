import { afterEach, describe, expect, it } from "vitest";
import type { GetThreadResult } from "../../src/imap/types.js";
import { registerGetThreadTool } from "../../src/tools/get-thread.js";
import {
  createFakeMailClient,
  createTestMcpClient,
  getTextContent,
} from "../helpers/mcp-test-harness.js";

describe("get_thread tool", () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (close) {
      await close();
      close = null;
    }
  });

  it("fetches a conversation thread with default options", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerGetThreadTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_thread",
      arguments: { uid: 101 },
    });

    expect(result.isError).toBeFalsy();
    expect(fake.getThread).toHaveBeenCalledWith({
      folder: "INBOX",
      uid: 101,
      maxMessages: 15,
      maxBodyChars: 4_000,
      includeHtml: false,
    });

    const thread = JSON.parse(getTextContent(result)) as GetThreadResult;
    expect(thread.anchorUid).toBe(101);
    expect(thread.messages).toHaveLength(1);
  });

  it("returns an error when the anchor UID does not exist", async () => {
    const fake = createFakeMailClient();
    fake.getThread.mockResolvedValueOnce(null);
    const harness = await createTestMcpClient(fake.client, registerGetThreadTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "get_thread",
      arguments: { folder: "Sent", uid: 999 },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain("999");
    expect(getTextContent(result)).toContain("Sent");
  });

  it("validates input schema bounds", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerGetThreadTool);
    close = harness.close;

    const invalidMax = await harness.mcpClient.callTool({
      name: "get_thread",
      arguments: { uid: 101, maxMessages: 31 },
    });
    expect(invalidMax.isError).toBe(true);

    const invalidUid = await harness.mcpClient.callTool({
      name: "get_thread",
      arguments: { uid: 0 },
    });
    expect(invalidUid.isError).toBe(true);

    expect(fake.getThread).not.toHaveBeenCalled();
  });
});

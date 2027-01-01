import { afterEach, describe, expect, it } from "vitest";
import type { FolderSummary } from "../../src/imap/types.js";
import {
  createFakeMailClient,
  createTestMcpClient,
  getTextContent,
} from "../helpers/mcp-test-harness.js";

describe("list_folders tool", () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (close) {
      await close();
      close = null;
    }
  });

  it("returns available folders", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({ name: "list_folders", arguments: {} });
    expect(result.isError).toBeFalsy();

    const payload = JSON.parse(getTextContent(result)) as { folders: FolderSummary[] };
    expect(payload.folders).toHaveLength(1);
    expect(payload.folders[0]?.path).toBe("INBOX");
  });

  it("returns an MCP error when mailClient.listFolders fails", async () => {
    const fake = createFakeMailClient();
    fake.listFolders.mockRejectedValueOnce(new Error("Connection timed out"));
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({ name: "list_folders", arguments: {} });
    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain("Connection timed out");
  });
});

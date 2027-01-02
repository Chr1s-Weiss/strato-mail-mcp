import { afterEach, describe, expect, it } from "vitest";
import { createFakeMailClient, createTestMcpClient } from "./helpers/mcp-test-harness.js";

describe("strato-mail-mcp server", () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (close) {
      await close();
      close = null;
    }
  });

  it("registers the three read-only v0.1 tools with read-only annotations", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const { tools } = await harness.mcpClient.listTools();
    const names = tools.map((tool) => tool.name).toSorted();

    expect(names).toEqual([
      "get_attachment",
      "get_message",
      "get_messages",
      "get_thread",
      "list_folders",
      "list_messages",
      "search_messages",
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.destructiveHint).toBe(false);
    }
  });
});

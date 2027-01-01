#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { StratoImapClient } from "./imap/client.js";
import { createStratoMailServer } from "./server.js";

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const mailClient = new StratoImapClient(config);
  const server = createStratoMailServer(mailClient);
  const transport = new StdioServerTransport();

  const shutdown = async (): Promise<void> => {
    await server.close();
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void shutdown();
  });
  process.once("SIGTERM", () => {
    void shutdown();
  });

  await server.connect(transport);
  process.stderr.write("strato-mail-mcp running on stdio\n");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Failed to start strato-mail-mcp";
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
});

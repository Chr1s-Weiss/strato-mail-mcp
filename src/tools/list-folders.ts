import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { MailClient } from "../imap/types.js";
import { errorResult, jsonResult, READ_ONLY_ANNOTATIONS } from "./common.js";

export function registerListFoldersTool(server: McpServer, mailClient: MailClient): void {
  server.registerTool(
    "list_folders",
    {
      title: "List Mail Folders",
      description: "List available Strato IMAP folders along with total and unread message counts.",
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      try {
        const folders = await mailClient.listFolders();
        return jsonResult({ folders });
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}

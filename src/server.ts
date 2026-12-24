import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ProjectManager } from "./core/projectManager.js";
import { registerReferenceResources } from "./resources/referenceResources.js";
import { registerDatabaseTools } from "./tools/databaseTools.js";
import { registerEventTools } from "./tools/eventTools.js";
import { registerMapTools } from "./tools/mapTools.js";
import { registerPluginTools } from "./tools/pluginTools.js";
import { registerProjectTools } from "./tools/projectTools.js";
import { registerSystemTools } from "./tools/systemTools.js";

export interface RmmzServerOptions {
  projectPath?: string;
}

export function createRmmzMcpServer(options: RmmzServerOptions = {}): {
  server: McpServer;
  projectManager: ProjectManager;
} {
  const initialProject = options.projectPath ?? process.env.RMMZ_PROJECT_PATH;
  const projectManager = new ProjectManager(initialProject);

  const server = new McpServer({
    name: "rmmz-mcp",
    version: "1.0.0",
  });

  registerProjectTools(server, projectManager);
  registerDatabaseTools(server, projectManager);
  registerSystemTools(server, projectManager);
  registerMapTools(server, projectManager);
  registerEventTools(server, projectManager);
  registerPluginTools(server, projectManager);
  registerReferenceResources(server, projectManager);

  return { server, projectManager };
}

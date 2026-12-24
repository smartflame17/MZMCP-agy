import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ProjectManager } from "../core/projectManager.js";
import { runTool } from "../core/toolUtils.js";
import { configurePlugin, inspectPlugin, listPlugins } from "../engines/pluginEngine.js";

export function registerPluginTools(server: McpServer, pm: ProjectManager): void {
  server.tool(
    "plugin_list",
    "List all plugins registered in js/plugins.js (order, enabled status, description) plus unregistered .js files in js/plugins/.",
    {
      projectPath: z.string().optional(),
    },
    async ({ projectPath }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return listPlugins(root);
      })
  );

  server.tool(
    "plugin_inspect",
    "Parse a plugin's /*: ... */ metadata block (parameters, structs, commands, args, help text) and return its current js/plugins.js registration.",
    {
      projectPath: z.string().optional(),
      pluginName: z.string().describe("Plugin name (with or without .js extension)"),
      locale: z.string().optional().describe("Preferred annotation locale (e.g. 'ko', 'ja', or '' for default)"),
    },
    async ({ projectPath, pluginName, locale }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return inspectPlugin(root, pluginName, locale);
      })
  );

  server.tool(
    "plugin_configure",
    "Register/update, enable, disable, remove, or reorder plugins in js/plugins.js (auto-serializing nested parameter objects/arrays to MZ format).",
    {
      projectPath: z.string().optional(),
      action: z.enum(["upsert", "enable", "disable", "remove", "reorder"]),
      name: z.string().optional().describe("Plugin name (required except for 'reorder')"),
      status: z.boolean().optional().describe("Enabled/disabled status for 'upsert'"),
      description: z.string().optional().describe("Plugin description override for 'upsert'"),
      parameters: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Plugin parameter values (merged with existing unless replaceParameters=true)"),
      replaceParameters: z.boolean().default(false),
      order: z.array(z.string()).optional().describe("Ordered list of plugin names for action='reorder'"),
    },
    async ({ projectPath, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return configurePlugin(root, opts);
      })
  );
}

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ProjectManager } from "../core/projectManager.js";
import { runTool } from "../core/toolUtils.js";
import {
  getSystemSection,
  manageNamedSlots,
  manageSystemTypes,
  updateSystem,
} from "../engines/systemEngine.js";
import { SYSTEM_SECTIONS, TYPE_ARRAY_KEYS } from "../schemas/system.js";

export function registerSystemTools(server: McpServer, pm: ProjectManager): void {
  server.tool(
    "system_get",
    "Read scoped sections of data/System.json (general, party, start, vehicles, types, sounds, terms, options, advanced, title, testBattle, editor, or all).",
    {
      projectPath: z.string().optional(),
      section: z.enum(SYSTEM_SECTIONS).default("general"),
    },
    async ({ projectPath, section }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return getSystemSection(root, section);
      })
  );

  server.tool(
    "system_update",
    "Deep-patch fields in data/System.json (and optionally sync gameTitle/screenWidth/screenHeight into package.json).",
    {
      projectPath: z.string().optional(),
      patch: z.record(z.string(), z.unknown()).describe("Partial System.json fields to deep-merge"),
      syncPackageJson: z
        .boolean()
        .default(false)
        .describe("If true, also sync gameTitle/screenWidth/screenHeight to package.json window settings"),
    },
    async ({ projectPath, patch, syncPackageJson }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return updateSystem(root, patch, syncPackageJson);
      })
  );

  server.tool(
    "switches_manage",
    "List, batch-rename, or resize global Switches in System.json.",
    {
      projectPath: z.string().optional(),
      action: z.enum(["list", "set", "resize"]),
      includeEmpty: z.boolean().default(false),
      startId: z.number().int().min(1).optional(),
      endId: z.number().int().min(1).optional(),
      entries: z.record(z.string(), z.string()).optional().describe("Map of switchId -> name when action='set'"),
      newMax: z.number().int().min(1).max(5000).optional().describe("New max count when action='resize'"),
    },
    async ({ projectPath, action, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return manageNamedSlots(root, "switches", action, opts);
      })
  );

  server.tool(
    "variables_manage",
    "List, batch-rename, or resize global Variables in System.json.",
    {
      projectPath: z.string().optional(),
      action: z.enum(["list", "set", "resize"]),
      includeEmpty: z.boolean().default(false),
      startId: z.number().int().min(1).optional(),
      endId: z.number().int().min(1).optional(),
      entries: z.record(z.string(), z.string()).optional().describe("Map of variableId -> name when action='set'"),
      newMax: z.number().int().min(1).max(5000).optional().describe("New max count when action='resize'"),
    },
    async ({ projectPath, action, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return manageNamedSlots(root, "variables", action, opts);
      })
  );

  server.tool(
    "types_manage",
    "List, update, append, or resize System.json type lists (elements, skillTypes, weaponTypes, armorTypes, equipTypes).",
    {
      projectPath: z.string().optional(),
      typeKey: z.enum(TYPE_ARRAY_KEYS),
      action: z.enum(["list", "set", "add", "resize"]),
      entries: z.record(z.string(), z.string()).optional().describe("Map of 1-based id -> label when action='set'"),
      name: z.string().optional().describe("New type label when action='add'"),
      newMax: z.number().int().min(1).max(999).optional().describe("New max count when action='resize'"),
    },
    async ({ projectPath, typeKey, action, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return manageSystemTypes(root, typeKey, action, opts);
      })
  );
}

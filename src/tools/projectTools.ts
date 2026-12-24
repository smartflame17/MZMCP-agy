import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ASSET_CATEGORIES, AssetCategory } from "../core/constants.js";
import { createSnapshot, listSnapshots, restoreSnapshot } from "../core/jsonStore.js";
import { ProjectManager } from "../core/projectManager.js";
import { runTool } from "../core/toolUtils.js";
import { searchProject, validateProject } from "../engines/validatorEngine.js";

const assetCategoryKeys = Object.keys(ASSET_CATEGORIES) as [AssetCategory, ...AssetCategory[]];

export function registerProjectTools(server: McpServer, pm: ProjectManager): void {
  server.tool(
    "project_open",
    "Open and validate an RPG Maker MZ project directory (containing game.rmmzproject) and set it as the active project.",
    {
      projectPath: z.string().describe("Path to the RPG Maker MZ project root directory"),
    },
    async ({ projectPath }) => runTool(() => pm.openProject(projectPath))
  );

  server.tool(
    "project_info",
    "Get summary information about the active RPG Maker MZ project (engine version, title, locale, dimensions, start position, database & map counts).",
    {
      projectPath: z.string().optional().describe("Optional override project directory path"),
    },
    async ({ projectPath }) => runTool(() => pm.getProjectInfo(projectPath))
  );

  server.tool(
    "project_list_assets",
    "List available asset filenames (without extensions) in the MZ project by category (e.g. img/faces, img/characters, audio/bgm, effects) so you only reference valid files.",
    {
      projectPath: z.string().optional().describe("Optional override project directory path"),
      category: z
        .enum(assetCategoryKeys)
        .optional()
        .describe("Asset subfolder category; omit to list all categories"),
      query: z.string().optional().describe("Case-insensitive substring filter on asset names"),
    },
    async ({ projectPath, category, query }) =>
      runTool(() => pm.listAssets(projectPath, category, query))
  );

  server.tool(
    "project_validate",
    "Run a full integrity audit across all databases, maps, events, references, and asset files in the RPG Maker MZ project.",
    {
      projectPath: z.string().optional().describe("Optional override project directory path"),
      checkAssets: z
        .boolean()
        .default(true)
        .describe("Whether to verify referenced image/audio/effect files exist on disk"),
    },
    async ({ projectPath, checkAssets }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return validateProject(root, { checkAssets });
      })
  );

  server.tool(
    "project_search",
    "Search across all databases, maps, events, common events, and troops by text/notetag, switchId, variableId, itemId, skillId, mapId, or commandCode (like MZ's Event Searcher).",
    {
      projectPath: z.string().optional().describe("Optional override project directory path"),
      query: z.string().optional().describe("Case-insensitive text/notetag substring to search"),
      switchId: z.number().int().min(1).optional().describe("Find references to this Switch ID"),
      variableId: z.number().int().min(1).optional().describe("Find references to this Variable ID"),
      commandCode: z.number().int().optional().describe("Find event commands with this numeric MZ code"),
      itemId: z.number().int().min(1).optional().describe("Find references to this Item ID"),
      skillId: z.number().int().min(1).optional().describe("Find references to this Skill ID"),
      mapId: z.number().int().min(1).optional().describe("Find Transfer Player commands targeting this Map ID"),
      limit: z.number().int().min(1).max(500).default(100).describe("Maximum hits to return"),
    },
    async ({ projectPath, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return searchProject(root, opts);
      })
  );

  server.tool(
    "project_snapshot",
    "Create, list, or restore backup snapshots of data/*.json, js/plugins.js, and package.json (stored in .rmmz-mcp-backups/).",
    {
      projectPath: z.string().optional().describe("Optional override project directory path"),
      action: z.enum(["create", "list", "restore"]).describe("Snapshot operation"),
      label: z.string().optional().describe("Optional label when action='create'"),
      snapshotId: z.string().optional().describe("Snapshot ID required when action='restore'"),
    },
    async ({ projectPath, action, label, snapshotId }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        if (action === "create") return createSnapshot(root, label);
        if (action === "list") return { snapshots: await listSnapshots(root) };
        if (!snapshotId) throw new Error("snapshotId is required when action='restore'");
        return restoreSnapshot(root, snapshotId);
      })
  );
}

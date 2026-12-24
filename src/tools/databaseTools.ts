import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DATABASE_TYPES, PARAM_NAMES } from "../core/constants.js";
import { ProjectManager } from "../core/projectManager.js";
import { runTool } from "../core/toolUtils.js";
import {
  createDatabaseRecord,
  deleteDatabaseRecord,
  editTilesetFlags,
  editTraitsOrEffects,
  getDatabaseRecords,
  listDatabaseRecords,
  resizeDatabase,
  setClassParamCurves,
  updateDatabaseRecord,
} from "../engines/databaseEngine.js";

const dbEnum = z.enum(DATABASE_TYPES);

export function registerDatabaseTools(server: McpServer, pm: ProjectManager): void {
  server.tool(
    "db_list",
    "List entries in any of the 12 RPG Maker MZ databases (compact summaries with search & pagination).",
    {
      projectPath: z.string().optional(),
      database: dbEnum.describe("Database name (actors, classes, skills, items, weapons, armors, enemies, troops, states, animations, tilesets, common_events)"),
      search: z.string().optional().describe("Filter by name, description, or note"),
      includeEmpty: z.boolean().default(false).describe("Include unnamed/empty slots"),
      offset: z.number().int().min(0).default(0),
      limit: z.number().int().min(1).max(200).default(50),
    },
    async ({ projectPath, database, search, includeEmpty, offset, limit }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return listDatabaseRecords(root, database, { search, includeEmpty, offset, limit });
      })
  );

  server.tool(
    "db_get",
    "Get full JSON record(s) from an RPG Maker MZ database by ID or ID list, with optional trait/effect code annotations.",
    {
      projectPath: z.string().optional(),
      database: dbEnum,
      ids: z.array(z.number().int().min(1)).min(1).max(50).describe("One or more 1-based record IDs"),
      annotate: z.boolean().default(true).describe("Include human-readable decoded trait/effect labels"),
      omitLargeArrays: z
        .boolean()
        .default(true)
        .describe("Summarize huge arrays like Tileset flags[8192] or Class params[8][100] to save tokens"),
    },
    async ({ projectPath, database, ids, annotate, omitLargeArrays }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return getDatabaseRecords(root, database, ids, { annotate, omitLargeArrays });
      })
  );

  server.tool(
    "db_create",
    "Create a new record in an RPG Maker MZ database. Automatically fills all omitted fields with valid MZ 1.10 defaults.",
    {
      projectPath: z.string().optional(),
      database: dbEnum,
      data: z.record(z.string(), z.unknown()).describe("Partial record fields to merge over MZ defaults"),
      id: z.number().int().min(1).optional().describe("Optional explicit 1-based slot ID"),
      reuseEmptySlot: z
        .boolean()
        .default(false)
        .describe("If true and id is omitted, reuse the first unnamed empty slot instead of appending"),
    },
    async ({ projectPath, database, data, id, reuseEmptySlot }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return createDatabaseRecord(root, database, data, { id, reuseEmptySlot });
      })
  );

  server.tool(
    "db_update",
    "Deep-merge update fields on an existing RPG Maker MZ database record by ID, validated against MZ 1.10 schema.",
    {
      projectPath: z.string().optional(),
      database: dbEnum,
      id: z.number().int().min(1),
      patch: z.record(z.string(), z.unknown()).describe("Partial fields to deep-merge into the record"),
    },
    async ({ projectPath, database, id, patch }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return updateDatabaseRecord(root, database, id, patch);
      })
  );

  server.tool(
    "db_delete",
    "Reset a database slot to an empty MZ default record (optionally trimming trailing empty slots).",
    {
      projectPath: z.string().optional(),
      database: dbEnum,
      id: z.number().int().min(1),
      trimTrailing: z.boolean().default(false).describe("Trim empty unnamed entries at the end of the array"),
    },
    async ({ projectPath, database, id, trimTrailing }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return deleteDatabaseRecord(root, database, id, { trimTrailing });
      })
  );

  server.tool(
    "db_resize",
    "Change the maximum number of slots in a database (equivalent to MZ's 'Change Maximum').",
    {
      projectPath: z.string().optional(),
      database: dbEnum,
      newMax: z.number().int().min(1).max(9999),
    },
    async ({ projectPath, database, newMax }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return resizeDatabase(root, database, newMax);
      })
  );

  server.tool(
    "class_set_param_curves",
    "Generate or edit Class stat growth curves (params[0..7][1..99]) from lv1 to lv99 without manually supplying 800 numbers.",
    {
      projectPath: z.string().optional(),
      classId: z.number().int().min(1),
      curves: z
        .array(
          z.object({
            param: z.union([z.number().int().min(0).max(7), z.enum(PARAM_NAMES)]),
            lv1: z.number().int().min(0),
            lv99: z.number().int().min(0),
            curveType: z.enum(["linear", "mz_curve", "quadratic", "exponential"]).default("mz_curve"),
            curveFactor: z
              .number()
              .min(-1)
              .max(1)
              .default(0)
              .describe("-1 = fast early growth, 0 = linear, +1 = late bloomer"),
            overrides: z
              .record(z.string(), z.number())
              .optional()
              .describe("Optional explicit { level: value } overrides"),
          })
        )
        .min(1),
    },
    async ({ projectPath, classId, curves }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        const normalized = curves.map((c) => ({
          ...c,
          overrides: c.overrides
            ? Object.fromEntries(Object.entries(c.overrides).map(([k, v]) => [Number(k), v]))
            : undefined,
        }));
        return setClassParamCurves(root, classId, normalized);
      })
  );

  server.tool(
    "db_edit_traits_effects",
    "Add, replace, or remove Traits (actors/classes/weapons/armors/enemies/states) or Effects (skills/items) using named codes like 'element_rate', 'xparam', 'add_state', 'recover_hp'.",
    {
      projectPath: z.string().optional(),
      database: dbEnum,
      id: z.number().int().min(1),
      targetField: z.enum(["traits", "effects"]),
      mode: z.enum(["add", "replace", "remove"]),
      entries: z
        .array(
          z.object({
            code: z.union([z.number().int(), z.string()]).describe("Numeric code or named trait/effect code"),
            dataId: z.number().int().default(0),
            value: z.number().optional().describe("Used for traits"),
            value1: z.number().optional().describe("Used for effects"),
            value2: z.number().optional().describe("Used for effects"),
          })
        )
        .min(1),
    },
    async ({ projectPath, database, id, targetField, mode, entries }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return editTraitsOrEffects(root, database, id, targetField, mode, entries);
      })
  );

  server.tool(
    "tileset_edit_flags",
    "Inspect or update Tilesets.json bitmask flags (directional passability, star/above, ladder, bush, counter, damage floor, vehicle passage, terrain tag 0-7) for specific tile IDs.",
    {
      projectPath: z.string().optional(),
      tilesetId: z.number().int().min(1),
      action: z.enum(["get", "set"]),
      tiles: z
        .array(
          z.object({
            tileId: z.number().int().min(0).max(8191),
            passable: z.boolean().optional().describe("Shortcut to set all 4 directions passable/blocked"),
            passDown: z.boolean().optional(),
            passLeft: z.boolean().optional(),
            passRight: z.boolean().optional(),
            passUp: z.boolean().optional(),
            star: z.boolean().optional(),
            ladder: z.boolean().optional(),
            bush: z.boolean().optional(),
            counter: z.boolean().optional(),
            damageFloor: z.boolean().optional(),
            boatPassable: z.boolean().optional(),
            shipPassable: z.boolean().optional(),
            airshipLandable: z.boolean().optional(),
            terrainTag: z.number().int().min(0).max(7).optional(),
          })
        )
        .min(1),
    },
    async ({ projectPath, tilesetId, action, tiles }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return editTilesetFlags(root, tilesetId, action, tiles);
      })
  );
}

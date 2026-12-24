import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ProjectManager } from "../core/projectManager.js";
import { runTool } from "../core/toolUtils.js";
import {
  CommandTarget,
  createMapEvent,
  deleteMapEvent,
  editCommandList,
  getMapEvent,
  listMapEvents,
  updateMapEvent,
} from "../engines/eventEngine.js";
import { EventCommandSchema } from "../schemas/database.js";
import { EventDslNodeSchema } from "../schemas/eventDsl.js";

const CommandTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("map_event"),
    mapId: z.number().int().min(1),
    eventId: z.number().int().min(1),
    pageIndex: z.number().int().min(0).default(0),
  }),
  z.object({
    kind: z.literal("common_event"),
    commonEventId: z.number().int().min(1),
  }),
  z.object({
    kind: z.literal("troop_page"),
    troopId: z.number().int().min(1),
    pageIndex: z.number().int().min(0).default(0),
  }),
]);

export function registerEventTools(server: McpServer, pm: ProjectManager): void {
  server.tool(
    "event_list",
    "List all map events on a given map (id, name, x, y, page count, triggers, graphics).",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
    },
    async ({ projectPath, mapId }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return listMapEvents(root, mapId);
      })
  );

  server.tool(
    "event_get",
    "Read a map event's pages, conditions, graphics, and commands (decompiled into clean Structured Event DSL by default, or raw MZ JSON).",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      eventId: z.number().int().min(1),
      pageIndex: z.number().int().min(0).optional(),
      format: z.enum(["dsl", "raw"]).default("dsl"),
    },
    async ({ projectPath, mapId, eventId, pageIndex, format }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return getMapEvent(root, mapId, eventId, { pageIndex, format });
      })
  );

  server.tool(
    "event_create",
    "Create a new map event at (x, y) with one or more pages. Each page supports partial MZ page fields plus a 'commands' array in Structured Event DSL (or raw 'list').",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      x: z.number().int().min(0),
      y: z.number().int().min(0),
      name: z.string().optional(),
      note: z.string().optional(),
      id: z.number().int().min(1).optional(),
      pages: z
        .array(z.record(z.string(), z.unknown()))
        .optional()
        .describe("Array of event page objects (use 'commands' for Event DSL or 'list' for raw commands)"),
    },
    async ({ projectPath, mapId, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return createMapEvent(root, mapId, opts);
      })
  );

  server.tool(
    "event_update",
    "Update a map event's metadata (name, note, x, y) and/or update, add, replace, or delete event pages.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      eventId: z.number().int().min(1),
      name: z.string().optional(),
      note: z.string().optional(),
      x: z.number().int().min(0).optional(),
      y: z.number().int().min(0).optional(),
      replacePages: z.array(z.record(z.string(), z.unknown())).optional(),
      updatePage: z
        .object({
          pageIndex: z.number().int().min(0),
          patch: z.record(z.string(), z.unknown()),
        })
        .optional(),
      addPage: z.record(z.string(), z.unknown()).optional(),
      deletePageIndex: z.number().int().min(0).optional(),
    },
    async ({ projectPath, mapId, eventId, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return updateMapEvent(root, mapId, eventId, opts);
      })
  );

  server.tool(
    "event_delete",
    "Delete a map event by ID from a map.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      eventId: z.number().int().min(1),
    },
    async ({ projectPath, mapId, eventId }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return deleteMapEvent(root, mapId, eventId);
      })
  );

  server.tool(
    "event_edit_commands",
    "Edit the event command list of a Map Event page, Common Event, or Troop Battle Event page using Structured Event DSL (compiled with exact indents/terminators) or raw MZ commands.",
    {
      projectPath: z.string().optional(),
      target: CommandTargetSchema,
      mode: z.enum(["replace", "append", "insert_at", "delete_range"]).default("replace"),
      commands: z
        .array(EventDslNodeSchema)
        .optional()
        .describe("Structured Event DSL nodes (see rmmz://reference/event-dsl)"),
      rawCommands: z
        .array(EventCommandSchema)
        .optional()
        .describe("Raw MZ EventCommand[] (use when passing raw codes directly)"),
      index: z.number().int().min(0).optional().describe("Raw command index for insert_at / delete_range"),
      deleteCount: z.number().int().min(1).optional().describe("Count for delete_range"),
    },
    async ({ projectPath, target, mode, commands, rawCommands, index, deleteCount }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return editCommandList(root, target as CommandTarget, {
          mode,
          commands,
          rawCommands,
          index,
          deleteCount,
        });
      })
  );
}

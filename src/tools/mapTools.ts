import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ProjectManager } from "../core/projectManager.js";
import { runTool } from "../core/toolUtils.js";
import {
  createMap,
  deleteMap,
  editRegionsShadowsEncounters,
  getMapInfoAndProps,
  inspectMapTiles,
  listMaps,
  paintMapTiles,
  TilePaintOp,
  updateMap,
} from "../engines/mapEngine.js";

const TilePaintOpSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set_tile"),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    layer: z.number().int().min(0).max(3).default(0),
    tileId: z.number().int().min(0).max(8191),
  }),
  z.object({
    op: z.literal("fill_rect"),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    layer: z.number().int().min(0).max(3).default(0),
    tileId: z.number().int().min(0).max(8191),
  }),
  z.object({
    op: z.literal("draw_border"),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    layer: z.number().int().min(0).max(3).default(0),
    tileId: z.number().int().min(0).max(8191),
  }),
  z.object({
    op: z.literal("draw_line"),
    x0: z.number().int().min(0),
    y0: z.number().int().min(0),
    x1: z.number().int().min(0),
    y1: z.number().int().min(0),
    layer: z.number().int().min(0).max(3).default(0),
    tileId: z.number().int().min(0).max(8191),
  }),
  z.object({
    op: z.literal("flood_fill"),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    layer: z.number().int().min(0).max(3).default(0),
    tileId: z.number().int().min(0).max(8191),
  }),
  z.object({
    op: z.literal("clear_rect"),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    layer: z.number().int().min(0).max(3).optional(),
  }),
  z.object({
    op: z.literal("copy_rect"),
    srcX: z.number().int().min(0),
    srcY: z.number().int().min(0),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    dstX: z.number().int().min(0),
    dstY: z.number().int().min(0),
    layers: z.array(z.number().int().min(0).max(3)).optional(),
  }),
]);

export function registerMapTools(server: McpServer, pm: ProjectManager): void {
  server.tool(
    "map_list",
    "List all maps in the project tree (MapInfos.json) with dimensions, tileset, parentId, order, and event counts.",
    {
      projectPath: z.string().optional(),
    },
    async ({ projectPath }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return listMaps(root);
      })
  );

  server.tool(
    "map_get",
    "Get full map metadata and properties (BGM/BGS, parallax, encounters, tilesetId, dimensions, note) without dumping raw tile arrays.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
    },
    async ({ projectPath, mapId }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return getMapInfoAndProps(root, mapId);
      })
  );

  server.tool(
    "map_create",
    "Create a new MapXXX.json with a valid 6-layer data array and register it in MapInfos.json.",
    {
      projectPath: z.string().optional(),
      name: z.string().describe("Editor tree name in MapInfos.json"),
      displayName: z.string().optional().describe("In-game displayed map name"),
      width: z.number().int().min(1).max(256).default(17),
      height: z.number().int().min(1).max(256).default(13),
      tilesetId: z.number().int().min(1).default(1),
      parentId: z.number().int().min(0).default(0),
      defaultTileId: z
        .number()
        .int()
        .min(0)
        .max(8191)
        .default(0)
        .describe("Optional ground tileId to fill layer 0 (e.g. 2816 for first A2 ground tile)"),
      properties: z.record(z.string(), z.unknown()).optional(),
    },
    async ({ projectPath, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return createMap(root, opts);
      })
  );

  server.tool(
    "map_update",
    "Update map properties, rename/reparent/reorder in MapInfos.json, or safely resize width/height while preserving tiles and shifting events.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      name: z.string().optional(),
      parentId: z.number().int().min(0).optional(),
      order: z.number().int().optional(),
      properties: z.record(z.string(), z.unknown()).optional(),
      resize: z
        .object({
          width: z.number().int().min(1).max(256),
          height: z.number().int().min(1).max(256),
          offsetX: z.number().int().default(0),
          offsetY: z.number().int().default(0),
          fillTileId: z.number().int().min(0).max(8191).default(0),
        })
        .optional(),
    },
    async ({ projectPath, mapId, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return updateMap(root, mapId, opts);
      })
  );

  server.tool(
    "map_delete",
    "Delete a map from MapInfos.json and remove its MapXXX.json file.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      childStrategy: z.enum(["reparent", "cascade"]).default("reparent"),
    },
    async ({ projectPath, mapId, childStrategy }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return deleteMap(root, mapId, childStrategy);
      })
  );

  server.tool(
    "map_inspect_tiles",
    "Inspect a rectangular area of a map as an ASCII tile preview (with legend & events), passability grid, region ID grid, or raw tile ID matrices.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      x: z.number().int().min(0).default(0),
      y: z.number().int().min(0).default(0),
      width: z.number().int().min(1).max(120).optional(),
      height: z.number().int().min(1).max(120).optional(),
      mode: z.enum(["ascii", "passability", "regions", "raw"]).default("ascii"),
      layer: z.number().int().min(0).max(5).optional(),
    },
    async ({ projectPath, mapId, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return inspectMapTiles(root, mapId, opts);
      })
  );

  server.tool(
    "map_paint_tiles",
    "Batch-paint tiles on layers 0-3 (set_tile, fill_rect, draw_border, draw_line, flood_fill, clear_rect, copy_rect) with automatic MZ autotile shape calculation.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      operations: z.array(TilePaintOpSchema).min(1),
      autoTile: z
        .boolean()
        .default(true)
        .describe("Automatically compute 48-shape floor / 16-shape wall / 4-shape waterfall autotiles"),
    },
    async ({ projectPath, mapId, operations, autoTile }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return paintMapTiles(root, mapId, operations as TilePaintOp[], autoTile);
      })
  );

  server.tool(
    "map_edit_regions_shadows",
    "Paint Region IDs (layer 5, 0-255), Shadow bits (layer 4, 0-15), run MZ auto-shadow for walls, and configure map encounterList / encounterStep.",
    {
      projectPath: z.string().optional(),
      mapId: z.number().int().min(1),
      regionRects: z
        .array(
          z.object({
            x: z.number().int().min(0),
            y: z.number().int().min(0),
            width: z.number().int().min(1),
            height: z.number().int().min(1),
            regionId: z.number().int().min(0).max(255),
          })
        )
        .optional(),
      regionCells: z
        .array(
          z.object({
            x: z.number().int().min(0),
            y: z.number().int().min(0),
            regionId: z.number().int().min(0).max(255),
          })
        )
        .optional(),
      shadowRects: z
        .array(
          z.object({
            x: z.number().int().min(0),
            y: z.number().int().min(0),
            width: z.number().int().min(1),
            height: z.number().int().min(1),
            shadowBits: z.number().int().min(0).max(15),
          })
        )
        .optional(),
      shadowCells: z
        .array(
          z.object({
            x: z.number().int().min(0),
            y: z.number().int().min(0),
            shadowBits: z.number().int().min(0).max(15),
          })
        )
        .optional(),
      autoShadow: z.boolean().optional().describe("Auto-compute wall drop shadows across the map"),
      encounterList: z
        .array(
          z.object({
            troopId: z.number().int().min(1),
            weight: z.number().int().min(1),
            regionSet: z.array(z.number().int().min(0).max(255)).default([]),
          })
        )
        .optional(),
      encounterStep: z.number().int().min(1).optional(),
    },
    async ({ projectPath, mapId, ...opts }) =>
      runTool(async () => {
        const root = await pm.resolveProject(projectPath);
        return editRegionsShadowsEncounters(root, mapId, opts);
      })
  );
}

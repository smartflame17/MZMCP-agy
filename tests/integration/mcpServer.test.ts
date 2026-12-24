import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRmmzMcpServer } from "../../src/server.js";
import { cloneTestProject, removeDirSafe } from "../helpers.js";

function parseToolJson(res: Awaited<ReturnType<Client["callTool"]>>): any {
  expect(res.isError).toBeFalsy();
  const content = res.content as Array<{ type: string; text: string }>;
  expect(content[0]?.type).toBe("text");
  return JSON.parse(content[0].text);
}

describe("rmmz-mcp end-to-end MCP workflow", () => {
  let tmpProject: string;
  let client: Client;

  beforeAll(async () => {
    tmpProject = await cloneTestProject();
    const { server } = createRmmzMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);

    client = new Client({ name: "test-client", version: "1.0.0" });
    await client.connect(clientTransport);
  });

  afterAll(async () => {
    await client.close();
    await removeDirSafe(tmpProject);
  });

  it("exposes all 37 tools and 4 resources", async () => {
    const tools = await client.listTools();
    expect(tools.tools.length).toBe(37);

    const resources = await client.listResources();
    expect(resources.resources.map((r) => r.uri).sort()).toEqual([
      "rmmz://project/summary",
      "rmmz://reference/event-dsl",
      "rmmz://reference/tile-ids",
      "rmmz://reference/traits-effects",
    ]);

    const dslRef = await client.readResource({ uri: "rmmz://reference/event-dsl" });
    expect(dslRef.contents[0].uri).toBe("rmmz://reference/event-dsl");
  });

  it("executes a full RPG Maker MZ authoring workflow with 0 validation errors and snapshot rollback", async () => {
    // 1. Open project & inspect baseline
    const opened = parseToolJson(
      await client.callTool({ name: "project_open", arguments: { projectPath: tmpProject } })
    );
    expect(opened.engineVersion).toContain("RPGMZ");
    expect(opened.counts.maps).toBe(1);

    const assets = parseToolJson(
      await client.callTool({
        name: "project_list_assets",
        arguments: { category: "img/characters", query: "Actor" },
      })
    );
    expect(assets["img/characters"]).toContain("Actor1");

    const baselineValid = parseToolJson(
      await client.callTool({ name: "project_validate", arguments: { checkAssets: true } })
    );
    expect(baselineValid.valid).toBe(true);
    expect(baselineValid.errorCount).toBe(0);

    // Create rollback snapshot
    const snap = parseToolJson(
      await client.callTool({
        name: "project_snapshot",
        arguments: { action: "create", label: "baseline" },
      })
    );
    expect(snap.id).toContain("baseline");

    // 2. Database CRUD + Helpers
    const createdSkill = parseToolJson(
      await client.callTool({
        name: "db_create",
        arguments: {
          database: "skills",
          data: {
            name: "Plasma Slash",
            mpCost: 12,
            damage: { type: 1, elementId: 4, formula: "a.atk * 5 - b.def * 2", variance: 15, critical: true },
          },
        },
      })
    );
    expect(createdSkill.id).toBeGreaterThan(1);

    const updatedEffects = parseToolJson(
      await client.callTool({
        name: "db_edit_traits_effects",
        arguments: {
          database: "skills",
          id: createdSkill.id,
          targetField: "effects",
          mode: "add",
          entries: [{ code: "add_state", dataId: 4, value1: 0.5, value2: 0 }],
        },
      })
    );
    expect(updatedEffects.effects[0].codeName).toBe("add_state");

    const createdWeapon = parseToolJson(
      await client.callTool({
        name: "db_create",
        arguments: {
          database: "weapons",
          data: { name: "Thunder Blade", price: 1200, wtypeId: 2, params: [0, 0, 35, 0, 10, 0, 5, 0] },
        },
      })
    );
    expect(createdWeapon.name).toBe("Thunder Blade");

    const curveRes = parseToolJson(
      await client.callTool({
        name: "class_set_param_curves",
        arguments: {
          classId: 1,
          curves: [
            { param: "mhp", lv1: 500, lv99: 6000, curveType: "mz_curve", curveFactor: -0.3 },
            { param: "atk", lv1: 20, lv99: 250, curveType: "linear" },
          ],
        },
      })
    );
    expect(curveRes.updatedParams.mhp.lv1).toBe(500);
    expect(curveRes.updatedParams.atk.lv99).toBe(250);

    const tsFlags = parseToolJson(
      await client.callTool({
        name: "tileset_edit_flags",
        arguments: {
          tilesetId: 1,
          action: "set",
          tiles: [{ tileId: 100, passable: false, terrainTag: 3 }],
        },
      })
    );
    expect(tsFlags.flags[0].terrainTag).toBe(3);
    expect(tsFlags.flags[0].passDown).toBe(false);

    // 3. System, Switches, Variables, Types
    parseToolJson(
      await client.callTool({
        name: "system_update",
        arguments: { patch: { gameTitle: "MCP RPG Adventure" }, syncPackageJson: true },
      })
    );
    const sysGen = parseToolJson(
      await client.callTool({ name: "system_get", arguments: { section: "general" } })
    );
    expect(sysGen.gameTitle).toBe("MCP RPG Adventure");

    parseToolJson(
      await client.callTool({
        name: "switches_manage",
        arguments: { action: "set", entries: { "1": "QuestStarted", "2": "BossDefeated" } },
      })
    );
    const swList = parseToolJson(
      await client.callTool({ name: "switches_manage", arguments: { action: "list" } })
    );
    expect(swList.items).toEqual([
      { id: 1, name: "QuestStarted" },
      { id: 2, name: "BossDefeated" },
    ]);

    parseToolJson(
      await client.callTool({
        name: "variables_manage",
        arguments: { action: "set", entries: { "1": "TalkCount" } },
      })
    );
    const addedElem = parseToolJson(
      await client.callTool({
        name: "types_manage",
        arguments: { typeKey: "elements", action: "add", name: "Cosmic" },
      })
    );
    expect(addedElem.name).toBe("Cosmic");

    // 4. Map creation, autotiling, shadows, regions, resize, ASCII inspection
    const map2 = parseToolJson(
      await client.callTool({
        name: "map_create",
        arguments: {
          name: "Town Square",
          displayName: "Sunlit Square",
          width: 12,
          height: 10,
          tilesetId: 1,
          defaultTileId: 2816,
        },
      })
    );
    expect(map2.id).toBe(2);

    const painted = parseToolJson(
      await client.callTool({
        name: "map_paint_tiles",
        arguments: {
          mapId: 2,
          autoTile: true,
          operations: [
            { op: "draw_border", x: 0, y: 0, width: 12, height: 10, layer: 0, tileId: 4352 },
            { op: "fill_rect", x: 3, y: 3, width: 4, height: 3, layer: 0, tileId: 2864 },
          ],
        },
      })
    );
    expect(painted.cellsWritten).toBeGreaterThan(30);
    expect(painted.autotilesAdjusted).toBeGreaterThan(0);

    parseToolJson(
      await client.callTool({
        name: "map_edit_regions_shadows",
        arguments: {
          mapId: 2,
          regionRects: [{ x: 3, y: 3, width: 4, height: 3, regionId: 7 }],
          autoShadow: true,
          encounterList: [{ troopId: 1, weight: 5, regionSet: [7] }],
          encounterStep: 25,
        },
      })
    );

    const resized = parseToolJson(
      await client.callTool({
        name: "map_update",
        arguments: { mapId: 2, resize: { width: 14, height: 12, offsetX: 1, offsetY: 1, fillTileId: 2816 } },
      })
    );
    expect(resized.width).toBe(14);
    expect(resized.height).toBe(12);

    // 5. Events & Structured Event DSL (Map Event + Common Event + Troop Page)
    const npc = parseToolJson(
      await client.callTool({
        name: "event_create",
        arguments: {
          mapId: 2,
          x: 5,
          y: 5,
          name: "Town Elder",
          pages: [
            {
              image: { characterName: "Actor1", characterIndex: 0, direction: 2, pattern: 1, tileId: 0 },
              commands: [
                {
                  type: "conditional_branch",
                  condition: { kind: "switch", switchId: 1, value: true },
                  then: [
                    {
                      type: "show_text",
                      faceName: "Actor1",
                      faceIndex: 0,
                      speakerName: "Elder",
                      lines: ["Good luck on your quest!"],
                    },
                  ],
                  else: [
                    {
                      type: "show_text",
                      faceName: "Actor1",
                      faceIndex: 0,
                      speakerName: "Elder",
                      lines: ["Please take this mission."],
                    },
                    { type: "control_switches", startId: 1, value: true },
                    { type: "transfer_player", mapId: 1, x: 8, y: 6, direction: 2 },
                  ],
                },
              ],
            },
          ],
        },
      })
    );
    expect(npc.eventId).toBe(1);

    const npcRead = parseToolJson(
      await client.callTool({
        name: "event_get",
        arguments: { mapId: 2, eventId: 1, format: "dsl" },
      })
    );
    expect(npcRead.pages[0].list[0].type).toBe("conditional_branch");

    const ceEdit = parseToolJson(
      await client.callTool({
        name: "event_edit_commands",
        arguments: {
          target: { kind: "common_event", commonEventId: 1 },
          mode: "replace",
          commands: [
            {
              type: "plugin_command",
              pluginName: "ButtonPicture",
              commandName: "set",
              args: { pictureId: 1, commonEventId: 1 },
            },
          ],
        },
      })
    );
    expect(ceEdit.decompiledPreview[0].type).toBe("plugin_command");

    const ascii = parseToolJson(
      await client.callTool({
        name: "map_inspect_tiles",
        arguments: { mapId: 2, mode: "ascii" },
      })
    );
    expect(ascii.ascii).toContain("!");
    expect(ascii.eventsInRegion).toHaveLength(1);

    // 6. Plugin inspection & configuration
    const bpMeta = parseToolJson(
      await client.callTool({ name: "plugin_inspect", arguments: { pluginName: "ButtonPicture" } })
    );
    expect(bpMeta.commands[0].name).toBe("set");

    const bpConfig = parseToolJson(
      await client.callTool({
        name: "plugin_configure",
        arguments: { action: "enable", name: "ButtonPicture" },
      })
    );
    expect(bpConfig.entry.status).toBe(true);

    // 7. Project search & validation
    const searchHits = parseToolJson(
      await client.callTool({ name: "project_search", arguments: { switchId: 1 } })
    );
    expect(searchHits.totalHits).toBeGreaterThanOrEqual(2);

    const postValid = parseToolJson(
      await client.callTool({ name: "project_validate", arguments: { checkAssets: true } })
    );
    expect(postValid.valid).toBe(true);
    expect(postValid.errorCount).toBe(0);

    // 8. Snapshot restore (undo all edits)
    const restored = parseToolJson(
      await client.callTool({
        name: "project_snapshot",
        arguments: { action: "restore", snapshotId: snap.id },
      })
    );
    expect(restored.removedMaps).toContain("Map002.json");

    const afterRestoreInfo = parseToolJson(
      await client.callTool({ name: "project_info", arguments: {} })
    );
    expect(afterRestoreInfo.gameTitle).toBe("MCPTestProject");
    expect(afterRestoreInfo.counts.maps).toBe(1);
  });

  it("starts and responds cleanly over real Stdio transport (Antigravity CLI compatibility)", async () => {
    const distEntry = path.resolve(process.cwd(), "dist", "index.js");
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [distEntry, "--project", tmpProject],
    });
    const stdioClient = new Client({ name: "stdio-smoke", version: "1.0.0" });
    await stdioClient.connect(stdioTransport);
    try {
      const tools = await stdioClient.listTools();
      expect(tools.tools.length).toBe(37);
      const info = parseToolJson(await stdioClient.callTool({ name: "project_info", arguments: {} }));
      expect(info.gameTitle).toBe("MCPTestProject");
    } finally {
      await stdioClient.close();
    }
  });
});

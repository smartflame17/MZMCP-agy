# `rmmz-mcp` — RPG Maker MZ MCP Server

A flexible, strongly-typed **Model Context Protocol (MCP)** server that lets AI agents (built first for **Antigravity CLI**) inspect, create, edit, and validate **RPG Maker MZ (v1.10.0+)** projects directly through structured tools instead of manually editing raw JSON files.

---

> [!WARNING]
> **RPG Maker MZ Editor Coexistence — Data Overwrite Risk**
>
> The RPG Maker MZ desktop editor loads `data/*.json` and `js/plugins.js` into memory when a project is opened and **does not watch for external file changes**. If the desktop editor is open while an AI agent edits your project via `rmmz-mcp`, pressing **Save** in the MZ editor will **silently overwrite** the agent's changes on disk.
>
> **Recommended workflow:**
> 1. **Close the project** in the RPG Maker MZ desktop editor before letting an agent make edits (or close **without saving** and reopen it afterward to inspect changes).
> 2. Use the built-in `project_snapshot` tool (and/or Git) to create a restore point before large multi-step edits.
> 3. Every write performed by `rmmz-mcp` uses atomic temp-file replacement and bumps `System.json`'s `versionId` so playtests pick up updates cleanly.

---

## Features

- **37 cohesive MCP tools** covering full RPG Maker MZ editor workflows:
  - **Project, Assets & Safety (6)**: `project_open`, `project_info`, `project_list_assets`, `project_validate`, `project_search`, `project_snapshot` (create/list/restore backups)
  - **Database CRUD & Helpers (9)**: `db_list`, `db_get`, `db_create`, `db_update`, `db_delete`, `db_resize` across all 12 1-indexed JSON databases (`actors`, `classes`, `skills`, `items`, `weapons`, `armors`, `enemies`, `troops`, `states`, `animations`, `tilesets`, `common_events`), plus `class_set_param_curves`, `db_edit_traits_effects`, and `tileset_edit_flags`
  - **System, Switches, Variables & Types (5)**: `system_get`, `system_update`, `switches_manage`, `variables_manage`, `types_manage`
  - **Map Tree & Tile Editor (8)**: `map_list`, `map_get`, `map_create`, `map_update` (including safe map resize), `map_delete`, `map_inspect_tiles` (ASCII map preview + passability grid + region grid + raw matrix), `map_paint_tiles` (with automatic MZ 48-shape floor / 16-shape wall / 4-shape waterfall autotiling), `map_edit_regions_shadows` (regions, shadows, auto-shadow, encounters)
  - **Events & Structured Event DSL (6)**: `event_list`, `event_get`, `event_create`, `event_update`, `event_delete`, `event_edit_commands` (supports Map Events, Common Events, and Troop Battle Events with a bidirectional **Structured Event DSL <-> MZ EventCommand[]** compiler/decompiler + `{ type: "raw" }` escape hatch for all 114+ engine codes)
  - **Plugin Manager (3)**: `plugin_list`, `plugin_inspect` (parses `/*: @param @struct @command @arg */` headers), `plugin_configure` (`js/plugins.js`)
- **4 read-only MCP Resources** for on-demand reference without bloating tool schemas:
  - `rmmz://project/summary`
  - `rmmz://reference/event-dsl`
  - `rmmz://reference/traits-effects`
  - `rmmz://reference/tile-ids`
- **Flexible project targeting**: pass `--project <path>` at startup, set `RMMZ_PROJECT_PATH`, switch projects at runtime with `project_open`, or override `projectPath` on any individual tool call.

---

## Quick Start

### 1. Install & Build
```bash
npm install
npm run build
```

### 2. Configure for Antigravity CLI (`mcp_config.json`)

Add the server to your global `~/.gemini/config/mcp_config.json` (see also [`mcp_config.example.json`](./mcp_config.example.json)):

```json
{
  "mcpServers": {
    "rmmz": {
      "command": "node",
      "args": [
        "C:/Users/User/Documents/repos/MZMCP-agy/dist/index.js",
        "--project",
        "C:/path/to/your/MZProject"
      ]
    }
  }
}
```

You can also omit `--project` and call `project_open` dynamically in any session.

### 3. Optional Streamable HTTP Mode
```bash
node dist/index.js --transport http --port 3100 --project C:/path/to/your/MZProject
```
Then point Antigravity's `mcp_config.json` at `"url": "http://127.0.0.1:3100/mcp"`.

---

## Development & Testing

```bash
npm run typecheck
npm run build
npm test
```

All tests copy `TestMZProject/MCPTestProject` into a temporary OS directory so the clean test fixture is never mutated.

---

## Roadmap (Planned Future DevTools)

- **Script-to-Event IR Converter**: A user-facing tool that parses raw dialogue/cutscene text scripts into an intermediate representation (IR) compatible with `EventCompiler` so agents can author complex cutscenes and map events directly from prose scripts.
- **Clean Text Extractor**: A tool to export dialogue and database strings from an MZ project into clean plain text with MZ escape codes (`\C[n]`, `\V[n]`, `\.`, `\|`, etc.) and notetags stripped for proofreading, localization, and narrative review.

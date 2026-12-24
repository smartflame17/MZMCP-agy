---
name: rmmz-mcp
description: >-
  Best-practice workflow guide for editing RPG Maker MZ projects with the rmmz-mcp
  MCP server. Activate when authoring maps, events, databases, system settings, or
  plugins in an RPG Maker MZ project.
---

# Working with RPG Maker MZ via `rmmz-mcp`

## Core Safety Rules
1. **Warn about Editor Coexistence**: Remind the user to close the project in the RPG Maker MZ desktop editor before making edits so the editor does not overwrite changes on Save.
2. **Create a Snapshot First**: Before large refactors or multi-map generation, call `project_snapshot` (`action: "create"`, `label: "..."`) so changes can be undone cleanly.
3. **Never Guess Asset Names**: Always call `project_list_assets` (e.g., `category: "img/characters"`, `"img/faces"`, `"audio/bgm"`, `"effects"`) before referencing graphics, audio, or Effekseer effects.
4. **Validate After Edits**: Run `project_validate` after completing edits to catch dangling IDs, out-of-bounds event coordinates, or missing assets.

## Recommended Tool Workflows

### Databases
- Use `db_list` first to inspect existing IDs and avoid colliding with existing content.
- Use `db_create` with only the fields you need — MZ v1.10.0 defaults are filled automatically.
- Use `class_set_param_curves` instead of manually editing 800-element `Classes.json` `params` arrays.
- Use `db_edit_traits_effects` with named codes (`element_rate`, `xparam`, `add_state`, `recover_hp`) instead of raw numbers.
- Use `tileset_edit_flags` instead of computing raw bitmasks for `Tilesets.json`.

### Maps & Autotiling
- Read `rmmz://reference/tile-ids` when picking tile IDs (e.g., A2 ground starts at `2816`, A3 walls at `4352`, A4 roofs at `5888`, A4 walls at `6272`).
- Use `map_paint_tiles` with `autoTile: true` (default) to automatically compute 48-shape floor, 16-shape wall, and 4-shape waterfall borders.
- Use `map_inspect_tiles` (`mode: "ascii"` or `"passability"`) to visually verify map layout and walkability before placing events.

### Events & Cutscenes
- Read `rmmz://reference/event-dsl` for all supported Structured Event DSL nodes.
- Prefer Structured Event DSL (`show_text`, `show_choices`, `conditional_branch`, `transfer_player`, `set_movement_route`, `plugin_command`) over raw `EventCommand[]` — the compiler handles exact indentation, continuations (`401`, `505`, `605`, `655`, `657`), and block terminators (`404`, `412`, `413`, `604`).
- For specialized MZ codes not yet wrapped as a named DSL node, use `{ type: "raw", code, parameters }`.
- Use `plugin_inspect` before writing a `plugin_command` to see the exact `@command` name and `@arg` keys.

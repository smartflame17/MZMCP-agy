import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  COLLAPSE_TYPE_NAMES,
  EFFECT_NAME_TO_CODE,
  EVENT_COMMAND_NAMES,
  PARAM_NAMES,
  PARTY_ABILITY_NAMES,
  ROUTE_NAME_TO_CODE,
  SPARAM_NAMES,
  SPECIAL_FLAG_NAMES,
  TILE_CONSTANTS,
  TILESET_FLAG_BITS,
  TRAIT_NAME_TO_CODE,
  XPARAM_NAMES,
} from "../core/constants.js";
import { ProjectManager } from "../core/projectManager.js";

const EVENT_DSL_DOC = {
  description:
    "Structured Event DSL nodes compiled into RPG Maker MZ EventCommand[] lists by event_create, event_update, and event_edit_commands.",
  nodeTypes: {
    show_text: "{ type: 'show_text', faceName?, faceIndex?, background?(0-2), position?(0-2), speakerName?, lines: string[] }",
    show_choices: "{ type: 'show_choices', choices: [{ text, commands: EventDslNode[] }], cancelType?(-2=branch,-1=disallow,0..n), defaultType?, position?, background?, cancelCommands? }",
    input_number: "{ type: 'input_number', variableId, maxDigits? }",
    select_item: "{ type: 'select_item', variableId, itemType?(1-4) }",
    show_scrolling_text: "{ type: 'show_scrolling_text', speed?(1-8), noFastForward?, lines: string[] }",
    comment: "{ type: 'comment', lines: string[] }",
    conditional_branch: "{ type: 'conditional_branch', condition: { kind: 'switch'|'variable'|'self_switch'|'timer'|'actor'|'enemy'|'character'|'gold'|'item'|'weapon'|'armor'|'button'|'script'|'vehicle', ... }, then: EventDslNode[], else?: EventDslNode[] }",
    loop: "{ type: 'loop', body: EventDslNode[] }",
    break_loop: "{ type: 'break_loop' }",
    exit_event: "{ type: 'exit_event' }",
    common_event: "{ type: 'common_event', commonEventId }",
    label: "{ type: 'label', name }",
    jump_to_label: "{ type: 'jump_to_label', name }",
    control_switches: "{ type: 'control_switches', startId, endId?, value: boolean }",
    control_variables: "{ type: 'control_variables', startId, endId?, operation: 'set'|'add'|'sub'|'mul'|'div'|'mod', operand: { kind: 'constant'|'variable'|'random'|'game_data'|'script', ... } }",
    control_self_switch: "{ type: 'control_self_switch', channel: 'A'|'B'|'C'|'D', value: boolean }",
    control_timer: "{ type: 'control_timer', action: 'start'|'stop', seconds? }",
    change_gold: "{ type: 'change_gold', operation: 'increase'|'decrease', operandType: 'constant'|'variable', amount }",
    change_items: "{ type: 'change_items', itemId, operation, operandType, amount }",
    change_weapons: "{ type: 'change_weapons', weaponId, operation, operandType, amount, includeEquipped? }",
    change_armors: "{ type: 'change_armors', armorId, operation, operandType, amount, includeEquipped? }",
    change_party_member: "{ type: 'change_party_member', actorId, operation: 'add'|'remove', initialize? }",
    transfer_player: "{ type: 'transfer_player', designation?: 'direct'|'variable', mapId, x, y, direction?(0,2,4,6,8), fadeType?(0-2) }",
    set_event_location: "{ type: 'set_event_location', eventId, designation?, x, y?, direction? }",
    scroll_map: "{ type: 'scroll_map', direction(2|4|6|8), distance, speed?, wait? }",
    set_movement_route: "{ type: 'set_movement_route', characterId(-1=player,0=this,>0=event), repeat?, skippable?, wait?, steps: [{ command, parameters? }] }",
    change_transparency: "{ type: 'change_transparency', transparent: boolean }",
    show_animation: "{ type: 'show_animation', characterId, animationId, wait? }",
    show_balloon: "{ type: 'show_balloon', characterId, balloonId(1-15), wait? }",
    erase_event: "{ type: 'erase_event' }",
    change_followers: "{ type: 'change_followers', visible: boolean }",
    gather_followers: "{ type: 'gather_followers' }",
    wait: "{ type: 'wait', frames }",
    fadeout_screen: "{ type: 'fadeout_screen' }",
    fadein_screen: "{ type: 'fadein_screen' }",
    tint_screen: "{ type: 'tint_screen', tone: [r,g,b,gray], duration?, wait? }",
    flash_screen: "{ type: 'flash_screen', color: [r,g,b,intensity], duration?, wait? }",
    shake_screen: "{ type: 'shake_screen', power?, speed?, duration?, wait? }",
    show_picture: "{ type: 'show_picture', pictureId, name, origin?, designation?, x?, y?, scaleX?, scaleY?, opacity?, blendMode? }",
    move_picture: "{ type: 'move_picture', pictureId, x, y, duration?, wait?, ... }",
    erase_picture: "{ type: 'erase_picture', pictureId }",
    set_weather: "{ type: 'set_weather', weather: 'none'|'rain'|'storm'|'snow', power?, duration?, wait? }",
    play_bgm: "{ type: 'play_bgm', audio: { name, volume?, pitch?, pan? } }",
    fadeout_bgm: "{ type: 'fadeout_bgm', seconds }",
    save_bgm: "{ type: 'save_bgm' }",
    resume_bgm: "{ type: 'resume_bgm' }",
    play_bgs: "{ type: 'play_bgs', audio }",
    fadeout_bgs: "{ type: 'fadeout_bgs', seconds }",
    play_me: "{ type: 'play_me', audio }",
    play_se: "{ type: 'play_se', audio }",
    stop_se: "{ type: 'stop_se' }",
    battle_processing: "{ type: 'battle_processing', designation?, troopId?, canEscape?, canLose?, win?, escape?, lose? }",
    shop_processing: "{ type: 'shop_processing', goods: [{ itemType: 'item'|'weapon'|'armor', itemId, priceType?, price? }], purchaseOnly? }",
    recover_all: "{ type: 'recover_all', actorMode?: 'fixed'|'variable', actorId?(0=party) }",
    open_menu: "{ type: 'open_menu' }",
    open_save: "{ type: 'open_save' }",
    game_over: "{ type: 'game_over' }",
    return_to_title: "{ type: 'return_to_title' }",
    script: "{ type: 'script', code: string (multiline supported) }",
    plugin_command: "{ type: 'plugin_command', pluginName, commandName, commandText?, args: Record<string, unknown> }",
    raw: "{ type: 'raw', code: number, parameters: unknown[] }",
  },
  mzCommandCodes: EVENT_COMMAND_NAMES,
};

export function registerReferenceResources(server: McpServer, pm: ProjectManager): void {
  server.resource(
    "project-summary",
    "rmmz://project/summary",
    {
      description: "Live summary of the currently active RPG Maker MZ project",
      mimeType: "application/json",
    },
    async () => {
      try {
        const info = await pm.getProjectInfo();
        return {
          contents: [
            {
              uri: "rmmz://project/summary",
              mimeType: "application/json",
              text: JSON.stringify(info, null, 2),
            },
          ],
        };
      } catch (err) {
        return {
          contents: [
            {
              uri: "rmmz://project/summary",
              mimeType: "application/json",
              text: JSON.stringify({
                activeProject: null,
                error: err instanceof Error ? err.message : String(err),
              }),
            },
          ],
        };
      }
    }
  );

  server.resource(
    "reference-event-dsl",
    "rmmz://reference/event-dsl",
    {
      description: "Complete Structured Event DSL syntax and RPG Maker MZ numeric command codes",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "rmmz://reference/event-dsl",
          mimeType: "application/json",
          text: JSON.stringify(EVENT_DSL_DOC, null, 2),
        },
      ],
    })
  );

  server.resource(
    "reference-traits-effects",
    "rmmz://reference/traits-effects",
    {
      description: "Lookup tables for MZ Trait codes, Effect codes, Move Route codes, and parameter indices",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "rmmz://reference/traits-effects",
          mimeType: "application/json",
          text: JSON.stringify(
            {
              params: PARAM_NAMES,
              xparams: XPARAM_NAMES,
              sparams: SPARAM_NAMES,
              specialFlags: SPECIAL_FLAG_NAMES,
              collapseTypes: COLLAPSE_TYPE_NAMES,
              partyAbilities: PARTY_ABILITY_NAMES,
              traits: TRAIT_NAME_TO_CODE,
              effects: EFFECT_NAME_TO_CODE,
              moveRoutes: ROUTE_NAME_TO_CODE,
            },
            null,
            2
          ),
        },
      ],
    })
  );

  server.resource(
    "reference-tile-ids",
    "rmmz://reference/tile-ids",
    {
      description: "RPG Maker MZ Tile ID ranges, autotile formulas, map layer layout, and Tileset flag bitmasks",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "rmmz://reference/tile-ids",
          mimeType: "application/json",
          text: JSON.stringify(
            {
              tileRanges: TILE_CONSTANTS,
              autotileFormula: {
                isAutotile: "tileId >= 2048 && tileId < 8192",
                kind: "Math.floor((tileId - 2048) / 48)",
                shape: "(tileId - 2048) % 48",
                baseIdForKind: "2048 + kind * 48",
                examples: {
                  firstA1Water: 2048,
                  firstA2Ground: 2816,
                  firstA3Wall: 4352,
                  firstA4Roof: 5888,
                  firstA4Wall: 6272,
                },
              },
              mapLayers: {
                0: "Ground / Base tile layer",
                1: "Ground overlay / Autotile decoration",
                2: "Upper tile layer 1",
                3: "Upper tile layer 2",
                4: "Shadow bitmask (0..15: TL=1, TR=2, BL=4, BR=8)",
                5: "Region ID (0..255)",
              },
              tilesetFlagBits: TILESET_FLAG_BITS,
            },
            null,
            2
          ),
        },
      ],
    })
  );
}

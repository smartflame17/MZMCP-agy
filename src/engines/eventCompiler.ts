import { ROUTE_CODE_TO_NAME, ROUTE_NAME_TO_CODE, RouteCommandName } from "../core/constants.js";
import { EventCommand } from "../schemas/database.js";
import { ConditionalBranchCondition, EventDslNode, MoveRouteStepDsl } from "../schemas/eventDsl.js";
import { MoveRoute } from "../schemas/map.js";

const VAR_OPS = ["set", "add", "sub", "mul", "div", "mod"] as const;
const COMPARE_OPS = ["==", ">=", "<=", ">", "<", "!="] as const;
const ACTOR_CHECKS = ["in_party", "name", "class", "skill", "weapon", "armor", "state"] as const;
const GOLD_OPS = [">=", "<=", "<"] as const;
const BUTTON_MODES = ["pressed", "triggered", "repeated"] as const;
const VEHICLES = ["boat", "ship", "airship"] as const;
const SHOP_TYPES = ["item", "weapon", "armor"] as const;

function compileAudio(audio: { name: string; volume?: number; pitch?: number; pan?: number }) {
  return {
    name: audio.name,
    volume: audio.volume ?? 90,
    pitch: audio.pitch ?? 100,
    pan: audio.pan ?? 0,
  };
}

export function compileMoveRouteStep(step: MoveRouteStepDsl): { code: number; parameters?: unknown[] } {
  let code: number;
  if (/^\d+$/.test(step.command)) {
    code = Number(step.command);
  } else {
    const resolved = ROUTE_NAME_TO_CODE[step.command as RouteCommandName];
    if (resolved === undefined) {
      throw new Error(`Unknown move route command "${step.command}"`);
    }
    code = resolved;
  }
  return { code, parameters: step.parameters ?? [] };
}

export function decompileMoveRouteStep(cmd: { code: number; parameters?: unknown[] }): MoveRouteStepDsl {
  const name = ROUTE_CODE_TO_NAME[cmd.code] ?? String(cmd.code);
  const out: MoveRouteStepDsl = { command: name };
  if (cmd.parameters && cmd.parameters.length > 0) {
    out.parameters = cmd.parameters;
  }
  return out;
}

function compileCondition(cond: ConditionalBranchCondition): unknown[] {
  switch (cond.kind) {
    case "switch":
      return [0, cond.switchId, cond.value ? 0 : 1];
    case "variable":
      return [
        1,
        cond.variableId,
        cond.compareTo === "variable" ? 1 : 0,
        cond.value,
        COMPARE_OPS.indexOf(cond.operator),
      ];
    case "self_switch":
      return [2, cond.channel, cond.value ? 0 : 1];
    case "timer":
      return [3, cond.seconds, cond.operator === "<=" ? 1 : 0];
    case "actor":
      return [4, cond.actorId, ACTOR_CHECKS.indexOf(cond.check), cond.value ?? 0];
    case "enemy":
      return [5, cond.enemyIndex, cond.check === "state" ? 1 : 0, cond.stateId ?? 1];
    case "character":
      return [6, cond.characterId, cond.direction];
    case "gold":
      return [7, cond.amount, GOLD_OPS.indexOf(cond.operator)];
    case "item":
      return [8, cond.itemId];
    case "weapon":
      return [9, cond.weaponId, cond.includeEquipped ?? false];
    case "armor":
      return [10, cond.armorId, cond.includeEquipped ?? false];
    case "button":
      return [11, cond.button, BUTTON_MODES.indexOf(cond.mode ?? "pressed")];
    case "script":
      return [12, cond.script];
    case "vehicle":
      return [13, VEHICLES.indexOf(cond.vehicle)];
  }
}

function decompileCondition(params: unknown[]): ConditionalBranchCondition | null {
  const kindCode = Number(params[0]);
  switch (kindCode) {
    case 0:
      return { kind: "switch", switchId: Number(params[1]), value: Number(params[2]) === 0 };
    case 1:
      return {
        kind: "variable",
        variableId: Number(params[1]),
        compareTo: Number(params[2]) === 1 ? "variable" : "constant",
        value: Number(params[3]),
        operator: COMPARE_OPS[Number(params[4])] ?? "==",
      };
    case 2:
      return {
        kind: "self_switch",
        channel: (String(params[1]) as "A" | "B" | "C" | "D") || "A",
        value: Number(params[2]) === 0,
      };
    case 3:
      return {
        kind: "timer",
        seconds: Number(params[1]),
        operator: Number(params[2]) === 1 ? "<=" : ">=",
      };
    case 4:
      return {
        kind: "actor",
        actorId: Number(params[1]),
        check: ACTOR_CHECKS[Number(params[2])] ?? "in_party",
        ...(params[3] !== undefined ? { value: params[3] as number | string } : {}),
      };
    case 5:
      return {
        kind: "enemy",
        enemyIndex: Number(params[1]),
        check: Number(params[2]) === 1 ? "state" : "appeared",
        ...(Number(params[2]) === 1 ? { stateId: Number(params[3] ?? 1) } : {}),
      };
    case 6:
      return {
        kind: "character",
        characterId: Number(params[1]),
        direction: (Number(params[2]) as 2 | 4 | 6 | 8) || 2,
      };
    case 7:
      return {
        kind: "gold",
        amount: Number(params[1]),
        operator: GOLD_OPS[Number(params[2])] ?? ">=",
      };
    case 8:
      return { kind: "item", itemId: Number(params[1]) };
    case 9:
      return {
        kind: "weapon",
        weaponId: Number(params[1]),
        includeEquipped: Boolean(params[2]),
      };
    case 10:
      return {
        kind: "armor",
        armorId: Number(params[1]),
        includeEquipped: Boolean(params[2]),
      };
    case 11:
      return {
        kind: "button",
        button: String(params[1] ?? "ok"),
        mode: BUTTON_MODES[Number(params[2] ?? 0)] ?? "pressed",
      };
    case 12:
      return { kind: "script", script: String(params[1] ?? "") };
    case 13:
      return { kind: "vehicle", vehicle: VEHICLES[Number(params[1] ?? 0)] ?? "boat" };
    default:
      return null;
  }
}

function compileNodes(nodes: EventDslNode[], indent: number, out: EventCommand[]): void {
  const push = (code: number, parameters: unknown[] = [], cmdIndent = indent) => {
    out.push({ code, indent: cmdIndent, parameters });
  };

  for (const node of nodes) {
    const n = node as Record<string, any>;
    switch (node.type) {
      case "show_text": {
        push(101, [
          n.faceName ?? "",
          n.faceIndex ?? 0,
          n.background ?? 0,
          n.position ?? 2,
          n.speakerName ?? "",
        ]);
        const lines: string[] = Array.isArray(n.lines) ? n.lines : [""];
        for (const line of lines) {
          push(401, [line]);
        }
        break;
      }
      case "show_choices": {
        const choices: Array<{ text: string; commands?: EventDslNode[] }> = n.choices ?? [];
        const labels = choices.map((c) => c.text);
        const cancelType = n.cancelType ?? -1;
        const defaultType = n.defaultType ?? 0;
        const position = n.position ?? 2;
        const background = n.background ?? 0;
        push(102, [labels, cancelType, defaultType, position, background]);
        for (let i = 0; i < choices.length; i++) {
          push(402, [i, choices[i].text], indent);
          compileNodes(choices[i].commands ?? [], indent + 1, out);
          push(0, [], indent + 1);
        }
        if (cancelType === -2 || (Array.isArray(n.cancelCommands) && n.cancelCommands.length > 0)) {
          push(403, [], indent);
          compileNodes(n.cancelCommands ?? [], indent + 1, out);
          push(0, [], indent + 1);
        }
        push(404, [], indent);
        break;
      }
      case "input_number":
        push(103, [n.variableId, n.maxDigits ?? 2]);
        break;
      case "select_item":
        push(104, [n.variableId, n.itemType ?? 2]);
        break;
      case "show_scrolling_text": {
        push(105, [n.speed ?? 2, Boolean(n.noFastForward)]);
        for (const line of (n.lines ?? []) as string[]) {
          push(405, [line]);
        }
        break;
      }
      case "comment": {
        const lines: string[] = Array.isArray(n.lines) && n.lines.length ? n.lines : [""];
        push(108, [lines[0]]);
        for (let i = 1; i < lines.length; i++) {
          push(408, [lines[i]]);
        }
        break;
      }
      case "conditional_branch": {
        push(111, compileCondition(n.condition));
        compileNodes(n.then ?? [], indent + 1, out);
        push(0, [], indent + 1);
        if (Array.isArray(n.else)) {
          push(411, [], indent);
          compileNodes(n.else, indent + 1, out);
          push(0, [], indent + 1);
        }
        push(412, [], indent);
        break;
      }
      case "loop": {
        push(112, []);
        compileNodes(n.body ?? [], indent + 1, out);
        push(0, [], indent + 1);
        push(413, [], indent);
        break;
      }
      case "break_loop":
        push(113, []);
        break;
      case "exit_event":
        push(115, []);
        break;
      case "common_event":
        push(117, [n.commonEventId]);
        break;
      case "label":
        push(118, [n.name]);
        break;
      case "jump_to_label":
        push(119, [n.name]);
        break;
      case "control_switches":
        push(121, [n.startId, n.endId ?? n.startId, n.value ? 0 : 1]);
        break;
      case "control_variables": {
        const startId = n.startId;
        const endId = n.endId ?? startId;
        const op = VAR_OPS.indexOf(n.operation ?? "set");
        const operand = n.operand;
        if (operand.kind === "constant") {
          push(122, [startId, endId, op, 0, operand.value]);
        } else if (operand.kind === "variable") {
          push(122, [startId, endId, op, 1, operand.variableId]);
        } else if (operand.kind === "random") {
          push(122, [startId, endId, op, 2, operand.min, operand.max]);
        } else if (operand.kind === "game_data") {
          push(122, [startId, endId, op, 3, operand.dataType, operand.param1, operand.param2 ?? 0]);
        } else if (operand.kind === "script") {
          push(122, [startId, endId, op, 4, operand.script]);
        }
        break;
      }
      case "control_self_switch":
        push(123, [n.channel, n.value ? 0 : 1]);
        break;
      case "control_timer":
        push(124, [n.action === "stop" ? 1 : 0, n.seconds ?? 60]);
        break;
      case "change_gold":
        push(125, [
          n.operation === "decrease" ? 1 : 0,
          n.operandType === "variable" ? 1 : 0,
          n.amount,
        ]);
        break;
      case "change_items":
        push(126, [
          n.itemId,
          n.operation === "decrease" ? 1 : 0,
          n.operandType === "variable" ? 1 : 0,
          n.amount,
        ]);
        break;
      case "change_weapons":
        push(127, [
          n.weaponId,
          n.operation === "decrease" ? 1 : 0,
          n.operandType === "variable" ? 1 : 0,
          n.amount,
          Boolean(n.includeEquipped),
        ]);
        break;
      case "change_armors":
        push(128, [
          n.armorId,
          n.operation === "decrease" ? 1 : 0,
          n.operandType === "variable" ? 1 : 0,
          n.amount,
          Boolean(n.includeEquipped),
        ]);
        break;
      case "change_party_member":
        push(129, [n.actorId, n.operation === "remove" ? 1 : 0, n.initialize ? 1 : 0]);
        break;
      case "transfer_player":
        push(201, [
          n.designation === "variable" ? 1 : 0,
          n.mapId,
          n.x,
          n.y,
          n.direction ?? 0,
          n.fadeType ?? 0,
        ]);
        break;
      case "set_event_location": {
        const desig = n.designation === "variable" ? 1 : n.designation === "exchange" ? 2 : 0;
        push(203, [n.eventId, desig, n.x, n.y ?? 0, n.direction ?? 0]);
        break;
      }
      case "scroll_map":
        push(204, [n.direction, n.distance, n.speed ?? 4, Boolean(n.wait)]);
        break;
      case "set_movement_route": {
        const compiledSteps = (n.steps ?? []).map((s: MoveRouteStepDsl) => compileMoveRouteStep(s));
        const routeObj: MoveRoute = {
          list: [...compiledSteps, { code: 0, parameters: [] }],
          repeat: Boolean(n.repeat),
          skippable: Boolean(n.skippable),
          wait: n.wait !== undefined ? Boolean(n.wait) : true,
        };
        push(205, [n.characterId, routeObj]);
        for (const step of compiledSteps) {
          push(505, [step]);
        }
        break;
      }
      case "change_transparency":
        push(211, [n.transparent ? 0 : 1]);
        break;
      case "show_animation":
        push(212, [n.characterId, n.animationId, Boolean(n.wait)]);
        break;
      case "show_balloon":
        push(213, [n.characterId, n.balloonId, Boolean(n.wait)]);
        break;
      case "erase_event":
        push(214, []);
        break;
      case "change_followers":
        push(216, [n.visible ? 0 : 1]);
        break;
      case "gather_followers":
        push(217, []);
        break;
      case "fadeout_screen":
        push(221, []);
        break;
      case "fadein_screen":
        push(222, []);
        break;
      case "tint_screen":
        push(223, [n.tone, n.duration ?? 60, n.wait !== undefined ? Boolean(n.wait) : true]);
        break;
      case "flash_screen":
        push(224, [n.color, n.duration ?? 60, n.wait !== undefined ? Boolean(n.wait) : true]);
        break;
      case "shake_screen":
        push(225, [
          n.power ?? 5,
          n.speed ?? 5,
          n.duration ?? 60,
          n.wait !== undefined ? Boolean(n.wait) : true,
        ]);
        break;
      case "wait":
        push(230, [n.frames]);
        break;
      case "show_picture":
        push(231, [
          n.pictureId,
          n.name,
          n.origin ?? 0,
          n.designation === "variable" ? 1 : 0,
          n.x ?? 0,
          n.y ?? 0,
          n.scaleX ?? 100,
          n.scaleY ?? 100,
          n.opacity ?? 255,
          n.blendMode ?? 0,
        ]);
        break;
      case "move_picture":
        push(232, [
          n.pictureId,
          0,
          n.origin ?? 0,
          n.designation === "variable" ? 1 : 0,
          n.x,
          n.y,
          n.scaleX ?? 100,
          n.scaleY ?? 100,
          n.opacity ?? 255,
          n.blendMode ?? 0,
          n.duration ?? 60,
          n.wait !== undefined ? Boolean(n.wait) : true,
          n.easingType ?? 0,
        ]);
        break;
      case "erase_picture":
        push(235, [n.pictureId]);
        break;
      case "set_weather":
        push(236, [n.weather, n.power ?? 5, n.duration ?? 60, Boolean(n.wait)]);
        break;
      case "play_bgm":
        push(241, [compileAudio(n.audio)]);
        break;
      case "fadeout_bgm":
        push(242, [n.seconds]);
        break;
      case "save_bgm":
        push(243, []);
        break;
      case "resume_bgm":
        push(244, []);
        break;
      case "play_bgs":
        push(245, [compileAudio(n.audio)]);
        break;
      case "fadeout_bgs":
        push(246, [n.seconds]);
        break;
      case "play_me":
        push(249, [compileAudio(n.audio)]);
        break;
      case "play_se":
        push(250, [compileAudio(n.audio)]);
        break;
      case "stop_se":
        push(251, []);
        break;
      case "battle_processing": {
        const desig =
          n.designation === "variable" ? 1 : n.designation === "random_encounter" ? 2 : 0;
        const canEscape = Boolean(n.canEscape);
        const canLose = Boolean(n.canLose);
        push(301, [desig, n.troopId ?? 1, canEscape, canLose]);
        const hasBranches =
          Array.isArray(n.win) || Array.isArray(n.escape) || Array.isArray(n.lose);
        if (hasBranches) {
          push(601, [], indent);
          compileNodes(n.win ?? [], indent + 1, out);
          push(0, [], indent + 1);
          if (canEscape || Array.isArray(n.escape)) {
            push(602, [], indent);
            compileNodes(n.escape ?? [], indent + 1, out);
            push(0, [], indent + 1);
          }
          if (canLose || Array.isArray(n.lose)) {
            push(603, [], indent);
            compileNodes(n.lose ?? [], indent + 1, out);
            push(0, [], indent + 1);
          }
          push(604, [], indent);
        }
        break;
      }
      case "shop_processing": {
        const goods: Array<{
          itemType: "item" | "weapon" | "armor";
          itemId: number;
          priceType?: "standard" | "custom";
          price?: number;
        }> = n.goods ?? [];
        if (goods.length === 0) throw new Error("shop_processing requires at least one good");
        const first = goods[0];
        push(302, [
          SHOP_TYPES.indexOf(first.itemType),
          first.itemId,
          first.priceType === "custom" ? 1 : 0,
          first.price ?? 0,
          Boolean(n.purchaseOnly),
        ]);
        for (let i = 1; i < goods.length; i++) {
          const g = goods[i];
          push(605, [
            SHOP_TYPES.indexOf(g.itemType),
            g.itemId,
            g.priceType === "custom" ? 1 : 0,
            g.price ?? 0,
          ]);
        }
        break;
      }
      case "recover_all":
        push(314, [n.actorMode === "variable" ? 1 : 0, n.actorId ?? 0]);
        break;
      case "open_menu":
        push(351, []);
        break;
      case "open_save":
        push(352, []);
        break;
      case "game_over":
        push(353, []);
        break;
      case "return_to_title":
        push(354, []);
        break;
      case "script": {
        const lines = String(n.code ?? "").split(/\r?\n/);
        push(355, [lines[0] ?? ""]);
        for (let i = 1; i < lines.length; i++) {
          push(655, [lines[i]]);
        }
        break;
      }
      case "plugin_command": {
        const rawArgs = (n.args ?? {}) as Record<string, unknown>;
        const strArgs: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawArgs)) {
          strArgs[k] = typeof v === "string" ? v : JSON.stringify(v);
        }
        push(357, [n.pluginName, n.commandName, n.commandText || n.commandName, strArgs]);
        for (const [k, v] of Object.entries(strArgs)) {
          push(657, [`${k} = ${v}`]);
        }
        break;
      }
      case "raw":
        push(Number(n.code), Array.isArray(n.parameters) ? n.parameters : []);
        break;
      default:
        throw new Error(`Unsupported Event DSL node type: "${node.type}"`);
    }
  }
}

/**
 * Compiles structured Event DSL nodes into a valid RPG Maker MZ EventCommand[] list
 * with exact indentation, continuation codes, block terminators, and trailing code: 0.
 */
export function compileEventDsl(
  nodes: EventDslNode[],
  options: { includeTrailingEnd?: boolean; baseIndent?: number } = {}
): EventCommand[] {
  const { includeTrailingEnd = true, baseIndent = 0 } = options;
  const out: EventCommand[] = [];
  compileNodes(nodes, baseIndent, out);
  if (includeTrailingEnd) {
    out.push({ code: 0, indent: baseIndent, parameters: [] });
  }
  return out;
}

/**
 * Decompiles flat RPG Maker MZ EventCommand[] into structured nested EventDslNode[] trees.
 * Unrecognized codes are preserved losslessly as { type: "raw", code, parameters }.
 */
export function decompileEventCommands(commands: EventCommand[]): EventDslNode[] {
  const parseBlock = (startIdx: number, expectedIndent: number): { nodes: EventDslNode[]; nextIdx: number } => {
    const nodes: EventDslNode[] = [];
    let i = startIdx;

    while (i < commands.length) {
      const cmd = commands[i];
      if (!cmd) {
        i++;
        continue;
      }
      if (cmd.indent < expectedIndent) {
        break;
      }
      if (cmd.code === 0 && cmd.indent === expectedIndent) {
        i++;
        break;
      }
      // Block boundary markers at current indent stop the sub-block
      if (
        cmd.indent === expectedIndent &&
        [402, 403, 404, 411, 412, 413, 601, 602, 603, 604].includes(cmd.code)
      ) {
        break;
      }

      const p = cmd.parameters ?? [];
      switch (cmd.code) {
        case 101: {
          const lines: string[] = [];
          i++;
          while (i < commands.length && commands[i].code === 401 && commands[i].indent === cmd.indent) {
            lines.push(String(commands[i].parameters?.[0] ?? ""));
            i++;
          }
          nodes.push({
            type: "show_text",
            faceName: String(p[0] ?? ""),
            faceIndex: Number(p[1] ?? 0),
            background: Number(p[2] ?? 0),
            position: Number(p[3] ?? 2),
            speakerName: String(p[4] ?? ""),
            lines,
          });
          break;
        }
        case 102: {
          const labels = Array.isArray(p[0]) ? p[0].map(String) : [];
          const cancelType = Number(p[1] ?? -1);
          const defaultType = Number(p[2] ?? 0);
          const position = Number(p[3] ?? 2);
          const background = Number(p[4] ?? 0);
          const choices = labels.map((text) => ({ text, commands: [] as EventDslNode[] }));
          let cancelCommands: EventDslNode[] | undefined;

          i++;
          while (i < commands.length) {
            const cur = commands[i];
            if (cur.indent < cmd.indent) break;
            if (cur.indent === cmd.indent && cur.code === 402) {
              const choiceIdx = Number(cur.parameters?.[0] ?? 0);
              const sub = parseBlock(i + 1, cmd.indent + 1);
              if (choices[choiceIdx]) {
                choices[choiceIdx].commands = sub.nodes;
              }
              i = sub.nextIdx;
            } else if (cur.indent === cmd.indent && cur.code === 403) {
              const sub = parseBlock(i + 1, cmd.indent + 1);
              cancelCommands = sub.nodes;
              i = sub.nextIdx;
            } else if (cur.indent === cmd.indent && cur.code === 404) {
              i++;
              break;
            } else {
              break;
            }
          }
          nodes.push({
            type: "show_choices",
            choices,
            cancelType,
            defaultType,
            position,
            background,
            ...(cancelCommands !== undefined ? { cancelCommands } : {}),
          });
          break;
        }
        case 103:
          nodes.push({ type: "input_number", variableId: Number(p[0]), maxDigits: Number(p[1] ?? 2) });
          i++;
          break;
        case 104:
          nodes.push({ type: "select_item", variableId: Number(p[0]), itemType: Number(p[1] ?? 2) });
          i++;
          break;
        case 105: {
          const lines: string[] = [];
          i++;
          while (i < commands.length && commands[i].code === 405 && commands[i].indent === cmd.indent) {
            lines.push(String(commands[i].parameters?.[0] ?? ""));
            i++;
          }
          nodes.push({
            type: "show_scrolling_text",
            speed: Number(p[0] ?? 2),
            noFastForward: Boolean(p[1]),
            lines,
          });
          break;
        }
        case 108: {
          const lines: string[] = [String(p[0] ?? "")];
          i++;
          while (i < commands.length && commands[i].code === 408 && commands[i].indent === cmd.indent) {
            lines.push(String(commands[i].parameters?.[0] ?? ""));
            i++;
          }
          nodes.push({ type: "comment", lines });
          break;
        }
        case 111: {
          const condition = decompileCondition(p);
          const thenSub = parseBlock(i + 1, cmd.indent + 1);
          i = thenSub.nextIdx;
          let elseNodes: EventDslNode[] | undefined;
          if (i < commands.length && commands[i].indent === cmd.indent && commands[i].code === 411) {
            const elseSub = parseBlock(i + 1, cmd.indent + 1);
            elseNodes = elseSub.nodes;
            i = elseSub.nextIdx;
          }
          if (i < commands.length && commands[i].indent === cmd.indent && commands[i].code === 412) {
            i++;
          }
          if (condition) {
            nodes.push({
              type: "conditional_branch",
              condition,
              then: thenSub.nodes,
              ...(elseNodes !== undefined ? { else: elseNodes } : {}),
            });
          } else {
            nodes.push({ type: "raw", code: 111, parameters: p });
          }
          break;
        }
        case 112: {
          const bodySub = parseBlock(i + 1, cmd.indent + 1);
          i = bodySub.nextIdx;
          if (i < commands.length && commands[i].indent === cmd.indent && commands[i].code === 413) {
            i++;
          }
          nodes.push({ type: "loop", body: bodySub.nodes });
          break;
        }
        case 113:
          nodes.push({ type: "break_loop" });
          i++;
          break;
        case 115:
          nodes.push({ type: "exit_event" });
          i++;
          break;
        case 117:
          nodes.push({ type: "common_event", commonEventId: Number(p[0]) });
          i++;
          break;
        case 118:
          nodes.push({ type: "label", name: String(p[0] ?? "") });
          i++;
          break;
        case 119:
          nodes.push({ type: "jump_to_label", name: String(p[0] ?? "") });
          i++;
          break;
        case 121:
          nodes.push({
            type: "control_switches",
            startId: Number(p[0]),
            endId: Number(p[1]),
            value: Number(p[2]) === 0,
          });
          i++;
          break;
        case 122: {
          const operandType = Number(p[3]);
          let operand: Record<string, unknown>;
          if (operandType === 0) operand = { kind: "constant", value: Number(p[4]) };
          else if (operandType === 1) operand = { kind: "variable", variableId: Number(p[4]) };
          else if (operandType === 2) operand = { kind: "random", min: Number(p[4]), max: Number(p[5]) };
          else if (operandType === 3)
            operand = { kind: "game_data", dataType: Number(p[4]), param1: Number(p[5]), param2: Number(p[6] ?? 0) };
          else operand = { kind: "script", script: String(p[4] ?? "") };
          nodes.push({
            type: "control_variables",
            startId: Number(p[0]),
            endId: Number(p[1]),
            operation: VAR_OPS[Number(p[2])] ?? "set",
            operand,
          });
          i++;
          break;
        }
        case 123:
          nodes.push({
            type: "control_self_switch",
            channel: String(p[0] ?? "A"),
            value: Number(p[1]) === 0,
          });
          i++;
          break;
        case 124:
          nodes.push({
            type: "control_timer",
            action: Number(p[0]) === 1 ? "stop" : "start",
            seconds: Number(p[1] ?? 0),
          });
          i++;
          break;
        case 125:
          nodes.push({
            type: "change_gold",
            operation: Number(p[0]) === 1 ? "decrease" : "increase",
            operandType: Number(p[1]) === 1 ? "variable" : "constant",
            amount: Number(p[2]),
          });
          i++;
          break;
        case 126:
          nodes.push({
            type: "change_items",
            itemId: Number(p[0]),
            operation: Number(p[1]) === 1 ? "decrease" : "increase",
            operandType: Number(p[2]) === 1 ? "variable" : "constant",
            amount: Number(p[3]),
          });
          i++;
          break;
        case 127:
          nodes.push({
            type: "change_weapons",
            weaponId: Number(p[0]),
            operation: Number(p[1]) === 1 ? "decrease" : "increase",
            operandType: Number(p[2]) === 1 ? "variable" : "constant",
            amount: Number(p[3]),
            includeEquipped: Boolean(p[4]),
          });
          i++;
          break;
        case 128:
          nodes.push({
            type: "change_armors",
            armorId: Number(p[0]),
            operation: Number(p[1]) === 1 ? "decrease" : "increase",
            operandType: Number(p[2]) === 1 ? "variable" : "constant",
            amount: Number(p[3]),
            includeEquipped: Boolean(p[4]),
          });
          i++;
          break;
        case 129:
          nodes.push({
            type: "change_party_member",
            actorId: Number(p[0]),
            operation: Number(p[1]) === 1 ? "remove" : "add",
            initialize: Boolean(p[2]),
          });
          i++;
          break;
        case 201:
          nodes.push({
            type: "transfer_player",
            designation: Number(p[0]) === 1 ? "variable" : "direct",
            mapId: Number(p[1]),
            x: Number(p[2]),
            y: Number(p[3]),
            direction: Number(p[4] ?? 0),
            fadeType: Number(p[5] ?? 0),
          });
          i++;
          break;
        case 203:
          nodes.push({
            type: "set_event_location",
            eventId: Number(p[0]),
            designation: Number(p[1]) === 1 ? "variable" : Number(p[1]) === 2 ? "exchange" : "direct",
            x: Number(p[2]),
            y: Number(p[3] ?? 0),
            direction: Number(p[4] ?? 0),
          });
          i++;
          break;
        case 204:
          nodes.push({
            type: "scroll_map",
            direction: Number(p[0]),
            distance: Number(p[1]),
            speed: Number(p[2] ?? 4),
            wait: Boolean(p[3]),
          });
          i++;
          break;
        case 205: {
          const route = (p[1] ?? {}) as MoveRoute;
          const steps = (route.list ?? [])
            .filter((s) => s.code !== 0)
            .map((s) => decompileMoveRouteStep(s));
          nodes.push({
            type: "set_movement_route",
            characterId: Number(p[0]),
            repeat: Boolean(route.repeat),
            skippable: Boolean(route.skippable),
            wait: Boolean(route.wait),
            steps,
          });
          i++;
          while (i < commands.length && commands[i].code === 505 && commands[i].indent === cmd.indent) {
            i++;
          }
          break;
        }
        case 211:
          nodes.push({ type: "change_transparency", transparent: Number(p[0]) === 0 });
          i++;
          break;
        case 212:
          nodes.push({
            type: "show_animation",
            characterId: Number(p[0]),
            animationId: Number(p[1]),
            wait: Boolean(p[2]),
          });
          i++;
          break;
        case 213:
          nodes.push({
            type: "show_balloon",
            characterId: Number(p[0]),
            balloonId: Number(p[1]),
            wait: Boolean(p[2]),
          });
          i++;
          break;
        case 214:
          nodes.push({ type: "erase_event" });
          i++;
          break;
        case 216:
          nodes.push({ type: "change_followers", visible: Number(p[0]) === 0 });
          i++;
          break;
        case 217:
          nodes.push({ type: "gather_followers" });
          i++;
          break;
        case 221:
          nodes.push({ type: "fadeout_screen" });
          i++;
          break;
        case 222:
          nodes.push({ type: "fadein_screen" });
          i++;
          break;
        case 223:
          nodes.push({ type: "tint_screen", tone: p[0], duration: Number(p[1] ?? 60), wait: Boolean(p[2]) });
          i++;
          break;
        case 224:
          nodes.push({ type: "flash_screen", color: p[0], duration: Number(p[1] ?? 60), wait: Boolean(p[2]) });
          i++;
          break;
        case 225:
          nodes.push({
            type: "shake_screen",
            power: Number(p[0] ?? 5),
            speed: Number(p[1] ?? 5),
            duration: Number(p[2] ?? 60),
            wait: Boolean(p[3]),
          });
          i++;
          break;
        case 230:
          nodes.push({ type: "wait", frames: Number(p[0]) });
          i++;
          break;
        case 231:
          nodes.push({
            type: "show_picture",
            pictureId: Number(p[0]),
            name: String(p[1] ?? ""),
            origin: Number(p[2] ?? 0),
            designation: Number(p[3]) === 1 ? "variable" : "direct",
            x: Number(p[4] ?? 0),
            y: Number(p[5] ?? 0),
            scaleX: Number(p[6] ?? 100),
            scaleY: Number(p[7] ?? 100),
            opacity: Number(p[8] ?? 255),
            blendMode: Number(p[9] ?? 0),
          });
          i++;
          break;
        case 232:
          nodes.push({
            type: "move_picture",
            pictureId: Number(p[0]),
            origin: Number(p[2] ?? 0),
            designation: Number(p[3]) === 1 ? "variable" : "direct",
            x: Number(p[4] ?? 0),
            y: Number(p[5] ?? 0),
            scaleX: Number(p[6] ?? 100),
            scaleY: Number(p[7] ?? 100),
            opacity: Number(p[8] ?? 255),
            blendMode: Number(p[9] ?? 0),
            duration: Number(p[10] ?? 60),
            wait: Boolean(p[11]),
            easingType: Number(p[12] ?? 0),
          });
          i++;
          break;
        case 235:
          nodes.push({ type: "erase_picture", pictureId: Number(p[0]) });
          i++;
          break;
        case 236:
          nodes.push({
            type: "set_weather",
            weather: String(p[0] ?? "none"),
            power: Number(p[1] ?? 5),
            duration: Number(p[2] ?? 60),
            wait: Boolean(p[3]),
          });
          i++;
          break;
        case 241:
          nodes.push({ type: "play_bgm", audio: p[0] });
          i++;
          break;
        case 242:
          nodes.push({ type: "fadeout_bgm", seconds: Number(p[0]) });
          i++;
          break;
        case 243:
          nodes.push({ type: "save_bgm" });
          i++;
          break;
        case 244:
          nodes.push({ type: "resume_bgm" });
          i++;
          break;
        case 245:
          nodes.push({ type: "play_bgs", audio: p[0] });
          i++;
          break;
        case 246:
          nodes.push({ type: "fadeout_bgs", seconds: Number(p[0]) });
          i++;
          break;
        case 249:
          nodes.push({ type: "play_me", audio: p[0] });
          i++;
          break;
        case 250:
          nodes.push({ type: "play_se", audio: p[0] });
          i++;
          break;
        case 251:
          nodes.push({ type: "stop_se" });
          i++;
          break;
        case 301: {
          const desig = Number(p[0]) === 1 ? "variable" : Number(p[0]) === 2 ? "random_encounter" : "direct";
          const battleNode: EventDslNode = {
            type: "battle_processing",
            designation: desig,
            troopId: Number(p[1] ?? 1),
            canEscape: Boolean(p[2]),
            canLose: Boolean(p[3]),
          };
          i++;
          while (i < commands.length && commands[i].indent === cmd.indent) {
            const c = commands[i].code;
            if (c === 601) {
              const sub = parseBlock(i + 1, cmd.indent + 1);
              battleNode.win = sub.nodes;
              i = sub.nextIdx;
            } else if (c === 602) {
              const sub = parseBlock(i + 1, cmd.indent + 1);
              battleNode.escape = sub.nodes;
              i = sub.nextIdx;
            } else if (c === 603) {
              const sub = parseBlock(i + 1, cmd.indent + 1);
              battleNode.lose = sub.nodes;
              i = sub.nextIdx;
            } else if (c === 604) {
              i++;
              break;
            } else {
              break;
            }
          }
          nodes.push(battleNode);
          break;
        }
        case 302: {
          const goods = [
            {
              itemType: SHOP_TYPES[Number(p[0])] ?? "item",
              itemId: Number(p[1]),
              priceType: Number(p[2]) === 1 ? "custom" : "standard",
              price: Number(p[3] ?? 0),
            },
          ];
          const purchaseOnly = Boolean(p[4]);
          i++;
          while (i < commands.length && commands[i].code === 605 && commands[i].indent === cmd.indent) {
            const gp = commands[i].parameters ?? [];
            goods.push({
              itemType: SHOP_TYPES[Number(gp[0])] ?? "item",
              itemId: Number(gp[1]),
              priceType: Number(gp[2]) === 1 ? "custom" : "standard",
              price: Number(gp[3] ?? 0),
            });
            i++;
          }
          nodes.push({ type: "shop_processing", goods, purchaseOnly });
          break;
        }
        case 314:
          nodes.push({
            type: "recover_all",
            actorMode: Number(p[0]) === 1 ? "variable" : "fixed",
            actorId: Number(p[1] ?? 0),
          });
          i++;
          break;
        case 351:
          nodes.push({ type: "open_menu" });
          i++;
          break;
        case 352:
          nodes.push({ type: "open_save" });
          i++;
          break;
        case 353:
          nodes.push({ type: "game_over" });
          i++;
          break;
        case 354:
          nodes.push({ type: "return_to_title" });
          i++;
          break;
        case 355: {
          const lines = [String(p[0] ?? "")];
          i++;
          while (i < commands.length && commands[i].code === 655 && commands[i].indent === cmd.indent) {
            lines.push(String(commands[i].parameters?.[0] ?? ""));
            i++;
          }
          nodes.push({ type: "script", code: lines.join("\n") });
          break;
        }
        case 357: {
          nodes.push({
            type: "plugin_command",
            pluginName: String(p[0] ?? ""),
            commandName: String(p[1] ?? ""),
            commandText: String(p[2] ?? ""),
            args: (p[3] && typeof p[3] === "object" ? p[3] : {}) as Record<string, unknown>,
          });
          i++;
          while (i < commands.length && commands[i].code === 657 && commands[i].indent === cmd.indent) {
            i++;
          }
          break;
        }
        default:
          nodes.push({ type: "raw", code: cmd.code, parameters: p });
          i++;
          break;
      }
    }

    return { nodes, nextIdx: i };
  };

  return parseBlock(0, 0).nodes;
}

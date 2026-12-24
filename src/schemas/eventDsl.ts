import { z } from "zod";

export const AudioSpecSchema = z.object({
  name: z.string(),
  volume: z.number().int().default(90),
  pitch: z.number().int().default(100),
  pan: z.number().int().default(0),
});

export const MoveRouteStepDslSchema = z.object({
  command: z.string(),
  parameters: z.array(z.unknown()).optional(),
});

export type MoveRouteStepDsl = z.infer<typeof MoveRouteStepDslSchema>;

export const ConditionalBranchConditionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("switch"), switchId: z.number().int().min(1), value: z.boolean() }),
  z.object({
    kind: z.literal("variable"),
    variableId: z.number().int().min(1),
    operator: z.enum(["==", ">=", "<=", ">", "<", "!="]),
    compareTo: z.enum(["constant", "variable"]).default("constant"),
    value: z.number().int(),
  }),
  z.object({
    kind: z.literal("self_switch"),
    channel: z.enum(["A", "B", "C", "D"]),
    value: z.boolean(),
  }),
  z.object({
    kind: z.literal("timer"),
    operator: z.enum([">=", "<="]),
    seconds: z.number().int().min(0),
  }),
  z.object({
    kind: z.literal("actor"),
    actorId: z.number().int().min(1),
    check: z.enum(["in_party", "name", "class", "skill", "weapon", "armor", "state"]),
    value: z.union([z.number().int(), z.string()]).optional(),
  }),
  z.object({
    kind: z.literal("enemy"),
    enemyIndex: z.number().int().min(0),
    check: z.enum(["appeared", "state"]),
    stateId: z.number().int().optional(),
  }),
  z.object({
    kind: z.literal("character"),
    characterId: z.number().int(),
    direction: z.union([z.literal(2), z.literal(4), z.literal(6), z.literal(8)]),
  }),
  z.object({
    kind: z.literal("gold"),
    operator: z.enum([">=", "<=", "<"]),
    amount: z.number().int().min(0),
  }),
  z.object({ kind: z.literal("item"), itemId: z.number().int().min(1) }),
  z.object({
    kind: z.literal("weapon"),
    weaponId: z.number().int().min(1),
    includeEquipped: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal("armor"),
    armorId: z.number().int().min(1),
    includeEquipped: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal("button"),
    button: z.string(),
    mode: z.enum(["pressed", "triggered", "repeated"]).default("pressed"),
  }),
  z.object({ kind: z.literal("script"), script: z.string() }),
  z.object({ kind: z.literal("vehicle"), vehicle: z.enum(["boat", "ship", "airship"]) }),
]);

export type ConditionalBranchCondition = z.infer<typeof ConditionalBranchConditionSchema>;

// Recursive Event DSL node type
export interface EventDslNode {
  type: string;
  [key: string]: unknown;
}

export const EventDslNodeSchema: z.ZodType<EventDslNode> = z.lazy(() =>
  z.union([
    // --- Messages ---
    z.object({
      type: z.literal("show_text"),
      faceName: z.string().default(""),
      faceIndex: z.number().int().default(0),
      background: z.number().int().min(0).max(2).default(0),
      position: z.number().int().min(0).max(2).default(2),
      speakerName: z.string().default(""),
      lines: z.array(z.string()).min(1),
    }),
    z.object({
      type: z.literal("show_choices"),
      choices: z
        .array(
          z.object({
            text: z.string(),
            commands: z.array(EventDslNodeSchema).default([]),
          })
        )
        .min(1),
      cancelType: z.number().int().default(-1), // -2=branch, -1=disallow, 0..n=choice index
      defaultType: z.number().int().default(0),
      position: z.number().int().min(0).max(2).default(2),
      background: z.number().int().min(0).max(2).default(0),
      cancelCommands: z.array(EventDslNodeSchema).optional(),
    }),
    z.object({
      type: z.literal("input_number"),
      variableId: z.number().int().min(1),
      maxDigits: z.number().int().min(1).max(8).default(2),
    }),
    z.object({
      type: z.literal("select_item"),
      variableId: z.number().int().min(1),
      itemType: z.number().int().min(1).max(4).default(2),
    }),
    z.object({
      type: z.literal("show_scrolling_text"),
      speed: z.number().int().min(1).max(8).default(2),
      noFastForward: z.boolean().default(false),
      lines: z.array(z.string()).min(1),
    }),

    // --- Game Progression ---
    z.object({
      type: z.literal("control_switches"),
      startId: z.number().int().min(1),
      endId: z.number().int().min(1).optional(),
      value: z.boolean(),
    }),
    z.object({
      type: z.literal("control_variables"),
      startId: z.number().int().min(1),
      endId: z.number().int().min(1).optional(),
      operation: z.enum(["set", "add", "sub", "mul", "div", "mod"]).default("set"),
      operand: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("constant"), value: z.number().int() }),
        z.object({ kind: z.literal("variable"), variableId: z.number().int().min(1) }),
        z.object({ kind: z.literal("random"), min: z.number().int(), max: z.number().int() }),
        z.object({
          kind: z.literal("game_data"),
          dataType: z.number().int(),
          param1: z.number().int(),
          param2: z.number().int().default(0),
        }),
        z.object({ kind: z.literal("script"), script: z.string() }),
      ]),
    }),
    z.object({
      type: z.literal("control_self_switch"),
      channel: z.enum(["A", "B", "C", "D"]),
      value: z.boolean(),
    }),
    z.object({
      type: z.literal("control_timer"),
      action: z.enum(["start", "stop"]),
      seconds: z.number().int().min(0).default(60),
    }),

    // --- Flow Control ---
    z.object({
      type: z.literal("conditional_branch"),
      condition: ConditionalBranchConditionSchema,
      then: z.array(EventDslNodeSchema).default([]),
      else: z.array(EventDslNodeSchema).optional(),
    }),
    z.object({
      type: z.literal("loop"),
      body: z.array(EventDslNodeSchema).default([]),
    }),
    z.object({ type: z.literal("break_loop") }),
    z.object({ type: z.literal("exit_event") }),
    z.object({ type: z.literal("common_event"), commonEventId: z.number().int().min(1) }),
    z.object({ type: z.literal("label"), name: z.string() }),
    z.object({ type: z.literal("jump_to_label"), name: z.string() }),
    z.object({
      type: z.literal("comment"),
      lines: z.array(z.string()).min(1),
    }),

    // --- Party & Inventory ---
    z.object({
      type: z.literal("change_gold"),
      operation: z.enum(["increase", "decrease"]).default("increase"),
      operandType: z.enum(["constant", "variable"]).default("constant"),
      amount: z.number().int(),
    }),
    z.object({
      type: z.literal("change_items"),
      itemId: z.number().int().min(1),
      operation: z.enum(["increase", "decrease"]).default("increase"),
      operandType: z.enum(["constant", "variable"]).default("constant"),
      amount: z.number().int(),
    }),
    z.object({
      type: z.literal("change_weapons"),
      weaponId: z.number().int().min(1),
      operation: z.enum(["increase", "decrease"]).default("increase"),
      operandType: z.enum(["constant", "variable"]).default("constant"),
      amount: z.number().int(),
      includeEquipped: z.boolean().default(false),
    }),
    z.object({
      type: z.literal("change_armors"),
      armorId: z.number().int().min(1),
      operation: z.enum(["increase", "decrease"]).default("increase"),
      operandType: z.enum(["constant", "variable"]).default("constant"),
      amount: z.number().int(),
      includeEquipped: z.boolean().default(false),
    }),
    z.object({
      type: z.literal("change_party_member"),
      actorId: z.number().int().min(1),
      operation: z.enum(["add", "remove"]),
      initialize: z.boolean().default(false),
    }),

    // --- Movement & Characters ---
    z.object({
      type: z.literal("transfer_player"),
      designation: z.enum(["direct", "variable"]).default("direct"),
      mapId: z.number().int().min(1),
      x: z.number().int().min(0),
      y: z.number().int().min(0),
      direction: z.number().int().default(0), // 0=retain, 2=down, 4=left, 6=right, 8=up
      fadeType: z.number().int().min(0).max(2).default(0), // 0=black, 1=white, 2=none
    }),
    z.object({
      type: z.literal("set_event_location"),
      eventId: z.number().int(), // 0=this event
      designation: z.enum(["direct", "variable", "exchange"]).default("direct"),
      x: z.number().int(),
      y: z.number().int().default(0),
      direction: z.number().int().default(0),
    }),
    z.object({
      type: z.literal("scroll_map"),
      direction: z.union([z.literal(2), z.literal(4), z.literal(6), z.literal(8)]),
      distance: z.number().int().min(1),
      speed: z.number().int().min(1).max(6).default(4),
      wait: z.boolean().default(false),
    }),
    z.object({
      type: z.literal("set_movement_route"),
      characterId: z.number().int(), // -1=player, 0=this event, >0=eventId
      repeat: z.boolean().default(false),
      skippable: z.boolean().default(false),
      wait: z.boolean().default(true),
      steps: z.array(MoveRouteStepDslSchema),
    }),
    z.object({
      type: z.literal("change_transparency"),
      transparent: z.boolean(),
    }),
    z.object({
      type: z.literal("show_animation"),
      characterId: z.number().int(),
      animationId: z.number().int().min(1),
      wait: z.boolean().default(false),
    }),
    z.object({
      type: z.literal("show_balloon"),
      characterId: z.number().int(),
      balloonId: z.number().int().min(1).max(15),
      wait: z.boolean().default(false),
    }),
    z.object({ type: z.literal("erase_event") }),
    z.object({ type: z.literal("change_followers"), visible: z.boolean() }),
    z.object({ type: z.literal("gather_followers") }),

    // --- Timing, Screen & Pictures ---
    z.object({ type: z.literal("wait"), frames: z.number().int().min(1) }),
    z.object({ type: z.literal("fadeout_screen") }),
    z.object({ type: z.literal("fadein_screen") }),
    z.object({
      type: z.literal("tint_screen"),
      tone: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      duration: z.number().int().min(0).default(60),
      wait: z.boolean().default(true),
    }),
    z.object({
      type: z.literal("flash_screen"),
      color: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      duration: z.number().int().min(1).default(60),
      wait: z.boolean().default(true),
    }),
    z.object({
      type: z.literal("shake_screen"),
      power: z.number().int().min(1).max(9).default(5),
      speed: z.number().int().min(1).max(9).default(5),
      duration: z.number().int().min(1).default(60),
      wait: z.boolean().default(true),
    }),
    z.object({
      type: z.literal("show_picture"),
      pictureId: z.number().int().min(1),
      name: z.string(),
      origin: z.number().int().min(0).max(1).default(0),
      designation: z.enum(["direct", "variable"]).default("direct"),
      x: z.number().int().default(0),
      y: z.number().int().default(0),
      scaleX: z.number().int().default(100),
      scaleY: z.number().int().default(100),
      opacity: z.number().int().min(0).max(255).default(255),
      blendMode: z.number().int().min(0).max(3).default(0),
    }),
    z.object({
      type: z.literal("move_picture"),
      pictureId: z.number().int().min(1),
      origin: z.number().int().min(0).max(1).default(0),
      designation: z.enum(["direct", "variable"]).default("direct"),
      x: z.number().int(),
      y: z.number().int(),
      scaleX: z.number().int().default(100),
      scaleY: z.number().int().default(100),
      opacity: z.number().int().min(0).max(255).default(255),
      blendMode: z.number().int().min(0).max(3).default(0),
      duration: z.number().int().min(1).default(60),
      wait: z.boolean().default(true),
      easingType: z.number().int().min(0).max(3).default(0),
    }),
    z.object({
      type: z.literal("erase_picture"),
      pictureId: z.number().int().min(1),
    }),
    z.object({
      type: z.literal("set_weather"),
      weather: z.enum(["none", "rain", "storm", "snow"]),
      power: z.number().int().min(1).max(9).default(5),
      duration: z.number().int().min(0).default(60),
      wait: z.boolean().default(false),
    }),

    // --- Audio ---
    z.object({ type: z.literal("play_bgm"), audio: AudioSpecSchema }),
    z.object({ type: z.literal("fadeout_bgm"), seconds: z.number().int().min(1) }),
    z.object({ type: z.literal("save_bgm") }),
    z.object({ type: z.literal("resume_bgm") }),
    z.object({ type: z.literal("play_bgs"), audio: AudioSpecSchema }),
    z.object({ type: z.literal("fadeout_bgs"), seconds: z.number().int().min(1) }),
    z.object({ type: z.literal("play_me"), audio: AudioSpecSchema }),
    z.object({ type: z.literal("play_se"), audio: AudioSpecSchema }),
    z.object({ type: z.literal("stop_se") }),

    // --- Scene, Shop & Battle ---
    z.object({
      type: z.literal("battle_processing"),
      designation: z.enum(["direct", "variable", "random_encounter"]).default("direct"),
      troopId: z.number().int().default(1),
      canEscape: z.boolean().default(false),
      canLose: z.boolean().default(false),
      win: z.array(EventDslNodeSchema).optional(),
      escape: z.array(EventDslNodeSchema).optional(),
      lose: z.array(EventDslNodeSchema).optional(),
    }),
    z.object({
      type: z.literal("shop_processing"),
      goods: z
        .array(
          z.object({
            itemType: z.enum(["item", "weapon", "armor"]),
            itemId: z.number().int().min(1),
            priceType: z.enum(["standard", "custom"]).default("standard"),
            price: z.number().int().min(0).default(0),
          })
        )
        .min(1),
      purchaseOnly: z.boolean().default(false),
    }),
    z.object({
      type: z.literal("recover_all"),
      actorMode: z.enum(["fixed", "variable"]).default("fixed"),
      actorId: z.number().int().default(0), // 0 = entire party
    }),
    z.object({ type: z.literal("open_menu") }),
    z.object({ type: z.literal("open_save") }),
    z.object({ type: z.literal("game_over") }),
    z.object({ type: z.literal("return_to_title") }),

    // --- Script & Plugin Command ---
    z.object({
      type: z.literal("script"),
      code: z.string(),
    }),
    z.object({
      type: z.literal("plugin_command"),
      pluginName: z.string(),
      commandName: z.string(),
      commandText: z.string().default(""),
      args: z.record(z.string(), z.unknown()).default({}),
    }),

    // --- Raw Escape Hatch (covers all 114+ MZ commands & custom plugin codes) ---
    z.object({
      type: z.literal("raw"),
      code: z.number().int(),
      parameters: z.array(z.unknown()).default([]),
    }),
  ]) as z.ZodType<EventDslNode>
);

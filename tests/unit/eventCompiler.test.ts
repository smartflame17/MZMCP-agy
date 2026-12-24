import { describe, expect, it } from "vitest";
import { compileEventDsl, decompileEventCommands } from "../../src/engines/eventCompiler.js";
import { EventDslNode } from "../../src/schemas/eventDsl.js";

describe("Event DSL compiler & decompiler", () => {
  it("compiles and round-trips complex nested dialogue, choices, conditionals, loop, movement, shop, battle, script, plugin_command, and raw", () => {
    const dsl: EventDslNode[] = [
      {
        type: "show_text",
        faceName: "Actor1",
        faceIndex: 0,
        background: 0,
        position: 2,
        speakerName: "Reid",
        lines: ["Hello, traveler!", "Would you like to trade?"],
      },
      {
        type: "show_choices",
        cancelType: -2,
        defaultType: 0,
        position: 2,
        background: 0,
        choices: [
          {
            text: "Open Shop",
            commands: [
              {
                type: "shop_processing",
                purchaseOnly: false,
                goods: [
                  { itemType: "item", itemId: 1, priceType: "standard", price: 0 },
                  { itemType: "weapon", itemId: 2, priceType: "custom", price: 500 },
                ],
              },
            ],
          },
          {
            text: "Challenge",
            commands: [
              {
                type: "conditional_branch",
                condition: { kind: "switch", switchId: 5, value: true },
                then: [
                  {
                    type: "battle_processing",
                    designation: "direct",
                    troopId: 1,
                    canEscape: true,
                    canLose: true,
                    win: [{ type: "control_switches", startId: 6, endId: 6, value: true }],
                    escape: [{ type: "show_text", faceName: "", faceIndex: 0, background: 0, position: 2, speakerName: "", lines: ["You escaped!"] }],
                    lose: [{ type: "recover_all", actorMode: "fixed", actorId: 0 }],
                  },
                ],
                else: [
                  {
                    type: "control_variables",
                    startId: 1,
                    endId: 1,
                    operation: "add",
                    operand: { kind: "constant", value: 1 },
                  },
                ],
              },
            ],
          },
        ],
        cancelCommands: [{ type: "comment", lines: ["Player cancelled", "Second line"] }],
      },
      {
        type: "loop",
        body: [
          {
            type: "set_movement_route",
            characterId: 0,
            repeat: false,
            skippable: true,
            wait: true,
            steps: [{ command: "move_down" }, { command: "wait", parameters: [15] }],
          },
          { type: "break_loop" },
        ],
      },
      {
        type: "script",
        code: "const a = 1;\nconsole.log(a);",
      },
      {
        type: "plugin_command",
        pluginName: "ButtonPicture",
        commandName: "set",
        commandText: "Set Button Picture",
        args: { pictureId: "1", commonEventId: "2" },
      },
      {
        type: "raw",
        code: 281,
        parameters: [0],
      },
    ];

    const compiled = compileEventDsl(dsl);

    // Must end with code 0 at indent 0
    expect(compiled[compiled.length - 1]).toEqual({ code: 0, indent: 0, parameters: [] });

    // Check specific MZ structural codes were emitted
    const codes = compiled.map((c) => c.code);
    expect(codes).toContain(101);
    expect(codes).toContain(401);
    expect(codes).toContain(102);
    expect(codes).toContain(402);
    expect(codes).toContain(403);
    expect(codes).toContain(404);
    expect(codes).toContain(302);
    expect(codes).toContain(605);
    expect(codes).toContain(111);
    expect(codes).toContain(411);
    expect(codes).toContain(412);
    expect(codes).toContain(301);
    expect(codes).toContain(601);
    expect(codes).toContain(602);
    expect(codes).toContain(603);
    expect(codes).toContain(604);
    expect(codes).toContain(112);
    expect(codes).toContain(413);
    expect(codes).toContain(205);
    expect(codes).toContain(505);
    expect(codes).toContain(355);
    expect(codes).toContain(655);
    expect(codes).toContain(357);
    expect(codes).toContain(657);

    // Round-trip decompile -> recompile must match identically
    const decompiled = decompileEventCommands(compiled);
    expect(decompiled).toEqual(dsl);

    const recompiled = compileEventDsl(decompiled);
    expect(recompiled).toEqual(compiled);
  });
});

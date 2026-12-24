import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  parsePluginsJs,
  parsePluginSourceMetadata,
  serializePluginsJs,
} from "../../src/engines/pluginEngine.js";
import { FIXTURE_PROJECT } from "../helpers.js";

describe("pluginEngine parser & serializer", () => {
  it("parses ButtonPicture.js metadata accurately", async () => {
    const src = await fs.readFile(
      path.join(FIXTURE_PROJECT, "js", "plugins", "ButtonPicture.js"),
      "utf8"
    );
    const meta = parsePluginSourceMetadata("ButtonPicture", src);
    expect(meta.target).toBe("MZ");
    expect(meta.plugindesc).toBe("Makes a picture clickable.");
    expect(meta.author).toBe("Yoji Ojima");
    expect(meta.availableLocales).toContain("default");
    expect(meta.availableLocales).toContain("ja");
    expect(meta.commands).toHaveLength(1);
    expect(meta.commands[0].name).toBe("set");
    expect(meta.commands[0].args.map((a) => a.name)).toEqual(["pictureId", "commonEventId"]);
    expect(meta.commands[0].args[0].type).toBe("number");
  });

  it("supports Japanese locale extraction on ButtonPicture.js", async () => {
    const src = await fs.readFile(
      path.join(FIXTURE_PROJECT, "js", "plugins", "ButtonPicture.js"),
      "utf8"
    );
    const metaJa = parsePluginSourceMetadata("ButtonPicture", src, "ja_JP");
    expect(metaJa.localeUsed).toBe("ja");
    expect(metaJa.commands[0].text).toContain("ボタンピクチャ");
  });

  it("round-trips js/plugins.js serialization", () => {
    const entries = [
      {
        name: "ButtonPicture",
        status: true,
        description: "Makes a picture clickable.",
        parameters: { foo: "bar" },
      },
    ];
    const js = serializePluginsJs(entries);
    expect(js).toContain("var $plugins =");
    expect(parsePluginsJs(js)).toEqual(entries);
  });
});

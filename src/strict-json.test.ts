// The strict parser agrees with JSON.parse on valid JSON and rejects what
// JSON.parse rejects; it also reports duplicate member names.
import { describe, expect, it } from "vitest";
import { parseStrictJson } from "./strict-json";

describe("parseStrictJson", () => {
  for (const text of [
    "0",
    "-0.5e-3",
    "1E+2",
    '"\\"\\\\\\/\\b\\f\\n\\r\\t\\u00e9\\ud83d\\ude80"',
    '"\\ud800"',
    "true",
    "false",
    "null",
    ' \t\r\n[ 1 , "a" , [ ] , { } ] ',
    '{"a":{"b":[{"c":null}]},"2":"x","b":"y"}',
    '"日本語 🚀"',
  ]) {
    it(`parses ${JSON.stringify(text)} as JSON.parse does`, () => {
      expect(parseStrictJson(text)).toEqual({
        ok: true,
        value: JSON.parse(text),
      });
    });
  }

  for (const text of [
    "",
    " ",
    "01",
    "1.",
    ".1",
    "+1",
    "0x1",
    "NaN",
    "Infinity",
    "'a'",
    '"a',
    '"\\x"',
    '"\\u12"',
    '"\u0001"',
    "[1,]",
    "[,1]",
    '{"a":1,}',
    '{"a" 1}',
    "{a:1}",
    "[1] [2]",
    "tru",
    "nulll",
    "[",
    "{",
  ]) {
    it(`rejects ${JSON.stringify(text)} as JSON.parse does`, () => {
      expect(() => JSON.parse(text)).toThrow();
      expect(parseStrictJson(text)).toEqual({
        ok: false,
        reason: "invalid-json",
      });
    });
  }

  it("reports a duplicate member name at any depth", () => {
    expect(parseStrictJson('[{"a":1,"b":{"c":1,"c":2}}]')).toEqual({
      ok: false,
      reason: "duplicate-member",
      name: "c",
    });
  });

  it("builds objects without a prototype", () => {
    const result = parseStrictJson('{"__proto__":{"polluted":true}}');
    if (!result.ok) throw new Error(result.reason);
    expect(Object.getPrototypeOf(result.value)).toBeNull();
    expect(Object.keys(result.value as object)).toEqual(["__proto__"]);
    expect(Object.hasOwn(result.value as object, "__proto__")).toBe(true);
  });
});

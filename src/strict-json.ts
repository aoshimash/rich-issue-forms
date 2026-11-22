// A JSON (RFC 8259) parser for untrusted text that, unlike `JSON.parse`,
// reports a duplicate member name instead of keeping the last one.
//
// It only parses: nothing in the text is evaluated. Objects are built without
// a prototype, so a member named `__proto__`, `constructor`, or `toString` is
// an ordinary own property and cannot change any other object. The parser
// keeps its own stack instead of recursing, so deeply nested input cannot
// exhaust the call stack.

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | JsonObject;

// An object without a prototype. Member order is the order of `Object.keys`,
// which puts integer-like names first; the parser does not preserve the order
// of the text.
export interface JsonObject {
  [name: string]: JsonValue;
}

export type JsonParseResult =
  | { ok: true; value: JsonValue }
  | { ok: false; reason: "invalid-json" }
  | { ok: false; reason: "duplicate-member"; name: string };

class Invalid extends Error {}

class Duplicate extends Error {
  constructor(readonly member: string) {
    super(`duplicate member "${member}"`);
  }
}

type Frame =
  | { kind: "array"; value: JsonValue[] }
  | { kind: "object"; value: JsonObject; seen: Set<string>; name: string };

export function parseStrictJson(text: string): JsonParseResult {
  try {
    return { ok: true, value: new Parser(text).parse() };
  } catch (error) {
    if (error instanceof Duplicate) {
      return { ok: false, reason: "duplicate-member", name: error.member };
    }
    if (error instanceof Invalid) return { ok: false, reason: "invalid-json" };
    throw error;
  }
}

class Parser {
  private index = 0;

  constructor(private readonly text: string) {}

  parse(): JsonValue {
    const stack: Frame[] = [];
    let result: JsonValue | undefined;
    // Each turn reads one value (or opens a container) and then closes every
    // container that ends after it.
    for (;;) {
      this.skipWhiteSpace();
      let value: JsonValue | undefined;
      const char = this.text[this.index];
      if (char === "{") {
        this.index++;
        const frame: Frame = {
          kind: "object",
          value: Object.create(null) as JsonObject,
          seen: new Set(),
          name: "",
        };
        this.skipWhiteSpace();
        if (this.text[this.index] === "}") {
          this.index++;
          value = frame.value;
        } else {
          frame.name = this.memberName(frame);
          stack.push(frame);
          continue;
        }
      } else if (char === "[") {
        this.index++;
        this.skipWhiteSpace();
        if (this.text[this.index] === "]") {
          this.index++;
          value = [];
        } else {
          stack.push({ kind: "array", value: [] });
          continue;
        }
      } else {
        value = this.scalar();
      }

      // Put the value into its container; close containers that end here.
      for (;;) {
        const frame = stack[stack.length - 1];
        if (frame === undefined) {
          result = value;
          break;
        }
        if (frame.kind === "array") frame.value.push(value);
        else frame.value[frame.name] = value;
        this.skipWhiteSpace();
        const next = this.text[this.index++];
        if (next === ",") {
          if (frame.kind === "object") {
            this.skipWhiteSpace();
            frame.name = this.memberName(frame);
          }
          break;
        }
        if (
          (frame.kind === "array" && next === "]") ||
          (frame.kind === "object" && next === "}")
        ) {
          stack.pop();
          value = frame.value;
          continue;
        }
        throw new Invalid();
      }
      if (result !== undefined) break;
    }
    this.skipWhiteSpace();
    if (this.index !== this.text.length) throw new Invalid();
    return result;
  }

  // Reads `"name"` and `:`, and rejects a name the object already has.
  private memberName(frame: Frame & { kind: "object" }): string {
    if (this.text[this.index] !== '"') throw new Invalid();
    const name = this.string();
    if (frame.seen.has(name)) throw new Duplicate(name);
    frame.seen.add(name);
    this.skipWhiteSpace();
    if (this.text[this.index++] !== ":") throw new Invalid();
    return name;
  }

  private scalar(): JsonValue {
    const text = this.text;
    const char = text[this.index];
    if (char === '"') return this.string();
    for (const [literal, value] of LITERALS) {
      if (text.startsWith(literal, this.index)) {
        this.index += literal.length;
        return value;
      }
    }
    NUMBER.lastIndex = this.index;
    const match = NUMBER.exec(text);
    if (match === null) throw new Invalid();
    this.index += match[0].length;
    return Number(match[0]);
  }

  private string(): string {
    const text = this.text;
    this.index++; // the opening quote
    let result = "";
    let start = this.index;
    for (;;) {
      const code = text.charCodeAt(this.index);
      if (Number.isNaN(code) || code < 0x20) throw new Invalid();
      if (code === 0x22) {
        result += text.slice(start, this.index);
        this.index++;
        return result;
      }
      if (code !== 0x5c) {
        this.index++;
        continue;
      }
      result += text.slice(start, this.index);
      const escaped = text[this.index + 1];
      if (escaped === "u") {
        const hex = text.slice(this.index + 2, this.index + 6);
        if (!/^[0-9A-Fa-f]{4}$/.test(hex)) throw new Invalid();
        result += String.fromCharCode(Number.parseInt(hex, 16));
        this.index += 6;
      } else {
        const unescaped =
          escaped === undefined ? undefined : ESCAPES.get(escaped);
        if (unescaped === undefined) throw new Invalid();
        result += unescaped;
        this.index += 2;
      }
      start = this.index;
    }
  }

  private skipWhiteSpace() {
    const text = this.text;
    for (;;) {
      const char = text[this.index];
      if (char !== " " && char !== "\t" && char !== "\n" && char !== "\r") {
        return;
      }
      this.index++;
    }
  }
}

const LITERALS: [string, JsonValue][] = [
  ["true", true],
  ["false", false],
  ["null", null],
];

// RFC 8259 section 6.
const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;

const ESCAPES = new Map([
  ['"', '"'],
  ["\\", "\\"],
  ["/", "/"],
  ["b", "\b"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
]);

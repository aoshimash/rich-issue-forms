// Checks shared by the site definition and form definitions.
import type { Path, Reporter } from "./lint-rules";
import { IDENTIFIER, isLocaleCode } from "./site-definition";

export type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function has(value: UnknownRecord, key: string): boolean {
  return Object.hasOwn(value, key);
}

// A YAML type name for messages.
export function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "a sequence";
  if (typeof value === "object") return "a mapping";
  return `a ${typeof value}`;
}

// Reports a value that is not a mapping. Returns whether it is one.
export function expectRecord(
  value: unknown,
  path: Path,
  reporter: Reporter,
): value is UnknownRecord {
  if (isRecord(value)) return true;
  reporter.report(
    "invalid-type",
    path,
    `expected a mapping, found ${describe(value)}`,
  );
  return false;
}

// Reports a missing required key. Returns whether the key is present.
export function expectKey(
  value: UnknownRecord,
  key: string,
  path: Path,
  reporter: Reporter,
): boolean {
  if (has(value, key)) return true;
  reporter.report("missing-key", path, `missing required key "${key}"`);
  return false;
}

// Reports a value that is not a non-empty sequence. Returns the sequence, or
// undefined if it is not one.
export function expectSequence(
  value: unknown,
  path: Path,
  reporter: Reporter,
): unknown[] | undefined {
  if (!Array.isArray(value)) {
    reporter.report(
      "invalid-type",
      path,
      `expected a sequence, found ${describe(value)}`,
    );
    return undefined;
  }
  if (value.length === 0) {
    reporter.report("empty-sequence", path, "expected a non-empty sequence");
    return undefined;
  }
  return value;
}

export function expectString(
  value: unknown,
  path: Path,
  reporter: Reporter,
): value is string {
  if (typeof value === "string") return true;
  reporter.report(
    "invalid-type",
    path,
    `expected a string, found ${describe(value)}${value === null || typeof value === "boolean" || typeof value === "number" ? "; quote the value" : ""}`,
  );
  return false;
}

export function checkIdentifier(
  value: unknown,
  path: Path,
  what: string,
  reporter: Reporter,
): value is string {
  if (typeof value === "string" && IDENTIFIER.test(value)) return true;
  reporter.report(
    "invalid-identifier",
    path,
    typeof value === "string"
      ? `${what} "${value}" must be lowercase ASCII letters and digits in groups joined by single hyphens`
      : `${what} must be a string, found ${describe(value)}; quote the value`,
  );
  return false;
}

export function checkLocale(
  value: unknown,
  path: Path,
  reporter: Reporter,
): value is string {
  if (isLocaleCode(value)) return true;
  reporter.report(
    "invalid-locale",
    path,
    typeof value === "string"
      ? `"${value}" is not a locale code`
      : `expected a locale code, found ${describe(value)}`,
  );
  return false;
}

// A localizable string: a plain string, or a mapping from locale code to text
// with a `default` key (docs/site-definition.md, Translations).
export function checkLocalizable(
  value: unknown,
  path: Path,
  reporter: Reporter,
): void {
  if (typeof value === "string") return;
  if (!isRecord(value)) {
    reporter.report(
      "invalid-type",
      path,
      `expected a string or a mapping from locale code to text, found ${describe(value)}`,
    );
    return;
  }
  if (!has(value, "default")) {
    reporter.report(
      "localizable-missing-default",
      path,
      'a localizable string written as a mapping must have the "default" key',
    );
  }
  for (const [key, text] of Object.entries(value)) {
    if (key !== "default" && !isLocaleCode(key)) {
      reporter.report(
        "invalid-locale",
        [...path, key],
        `"${key}" is not a locale code`,
        "key",
      );
    }
    expectString(text, [...path, key], reporter);
  }
}

// The text in the default locale of a localizable string, if it has one.
export function defaultText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (isRecord(value) && typeof value.default === "string")
    return value.default;
  return undefined;
}

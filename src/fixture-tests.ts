// Fixture tests (SPEC 6.6): runs a repository's case files, each a list of
// field values for one form with the result the issue check is expected to
// give them, and reports every case whose actual result differs.
// docs/fixture-tests.md defines the case file format and the output.
//
// Each case is checked through the issue check's draft path (checkDraft), so
// a case's actual result is exactly what `check-issue --draft` reports for its
// values. Case files are data: they are parsed as YAML and compared, never
// evaluated.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { LineCounter } from "yaml";
import { type Rule, rules } from "./evaluate";
import { createForm, type FormDefinition } from "./form";
import { checkDraft, type Finding } from "./issue-check";
import { formatPath, type Path } from "./lint-rules";
import { parseYamlDocument } from "./yaml";

// Why a case file, or a case in it, cannot be run as written.
export type InvalidReason =
  | "yaml-syntax"
  | "wrong-type"
  | "missing-member"
  | "unexpected-member"
  | "unknown-form"
  | "no-cases"
  | "duplicate-name"
  | "empty-expectation"
  | "unknown-rule"
  | "unknown-field"
  | "duplicate-violation";

// An expected or actual result: "pass", or the findings.
export type Outcome = "pass" | Finding[];

export type FixtureFinding =
  | {
      type: "difference";
      file: string;
      case: string;
      expected: Outcome;
      actual: Outcome;
    }
  | {
      type: "invalid-case-file";
      file: string;
      // Where in the file, as `cases[2].expect[0].rule`; `(root)` for the file.
      path: string;
      reason: InvalidReason;
      message: string;
    };

export type FixtureResult =
  | { result: "pass"; cases: number; findings: [] }
  | { result: "fail"; cases: number; findings: FixtureFinding[] };

// The rules a case may expect: those a draft can report (docs/issue-check.md,
// "Draft mode"). `not-normalized` and `fixed-value` concern a data block that
// was edited, which a draft never has.
const expectableRules: ReadonlySet<string> = new Set(rules);

const FILE_MEMBERS = ["form", "cases"] as const;
const CASE_MEMBERS = ["name", "values", "expect"] as const;
const VIOLATION_MEMBERS = ["field", "rule"] as const;
// A `check` violation also names its check (docs/custom-checks.md).
const CHECK_VIOLATION_MEMBERS = ["field", "rule", "check"] as const;

interface Case {
  name: string;
  values: Record<string, unknown>;
  expected: Outcome;
}

// The case files under `path`: the file itself, or every `.yaml` file
// directly in the directory, in name order. Throws when there is none.
export function caseFiles(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  const files = readdirSync(path)
    .filter(
      (name) => name.endsWith(".yaml") && statSync(join(path, name)).isFile(),
    )
    .sort()
    .map((name) => join(path, name));
  if (files.length === 0) throw new Error(`${path} has no case files`);
  return files;
}

// Runs every case of `files` against `forms`, which maps a form ID to a
// lint-clean definition. Problems in a case file are findings, not errors.
// Throws only when a file cannot be read or the check itself fails.
export function runFixtureTests(
  forms: ReadonlyMap<string, FormDefinition>,
  files: readonly string[],
): FixtureResult {
  const findings: FixtureFinding[] = [];
  let count = 0;
  for (const file of files) {
    const read = readCaseFile(forms, file, readFileSync(file, "utf8"));
    findings.push(...read.invalid);
    if (read.form === undefined) continue;
    for (const item of read.cases) {
      count++;
      const draft = checkDraft(forms, read.form, item.values);
      if (draft.result === "unidentified-form") {
        // The form is known, so the written body names it; the check does
        // not know why it does not and does not report a result.
        throw new Error(
          `the issue written for case ${item.name} names no form`,
        );
      }
      const actual: Outcome = draft.result === "pass" ? "pass" : draft.findings;
      if (!sameOutcome(item.expected, actual)) {
        findings.push({
          type: "difference",
          file,
          case: item.name,
          expected: item.expected,
          actual,
        });
      }
    }
  }
  return findings.length === 0
    ? { result: "pass", cases: count, findings: [] }
    : { result: "fail", cases: count, findings };
}

interface ReadCaseFile {
  // The form ID, when the file names a known form.
  form?: string;
  // The cases that can be run.
  cases: Case[];
  invalid: FixtureFinding[];
}

// Reads and validates one case file. A case with a problem is reported and
// not run; the other cases of the file still are.
export function readCaseFile(
  forms: ReadonlyMap<string, FormDefinition>,
  file: string,
  source: string,
): ReadCaseFile {
  const invalid: FixtureFinding[] = [];
  const report = (path: Path, reason: InvalidReason, message: string) =>
    invalid.push({
      type: "invalid-case-file",
      file,
      path: formatPath(path),
      reason,
      message,
    });
  const none = (): ReadCaseFile => ({ cases: [], invalid });

  const document = parseYamlDocument(source, new LineCounter());
  if (document.errors.length > 0) {
    const error = document.errors[0];
    report([], "yaml-syntax", error?.message.split("\n")[0] ?? "invalid YAML");
    return none();
  }
  let root: unknown;
  try {
    root = document.toJS();
  } catch (error) {
    // For example, aliases that expand too far.
    report(
      [],
      "yaml-syntax",
      error instanceof Error ? error.message : String(error),
    );
    return none();
  }
  if (!isMapping(root)) {
    report([], "wrong-type", "a case file is a mapping");
    return none();
  }
  if (!members(root, [], FILE_MEMBERS, report)) return none();

  const formId = root.form;
  if (typeof formId !== "string") {
    report(["form"], "wrong-type", "`form` is a form ID");
    return none();
  }
  const definition = forms.get(formId);
  if (definition === undefined) {
    report(["form"], "unknown-form", `no form definition declares ${formId}`);
    return none();
  }
  const list = root.cases;
  if (!Array.isArray(list)) {
    report(["cases"], "wrong-type", "`cases` is a sequence");
    return none();
  }
  if (list.length === 0) {
    report(["cases"], "no-cases", "`cases` has no case");
    return none();
  }

  const fieldNames = new Set(
    createForm(definition)
      .getAllQuestions()
      .map((question) => question.name),
  );
  const names = new Set<string>();
  const cases: Case[] = [];
  for (const [index, item] of list.entries()) {
    const at: Path = ["cases", index];
    const before = invalid.length;
    if (!isMapping(item)) {
      report(at, "wrong-type", "a case is a mapping");
      continue;
    }
    if (!members(item, at, CASE_MEMBERS, report)) continue;
    const { name, values, expect } = item;
    if (typeof name !== "string" || name.trim() === "") {
      report([...at, "name"], "wrong-type", "`name` is a non-empty string");
    } else if (names.has(name)) {
      report([...at, "name"], "duplicate-name", `two cases are named ${name}`);
    } else {
      names.add(name);
    }
    if (!isMapping(values)) {
      report([...at, "values"], "wrong-type", "`values` is a mapping");
    }
    const expected = readExpectation(
      expect,
      [...at, "expect"],
      fieldNames,
      report,
    );
    if (invalid.length > before || expected === undefined) continue;
    cases.push({
      name: name as string,
      values: copy(values as Record<string, unknown>),
      expected,
    });
  }
  return { form: formId, cases, invalid };
}

type Report = (path: Path, reason: InvalidReason, message: string) => void;

// `pass`, or a non-empty sequence of distinct violations by field and rule.
function readExpectation(
  expect: unknown,
  at: Path,
  fieldNames: ReadonlySet<string>,
  report: Report,
): Outcome | undefined {
  if (expect === "pass") return "pass";
  if (!Array.isArray(expect)) {
    report(at, "wrong-type", "`expect` is `pass` or a sequence of violations");
    return undefined;
  }
  if (expect.length === 0) {
    report(at, "empty-expectation", "an empty `expect` is written `pass`");
    return undefined;
  }
  const found: Finding[] = [];
  const seen = new Set<string>();
  let valid = true;
  for (const [index, item] of expect.entries()) {
    const path: Path = [...at, index];
    if (!isMapping(item)) {
      report(path, "wrong-type", "a violation is a mapping");
      valid = false;
      continue;
    }
    const allowed =
      item.rule === "check" ? CHECK_VIOLATION_MEMBERS : VIOLATION_MEMBERS;
    if (!members(item, path, allowed, report)) {
      valid = false;
      continue;
    }
    const { field, rule, check } = item;
    if (typeof field !== "string") {
      report([...path, "field"], "wrong-type", "`field` is a field name");
      valid = false;
      continue;
    }
    if (typeof rule !== "string") {
      report([...path, "rule"], "wrong-type", "`rule` is a rule identifier");
      valid = false;
      continue;
    }
    if (!expectableRules.has(rule)) {
      report(
        [...path, "rule"],
        "unknown-rule",
        `a draft reports no rule ${rule}`,
      );
      valid = false;
      continue;
    }
    if (rule !== "unknown-field" && !fieldNames.has(field)) {
      report(
        [...path, "field"],
        "unknown-field",
        `the form has no field ${field}`,
      );
      valid = false;
      continue;
    }
    if (rule === "unknown-field" && fieldNames.has(field)) {
      report(
        [...path, "field"],
        "unknown-field",
        `${field} is a field of the form, which unknown-field never names`,
      );
      valid = false;
      continue;
    }
    if (rule === "check" && typeof check !== "string") {
      report([...path, "check"], "wrong-type", "`check` is a check name");
      valid = false;
      continue;
    }
    const key = JSON.stringify([field, rule, check]);
    if (seen.has(key)) {
      report(
        path,
        "duplicate-violation",
        rule === "check"
          ? `${field}, ${rule}, and ${check} are listed twice`
          : `${field} and ${rule} are listed twice`,
      );
      valid = false;
      continue;
    }
    seen.add(key);
    found.push(
      rule === "check"
        ? { type: "violation", field, rule, check: check as string }
        : { type: "violation", field, rule: rule as Rule },
    );
  }
  return valid ? found : undefined;
}

// Reports missing and unexpected members; true when there is neither.
function members(
  value: Record<string, unknown>,
  at: Path,
  allowed: readonly string[],
  report: Report,
): boolean {
  let ok = true;
  for (const name of allowed) {
    if (!Object.hasOwn(value, name)) {
      report(at, "missing-member", `\`${name}\` is missing`);
      ok = false;
    }
  }
  for (const name of Object.keys(value)) {
    if (!allowed.includes(name)) {
      report([...at, name], "unexpected-member", `\`${name}\` is not a member`);
      ok = false;
    }
  }
  return ok;
}

// The expected and actual results are the same when both pass, or when they
// hold the same findings in any order. The issue check reports a field and a
// rule at most once, so the findings form a set.
function sameOutcome(expected: Outcome, actual: Outcome): boolean {
  if (expected === "pass" || actual === "pass") return expected === actual;
  if (expected.length !== actual.length) return false;
  const sorted = (findings: Finding[]) => findings.map(findingKey).sort();
  const [a, b] = [sorted(expected), sorted(actual)];
  return a.every((key, index) => key === b[index]);
}

// A finding's members as text, independent of their order.
function findingKey(finding: Finding): string {
  return JSON.stringify(
    Object.entries(finding).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The values as an object without a prototype, so that no member name of the
// file can refer to an inherited property.
function copy(values: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);
  for (const name of Object.keys(values)) result[name] = values[name];
  return result;
}

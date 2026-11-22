// The issue check (SPEC 6.4): decides, without a browser, whether an issue
// body or a draft's field values violate the rules of its form. It only reads
// and reports. Reading, comparing, and writing a body are src/issue-body.ts;
// evaluating values is src/evaluate.ts. docs/issue-check.md describes the
// result that the command prints.
import { evaluate, type Rule, rules } from "./evaluate";
import { createForm, type FormDefinition } from "./form";
import {
  compareParts,
  type Disagreement,
  type Malformation,
  normalizeText,
  readBody,
  readSections,
  UnwritableValueError,
  type WrittenIssue,
  writeIssue,
} from "./issue-body";

// Rules that src/evaluate.ts does not report: a fixed value that is not as
// declared, and a section of a body without a data block that names a label
// the field does not have, or names one twice.
export type CheckRule = Rule | "unknown-label" | "repeated-label";

export type Finding =
  | { type: "violation"; field: string; rule: CheckRule }
  // `fixedValue` is null for a `fixed` member without members in the data
  // block of a form that declares no fixed value.
  | { type: "violation"; fixedValue: string | null; rule: "fixed-value" }
  | ({ type: "disagreement" } & DisagreementFinding)
  | ({ type: "malformed-data-block" } & Malformation);

// What the output says about a disagreement: its reason and, for a value that
// cannot be rendered, the field. The expected human-readable part is left out.
type DisagreementFinding =
  | { reason: "trailing-text" }
  | { reason: "parts-differ" }
  | { reason: "unrenderable-value"; field: string };

export type UnidentifiedReason =
  // The body has no data block. A body without one (an issue created from an
  // emitted issue form, or written by hand) carries no form ID that the issue
  // check can read (SPEC section 12).
  | "no-data-block"
  // No form definition declares the form ID.
  | "unknown-form";

export type CheckResult =
  | { result: "pass"; form: string; findings: [] }
  | { result: "fail"; form: string | null; findings: Finding[] }
  | {
      result: "unidentified-form";
      form: string | null;
      reason: UnidentifiedReason;
      findings: [];
    };

// Checks an issue body against the form its data block names. `forms` maps a
// form ID to its definition. The body is untrusted: it is parsed, never
// evaluated. Throws, rather than passing the body, when a definition cannot be
// used (for example, a validator outside the supported subset).
export function checkBody(
  forms: ReadonlyMap<string, FormDefinition>,
  body: string,
): CheckResult {
  const read = readBody(body);
  if (read.kind === "no-data-block") {
    return unidentified(null, "no-data-block");
  }
  if (read.kind === "malformed-data-block") {
    // The form ID of a malformed data block is not read.
    const findings: Finding[] = [
      { type: "malformed-data-block", ...read.malformation },
    ];
    if (read.trailingText !== null) {
      findings.push({ type: "disagreement", reason: "trailing-text" });
    }
    return { result: "fail", form: null, findings };
  }
  const form = read.data.form;
  const definition = forms.get(form);
  if (definition === undefined) return unidentified(form, "unknown-form");

  const findings: Finding[] = [
    ...compareParts(definition, read).map(disagreement),
    ...evaluate(definition, normalizedValues(definition, read.data.fields)).map(
      (violation): Finding => ({ type: "violation", ...violation }),
    ),
    ...checkFixed(definition, read.data.fixed),
  ];
  return outcome(form, findings);
}

// Checks the human-readable part of a body without a data block against a
// form definition (SPEC 6.3, "Reading a body"). The command does not call it:
// such a body names no form, and checkBody reports it as unidentified. It is
// here for when SPEC section 12 settles how such an issue carries its form ID.
export function checkHumanReadablePart(
  definition: FormDefinition,
  humanReadablePart: string,
): Finding[] {
  const { sections, values } = readSections(definition, humanReadablePart);
  const violations: { field: string; rule: CheckRule }[] = [
    ...evaluate(definition, values),
  ];
  for (const section of sections) {
    if ("problem" in section) {
      violations.push({ field: section.name, rule: section.problem });
    }
  }
  return inRuleOrder(definition, violations).map((violation) => ({
    type: "violation",
    ...violation,
  }));
}

export type DraftResult = CheckResult & {
  // The issue title and body, written as the form site writes them; null when
  // the values cannot be written.
  issue: WrittenIssue | null;
};

// Draft mode (SPEC 6.4): checks field values for an issue that does not exist
// yet and writes its title and body. `values` has the shape of the data
// block's `fields` member. Text values are normalized first, as the form site
// does on completion (decision 27); the rules are then evaluated on them as
// given, so a value for a field that is not included is a violation. When they
// pass, the result is the check of the written body.
export function checkDraft(
  forms: ReadonlyMap<string, FormDefinition>,
  form: string,
  values: Readonly<Record<string, unknown>>,
): DraftResult {
  const definition = forms.get(form);
  if (definition === undefined) {
    return { ...unidentified(form, "unknown-form"), issue: null };
  }
  const normalized = normalizedValues(definition, values);
  const violations = evaluate(definition, normalized);
  let issue: WrittenIssue | null = null;
  try {
    issue = writeIssue(definition, normalized);
  } catch (error) {
    if (!(error instanceof UnwritableValueError)) throw error;
  }
  if (violations.length > 0) {
    return {
      result: "fail",
      form,
      findings: violations.map((violation) => ({
        type: "violation",
        ...violation,
      })),
      issue,
    };
  }
  if (issue === null) {
    // Values without a violation can be written; if not, the check does not
    // know why and does not pass them.
    throw new Error("values without a violation could not be written");
  }
  return { ...checkBody(forms, issue.body), issue };
}

// A copy of `values` in which the string value of each `text` and `comment`
// field is normalized (SPEC 6.3). Other members are kept as given. Rules are
// evaluated on normalized text values: the writer writes them, and the form
// site evaluates them on completion (decision 27). A data block edited by hand
// can hold a value that is not normalized; it is evaluated as the
// human-readable part written from it shows it.
function normalizedValues(
  definition: FormDefinition,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const copy: Record<string, unknown> = Object.create(null);
  for (const name of Object.keys(values)) copy[name] = values[name];
  for (const question of createForm(definition).getAllQuestions()) {
    const type = question.getType();
    const value = copy[question.name];
    if (
      (type === "text" || type === "comment") &&
      Object.hasOwn(copy, question.name) &&
      typeof value === "string"
    ) {
      copy[question.name] = normalizeText(value);
    }
  }
  return copy;
}

// docs/form-definition.md, "Fixed values": the `fixed` member MUST consist of
// exactly the declared names with the declared values, in any order.
// Violations come in the order of `fixedValues`, then extra members in the
// order of the member.
function checkFixed(
  definition: FormDefinition,
  fixed: Readonly<Record<string, unknown>> | undefined,
): Finding[] {
  const declared = definition.fixedValues ?? [];
  const found: Finding[] = [];
  const add = (fixedValue: string | null) =>
    found.push({ type: "violation", fixedValue, rule: "fixed-value" });
  for (const { name, value } of declared) {
    if (
      fixed === undefined ||
      !Object.hasOwn(fixed, name) ||
      fixed[name] !== value
    ) {
      add(name);
    }
  }
  if (fixed !== undefined) {
    const names = Object.keys(fixed);
    for (const name of names) {
      if (!declared.some((item) => item.name === name)) add(name);
    }
    if (declared.length === 0 && names.length === 0) add(null);
  }
  return found;
}

function disagreement(found: Disagreement): Finding {
  return found.reason === "unrenderable-value"
    ? { type: "disagreement", reason: found.reason, field: found.field }
    : { type: "disagreement", reason: found.reason };
}

// The order of the rules of one field (docs/issue-check-rules.md): that of
// src/evaluate.ts, with the label rules after `not-a-choice`.
const ruleOrder: readonly CheckRule[] = rules.flatMap((rule): CheckRule[] =>
  rule === "not-a-choice" ? [rule, "unknown-label", "repeated-label"] : [rule],
);

// Declared fields in declaration order, then other names in the order given;
// the rules of one field in ruleOrder. Array sorting is stable.
function inRuleOrder<T extends { field: string; rule: CheckRule }>(
  definition: FormDefinition,
  violations: T[],
): T[] {
  const names = createForm(definition)
    .getAllQuestions()
    .map((question) => question.name);
  const position = (name: string) => {
    const index = names.indexOf(name);
    return index === -1 ? names.length : index;
  };
  return [...violations].sort(
    (a, b) =>
      position(a.field) - position(b.field) ||
      ruleOrder.indexOf(a.rule) - ruleOrder.indexOf(b.rule),
  );
}

function outcome(form: string, findings: Finding[]): CheckResult {
  return findings.length === 0
    ? { result: "pass", form, findings: [] }
    : { result: "fail", form, findings };
}

function unidentified(
  form: string | null,
  reason: UnidentifiedReason,
): CheckResult {
  return { result: "unidentified-form", form, reason, findings: [] };
}

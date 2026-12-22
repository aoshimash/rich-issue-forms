// The issue check (SPEC 6.4): decides, without a browser, whether an issue
// body or a draft's field values violate the rules of its form. It only reads
// and reports. Reading, comparing, and writing a body are src/issue-body.ts;
// evaluating values is src/evaluate.ts. docs/issue-check.md describes the
// result that the command prints.
import { evaluate, type Rule, type Violation } from "./evaluate";
import { createForm, type FormDefinition } from "./form";
import {
  compareParts,
  type Disagreement,
  fieldsOf,
  type Malformation,
  readBody,
  readFormIdSection,
  readSections,
  UnwritableValueError,
  type WrittenIssue,
  writeIssue,
} from "./issue-body";
import { IDENTIFIER } from "./site-definition";
import { normalizeText } from "./text";

// Rules that src/evaluate.ts does not report: a `text` or `comment` value in
// the data block that is not normalized (SPEC 6.3), which no writer writes;
// and, in a body without a data block, a choice section that names a label
// the field does not have, or names one twice (SPEC 6.3, "Reading a body").
export type CheckRule =
  | Rule
  | "not-normalized"
  | "unknown-label"
  | "repeated-label";

export type Finding =
  // `check` is the check name, for the rule `check` only.
  | { type: "violation"; field: string; rule: CheckRule; check?: string }
  // `fixedValue` is null for a `fixed` member without members in the data
  // block of a form that declares no fixed value.
  | { type: "violation"; fixedValue: string | null; rule: "fixed-value" }
  | ({ type: "disagreement" } & DisagreementFinding)
  // In a body without a data block: text before the first section of a
  // field, which belongs to no field.
  | { type: "unread-text" }
  | ({ type: "malformed-data-block" } & Malformation);

// What the output says about a disagreement: its reason and, for a value that
// cannot be rendered, the field. The expected human-readable part is left out.
type DisagreementFinding =
  | { reason: "trailing-text" }
  | { reason: "parts-differ" }
  | { reason: "unrenderable-value"; field: string };

export type UnidentifiedReason =
  // The body has neither a data block nor a form ID section (SPEC 6.3).
  | "no-data-block"
  // The body has no data block, and the value of its form ID section is not
  // a form ID: for example, more sections follow the last `### Form ID` line.
  | "invalid-form-id-section"
  // No form definition declares the form ID of the data block or of the form
  // ID section.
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

// Checks an issue body against the form that its data block, or in a body
// without one its form ID section, names. `forms` maps a form ID to its
// definition. The body is untrusted: it is parsed, never evaluated. Throws,
// rather than passing the body, when a definition cannot be used (for example,
// a validator outside the supported subset).
export function checkBody(
  forms: ReadonlyMap<string, FormDefinition>,
  body: string,
): CheckResult {
  const read = readBody(body);
  if (read.kind === "no-data-block") {
    return checkSections(forms, read.humanReadablePart);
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
    ...notNormalized(definition, read.data.fields),
    ...checkFixed(definition, read.data.fixed),
  ];
  return outcome(form, findings);
}

// Evaluates the values read from sections. An empty section of a field that is
// not an included field is read as absent (SPEC 6.3), which only the evaluation
// can tell.
function evaluateSections(
  definition: FormDefinition,
  values: Readonly<Record<string, unknown>>,
): Violation[] {
  const violations = evaluate(definition, values);
  const absent = new Set(
    violations
      .filter(
        ({ field, rule }) => rule === "not-included" && values[field] === null,
      )
      .map(({ field }) => field),
  );
  if (absent.size === 0) return violations;
  const present: Record<string, unknown> = Object.create(null);
  for (const name of Object.keys(values)) {
    if (!absent.has(name)) present[name] = values[name];
  }
  return evaluate(definition, present);
}

// A body without a data block (SPEC 6.3, "Reading a body"): the form is the
// one its form ID section names, and the values are read from its sections.
// An empty section is left out, so an empty section of a field that is not an
// included field is read as absent, and a non-empty one is `not-included`.
// Such a body carries no fixed values, so none is checked: the form
// definition supplies them (docs/issue-check.md).
function checkSections(
  forms: ReadonlyMap<string, FormDefinition>,
  humanReadablePart: string,
): CheckResult {
  const section = readFormIdSection(humanReadablePart);
  if (section === null) return unidentified(null, "no-data-block");
  const form = section.value;
  if (!IDENTIFIER.test(form)) {
    return unidentified(null, "invalid-form-id-section");
  }
  const definition = forms.get(form);
  if (definition === undefined) return unidentified(form, "unknown-form");

  const read = readSections(definition, section.sectionsPart);
  const violations: Finding[] = [
    ...read.sections.flatMap((found): Finding[] =>
      "problem" in found
        ? [{ type: "violation", field: found.name, rule: found.problem }]
        : [],
    ),
    ...evaluateSections(definition, read.values).map(
      (violation): Finding => ({ type: "violation", ...violation }),
    ),
  ];
  // In the order in which the definition declares the fields; for one field,
  // the label rule first (Array.prototype.sort is stable). Every value read
  // is a field's, so no violation names an unknown field.
  const order = new Map(
    fieldsOf(definition).map((field, index) => [field.name, index]),
  );
  const position = (finding: Finding) =>
    "field" in finding ? (order.get(finding.field) ?? -1) : -1;
  violations.sort((a, b) => position(a) - position(b));
  const findings: Finding[] = [
    ...(read.leadingText === null ? [] : [{ type: "unread-text" } as const]),
    ...violations,
  ];
  return outcome(form, findings);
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
// can hold a value that is not normalized; checkBody evaluates it as the
// human-readable part written from it shows it, and reports it.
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

// The `text` and `comment` fields whose string value in the data block is not
// its normalized value, in declaration order. The rules are evaluated on the
// normalized value, which the human-readable part shows; a consumer that reads
// the data block would read another value, so the body does not pass.
function notNormalized(
  definition: FormDefinition,
  fields: Readonly<Record<string, unknown>>,
): Finding[] {
  const found: Finding[] = [];
  for (const question of createForm(definition).getAllQuestions()) {
    const type = question.getType();
    const name = question.name;
    if (type !== "text" && type !== "comment") continue;
    if (!Object.hasOwn(fields, name)) continue;
    const value = fields[name];
    if (typeof value === "string" && normalizeText(value) !== value) {
      found.push({ type: "violation", field: name, rule: "not-normalized" });
    }
  }
  return found;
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

// The parity test of SPEC 6.6 (c) (decision 38): for each form that emits an
// issue form, and for the values of each of its fixture-test cases, compares
// the sections the form site writes (src/issue-body.ts, the one writer) with
// the sections GitHub writes for the same values through the committed
// emitted issue form (src/github-issue-form.ts, a model tied to captures).
// docs/parity-test.md says what it compares and what it cannot show.
//
// The intended differences of SPEC 6.3 and 6.5 are not entered, so they never
// show: choices are selected in the order of the choice list, text is entered
// as the form site writes it (normalized), a field that is not an included
// field is left empty and its section is not compared, and the `Form ID`
// element is not compared.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { FormDefinition } from "./definition";
import { type FixtureFinding, readCaseFile } from "./fixture-tests";
import {
  type ElementInput,
  githubSection,
  InvalidIssueFormError,
  type IssueFormElement,
  modeledKind,
  NotModeledError,
  readIssueForm,
} from "./github-issue-form";
import {
  fieldsOf,
  UnwritableValueError,
  type WrittenSection,
  writeSections,
} from "./issue-body";
import {
  FORM_ID_ELEMENT_ID,
  issueFormDir,
  issueFormFileName,
} from "./issue-form";

export type ParityFinding =
  | Extract<FixtureFinding, { type: "invalid-case-file" }>
  // A form that emits an issue form has no case in the cases path, so
  // nothing about it was compared.
  | { type: "no-cases"; form: string }
  // The emitted issue form of the form cannot be read.
  | {
      type: "unreadable-issue-form";
      form: string;
      file: string;
      message: string;
    }
  // The emitted issue form's elements do not match the form's fields.
  | {
      type: "element";
      form: string;
      file: string;
      reason: "missing" | "unexpected" | "order" | "not-modeled";
      // The field, for `missing`; the element's id, for the others; null for
      // `order`, and for an element without an id.
      id: string | null;
    }
  // For the values of a case, the section GitHub writes for a field differs
  // from the one the form site writes, or the value cannot be entered in the
  // field's element at all (`actual` null).
  | {
      type: "difference";
      file: string;
      case: string;
      field: string;
      expected: string;
      actual: string | null;
      message?: string;
    };

export interface ParityResult {
  result: "pass" | "fail";
  // The forms compared: those that emit an issue form and have cases.
  forms: number;
  // The cases compared.
  cases: number;
  // Cases whose values the form site cannot write (a value of the wrong type,
  // a choice the field does not have), so there are no sections to compare.
  notWritable: number;
  findings: ParityFinding[];
}

// Runs the parity test over the case files `files` for the forms in `forms`,
// lint-clean definitions by form ID, whose emitted issue forms are read from
// the repository of `definitionsDir`. Throws only when a file cannot be read
// or the check itself fails.
export function runParityTest(
  definitionsDir: string,
  forms: ReadonlyMap<string, FormDefinition>,
  files: readonly string[],
): ParityResult {
  const findings: ParityFinding[] = [];
  const caseLists = new Map<string, { file: string; cases: Case[] }[]>();
  for (const file of files) {
    const read = readCaseFile(forms, file, readFileSync(file, "utf8"));
    for (const finding of read.invalid) {
      if (finding.type === "invalid-case-file") findings.push(finding);
    }
    if (read.form === undefined) continue;
    const lists = caseLists.get(read.form) ?? [];
    lists.push({ file, cases: read.cases });
    caseLists.set(read.form, lists);
  }
  const result: ParityResult = {
    result: "pass",
    forms: 0,
    cases: 0,
    notWritable: 0,
    findings,
  };
  for (const [formId, definition] of forms) {
    if (definition.emitIssueForm !== true) continue;
    const lists = caseLists.get(formId) ?? [];
    if (lists.every((list) => list.cases.length === 0)) {
      findings.push({ type: "no-cases", form: formId });
      continue;
    }
    const file = join(issueFormDir(definitionsDir), issueFormFileName(formId));
    let elements: IssueFormElement[];
    try {
      if (!existsSync(file) || !statSync(file).isFile()) {
        throw new InvalidIssueFormError("the file does not exist");
      }
      elements = readIssueForm(readFileSync(file, "utf8"));
    } catch (error) {
      if (!(error instanceof InvalidIssueFormError)) throw error;
      findings.push({
        type: "unreadable-issue-form",
        form: formId,
        file,
        message: error.message,
      });
      continue;
    }
    result.forms++;
    const compared = result.cases;
    const byField = compareElements(
      definition,
      elements,
      formId,
      file,
      findings,
    );
    for (const list of lists) {
      for (const item of list.cases) {
        let sections: WrittenSection[];
        try {
          sections = writeSections(definition, item.values);
        } catch (error) {
          if (!(error instanceof UnwritableValueError)) throw error;
          result.notWritable++;
          continue;
        }
        result.cases++;
        findings.push(
          ...compareSections(sections, byField, list.file, item.name),
        );
      }
    }
    // Every case had values the form site cannot write: nothing compared.
    if (result.cases === compared) {
      findings.push({ type: "no-cases", form: formId });
    }
  }
  if (findings.length > 0) result.result = "fail";
  return result;
}

type Case = ReturnType<typeof readCaseFile>["cases"][number];

// Matches the elements that write a section with the form's fields, by id
// (the emitter writes each field's name as its element's id). Reports what
// does not match, and returns the element of each field the model can
// reproduce.
function compareElements(
  definition: FormDefinition,
  elements: readonly IssueFormElement[],
  form: string,
  file: string,
  findings: ParityFinding[],
): Map<string, IssueFormElement> {
  const report = (
    reason: "missing" | "unexpected" | "order" | "not-modeled",
    id: string | null,
  ) => findings.push({ type: "element", form, file, reason, id });
  const names = fieldsOf(definition).map((field) => field.name);
  const byField = new Map<string, IssueFormElement>();
  const order: string[] = [];
  for (const element of elements) {
    if (element.type === "markdown") continue;
    // The form ID section is not part of the comparison (SPEC 6.5).
    if (element.id === FORM_ID_ELEMENT_ID) continue;
    const id = element.id ?? null;
    // An element that is not a field writes a section in every issue, which a
    // reader takes as part of the section before it.
    if (id === null || !names.includes(id) || byField.has(id)) {
      report("unexpected", id);
      continue;
    }
    order.push(id);
    try {
      modeledKind(element);
      byField.set(id, element);
    } catch (error) {
      if (!(error instanceof NotModeledError)) throw error;
      report("not-modeled", id);
    }
  }
  for (const name of names) {
    if (!order.includes(name)) report("missing", name);
  }
  // A reader finds the sections in the order the definition declares the
  // fields (SPEC 6.3).
  const declared = names.filter((name) => order.includes(name));
  if (declared.some((name, index) => order[index] !== name)) {
    report("order", null);
  }
  return byField;
}

// For one case, the section GitHub writes for each included field, entered
// with the value the form site writes, against the form site's section.
function compareSections(
  sections: readonly WrittenSection[],
  byField: ReadonlyMap<string, IssueFormElement>,
  file: string,
  name: string,
): ParityFinding[] {
  const found: ParityFinding[] = [];
  for (const { field, value, text } of sections) {
    const element = byField.get(field.name);
    // Missing or not modeled: reported once for the form.
    if (element === undefined) continue;
    const difference = {
      type: "difference" as const,
      file,
      case: name,
      field: field.name,
      expected: text,
    };
    let actual: string | null;
    try {
      actual = githubSection(element, input(field, value));
    } catch (error) {
      if (!(error instanceof NotModeledError)) throw error;
      found.push({ ...difference, actual: null, message: error.message });
      continue;
    }
    if (actual !== text) found.push({ ...difference, actual });
  }
  return found;
}

// What the requester enters in GitHub's form for the value the form site
// writes: the normalized text, or the labels of the chosen choices in the
// order of the choice list. For an empty value, the element cleared.
function input(
  field: WrittenSection["field"],
  value: WrittenSection["value"],
): ElementInput {
  if (field.type === "text" || field.type === "comment") {
    return value === null ? "" : String(value);
  }
  if (value === null) return [];
  const chosen = Array.isArray(value) ? value : [value];
  return field.choices
    .filter((choice) => chosen.includes(choice.value))
    .map((choice) => choice.label);
}

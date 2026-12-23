// A model of the body GitHub writes for an issue created from an issue form
// through its web UI, for the parity test (SPEC 6.6 (c), decision 38). GitHub
// does not document this layout (SPEC 10); every rule below is one observed in
// the captures under fixtures/github-issue-forms/, and src/github-issue-form.test.ts
// reproduces those captures byte for byte. The model is only as true as they
// are. It covers the elements the emitter writes (src/issue-form.ts) and
// `markdown`, and refuses every other element rather than guess its layout.
import { parse } from "yaml";
import { codeBlock } from "./issue-body";
import { normalizeFieldText } from "./text";

// One element of an issue form's `body`, as far as the model reads it.
export interface IssueFormElement {
  type: string;
  // Absent for `markdown`, which needs none.
  id?: string;
  // Absent for `markdown`.
  label?: string;
  // `dropdown` only.
  options: string[];
  multiple: boolean;
  // `textarea` with `render`.
  render?: string;
  // `input` and `textarea`: the pre-filled `value`.
  value?: string;
  // `dropdown`: the option selected by `default`.
  defaultOption?: string;
  // `validations.required`.
  required: boolean;
}

// An issue form that cannot be read as one.
export class InvalidIssueFormError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidIssueFormError";
  }
}

// Reads the `body` of an issue form. GitHub reads issue forms as YAML 1.1,
// where an unquoted `yes` is a boolean; so does this, so that a label GitHub
// would not read as a string is refused here too. The file is data: it is
// parsed, never evaluated.
export function readIssueForm(text: string): IssueFormElement[] {
  let root: unknown;
  try {
    root = parse(text, { version: "1.1" });
  } catch (error) {
    throw new InvalidIssueFormError(
      `not valid YAML: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`,
    );
  }
  const body = (root as { body?: unknown } | null)?.body;
  if (!Array.isArray(body)) {
    throw new InvalidIssueFormError("`body` is not a sequence");
  }
  return body.map((item: unknown, index) => {
    const where = `body[${index}]`;
    if (typeof item !== "object" || item === null) {
      throw new InvalidIssueFormError(`${where} is not a mapping`);
    }
    const { type, id, attributes, validations } = item as Record<
      string,
      unknown
    >;
    if (typeof type !== "string") {
      throw new InvalidIssueFormError(`${where}.type is not a string`);
    }
    if (id !== undefined && typeof id !== "string") {
      throw new InvalidIssueFormError(`${where}.id is not a string`);
    }
    const attrs = (attributes ?? {}) as Record<string, unknown>;
    const { label, options, multiple, render, value } = attrs;
    if (type !== "markdown" && typeof label !== "string") {
      throw new InvalidIssueFormError(
        `${where}.attributes.label is not a string`,
      );
    }
    if (
      options !== undefined &&
      type === "dropdown" &&
      !(
        Array.isArray(options) &&
        options.every((option) => typeof option === "string")
      )
    ) {
      throw new InvalidIssueFormError(
        `${where}.attributes.options is not a sequence of strings`,
      );
    }
    const element: IssueFormElement = {
      type,
      options: type === "dropdown" ? ((options as string[]) ?? []) : [],
      multiple: multiple === true,
      required:
        (validations as { required?: unknown } | null | undefined)?.required ===
        true,
    };
    if (id !== undefined) element.id = id;
    if (typeof label === "string") element.label = label;
    if (render !== undefined) element.render = String(render);
    if (value !== undefined && (type === "input" || type === "textarea")) {
      if (typeof value !== "string") {
        throw new InvalidIssueFormError(
          `${where}.attributes.value is not a string`,
        );
      }
      element.value = value;
    }
    if (attrs.default !== undefined && type === "dropdown") {
      const option = element.options[attrs.default as number];
      if (!Number.isInteger(attrs.default) || option === undefined) {
        throw new InvalidIssueFormError(
          `${where}.attributes.default is not the index of an option`,
        );
      }
      element.defaultOption = option;
    }
    return element;
  });
}

// What the requester entered in an element: the text of an `input` or
// `textarea`, as typed (`""` for one cleared); the options selected in a
// `dropdown`, in the order of selection (`[]` for none). `undefined` for an
// element left at its initial state: an `input` or `textarea` holds its
// `value`, a `dropdown` the option of its `default`, and a required
// single-selection `dropdown` without `default` its first option
// (issue-template-output/sample-web-ui.md: Region, left as shown).
export type ElementInput = string | string[] | undefined;

// An element the model does not reproduce, or an input that cannot be entered
// in it (an option it does not have, or more than one option in a
// single-selection `dropdown`).
export class NotModeledError extends Error {
  constructor(
    readonly reason: "element-not-modeled" | "cannot-enter",
    message: string,
  ) {
    super(message);
    this.name = "NotModeledError";
  }
}

// The kinds of element the model reproduces; null for an element that writes
// no section. Throws NotModeledError for any other.
export function modeledKind(
  element: IssueFormElement,
): "text" | "single" | "multiple" | null {
  switch (element.type) {
    // Displayed but not submitted (bodies/*.md: every-element.yml's markdown
    // element is in none of them).
    case "markdown":
      return null;
    case "input":
      return "text";
    case "textarea":
      return "text";
    case "dropdown":
      return element.multiple ? "multiple" : "single";
  }
  throw new NotModeledError(
    "element-not-modeled",
    `a ${element.type} element is not modeled`,
  );
}

// The section GitHub writes for one element: `### <label>`, an empty line, and
// the value. Null for an element that writes none.
export function githubSection(
  element: IssueFormElement,
  input: ElementInput,
): string | null {
  const kind = modeledKind(element);
  if (kind === null) return null;
  return `### ${element.label}\n\n${githubValue(element, kind, input)}`;
}

function githubValue(
  element: IssueFormElement,
  kind: "text" | "single" | "multiple",
  input: ElementInput,
): string {
  if (kind === "text") {
    if (Array.isArray(input)) {
      throw new NotModeledError("cannot-enter", "options for a text element");
    }
    const text = input ?? element.value ?? "";
    // An `input` is one line; no capture has a line break typed into one.
    if (element.type === "input" && /[\n\r]/.test(text)) {
      throw new NotModeledError("cannot-enter", "a line break in an input");
    }
    // GitHub removes the fences in the value and the white space at its ends
    // (bodies/backticks-in-code.md, bodies/surrounding-white-space.md), and
    // writes the code block around an empty value too (bodies/all-empty.md).
    if (element.type === "textarea" && element.render !== undefined) {
      return codeBlock(
        element.render,
        normalizeFieldText(text, element.render),
      );
    }
    // As typed: GitHub neither trims nor escapes, and white space only is
    // written as it is (bodies/surrounding-white-space.md,
    // bodies/white-space-only.md, bodies/markdown-and-html.md). A pre-filled
    // `value` is written unless changed, and cleared is `_No response_`
    // (form-id/untouched.md, form-id/values-removed.md). Empty is
    // `_No response_` (bodies/all-empty.md).
    return text === "" ? NO_RESPONSE : text;
  }
  const selected = input ?? initialSelection(element, kind);
  if (!Array.isArray(selected)) {
    throw new NotModeledError("cannot-enter", "text for a dropdown");
  }
  for (const option of selected) {
    if (!element.options.includes(option)) {
      throw new NotModeledError(
        "cannot-enter",
        `the dropdown has no option ${JSON.stringify(option)}`,
      );
    }
  }
  if (new Set(selected).size !== selected.length) {
    throw new NotModeledError("cannot-enter", "an option selected twice");
  }
  if (kind === "single") {
    if (selected.length === 0 && element.defaultOption !== undefined) {
      // The web UI offers no way to clear it (form-id/values-removed.md).
      throw new NotModeledError(
        "cannot-enter",
        "no option for a dropdown with a default, which cannot be cleared",
      );
    }
    if (selected.length === 0 && element.required) {
      // Shown with its first option selected; whether None can be selected
      // again was not captured.
      throw new NotModeledError(
        "cannot-enter",
        "no option for a required dropdown, which is shown with its first option selected",
      );
    }
    if (selected.length > 1) {
      throw new NotModeledError(
        "cannot-enter",
        "more than one option for a single-selection dropdown",
      );
    }
    // Nothing selected is `None` (bodies/all-empty.md).
    return selected[0] ?? NONE;
  }
  // In the order of selection, joined by `, ` (bodies/multiple-*-order.md);
  // nothing selected is `_No response_` (bodies/all-empty.md).
  return selected.length === 0 ? NO_RESPONSE : selected.join(", ");
}

function initialSelection(
  element: IssueFormElement,
  kind: "single" | "multiple",
): string[] {
  if (element.defaultOption !== undefined) return [element.defaultOption];
  const first = element.options[0];
  if (kind === "single" && element.required && first !== undefined) {
    return [first];
  }
  return [];
}

const NO_RESPONSE = "_No response_";
const NONE = "None";

// The body GitHub writes: the sections of the elements in order, separated by
// an empty line, with no line break at the end (every capture).
export function githubBody(
  elements: readonly IssueFormElement[],
  inputs: ReadonlyMap<string, ElementInput>,
): string {
  return elements
    .map((element) =>
      githubSection(
        element,
        element.id === undefined ? undefined : inputs.get(element.id),
      ),
    )
    .filter((section) => section !== null)
    .join("\n\n");
}

// The model of GitHub's output against every capture it claims to cover
// (decision 38): each section it reproduces must equal the captured section
// byte for byte. The values are those listed in
// fixtures/github-issue-forms/README.md for each capture. A section of an
// element the model does not reproduce (`checkboxes`, `upload`) is skipped, and the next one is looked for after it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type ElementInput,
  githubBody,
  githubSection,
  InvalidIssueFormError,
  type IssueFormElement,
  modeledKind,
  NotModeledError,
  readIssueForm,
} from "./github-issue-form";

function fixture(path: string): string {
  return readFileSync(
    new URL(`../fixtures/github-issue-forms/${path}`, import.meta.url),
    "utf8",
  );
}

function covered(element: IssueFormElement): boolean {
  try {
    modeledKind(element);
    return true;
  } catch {
    return false;
  }
}

// Walks the capture section by section. Returns how many sections the model
// reproduced; fails on the first that differs.
function compareWithCapture(
  elements: IssueFormElement[],
  inputs: Record<string, ElementInput>,
  captured: string,
): number {
  const submitted = elements.filter((element) => element.type !== "markdown");
  let at = 0;
  let reproduced = 0;
  submitted.forEach((element, index) => {
    const next = submitted[index + 1];
    const end =
      next === undefined
        ? captured.length
        : captured.indexOf(`\n\n### ${next.label}\n\n`, at);
    expect(end, `the section after ${element.label}`).toBeGreaterThan(at);
    const section = captured.slice(at, end);
    if (covered(element)) {
      expect(
        githubSection(element, inputs[element.id as string]),
        `section ${element.label}`,
      ).toBe(section);
      reproduced++;
    } else {
      expect(section.startsWith(`### ${element.label}\n\n`)).toBe(true);
    }
    at = end + 2;
  });
  expect(at).toBe(captured.length + 2);
  return reproduced;
}

describe("the model reproduces the captures", () => {
  const everyElement = readIssueForm(fixture("every-element.yml"));
  const captures: [string, Record<string, ElementInput>][] = [
    ["all-empty", {}],
    [
      "all-filled",
      {
        "single-line": "Single line value",
        "multi-line": "First line\nSecond line",
        "multi-line-rendered": "echo one\necho two",
        "single-choice": ["Beta"],
        "multiple-choice": ["Red", "Blue"],
      },
    ],
    ["all-chosen", { "multiple-choice": ["Red", "Green", "Blue"] }],
    ["multiple-reverse-order", { "multiple-choice": ["Blue", "Green", "Red"] }],
    ["multiple-mixed-order", { "multiple-choice": ["Blue", "Red", "Green"] }],
    [
      "surrounding-white-space",
      {
        "single-line": "  two spaces before and after  ",
        "multi-line": "\n\n  indented first line\nsecond line  \n\n",
        "multi-line-rendered": "\n\n  echo one\necho two  \n\n",
      },
    ],
    [
      "white-space-only",
      {
        "single-line": "   ",
        "multi-line": "\n \n",
        "multi-line-rendered": "  \n\n",
      },
    ],
    [
      "markdown-and-html",
      {
        "single-line": "**bold** <i>tag</i> &amp; ### Label",
        "multi-line": [
          "# Heading",
          "- list item",
          "*emphasis* and **strong**",
          "```",
          "fenced line",
          "```",
          "### Input",
          "<b>tag</b> &amp; &lt;entity&gt;",
          "<details><summary>Summary</summary>Hidden</details>",
        ].join("\n"),
        "multi-line-rendered": [
          "echo '<b>tag</b> &amp;'",
          "```",
          "# not a heading",
        ].join("\n"),
      },
    ],
    [
      "backticks-in-code",
      {
        "multi-line-rendered": [
          "before ``` after",
          "````",
          "~~~",
          "  ```  ",
          "end",
        ].join("\n"),
      },
    ],
  ];
  it.each(captures)("bodies/%s.md", (name, inputs) => {
    // Input, Textarea, Textarea with render, Dropdown, Dropdown with multiple.
    expect(
      compareWithCapture(everyElement, inputs, fixture(`bodies/${name}.md`)),
    ).toBe(5);
  });

  const candidates = readIssueForm(fixture("form-id/form-id-candidates.yml"));
  it("form-id/untouched.md", () => {
    // The pre-filled values, left as they are.
    const inputs = {
      "form-id-input": "sample-form",
      "form-id-textarea": "sample-form",
      "form-id-code": "sample-form",
      "form-id-dropdown": ["sample-form"],
    };
    expect(
      compareWithCapture(candidates, inputs, fixture("form-id/untouched.md")),
    ).toBe(5);
  });
  it("form-id/untouched.md, every element at its initial state", () => {
    expect(
      compareWithCapture(candidates, {}, fixture("form-id/untouched.md")),
    ).toBe(5);
  });
  it("form-id/values-removed.md", () => {
    // Each text cleared; the dropdown clicked, which keeps its option.
    const inputs = {
      "form-id-input": "",
      "form-id-textarea": "",
      "form-id-code": "",
      "form-id-dropdown": ["sample-form"],
    };
    expect(
      compareWithCapture(
        candidates,
        inputs,
        fixture("form-id/values-removed.md"),
      ),
    ).toBe(5);
  });
  it("form-id/issue-type.md, whole", () => {
    const elements = readIssueForm(fixture("form-id/issue-type.yml"));
    expect(githubBody(elements, new Map())).toBe(
      fixture("form-id/issue-type.md"),
    );
  });

  // The sample form's emitted issue form, as it was captured.
  it("issue-template-output/sample-web-ui.md, whole", () => {
    const elements = readIssueForm(
      fixture("issue-template-output/sample-issue-form.yml"),
    );
    const inputs = new Map<string, ElementInput>([
      ["project", "web"],
      ["stage", ["Staging"]],
      ["environmentName", "web-staging"],
      // Region and Form ID left as shown: the first option of a required
      // dropdown, and the default.
      ["zone", ["Zone 1"]],
      ["services", ["Database", "Cache"]],
      ["databaseSize", ["Small"]],
      ["instances", "2"],
    ]);
    expect(githubBody(elements, inputs)).toBe(
      fixture("issue-template-output/sample-web-ui.md"),
    );
  });
});

describe("what the model refuses", () => {
  const element = (
    fields: Partial<IssueFormElement> & { type: string },
  ): IssueFormElement => ({
    label: "Label",
    options: [],
    multiple: false,
    required: false,
    ...fields,
  });
  const reason = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      if (error instanceof NotModeledError) return error.reason;
      throw error;
    }
    return "none";
  };

  it.each(["checkboxes", "upload", "something-else"])(
    "a %s element",
    (type) => {
      expect(reason(() => githubSection(element({ type }), undefined))).toBe(
        "element-not-modeled",
      );
    },
  );
  it.each<[string, Partial<IssueFormElement>, ElementInput]>([
    ["an option the dropdown lacks", { options: ["A"] }, ["B"]],
    ["two options in a single selection", { options: ["A", "B"] }, ["A", "B"]],
    ["an option twice", { options: ["A"], multiple: true }, ["A", "A"]],
    ["text for a dropdown", { options: ["A"] }, "A"],
  ])("%s", (_, fields, input) => {
    expect(
      reason(() =>
        githubSection(element({ type: "dropdown", ...fields }), input),
      ),
    ).toBe("cannot-enter");
  });
  it.each<[string, Partial<IssueFormElement>]>([
    ["a dropdown with a default", { options: ["A"], defaultOption: "A" }],
    ["a required dropdown", { options: ["A"], required: true }],
  ])("no option for %s", (_, fields) => {
    expect(
      reason(() => githubSection(element({ type: "dropdown", ...fields }), [])),
    ).toBe("cannot-enter");
  });
  it("a line break in an input", () => {
    expect(
      reason(() => githubSection(element({ type: "input" }), "a\nb")),
    ).toBe("cannot-enter");
  });
  it("options for an input", () => {
    expect(reason(() => githubSection(element({ type: "input" }), ["A"]))).toBe(
      "cannot-enter",
    );
  });

  it.each([
    ["not YAML", "body: [", "not valid YAML"],
    ["no body", "name: x", "`body` is not a sequence"],
    [
      "a label that is not a string",
      "body:\n  - type: input\n    attributes:\n      label: yes",
      "label is not a string",
    ],
    [
      "a default that is not an option",
      "body:\n  - type: dropdown\n    attributes:\n      label: L\n      options: [A]\n      default: 1",
      "default is not the index of an option",
    ],
    [
      "options that are not strings",
      "body:\n  - type: dropdown\n    attributes:\n      label: L\n      options: [on]",
      "options is not a sequence of strings",
    ],
  ])("refuses an issue form with %s", (_, text, message) => {
    expect(() => readIssueForm(text)).toThrow(InvalidIssueFormError);
    expect(() => readIssueForm(text)).toThrow(message);
  });
});

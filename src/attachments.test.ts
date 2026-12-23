// A form with `attachments` (docs/form-definition.md, "Attachments"; decision
// 58): the body ends with a comment that shows where to attach files, and the
// issue check accepts the references that GitHub writes for attached files.
import { describe, expect, it } from "vitest";
import { ATTACHMENTS_COMMENT, isAttachments } from "./attachments";
import type { FormDefinition } from "./definition";
import { createForm } from "./form";
import { checkBody, checkDraft } from "./issue-check";

const definition: FormDefinition = {
  formId: "f",
  defaultLocale: "en",
  title: "t",
  issueTitle: "Bug",
  attachments: { default: "Screenshots.", ja: "スクリーンショット。" },
  pages: [
    { name: "p", elements: [{ type: "text", name: "summary", title: "S" }] },
  ],
};
const { attachments: _, ...without } = definition;
const bodyOf = (form: FormDefinition) =>
  checkDraft(new Map([["f", form]]), "f", { summary: "x" }).issue?.body ?? "";
const check = (body: string, form = definition) =>
  checkBody(new Map([["f", form]]), body).findings;

const ID = "0a1b2c3d-1111-2222-3333-444455556666";
const IMAGE = `<img width="1200" height="800" alt="Screenshot 2026-12-23 at 9.30.00" src="https://github.com/user-attachments/assets/${ID}" />`;
const MARKDOWN = `![a \\[1\\]](https://github.com/user-attachments/assets/${ID})`;
// As in fixtures/github-issue-forms/bodies/all-filled.md.
const FILE =
  "[sample.txt](https://github.com/user-attachments/files/35224521/sample.txt)";
const VIDEO = `https://github.com/user-attachments/assets/${ID}`;
const EACH = [
  ["an image element", IMAGE],
  ["a Markdown image", MARKDOWN],
  ["a file", FILE],
  ["a video", VIDEO],
  ["a video that GitHub CLI added", `![](${VIDEO})`],
  ["several files", `${IMAGE}\n${FILE}\n\n${VIDEO}\r\n${MARKDOWN}${FILE}`],
] as const;

describe("the body of a form with attachments", () => {
  it("ends with the comment, and is otherwise the same", () => {
    expect(bodyOf(definition)).toBe(
      `${bodyOf(without)}\n\n<!-- Attach files below this line. -->\n`,
    );
  });

  it("passes without an attachment, and without the comment", () => {
    expect(check(bodyOf(definition))).toEqual([]);
    expect(check(bodyOf(without))).toEqual([]);
    expect(check(bodyOf(definition).trimEnd())).toEqual([]);
  });

  it.each(EACH)("passes with %s at the end", (_name, text) => {
    expect(check(`${bodyOf(definition)}${text}\n`)).toEqual([]);
    expect(check(`${bodyOf(definition).trimEnd()}${text}`)).toEqual([]);
    expect(check(`${bodyOf(without)}\n${text}`)).toEqual([]);
  });

  it.each(EACH)("passes with %s at the start", (_name, text) => {
    for (const between of ["", "\n", "\n\n"]) {
      expect(check(`${text}${between}${bodyOf(definition)}`)).toEqual([]);
    }
  });

  it.each([
    ["text", "see above"],
    ["text after a file", `${FILE} and more`],
    ["an upload that has not ended", "![Uploading a.png…]()"],
    ["an image from elsewhere", "![a](https://example.com/a.png)"],
    [
      "an image element from elsewhere",
      `<img alt="a" src="https://example.com/a.png" />`,
    ],
    [
      "an address that only starts like one of GitHub's",
      `https://github.com/user-attachments/assets/${ID}.example.com`,
    ],
    ["the comment twice", ATTACHMENTS_COMMENT],
  ])("does not pass with %s", (_name, text) => {
    expect(check(`${bodyOf(definition)}${text}`)).toEqual([
      { type: "disagreement", reason: "trailing-text" },
    ]);
    expect(check(`${text}\n${bodyOf(definition)}`)).toEqual([
      { type: "disagreement", reason: "parts-differ" },
    ]);
  });

  it("does not pass with a file between the sections", () => {
    expect(
      check(bodyOf(definition).replace("\n\n<details>", `\n${FILE}$&`)),
    ).toEqual([{ type: "disagreement", reason: "parts-differ" }]);
  });

  it("keeps the rules of a form without attachments", () => {
    expect(check(`${bodyOf(without)}\n${FILE}`, without)).toEqual([
      { type: "disagreement", reason: "trailing-text" },
    ]);
    expect(check(`${FILE}\n${bodyOf(without)}`, without)).toEqual([
      { type: "disagreement", reason: "parts-differ" },
    ]);
    expect(check(bodyOf(definition), without)).toEqual([
      { type: "disagreement", reason: "trailing-text" },
    ]);
  });

  it("is read in linear time", () => {
    const size = 300_000;
    const start = performance.now();
    for (const text of [
      "[".repeat(size),
      `[${"\\".repeat(size)}`,
      `<img${' a=""'.repeat(size / 5)}`,
      " ".repeat(size),
      `${" ".repeat(size)}x`,
      `${FILE}\n`.repeat(size / FILE.length),
    ]) {
      isAttachments(text);
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

it("counts the locales of `attachments` as locales of the form", () => {
  expect(createForm(definition).getUsedLocales()).toContain("ja");
});

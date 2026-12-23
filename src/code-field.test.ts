// A `comment` with `codeLanguage` (SPEC 6.3, "Code"; decision 55): the value is
// written as a code block and read back, in both kinds of body, and the emitted
// issue form writes the same section.
import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./definition";
import { createForm } from "./form";
import { githubSection, readIssueForm } from "./github-issue-form";
import { writeSections } from "./issue-body";
import { checkBody, checkDraft } from "./issue-check";
import { writeIssueForm } from "./issue-form";

const definition: FormDefinition = {
  formId: "f",
  defaultLocale: "en",
  emitIssueForm: true,
  title: "t",
  description: "d",
  issueTitle: "Bug",
  pages: [
    {
      name: "p",
      elements: [
        { type: "comment", name: "logs", title: "Logs", codeLanguage: "text" },
        { type: "text", name: "version", title: "Version" },
      ],
    },
  ],
};
const forms = new Map([["f", definition]]);
const LOG = "# 3 retries\n    at load (app.js:12)\n@worker stopped, see #12";

const draft = (logs: unknown) => checkDraft(forms, "f", { logs, version: "1" });
const bodyOf = (logs: unknown) => draft(logs).issue?.body ?? "";

describe("a code field", () => {
  it("is written as a code block, with the plain value in the data block", () => {
    const body = bodyOf(LOG);
    expect(body).toContain(
      `### Logs\n\n\`\`\`text\n${LOG}\n\`\`\`\n\n### Version`,
    );
    expect(body).toContain(`"logs":${JSON.stringify(LOG)}`);
    expect(checkBody(forms, body).result).toBe("pass");
  });

  it("is an empty code block and null without a value", () => {
    for (const empty of [null, " \n ", "```\n```"]) {
      const body = bodyOf(empty);
      expect(body).toContain("### Logs\n\n```text\n\n```\n\n### Version");
      expect(body).toContain('"logs":null');
      expect(checkBody(forms, body).result).toBe("pass");
    }
  });

  it("cannot be left by a value that has a fence or looks like a data block", () => {
    const value =
      'a\n```\n### Version\n\n9\n<details>\n<summary>Form data</summary>\n\n```json\n{"form":"f","fields":{}}\n```\n\n</details>';
    const body = bodyOf(value);
    expect(body.split("```")).toHaveLength(5);
    expect(checkBody(forms, body)).toEqual({
      result: "pass",
      form: "f",
      findings: [],
    });
  });

  it("does not pass when the code block or the data block was changed", () => {
    const body = bodyOf(LOG);
    expect(checkBody(forms, body.replace("```text", "```")).findings).toEqual([
      { type: "disagreement", reason: "parts-differ" },
    ]);
    expect(
      checkBody(forms, body.replace('"logs":"', '"logs":"```')).findings,
    ).toEqual([{ type: "violation", field: "logs", rule: "not-normalized" }]);
  });

  it("is normalized by the form site on completion", () => {
    const model = createForm(definition);
    model.setValue("logs", "```\r\nfailed\r\n```");
    model.doComplete();
    expect(model.getValue("logs")).toBe("failed");
  });

  it("writes the section that GitHub writes for the emitted issue form", () => {
    const [element] = readIssueForm(writeIssueForm(definition));
    expect(element).toMatchObject({ type: "textarea", render: "text" });
    for (const logs of [LOG, null]) {
      const [section] = writeSections(definition, { logs });
      expect(section?.text).toBe(
        githubSection(element as NonNullable<typeof element>, logs ?? ""),
      );
    }
  });
});

describe("a code field in a body without a data block", () => {
  // The value is read by the rule that it breaks: at most 9 characters.
  const limited = structuredClone(definition);
  const logs = limited.pages[0]?.elements[0];
  if (logs) logs.validators = [{ type: "regex", regex: "^[^`]{0,9}$" }];
  const check = (section: string) =>
    checkBody(
      new Map([["f", limited]]),
      `### Logs\n\n${section}\n\n### Version\n\n1\n\n### Form ID\n\nf`,
    ).findings;

  it("is read without its code block", () => {
    expect(check("```text\nfailed\n```")).toEqual([]);
    expect(check("```text\n\n```")).toEqual([]);
    expect(check("```text\nfailed twice\n```")).toEqual([
      { type: "violation", field: "logs", rule: "regex" },
    ]);
  });

  it("is read as it is without a code block", () => {
    expect(check("failed")).toEqual([]);
  });
});

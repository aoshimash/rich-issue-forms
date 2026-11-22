// The issue check (SPEC 6.4) on the committed full bodies of the sample form
// (fixtures/sample-form-bodies/), on edited copies of them, in draft mode, and
// as a command with its exit statuses (docs/issue-check.md).
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { FormDefinition } from "./form";
import { readBody, writeIssue } from "./issue-body";
import {
  checkBody,
  checkDraft,
  checkHumanReadablePart,
  type Finding,
} from "./issue-check";
import { exitStatus, runIssueCheck } from "./issue-check-command";
import { parseYaml } from "./yaml";

const sampleDir = new URL("../sample/", import.meta.url).pathname;

const sample = parseYaml(
  readFileSync(join(sampleDir, "forms/new-environment.yaml"), "utf8"),
) as FormDefinition;
const { fixedValues: _, ...sampleWithoutFixedValues } = sample;

const forms = new Map([["new-environment", sample]]);

function fixture(name: string): string {
  return readFileSync(
    new URL(`../fixtures/sample-form-bodies/${name}.md`, import.meta.url),
    "utf8",
  );
}

// The values of every-field-filled (src/issue-body.test.ts).
const filled = {
  project: "web",
  stage: "production",
  environmentName: "web-production",
  region: "east",
  zone: "east-1",
  services: ["public-endpoint", "database", "queue", "cache"],
  databaseSize: "medium",
  instances: "3",
  approver: "approver-1",
  justification: "Customer traffic.\nIt needs a service level agreement.",
};

// Replaces the data block's JSON text of a body.
function withJson(body: string, edit: (json: string) => string): string {
  const lines = body.split("\n");
  const index = lines.indexOf("```json") + 1;
  lines[index] = edit(lines[index] ?? "");
  return lines.join("\n");
}

const violation = (field: string, rule: string): Finding =>
  ({ type: "violation", field, rule }) as Finding;
const fixedViolation = (fixedValue: string | null): Finding => ({
  type: "violation",
  fixedValue,
  rule: "fixed-value",
});

describe("bodies written by the body writer", () => {
  for (const name of [
    "every-field-filled",
    "hidden-field-and-page",
    "non-ascii",
    "markdown-and-look-alike",
  ]) {
    it(`passes ${name}`, () => {
      expect(checkBody(forms, fixture(name))).toEqual({
        result: "pass",
        form: "new-environment",
        findings: [],
      });
    });
  }

  it("passes no-fixed-values against the form without fixed values", () => {
    const withoutFixed = new Map([
      ["new-environment", sampleWithoutFixedValues as FormDefinition],
    ]);
    expect(checkBody(withoutFixed, fixture("no-fixed-values")).result).toBe(
      "pass",
    );
  });

  it("fails empty-values on the required fields, in declaration order", () => {
    expect(checkBody(forms, fixture("empty-values"))).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [
        "project",
        "stage",
        "environmentName",
        "region",
        "services",
        "instances",
      ].map((field) => violation(field, "required")),
    });
  });

  it("reads CR LF as LF", () => {
    const body = fixture("every-field-filled").replaceAll("\n", "\r\n");
    expect(checkBody(forms, body).result).toBe("pass");
  });
});

describe("a rule violation in the data block", () => {
  it("fails with the field name and the rule", () => {
    // Both parts are edited alike, so they agree; only the rule fails.
    const body = fixture("every-field-filled")
      .replace("### Project name\n\nweb\n", "### Project name\n\nWeb\n")
      .replace('"project":"web"', '"project":"Web"');
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [violation("project", "regex")],
    });
  });

  it("reports a field the form does not declare", () => {
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"fields":{', '"fields":{"owner":"me",'),
    );
    expect(checkBody(forms, body).findings).toEqual([
      violation("owner", "unknown-field"),
    ]);
  });

  it("reports a member for a hidden field, even null", () => {
    const body = withJson(fixture("hidden-field-and-page"), (json) =>
      json.replace('"instances":"1"', '"instances":"1","databaseSize":null'),
    );
    // The writer writes a section for every member of `fields`, so the
    // parts differ too.
    expect(checkBody(forms, body).findings).toEqual([
      { type: "disagreement", reason: "parts-differ" },
      violation("databaseSize", "not-included"),
    ]);
  });

  it("evaluates text values in the data block after normalizing them", () => {
    // As the form site does on completion; the human-readable part written
    // from the normalized value agrees too.
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"project":"web"', '"project":" web\\r\\n"'),
    );
    expect(checkBody(forms, body).result).toBe("pass");
  });

  it("reports a value that cannot be rendered and does not compare the parts", () => {
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"stage":"production"', '"stage":"prod"'),
    );
    const result = checkBody(forms, body);
    expect(result.result).toBe("fail");
    expect(result.findings).toContainEqual({
      type: "disagreement",
      reason: "unrenderable-value",
      field: "stage",
    });
    expect(result.findings).toContainEqual(violation("stage", "not-a-choice"));
    expect(result.findings).not.toContainEqual({
      type: "disagreement",
      reason: "parts-differ",
    });
  });
});

describe("disagreement between the two parts", () => {
  it("reports an edited human-readable part", () => {
    const body = fixture("every-field-filled").replace(
      "### Zone\n\nEast 1",
      "### Zone\n\nEast 2",
    );
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [{ type: "disagreement", reason: "parts-differ" }],
    });
  });

  it("reports text after the data block", () => {
    const body = `${fixture("every-field-filled")}\nAdded later.`;
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [{ type: "disagreement", reason: "trailing-text" }],
    });
  });

  it("does not report the line break that ends the last line", () => {
    expect(checkBody(forms, `${fixture("every-field-filled")}\n`).result).toBe(
      "pass",
    );
  });
});

describe("a malformed data block", () => {
  it.each([
    ["invalid JSON", (json: string) => json.slice(0, -1), "invalid-json"],
    [
      "a duplicate member",
      (json: string) =>
        json.replace('"project":"web"', '"project":"web","project":"web"'),
      "duplicate-member",
    ],
    [
      "an unexpected member",
      (json: string) => json.replace('{"form"', '{"extra":1,"form"'),
      "unexpected-member",
    ],
  ])("fails %s, without a form", (_name, edit, reason) => {
    const result = checkBody(
      forms,
      withJson(fixture("every-field-filled"), edit),
    );
    expect(result.result).toBe("fail");
    expect(result.form).toBeNull();
    expect(result.findings[0]).toMatchObject({
      type: "malformed-data-block",
      reason,
    });
  });

  it("fails an unterminated block", () => {
    const body = fixture("every-field-filled").replace("\n\n</details>", "");
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: null,
      findings: [{ type: "malformed-data-block", reason: "unterminated" }],
    });
  });

  it("also reports text after it", () => {
    const body = `${withJson(fixture("every-field-filled"), (json) => json.slice(1))}\nMore.`;
    expect(checkBody(forms, body).findings).toEqual([
      { type: "malformed-data-block", reason: "invalid-json" },
      { type: "disagreement", reason: "trailing-text" },
    ]);
  });
});

describe("no identifiable form", () => {
  it("reports a body without a data block as unidentified", () => {
    const { humanReadablePart } = readBody(fixture("every-field-filled"));
    expect(checkBody(forms, humanReadablePart)).toEqual({
      result: "unidentified-form",
      form: null,
      reason: "no-data-block",
      findings: [],
    });
  });

  it("reports an empty body as unidentified", () => {
    expect(checkBody(forms, "").result).toBe("unidentified-form");
  });

  it("reports a form ID no definition declares as unidentified", () => {
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"form":"new-environment"', '"form":"old-environment"'),
    );
    expect(checkBody(forms, body)).toEqual({
      result: "unidentified-form",
      form: "old-environment",
      reason: "unknown-form",
      findings: [],
    });
  });

  it("does not take an inherited property for a form", () => {
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"form":"new-environment"', '"form":"constructor"'),
    );
    expect(checkBody(forms, body).result).toBe("unidentified-form");
  });
});

describe("fixed values", () => {
  const body = (fixed: string | null) =>
    withJson(fixture("every-field-filled"), (json) =>
      json.replace(
        ',"fixed":{"queue":"infrastructure"}',
        fixed === null ? "" : `,"fixed":${fixed}`,
      ),
    );

  it.each([
    ["a different value", '{"queue":"platform"}', [fixedViolation("queue")]],
    ["a value that is not a string", '{"queue":1}', [fixedViolation("queue")]],
    ["a missing member", "{}", [fixedViolation("queue")]],
    ["no fixed member", null, [fixedViolation("queue")]],
    [
      "an extra member",
      '{"team":"x","queue":"infrastructure"}',
      [fixedViolation("team")],
    ],
  ])("reports %s", (_name, fixed, findings) => {
    expect(checkBody(forms, body(fixed))).toEqual({
      result: "fail",
      form: "new-environment",
      findings,
    });
  });

  it("does not compare the order of the members", () => {
    const two = new Map([
      [
        "new-environment",
        {
          ...sample,
          fixedValues: [
            { name: "queue", value: "infrastructure" },
            { name: "team", value: "platform" },
          ],
        },
      ],
    ]);
    expect(
      checkBody(two, body('{"team":"platform","queue":"infrastructure"}'))
        .result,
    ).toBe("pass");
  });

  it("reports a fixed member when the form declares no fixed value", () => {
    const withoutFixed = new Map([
      ["new-environment", sampleWithoutFixedValues as FormDefinition],
    ]);
    expect(checkBody(withoutFixed, body('{"queue":"x"}')).findings).toEqual([
      fixedViolation("queue"),
    ]);
    // An empty `fixed` member names no fixed value.
    expect(checkBody(withoutFixed, body("{}")).findings).toEqual([
      fixedViolation(null),
    ]);
  });
});

describe("the human-readable part of a body without a data block", () => {
  for (const name of ["every-field-filled", "hidden-field-and-page"]) {
    it(`passes the human-readable part of ${name}`, () => {
      const { humanReadablePart } = readBody(fixture(name));
      expect(checkHumanReadablePart(sample, humanReadablePart)).toEqual([]);
    });
  }

  it("reports a label the field does not have and a repeated label", () => {
    const { humanReadablePart } = readBody(fixture("every-field-filled"));
    const edited = humanReadablePart
      .replace("### Zone\n\nEast 1", "### Zone\n\nEast 9")
      .replace("Database, Cache, Queue", "Database, Database, Queue");
    // A section with such a value gives the field no value: the required
    // fields also fail `required`, and `databaseSize`, shown only when
    // `services` contains the database, is not included. Violations are in
    // declaration order.
    expect(checkHumanReadablePart(sample, edited)).toEqual([
      violation("zone", "unknown-label"),
      violation("zone", "required"),
      violation("services", "repeated-label"),
      violation("services", "required"),
      violation("databaseSize", "not-included"),
    ]);
  });

  it("reports a value in a section of a field that is not included", () => {
    const { humanReadablePart } = readBody(fixture("hidden-field-and-page"));
    const edited = humanReadablePart.replace(
      "### Number of instances",
      "### Database size\n\nLarge\n\n### Number of instances",
    );
    expect(checkHumanReadablePart(sample, edited)).toEqual([
      violation("databaseSize", "not-included"),
    ]);
  });

  it("reads an empty section of a field that is not included as absent", () => {
    const { humanReadablePart } = readBody(fixture("hidden-field-and-page"));
    const edited = humanReadablePart.replace(
      "### Number of instances",
      "### Database size\n\nNone\n\n### Number of instances",
    );
    expect(checkHumanReadablePart(sample, edited)).toEqual([]);
  });
});

describe("draft mode", () => {
  it("writes the body writer's output and passes valid values", () => {
    const result = checkDraft(forms, "new-environment", filled);
    expect(result).toEqual({
      result: "pass",
      form: "new-environment",
      findings: [],
      issue: writeIssue(sample, filled),
    });
    expect(result.issue?.body).toBe(fixture("every-field-filled"));
    expect(result.issue?.title).toBe("New environment: web-production");
  });

  it("normalizes text values before evaluating them", () => {
    const values = {
      ...filled,
      project: " web\r\n",
      justification:
        "Customer traffic.\r\nIt needs a service level agreement.  ",
    };
    const result = checkDraft(forms, "new-environment", values);
    expect(result.result).toBe("pass");
    expect(result.issue).toEqual(writeIssue(sample, values));
    expect(result.issue?.body).toBe(fixture("every-field-filled"));
  });

  it("fails values for fields that are not included, and still writes the body", () => {
    const values = {
      ...filled,
      stage: "development",
      services: ["cache"],
    };
    const result = checkDraft(forms, "new-environment", values);
    expect(result.result).toBe("fail");
    expect(result.findings).toEqual([
      violation("databaseSize", "not-included"),
      violation("approver", "not-included"),
      violation("justification", "not-included"),
    ]);
    expect(result.issue).toEqual(writeIssue(sample, values));
  });

  it("fails values that cannot be written, without a body", () => {
    const result = checkDraft(forms, "new-environment", {
      ...filled,
      instances: 3,
    });
    expect(result).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [violation("instances", "value-type")],
      issue: null,
    });
  });

  it("reports a form ID no definition declares as unidentified", () => {
    expect(checkDraft(forms, "old-environment", filled)).toEqual({
      result: "unidentified-form",
      form: "old-environment",
      reason: "unknown-form",
      findings: [],
      issue: null,
    });
  });
});

describe("the command", () => {
  let work: string;
  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), "issue-check-"));
    return () => rmSync(work, { recursive: true, force: true });
  });

  function file(name: string, content: string): string {
    const path = join(work, name);
    writeFileSync(path, content);
    return path;
  }

  it("exits 0 for a pass, with the result as JSON", () => {
    const run = runIssueCheck([
      sampleDir,
      file("body.md", fixture("every-field-filled")),
    ]);
    expect(run.status).toBe(exitStatus.pass);
    expect(run.status).toBe(0);
    expect(run.output).toEqual({
      result: "pass",
      form: "new-environment",
      findings: [],
    });
    expect(run.summary).toEqual(["pass (form new-environment)"]);
  });

  it("reads the body from standard input without a file or with -", () => {
    const read = (path: string) => {
      expect(path).toBe("-");
      return fixture("every-field-filled");
    };
    expect(runIssueCheck([sampleDir], read).status).toBe(0);
    expect(runIssueCheck([sampleDir, "-"], read).status).toBe(0);
  });

  it("exits 1 for a fail, with each finding in the summary", () => {
    const run = runIssueCheck([
      sampleDir,
      file("body.md", fixture("empty-values")),
    ]);
    expect(run.status).toBe(1);
    expect(run.output.result).toBe("fail");
    expect(run.summary[1]).toBe(
      '  violation: field "project", rule "required"',
    );
  });

  it("exits 3 for a body with no identifiable form", () => {
    const run = runIssueCheck([sampleDir, file("body.md", "Hello")]);
    expect(run.status).toBe(3);
    expect(run.output).toEqual({
      result: "unidentified-form",
      form: null,
      reason: "no-data-block",
      findings: [],
    });
  });

  it("exits 2 and does not check against definitions that do not lint clean", () => {
    const dir = join(work, "definitions");
    cpSync(sampleDir, dir, { recursive: true });
    const formFile = join(dir, "forms/new-environment.yaml");
    writeFileSync(
      formFile,
      readFileSync(formFile, "utf8").replace("type: text", "type: rating"),
    );
    const run = runIssueCheck([
      dir,
      file("body.md", fixture("every-field-filled")),
    ]);
    expect(run.status).toBe(exitStatus["could-not-run"]);
    expect(run.status).toBe(2);
    expect(run.output).toEqual({
      result: "could-not-run",
      message: `the definitions in ${dir} have 1 lint error(s)`,
    });
    expect(run.summary[0]).toContain("unsupported-field-type");
  });

  it.each([
    ["no arguments", []],
    ["too many arguments", [sampleDir, "a", "b"]],
    ["an unknown option", ["--fix", sampleDir]],
    ["a definitions directory that does not exist", [join(sampleDir, "nope")]],
  ])("exits 2 for %s", (_name, args) => {
    const run = runIssueCheck(args, () => fixture("every-field-filled"));
    expect(run.status).toBe(2);
    expect(run.output.result).toBe("could-not-run");
  });

  it("exits 2 when the input cannot be read", () => {
    const run = runIssueCheck([sampleDir, join(work, "missing.md")]);
    expect(run.status).toBe(2);
    expect(run.output.result).toBe("could-not-run");
  });

  it("exits 2 when the check throws", () => {
    const run = runIssueCheck([sampleDir], () => {
      throw new Error("broken");
    });
    expect(run).toEqual({
      status: 2,
      output: { result: "could-not-run", message: "broken" },
      summary: ["could-not-run: broken"],
    });
  });

  describe("in draft mode", () => {
    it("outputs the result and the issue title and body", () => {
      const run = runIssueCheck([
        "--draft",
        "new-environment",
        sampleDir,
        file("values.json", JSON.stringify(filled)),
      ]);
      expect(run.status).toBe(0);
      expect(run.output).toEqual({
        result: "pass",
        form: "new-environment",
        findings: [],
        issue: writeIssue(sample, filled),
      });
    });

    it("exits 1 for values that fail", () => {
      const run = runIssueCheck(["--draft", "new-environment", sampleDir], () =>
        JSON.stringify({ ...filled, project: "Web" }),
      );
      expect(run.status).toBe(1);
      expect(run.output).toMatchObject({
        findings: [violation("project", "regex")],
      });
    });

    it("exits 3 for an unknown form ID", () => {
      const run = runIssueCheck(["--draft", "other", sampleDir], () => "{}");
      expect(run.status).toBe(3);
    });

    it.each([
      ["not JSON", "{"],
      ["not an object", '["web"]'],
      ["a name given twice", '{"project":"web","project":"api"}'],
    ])("exits 2 for values that are %s", (_name, text) => {
      const run = runIssueCheck(
        ["--draft", "new-environment", sampleDir],
        () => text,
      );
      expect(run.status).toBe(2);
      expect(run.output.result).toBe("could-not-run");
    });
  });
});

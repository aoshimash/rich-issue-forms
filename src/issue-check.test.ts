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
import type { FormDefinition } from "./definition";
import { readBody, writeIssue } from "./issue-body";
import { checkBody, checkDraft, type Finding } from "./issue-check";
import { exitStatus, runIssueCheck } from "./issue-check-command";
import { sampleDefinition, sampleDir } from "./sample-definition";

const sample = await sampleDefinition();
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
  zone: "zone-4",
  services: ["public-endpoint", "database", "queue", "cache"],
  databaseSize: "medium",
  instances: "3",
  networkRange: "10.20.0.0/22",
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
    it(`passes ${name}`, async () => {
      expect(checkBody(forms, fixture(name))).toEqual({
        result: "pass",
        form: "new-environment",
        findings: [],
      });
    });
  }

  it("passes no-fixed-values against the form without fixed values", async () => {
    const withoutFixed = new Map([
      ["new-environment", sampleWithoutFixedValues as FormDefinition],
    ]);
    expect(checkBody(withoutFixed, fixture("no-fixed-values")).result).toBe(
      "pass",
    );
  });

  // `environmentName` is hidden while the project and the stage are empty, so
  // it is not required.
  it("fails empty-values on the required fields, in declaration order", async () => {
    expect(checkBody(forms, fixture("empty-values"))).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [
        "project",
        "stage",
        "region",
        "services",
        "instances",
        "networkRange",
      ].map((field) => violation(field, "required")),
    });
  });

  it("reads CR LF as LF", async () => {
    const body = fixture("every-field-filled").replaceAll("\n", "\r\n");
    expect(checkBody(forms, body).result).toBe("pass");
  });
});

describe("a rule violation in the data block", () => {
  it("fails with the field name and the rule", async () => {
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

  it("reports a field the form does not declare", async () => {
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"fields":{', '"fields":{"owner":"me",'),
    );
    expect(checkBody(forms, body).findings).toEqual([
      violation("owner", "unknown-field"),
    ]);
  });

  it("reports a member for a hidden field, even null", async () => {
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

  it("reports a text value in the data block that is not normalized", async () => {
    // The rules are evaluated on the normalized value, which passes them, and
    // the human-readable part written from it agrees; the raw value is not
    // one a writer writes.
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"project":"web"', '"project":" web\\r\\n"'),
    );
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [violation("project", "not-normalized")],
    });
  });

  it("reports a value that cannot be rendered and does not compare the parts", async () => {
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

describe("choices from reference data", () => {
  let work: string;
  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), "issue-check-data-"));
    return () => rmSync(work, { recursive: true, force: true });
  });

  // every-field-filled with another zone, written consistently in both parts.
  const withZone = (label: string, value: string) =>
    withJson(
      fixture("every-field-filled").replace(
        "### Zone\n\nZone 4",
        `### Zone\n\n${label}`,
      ),
      (json) => json.replace('"zone":"zone-4"', `"zone":"${value}"`),
    );

  it("passes a row that the dependent-choice condition leaves visible", async () => {
    expect(checkBody(forms, withZone("Zone 5", "zone-5")).result).toBe("pass");
  });

  it("rejects a row hidden by the dependent-choice condition", async () => {
    // zone-1 is a row of zones.yaml whose region is north, not east. A hidden
    // choice is no value, so the required field is reported empty as well.
    expect(checkBody(forms, withZone("Zone 1", "zone-1"))).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [
        violation("zone", "hidden-choice"),
        violation("zone", "required"),
      ],
    });
  });

  it("rejects a value that is not a row", async () => {
    const body = withJson(fixture("every-field-filled"), (json) =>
      json.replace('"zone":"zone-4"', '"zone":"east-1"'),
    );
    expect(checkBody(forms, body)).toMatchObject({
      result: "fail",
      findings: expect.arrayContaining([violation("zone", "not-a-choice")]),
    });
  });

  it("reads the rows from the definitions directory it is given", async () => {
    const dir = join(work, "definitions");
    cpSync(sampleDir, dir, { recursive: true });
    const file = join(dir, "data/zones.yaml");
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace("region: north", "region: east"),
    );
    // zone-1 is now a row of the east region.
    const run = await runIssueCheck(["--draft", "new-environment", dir], () =>
      JSON.stringify({ ...filled, zone: "zone-1" }),
    );
    expect(run.status).toBe(0);
  });

  it("rejects, in draft mode, a value that is not a row and a hidden row", async () => {
    const check = async (zone: string) =>
      (
        await runIssueCheck(["--draft", "new-environment", sampleDir], () =>
          JSON.stringify({ ...filled, zone }),
        )
      ).output;
    expect(await check("zone-9")).toMatchObject({
      result: "fail",
      findings: expect.arrayContaining([violation("zone", "not-a-choice")]),
    });
    expect(await check("zone-6")).toMatchObject({
      result: "fail",
      findings: expect.arrayContaining([violation("zone", "hidden-choice")]),
    });
  });
});

describe("disagreement between the two parts", () => {
  it("reports an edited human-readable part", async () => {
    const body = fixture("every-field-filled").replace(
      "### Zone\n\nZone 4",
      "### Zone\n\nZone 5",
    );
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [{ type: "disagreement", reason: "parts-differ" }],
    });
  });

  it("reports text after the data block", async () => {
    const body = `${fixture("every-field-filled")}\nAdded later.`;
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [{ type: "disagreement", reason: "trailing-text" }],
    });
  });

  it("does not report the line break that ends the last line", async () => {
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
  ])("fails %s, without a form", async (_name, edit, reason) => {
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

  it("fails an unterminated block", async () => {
    const body = fixture("every-field-filled").replace("\n\n</details>", "");
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: null,
      findings: [{ type: "malformed-data-block", reason: "unterminated" }],
    });
  });

  it("also reports text after it", async () => {
    const body = `${withJson(fixture("every-field-filled"), (json) => json.slice(1))}\nMore.`;
    expect(checkBody(forms, body).findings).toEqual([
      { type: "malformed-data-block", reason: "invalid-json" },
      { type: "disagreement", reason: "trailing-text" },
    ]);
  });
});

describe("no identifiable form", () => {
  it("reports a body without a data block as unidentified", async () => {
    const { humanReadablePart } = readBody(fixture("every-field-filled"));
    expect(checkBody(forms, humanReadablePart)).toEqual({
      result: "unidentified-form",
      form: null,
      reason: "no-data-block",
      findings: [],
    });
  });

  it("reports an empty body as unidentified", async () => {
    expect(checkBody(forms, "").result).toBe("unidentified-form");
  });

  it("reports a form ID no definition declares as unidentified", async () => {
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
  ])("reports %s", async (_name, fixed, findings) => {
    expect(checkBody(forms, body(fixed))).toEqual({
      result: "fail",
      form: "new-environment",
      findings,
    });
  });

  it("does not compare the order of the members", async () => {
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

  it("reports a fixed member when the form declares no fixed value", async () => {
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

// An issue created through GitHub's web UI from the sample's emitted issue
// form: no data block, and the form ID section last
// (fixtures/github-issue-forms/README.md, "Issue template output"). It was
// captured before the sample gained the required field `networkRange`.
const capturedBeforeNetworkRange = readFileSync(
  new URL(
    "../fixtures/github-issue-forms/issue-template-output/sample-web-ui.md",
    import.meta.url,
  ),
  "utf8",
);

// The same issue with the section that the emitted issue form now has.
const captured = capturedBeforeNetworkRange.replace(
  "### Approver",
  "### Network range\n\n10.20.0.0/22\n\n### Approver",
);

// Replaces the rendered value of the section headed `### <label>`.
function withSection(body: string, label: string, value: string): string {
  const escaped = label.replace(/[?.]/g, "\\$&");
  const pattern = new RegExp(`(### ${escaped}\n\n)[^\n]*`);
  expect(body).toMatch(pattern);
  return body.replace(pattern, (_match, heading: string) => heading + value);
}

// The captured issue as it would be for a production environment, with every
// field the form shows for it filled in.
const production = (
  [
    ["Stage", "Production"],
    ["Environment name", "web-production"],
    ["Approver", "approver-1"],
    ["Why does this need production?", "Customer traffic."],
  ] as const
).reduce((body, [label, value]) => withSection(body, label, value), captured);

const passed = { result: "pass", form: "new-environment", findings: [] };

describe("a body without a data block", () => {
  it("passes the issue created from the emitted issue form", () => {
    expect(checkBody(forms, captured)).toEqual(passed);
  });

  it("fails the issue as captured, created before a required field was added", () => {
    expect(readBody(capturedBeforeNetworkRange).kind).toBe("no-data-block");
    expect(checkBody(forms, capturedBeforeNetworkRange)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [violation("networkRange", "required")],
    });
  });

  it("runs a custom check on the value read from its section", () => {
    const body = withSection(production, "Network range", "10.20.0.0/24");
    expect(checkBody(forms, body).findings).toEqual([
      {
        type: "violation",
        field: "networkRange",
        rule: "check",
        check: "network-range",
      },
    ]);
  });

  it("passes it with CR LF line breaks", () => {
    expect(checkBody(forms, captured.replaceAll("\n", "\r\n"))).toEqual(passed);
  });

  it("passes a production request with the approval page filled in", () => {
    expect(checkBody(forms, production)).toEqual(passed);
  });

  it("checks no fixed values: the body cannot carry them", () => {
    expect(sample.fixedValues).not.toHaveLength(0);
    expect(checkBody(forms, captured).result).toBe("pass");
  });

  it("fails a value that breaks a rule, with the field and rule", () => {
    const body = withSection(captured, "Project name", "Web App");
    expect(checkBody(forms, body)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [violation("project", "regex")],
    });
  });

  it("fails a rule over two fields", () => {
    const body = withSection(production, "Number of instances", "1");
    expect(checkBody(forms, body).findings).toEqual([
      violation("instances", "expression"),
    ]);
  });

  it("fails a constraint the form site applies only in the UI", () => {
    const body = withSection(
      withSection(captured, "Stage", "Development"),
      "Services",
      "Database, Public endpoint, No services",
    );
    expect(checkBody(forms, body).findings).toEqual([
      violation("services", "disabled-choice"),
      violation("services", "exclusive-choice"),
    ]);
  });

  it("trims text and accepts chosen labels in any order", () => {
    const body = withSection(
      withSection(captured, "Project name", "  web \t"),
      "Services",
      "Cache, Database",
    );
    expect(checkBody(forms, body)).toEqual(passed);
  });

  it("reads an empty section of a field that is not included as absent", () => {
    // Without Database, Database size is hidden; the approval page is hidden
    // for staging, and its sections are `_No response_` in the capture.
    const body = withSection(
      withSection(captured, "Services", "Cache"),
      "Database size",
      "None",
    );
    expect(checkBody(forms, body)).toEqual(passed);
  });

  it("fails a non-empty section of a field that is not included", () => {
    const hiddenField = withSection(
      withSection(captured, "Services", "Cache"),
      "Database size",
      "Small",
    );
    expect(checkBody(forms, hiddenField).findings).toEqual([
      violation("databaseSize", "not-included"),
    ]);
    const hiddenPage = withSection(captured, "Approver", "approver-1");
    expect(checkBody(forms, hiddenPage).findings).toEqual([
      violation("approver", "not-included"),
    ]);
  });

  it("fails an empty section of a required field that is included", () => {
    const body = withSection(captured, "Number of instances", "_No response_");
    expect(checkBody(forms, body).findings).toEqual([
      violation("instances", "required"),
    ]);
  });

  it("evaluates a field without a section as empty", () => {
    const body = captured.replace("### Number of instances\n\n2\n\n", "");
    expect(checkBody(forms, body).findings).toEqual([
      violation("instances", "required"),
    ]);
  });

  it("fails a label the field does not have, then evaluates the field as empty", () => {
    const body = withSection(captured, "Stage", "Testing");
    expect(checkBody(forms, body).findings).toEqual([
      violation("stage", "unknown-label"),
      violation("stage", "required"),
      // Without a stage, Environment name is hidden.
      violation("environmentName", "not-included"),
    ]);
  });

  it("fails a label named twice", () => {
    const body = withSection(captured, "Zone", "Zone 1, Zone 1");
    expect(checkBody(forms, body).findings).toEqual([
      violation("zone", "unknown-label"),
      violation("zone", "required"),
    ]);
    const repeated = withSection(captured, "Services", "Database, Database");
    expect(checkBody(forms, repeated).findings).toEqual([
      violation("services", "repeated-label"),
      violation("services", "required"),
      // Without a value for Services, Database size is hidden.
      violation("databaseSize", "not-included"),
    ]);
  });

  it("fails text before the first section, which belongs to no field", () => {
    expect(checkBody(forms, `Please hurry.\n\n${captured}`)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [{ type: "unread-text" }],
    });
    expect(checkBody(forms, `\n \n${captured}`)).toEqual(passed);
  });

  it("reads a value containing a later field's heading as that heading", () => {
    // The search for the Stage section finds the line in the value first, so
    // the real section becomes part of the rendered value.
    const body = withSection(
      captured,
      "Project name",
      "web\n\n### Stage\n\nProduction",
    );
    expect(checkBody(forms, body).findings).toEqual([
      violation("stage", "unknown-label"),
      violation("stage", "required"),
      // Without a stage, Environment name is hidden.
      violation("environmentName", "not-included"),
    ]);
  });

  it("reads a value containing the form ID section text as part of the value", () => {
    const value = "Customer traffic.\n\n### Form ID\n\nother-form";
    const body = withSection(
      production,
      "Why does this need production?",
      value,
    );
    expect(body).toContain(value);
    expect(checkBody(forms, body)).toEqual(passed);
  });

  it("reads only the last form ID section; an earlier one is part of a value", () => {
    const body = `${captured}\n\n### Form ID\n\nnew-environment`;
    // The first form ID section is now text of the hidden justification.
    expect(checkBody(forms, body).findings).toEqual([
      violation("justification", "not-included"),
    ]);
    expect(
      checkBody(forms, `${production}\n\n### Form ID\n\nnew-environment`)
        .result,
    ).toBe("pass");
  });

  it("checks against the current definition: a renamed label is not found", () => {
    // Renaming a label makes older issues unreadable (decision 23). The
    // heading is then text of the section before it.
    const renamed = structuredClone(sample) as FormDefinition & {
      pages: { elements: { name: string; title: unknown }[] }[];
    };
    const stage = renamed.pages[0]?.elements.find(
      (element) => element.name === "stage",
    );
    if (stage === undefined) throw new Error("no stage field");
    stage.title = { default: "Environment stage" };
    const result = checkBody(new Map([["new-environment", renamed]]), captured);
    expect(result.findings).toEqual([
      violation("project", "line-break"),
      violation("project", "regex"),
      violation("stage", "required"),
      violation("environmentName", "not-included"),
    ]);
  });

  it("reads the renamed label of the first field as text before the sections", () => {
    const renamed = structuredClone(sample) as FormDefinition & {
      pages: { elements: { name: string; title: unknown }[] }[];
    };
    const project = renamed.pages[0]?.elements[0];
    if (project?.name !== "project") throw new Error("no project field");
    project.title = { default: "Project" };
    const result = checkBody(new Map([["new-environment", renamed]]), captured);
    expect(result.findings).toEqual([
      { type: "unread-text" },
      violation("project", "required"),
      // Without a project name, Environment name is hidden.
      violation("environmentName", "not-included"),
    ]);
  });
});

describe("a body without a data block and no identifiable form", () => {
  const withoutFormId = captured.slice(0, captured.indexOf("\n\n### Form ID"));

  it("reports a body without the form ID section as no-data-block", () => {
    expect(checkBody(forms, withoutFormId)).toEqual({
      result: "unidentified-form",
      form: null,
      reason: "no-data-block",
      findings: [],
    });
  });

  it("reports a heading that is not exactly `### Form ID` as no-data-block", () => {
    for (const heading of ["### Form id", "### Form ID ", "## Form ID"]) {
      const body = `${withoutFormId}\n\n${heading}\n\nnew-environment`;
      expect(checkBody(forms, body)).toMatchObject({
        result: "unidentified-form",
        reason: "no-data-block",
      });
    }
  });

  it("reports a form ID that no definition declares as unknown-form", () => {
    const body = withSection(captured, "Form ID", "old-environment");
    expect(checkBody(forms, body)).toEqual({
      result: "unidentified-form",
      form: "old-environment",
      reason: "unknown-form",
      findings: [],
    });
  });

  it.each([
    ["the section first", `### Form ID\n\nnew-environment\n\n${withoutFormId}`],
    ["text after the form ID", `${captured}\n\nThanks.`],
    ["an empty form ID section", `${withoutFormId}\n\n### Form ID`],
    ["two form IDs", `${captured}, other-form`],
    [
      "a value that is not a form ID",
      withSection(captured, "Form ID", "New Environment"),
    ],
    ["an object property name", withSection(captured, "Form ID", "__proto__")],
  ])("reports %s as invalid-form-id-section", (_name, body) => {
    expect(checkBody(forms, body)).toEqual({
      result: "unidentified-form",
      form: null,
      reason: "invalid-form-id-section",
      findings: [],
    });
  });

  it("does not read a form ID section in a body with a data block", () => {
    const filledBody = fixture("every-field-filled");
    const withSectionText = filledBody.replace(
      "\n\n<details>",
      "\n\n### Form ID\n\nnew-environment\n\n<details>",
    );
    expect(checkBody(forms, withSectionText)).toEqual({
      result: "fail",
      form: "new-environment",
      findings: [{ type: "disagreement", reason: "parts-differ" }],
    });
    const unknown = withJson(withSectionText, (json) =>
      json.replace('"form":"new-environment"', '"form":"old-environment"'),
    );
    expect(checkBody(forms, unknown)).toMatchObject({
      result: "unidentified-form",
      form: "old-environment",
      reason: "unknown-form",
    });
  });
});

describe("draft mode", () => {
  it("writes the body writer's output and passes valid values", async () => {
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

  it("normalizes text values before evaluating them", async () => {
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

  it("fails values for fields that are not included, and still writes the body", async () => {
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

  it("fails values that cannot be written, without a body", async () => {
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

  it("reports a form ID no definition declares as unidentified", async () => {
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

  it("exits 0 for a pass, with the result as JSON", async () => {
    const run = await runIssueCheck([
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
    expect(run.summary).toEqual(['pass (form "new-environment")']);
  });

  it("reads the body from standard input without a file or with -", async () => {
    const read = (path: string) => {
      expect(path).toBe("-");
      return fixture("every-field-filled");
    };
    expect((await runIssueCheck([sampleDir], read)).status).toBe(0);
    expect((await runIssueCheck([sampleDir, "-"], read)).status).toBe(0);
  });

  it("exits 1 for a fail, with each finding in the summary", async () => {
    const run = await runIssueCheck([
      sampleDir,
      file("body.md", fixture("empty-values")),
    ]);
    expect(run.status).toBe(1);
    expect(run.output.result).toBe("fail");
    expect(run.summary[1]).toBe(
      '  violation: field "project", rule "required"',
    );
  });

  it("exits 3 for a body with no identifiable form", async () => {
    const run = await runIssueCheck([sampleDir, file("body.md", "Hello")]);
    expect(run.status).toBe(3);
    expect(run.output).toEqual({
      result: "unidentified-form",
      form: null,
      reason: "no-data-block",
      findings: [],
    });
  });

  it("checks an issue created from the emitted issue form", async () => {
    expect(
      await runIssueCheck([sampleDir, file("body.md", captured)]),
    ).toMatchObject({ status: 0, output: passed });
    const broken = await runIssueCheck([
      sampleDir,
      file("broken.md", withSection(captured, "Project name", "Web App")),
    ]);
    expect(broken.status).toBe(1);
    expect(broken.summary).toEqual([
      'fail (form "new-environment")',
      '  violation: field "project", rule "regex"',
    ]);
    const unread = await runIssueCheck([
      sampleDir,
      file("unread.md", `Please hurry.\n\n${captured}`),
    ]);
    expect(unread.summary).toEqual([
      'fail (form "new-environment")',
      "  unread-text",
    ]);
    const unidentified = await runIssueCheck([
      sampleDir,
      file("other.md", `${captured}\n\nThanks.`),
    ]);
    expect(unidentified.status).toBe(3);
    expect(unidentified.summary).toEqual([
      "unidentified-form: invalid-form-id-section",
    ]);
  });

  it("exits 2 and does not check against definitions that do not lint clean", async () => {
    const dir = join(work, "definitions");
    cpSync(sampleDir, dir, { recursive: true });
    const formFile = join(dir, "site/infrastructure/new-environment.yaml");
    writeFileSync(
      formFile,
      readFileSync(formFile, "utf8").replace("type: text", "type: rating"),
    );
    const run = await runIssueCheck([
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
    [
      "--draft given twice",
      ["--draft", "new-environment", "--draft", "x", sampleDir],
    ],
    ["too many arguments", [sampleDir, "a", "b"]],
    ["an unknown option", ["--fix", sampleDir]],
    ["a definitions directory that does not exist", [join(sampleDir, "nope")]],
  ])("exits 2 for %s", async (_name, args) => {
    const run = await runIssueCheck(args, () => fixture("every-field-filled"));
    expect(run.status).toBe(2);
    expect(run.output.result).toBe("could-not-run");
  });

  it("exits 2 when the input cannot be read", async () => {
    const run = await runIssueCheck([sampleDir, join(work, "missing.md")]);
    expect(run.status).toBe(2);
    expect(run.output.result).toBe("could-not-run");
  });

  it("ends an error thrown while reading the input as could-not-run", async () => {
    const run = await runIssueCheck([sampleDir], () => {
      throw new Error("broken");
    });
    expect(run).toEqual({
      status: 2,
      output: { result: "could-not-run", message: "broken" },
      summary: ["could-not-run: broken"],
    });
  });

  describe("in draft mode", () => {
    it("outputs the result and the issue title and body", async () => {
      const run = await runIssueCheck([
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

    it("exits 1 for values that fail", async () => {
      const run = await runIssueCheck(
        ["--draft", "new-environment", sampleDir],
        () => JSON.stringify({ ...filled, project: "Web" }),
      );
      expect(run.status).toBe(1);
      expect(run.output).toMatchObject({
        findings: [violation("project", "regex")],
      });
    });

    it("exits 3 for an unknown form ID", async () => {
      const run = await runIssueCheck(
        ["--draft", "other", sampleDir],
        () => "{}",
      );
      expect(run.status).toBe(3);
    });

    it.each([
      ["not JSON", "{"],
      ["not an object", '["web"]'],
      ["a name given twice", '{"project":"web","project":"api"}'],
    ])("exits 2 for values that are %s", async (_name, text) => {
      const run = await runIssueCheck(
        ["--draft", "new-environment", sampleDir],
        () => text,
      );
      expect(run.status).toBe(2);
      expect(run.output.result).toBe("could-not-run");
    });
  });
});

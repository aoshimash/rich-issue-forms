// The parity test (SPEC 6.6 (c), decision 38) on a copy of this repository's
// sample: it passes as committed, and reports each kind of mismatch between
// the emitted issue form and the form definition with the field.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import { runIssueCheck } from "./issue-check-command";
import { lintDefinitions } from "./lint";
import { runParityTest } from "./parity";

const root = new URL("..", import.meta.url).pathname;
const EMITTED = join(
  ".github",
  "ISSUE_TEMPLATE",
  "rich-issue-forms-new-environment.yml",
);

let repo: string;
let definitions: string;
let cases: string;
let emitted: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "parity-"));
  definitions = join(repo, "rich-issue-forms");
  cases = join(definitions, "cases", "new-environment.yaml");
  emitted = join(repo, EMITTED);
  cpSync(join(root, "sample/rich-issue-forms"), definitions, {
    recursive: true,
  });
  mkdirSync(join(repo, ".github", "ISSUE_TEMPLATE"), { recursive: true });
  cpSync(join(root, "sample", EMITTED), emitted);
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

async function run(files = [cases]) {
  const { forms } = await lintDefinitions(definitions);
  return runParityTest(definitions, forms, files);
}

const caseCount = (
  parse(
    readFileSync(
      join(root, "sample/rich-issue-forms/cases/new-environment.yaml"),
      "utf8",
    ),
  ) as {
    cases: unknown[];
  }
).cases.length;

interface Element {
  type: string;
  id?: string;
  attributes: {
    label?: string;
    options?: string[];
    multiple?: boolean;
    render?: string;
    default?: number;
  };
  validations?: { required?: boolean };
}

// Edits the emitted issue form's `body`, as a person editing the file would.
function editBody(edit: (body: Element[]) => void) {
  const text = readFileSync(emitted, "utf8");
  const form = parse(text);
  edit(form.body);
  writeFileSync(emitted, stringify(form));
}

// A case in which the optional `zone` is shown and left empty.
function noZone(): string {
  const file = join(repo, "no-zone.yaml");
  writeFileSync(
    file,
    [
      "form: new-environment",
      "cases:",
      "  - name: no zone",
      "    values: { project: 'web', stage: 'development', environmentName: 'web-development', region: 'north', services: ['cache'], instances: '1' }",
      "    expect: pass",
    ].join("\n"),
  );
  return file;
}

function element(body: Element[], id: string) {
  const found = body.find((item) => item.id === id);
  if (found === undefined) throw new Error(`no element ${id}`);
  return found;
}

describe("the sample", () => {
  it("has no difference", async () => {
    expect(await run()).toEqual({
      result: "pass",
      forms: 1,
      cases: caseCount,
      notWritable: 0,
      findings: [],
    });
  });

  it("runs from the command, exit status 0", async () => {
    const result = await runIssueCheck(["--parity", definitions, cases]);
    expect(result.status).toBe(0);
    expect(result.output).toMatchObject({ result: "pass", cases: caseCount });
  });
});

describe("a mismatch is reported with the field", () => {
  it("a label edited by hand", async () => {
    editBody((body) => {
      element(body, "approver").attributes.label = "Approved by";
    });
    const result = await run();
    expect(result.result).toBe("fail");
    expect(new Set(result.findings.map((f) => f.type))).toEqual(
      new Set(["difference"]),
    );
    expect(result.findings).toContainEqual({
      type: "difference",
      file: cases,
      case: "production asks for approval and at least two instances",
      field: "approver",
      expected: "### Approver\n\napprover-1",
      actual: "### Approved by\n\napprover-1",
    });
  });

  it("a choice label that the dropdown does not offer", async () => {
    editBody((body) => {
      (element(body, "stage").attributes.options as string[])[1] = "Stage";
    });
    const result = await run();
    expect(result.findings).toContainEqual({
      type: "difference",
      file: cases,
      case: "an approver outside production",
      field: "stage",
      expected: "### Stage\n\nStaging",
      actual: null,
      message: 'the dropdown has no option "Staging"',
    });
  });

  it("a multiple choice emitted as a single selection", async () => {
    editBody((body) => {
      delete element(body, "services").attributes.multiple;
    });
    const fields = (await run()).findings.flatMap((f) =>
      f.type === "difference" ? [[f.field, f.actual === null]] : [],
    );
    // Cases with two services cannot be entered.
    expect(fields).toContainEqual(["services", true]);
  });

  it("an element missing, an element that is not a field, the order, and an element not modeled", async () => {
    editBody((body) => {
      const zone = body.findIndex((item) => item.id === "zone");
      body.splice(zone, 1);
      body.splice(1, 0, {
        type: "input",
        id: "notes",
        attributes: { label: "Notes" },
      });
      body.splice(3, 0, ...body.splice(0, 1));
      element(body, "justification").type = "upload";
    });
    const result = await run();
    const elements = result.findings.filter((f) => f.type === "element");
    expect(elements).toEqual([
      {
        type: "element",
        form: "new-environment",
        file: emitted,
        reason: "unexpected",
        id: "notes",
      },
      {
        type: "element",
        form: "new-environment",
        file: emitted,
        reason: "not-modeled",
        id: "justification",
      },
      {
        type: "element",
        form: "new-environment",
        file: emitted,
        reason: "missing",
        id: "zone",
      },
      {
        type: "element",
        form: "new-environment",
        file: emitted,
        reason: "order",
        id: null,
      },
    ]);
    // The other fields are still compared, and agree.
    expect(result.findings.filter((f) => f.type === "difference")).toEqual([]);
  });

  it("a default added to an optional dropdown", async () => {
    editBody((body) => {
      element(body, "zone").attributes.default = 1;
    });
    expect((await run([noZone()])).findings).toMatchObject([
      { type: "difference", field: "zone", actual: null },
    ]);
  });

  it("an optional dropdown made required, which cannot be left empty", async () => {
    editBody((body) => {
      element(body, "zone").validations = { required: true };
    });
    expect((await run([noZone()])).findings).toMatchObject([
      { type: "difference", field: "zone", actual: null },
    ]);
  });

  it("an emitted issue form that is not there", async () => {
    rmSync(emitted);
    expect((await run()).findings).toEqual([
      {
        type: "unreadable-issue-form",
        form: "new-environment",
        file: emitted,
        message: "the file does not exist",
      },
    ]);
  });

  it("an emitted issue form that is not YAML", async () => {
    writeFileSync(emitted, "body: [");
    expect((await run()).findings).toMatchObject([
      { type: "unreadable-issue-form", form: "new-environment" },
    ]);
  });
});

describe("inputs", () => {
  it("a form that emits an issue form without cases is a finding", async () => {
    expect(await run([])).toEqual({
      result: "fail",
      forms: 0,
      cases: 0,
      notWritable: 0,
      findings: [{ type: "no-cases", form: "new-environment" }],
    });
  });

  it("a form that does not emit an issue form is not compared", async () => {
    const form = join(
      definitions,
      "site",
      "infrastructure",
      "new-environment.yaml",
    );
    writeFileSync(
      form,
      readFileSync(form, "utf8").replace(
        "emitIssueForm: true",
        "emitIssueForm: false",
      ),
    );
    rmSync(emitted);
    expect(await run()).toEqual({
      result: "pass",
      forms: 0,
      cases: 0,
      notWritable: 0,
      findings: [],
    });
  });

  it("values the form site cannot write are counted, not compared", async () => {
    const file = join(repo, "extra.yaml");
    writeFileSync(
      file,
      [
        "form: new-environment",
        "cases:",
        "  - name: a number for a text field",
        "    values: { project: 3 }",
        "    expect: [{ field: project, rule: value-type }]",
        "  - name: a valid request",
        "    values: { project: 'web', stage: 'development', environmentName: 'web-development', region: 'north', services: ['cache'], instances: '1' }",
        "    expect: pass",
      ].join("\n"),
    );
    expect(await run([file])).toMatchObject({
      result: "pass",
      cases: 1,
      notWritable: 1,
    });
  });

  it("a form whose cases all have values the form site cannot write is a finding", async () => {
    const file = join(repo, "unwritable.yaml");
    writeFileSync(
      file,
      [
        "form: new-environment",
        "cases:",
        "  - name: a number for a text field",
        "    values: { project: 3 }",
        "    expect: [{ field: project, rule: value-type }]",
      ].join("\n"),
    );
    expect(await run([file])).toMatchObject({
      result: "fail",
      cases: 0,
      notWritable: 1,
      findings: [{ type: "no-cases", form: "new-environment" }],
    });
  });

  it("a text field emitted as a textarea writes the same sections", async () => {
    editBody((body) => {
      element(body, "approver").type = "textarea";
    });
    expect((await run()).result).toBe("pass");
  });

  it("an invalid case file is reported as in fixture test mode", async () => {
    const file = join(repo, "broken.yaml");
    writeFileSync(file, "form: new-environment\ncases: []");
    expect((await run([cases, file])).findings).toEqual([
      {
        type: "invalid-case-file",
        file,
        path: "cases",
        reason: "no-cases",
        message: "`cases` has no case",
      },
    ]);
  });

  it("text is entered as the form site writes it, so untrimmed text is not a difference", async () => {
    const file = join(repo, "white-space.yaml");
    writeFileSync(
      file,
      [
        "form: new-environment",
        "cases:",
        "  - name: surrounding white space",
        "    values: { project: '  web  ', stage: 'development', region: 'north', services: ['cache', 'database'] }",
        "    expect: pass",
      ].join("\n"),
    );
    expect(await run([file])).toMatchObject({ result: "pass", cases: 1 });
  });
});

describe("the command", () => {
  it.each([
    [["--parity", "rich-issue-forms"]],
    [["--parity", "--cases", "rich-issue-forms", "cases"]],
  ])("refuses %j, exit status 2", async (args) => {
    expect((await runIssueCheck(args)).status).toBe(2);
  });

  it("exits 1 for a difference", async () => {
    editBody((body) => {
      element(body, "approver").attributes.label = "Approved by";
    });
    expect((await runIssueCheck(["--parity", definitions, cases])).status).toBe(
      1,
    );
  });
});

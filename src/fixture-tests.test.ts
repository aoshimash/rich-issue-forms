// Fixture tests (docs/fixture-tests.md): the sample form's case files, the
// reading of case files, the comparison, and the `--cases` mode of the issue
// check command with its exit statuses.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type FixtureFinding,
  readCaseFile,
  runFixtureTests,
} from "./fixture-tests";
import { exitStatus, runIssueCheck } from "./issue-check-command";
import { sampleDefinition, sampleDir } from "./sample-definition";

const sampleCases = join(sampleDir, "cases");

const forms = new Map([["new-environment", await sampleDefinition()]]);

// Values that pass: a development environment with no services.
const passing = `
      project: "web"
      stage: "development"
      environmentName: "web-development"
      region: "north"
      zone: "zone-1"
      services: ["none"]
      instances: "1"
      networkRange: "10.20.0.0/22"`;

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fixture-tests-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(name: string, source: string): string {
  const file = join(dir, name);
  writeFileSync(file, source);
  return file;
}

function invalid(source: string): Omit<FixtureFinding, "file" | "message">[] {
  return readCaseFile(forms, "cases.yaml", source).invalid.map((finding) => {
    if (finding.type !== "invalid-case-file") throw new Error("not invalid");
    return { type: finding.type, path: finding.path, reason: finding.reason };
  });
}

const problem = (path: string, reason: string) => ({
  type: "invalid-case-file",
  path,
  reason,
});

describe("the sample form's cases", () => {
  it("all give the expected result", async () => {
    const result = await runIssueCheck(["--cases", sampleDir, sampleCases]);
    expect(result.output).toEqual({ result: "pass", cases: 48, findings: [] });
    expect(result.status).toBe(exitStatus.pass);
  });
});

describe("comparing results", () => {
  it("reports a wrong expectation with the case name, the expected and the actual result", async () => {
    const file = write(
      "new-environment.yaml",
      `form: new-environment
cases:
  - name: passes
    values:${passing}
    expect: pass
  - name: expected to fail but passes
    values:${passing}
    expect:
      - field: project
        rule: regex
  - name: expected to pass but fails
    values:${passing.replace('"web"', '"Web"')}
    expect: pass
`,
    );
    expect(runFixtureTests(forms, [file])).toEqual({
      result: "fail",
      cases: 3,
      findings: [
        {
          type: "difference",
          file,
          case: "expected to fail but passes",
          expected: [{ type: "violation", field: "project", rule: "regex" }],
          actual: "pass",
        },
        {
          type: "difference",
          file,
          case: "expected to pass but fails",
          expected: "pass",
          actual: [{ type: "violation", field: "project", rule: "regex" }],
        },
      ],
    });
  });

  it("compares violations as an exact set, in any order", async () => {
    const values = passing
      .replace('"web"', '"Web"')
      .replace('["none"]', '["none", "cache"]');
    const file = write(
      "cases.yaml",
      `form: new-environment
cases:
  - name: both, in the other order
    values:${values}
    expect:
      - field: services
        rule: exclusive-choice
      - field: project
        rule: regex
  - name: one of the two
    values:${values}
    expect:
      - field: project
        rule: regex
`,
    );
    const result = runFixtureTests(forms, [file]);
    expect(result.findings.map((finding) => finding.type)).toEqual([
      "difference",
    ]);
    expect(result.findings[0]).toMatchObject({ case: "one of the two" });
  });

  it("reports as many violations as expected but other ones", async () => {
    const file = write(
      "cases.yaml",
      `form: new-environment
cases:
  - name: required instead of regex
    values:${passing.replace('"web"', '"Web"')}
    expect:
      - field: project
        rule: required
`,
    );
    expect(runFixtureTests(forms, [file]).findings).toEqual([
      expect.objectContaining({
        case: "required instead of regex",
        expected: [{ type: "violation", field: "project", rule: "required" }],
        actual: [{ type: "violation", field: "project", rule: "regex" }],
      }),
    ]);
  });

  it("evaluates an unquoted number as a number, which a text field rejects", async () => {
    const file = write(
      "cases.yaml",
      `form: new-environment
cases:
  - name: unquoted
    values:${passing.replace('instances: "1"', "instances: 1")}
    expect: pass
`,
    );
    expect(runFixtureTests(forms, [file]).findings).toEqual([
      expect.objectContaining({
        actual: [{ type: "violation", field: "instances", rule: "value-type" }],
      }),
    ]);
  });

  it("can expect a value for a name the form does not declare", async () => {
    const file = write(
      "cases.yaml",
      `form: new-environment
cases:
  - name: unknown name
    values:${passing}
      colour: "red"
    expect:
      - field: colour
        rule: unknown-field
`,
    );
    expect(runFixtureTests(forms, [file])).toEqual({
      result: "pass",
      cases: 1,
      findings: [],
    });
  });

  it("is the result of the issue check in draft mode", async () => {
    const values = { project: "Web", stage: "staging" };
    const draft = await runIssueCheck(
      ["--draft", "new-environment", sampleDir],
      () => JSON.stringify(values),
    );
    const file = write(
      "cases.yaml",
      `form: new-environment
cases:
  - name: draft
    values: ${JSON.stringify(values)}
    expect: pass
`,
    );
    const [difference] = runFixtureTests(forms, [file]).findings;
    expect(difference).toMatchObject({
      actual: (draft.output as { findings: unknown }).findings,
    });
  });
});

describe("invalid case files", () => {
  it("reports a file that is not valid YAML, and runs the other files", async () => {
    const broken = write("a.yaml", "form: [new-environment\n");
    const good = write(
      "b.yaml",
      `form: new-environment\ncases:\n  - name: ok\n    values:${passing}\n    expect: pass\n`,
    );
    const result = runFixtureTests(forms, [broken, good]);
    expect(result).toMatchObject({
      result: "fail",
      cases: 1,
      findings: [
        {
          type: "invalid-case-file",
          file: broken,
          path: "(root)",
          reason: "yaml-syntax",
        },
      ],
    });
  });

  it("reports a duplicate key as invalid YAML", async () => {
    expect(invalid("form: a\nform: b\ncases: []\n")).toEqual([
      problem("(root)", "yaml-syntax"),
    ]);
  });

  it("reports a file that is not a mapping, or lacks or adds a member", async () => {
    expect(invalid("- form\n")).toEqual([problem("(root)", "wrong-type")]);
    expect(invalid("form: new-environment\nextra: 1\n")).toEqual([
      problem("(root)", "missing-member"),
      problem("extra", "unexpected-member"),
    ]);
  });

  it("reports a form that no definition declares", async () => {
    expect(invalid("form: no-such-form\ncases: []\n")).toEqual([
      problem("form", "unknown-form"),
    ]);
    expect(invalid("form: 1\ncases: []\n")).toEqual([
      problem("form", "wrong-type"),
    ]);
  });

  it("reports a file without cases", async () => {
    expect(invalid("form: new-environment\ncases: []\n")).toEqual([
      problem("cases", "no-cases"),
    ]);
    expect(invalid("form: new-environment\ncases: {}\n")).toEqual([
      problem("cases", "wrong-type"),
    ]);
  });

  it("reports each invalid case and runs the valid ones", async () => {
    const read = readCaseFile(
      forms,
      "cases.yaml",
      `form: new-environment
cases:
  - just a string
  - name: no values
    expect: pass
  - name: ""
    values: {}
    expect: pass
  - name: valid
    values:${passing}
    expect: pass
  - name: valid
    values: {}
    expect: pass
  - name: values not a mapping
    values: [1]
    expect: maybe
  - name: extra
    values: {}
    expect: pass
    title: x
`,
    );
    expect(
      read.invalid.map((finding) =>
        finding.type === "invalid-case-file"
          ? [finding.path, finding.reason]
          : [],
      ),
    ).toEqual([
      ["cases[0]", "wrong-type"],
      ["cases[1]", "missing-member"],
      ["cases[2].name", "wrong-type"],
      ["cases[4].name", "duplicate-name"],
      ["cases[5].values", "wrong-type"],
      ["cases[5].expect", "wrong-type"],
      ["cases[6].title", "unexpected-member"],
    ]);
    expect(read.cases.map((item) => item.name)).toEqual(["valid"]);
  });

  it("reports an expectation naming an unknown field or rule", async () => {
    expect(
      invalid(`form: new-environment
cases:
  - name: wrong expectations
    values: {}
    expect:
      - field: colour
        rule: required
      - field: project
        rule: no-such-rule
      - field: project
        rule: fixed-value
      - field: project
        rule: required
      - field: project
        rule: required
      - field: project
      - project
      - field: 1
        rule: required
      - field: project
        rule: unknown-field
`),
    ).toEqual([
      problem("cases[0].expect[0].field", "unknown-field"),
      problem("cases[0].expect[1].rule", "unknown-rule"),
      problem("cases[0].expect[2].rule", "unknown-rule"),
      problem("cases[0].expect[4]", "duplicate-violation"),
      problem("cases[0].expect[5]", "missing-member"),
      problem("cases[0].expect[6]", "wrong-type"),
      problem("cases[0].expect[7].field", "wrong-type"),
      problem("cases[0].expect[8].field", "unknown-field"),
    ]);
  });

  it("reads a check violation with the check name, which only the rule check has", async () => {
    expect(
      invalid(`form: new-environment
cases:
  - name: check expectations
    values: {}
    expect:
      - field: networkRange
        rule: check
        check: network-range
      - field: networkRange
        rule: check
        check: other-check
      - field: networkRange
        rule: check
        check: network-range
      - field: networkRange
        rule: check
      - field: networkRange
        rule: check
        check: 1
      - field: project
        rule: required
        check: network-range
`),
    ).toEqual([
      problem("cases[0].expect[2]", "duplicate-violation"),
      problem("cases[0].expect[3]", "missing-member"),
      problem("cases[0].expect[4].check", "wrong-type"),
      problem("cases[0].expect[5].check", "unexpected-member"),
    ]);
  });

  it("compares a check violation by its check name", async () => {
    const run = (check: string) =>
      runFixtureTests(forms, [
        write(
          "cases.yaml",
          `form: new-environment
cases:
  - name: production with a /24
    values:${passing
      .replace('stage: "development"', 'stage: "production"')
      .replace(
        'environmentName: "web-development"',
        'environmentName: "web-production"',
      )
      .replace(
        'instances: "1"',
        'instances: "2"\n      approver: "approver-1"\n      justification: "x"',
      )
      .replace("10.20.0.0/22", "10.20.0.0/24")}
    expect:
      - field: networkRange
        rule: check
        check: ${check}
`,
        ),
      ]);
    expect(run("network-range")).toMatchObject({ result: "pass" });
    expect(run("other-check")).toMatchObject({
      result: "fail",
      findings: [
        {
          type: "difference",
          actual: [
            {
              type: "violation",
              field: "networkRange",
              rule: "check",
              check: "network-range",
            },
          ],
        },
      ],
    });
  });

  it("reports an empty expectation, which is written `pass`", async () => {
    expect(
      invalid(
        "form: new-environment\ncases:\n  - name: a\n    values: {}\n    expect: []\n",
      ),
    ).toEqual([problem("cases[0].expect", "empty-expectation")]);
  });

  it("never evaluates a value: an expression is a string like any other", async () => {
    const file = write(
      "cases.yaml",
      `form: new-environment
cases:
  - name: an expression as a value
    values:${passing.replace('"web"', "\"{stage} + 'x'\"")}
    expect:
      - field: project
        rule: regex
`,
    );
    expect(runFixtureTests(forms, [file]).result).toBe("pass");
  });
});

describe("the --cases command", () => {
  it("exits 1 for a difference or an invalid case file", async () => {
    write("cases.yaml", "form: no-such-form\ncases: []\n");
    const result = await runIssueCheck(["--cases", sampleDir, dir]);
    expect(result.status).toBe(exitStatus.fail);
    expect(result.output).toMatchObject({ result: "fail", cases: 0 });
    expect(result.summary.at(-1)).toBe(
      "fail: 0 case(s) run, 0 difference(s), 1 invalid case file finding(s)",
    );
  });

  it("reads every .yaml file of a directory, in name order", async () => {
    write("b.yaml", "form: no-such-form\ncases: []\n");
    write("a.yaml", "- not a mapping\n");
    write("c.yml", "not read\n");
    const result = await runIssueCheck(["--cases", sampleDir, dir]);
    expect(
      (result.output as { findings: FixtureFinding[] }).findings.map(
        (finding) => finding.file,
      ),
    ).toEqual([join(dir, "a.yaml"), join(dir, "b.yaml")]);
  });

  it("could not run without a cases path, with --draft, or without case files", async () => {
    for (const args of [
      ["--cases", sampleDir],
      ["--cases", "--draft", "new-environment", sampleDir, sampleCases],
      ["--cases", sampleDir, dir],
      ["--cases", sampleDir, join(dir, "missing.yaml")],
    ]) {
      const result = await runIssueCheck(args);
      expect(result.status).toBe(exitStatus["could-not-run"]);
      expect(result.output.result).toBe("could-not-run");
    }
  });

  it("could not run on definitions with a lint error", async () => {
    mkdirSync(join(dir, "site"));
    write("site/_page.yaml", "defaultLocale: en\n");
    const result = await runIssueCheck(["--cases", dir, sampleCases]);
    expect(result.status).toBe(exitStatus["could-not-run"]);
  });
});

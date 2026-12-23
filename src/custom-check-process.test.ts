// Custom checks (docs/custom-checks.md) as the commands load and run them: the
// committed linter, issue check, and site generator, run with Node.js on a
// copy of the sample definitions whose check is replaced. Vitest imports
// modules through its own loader, so refusing imports from a check and the
// handling of errors a check leaves behind are only tested here, on the
// prebuilt files that CI compares with a build of the source.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const prebuilt = join(root, ".github/rich-issue-forms");

let work: string;
let definitions: string;

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "custom-check-process-"));
  definitions = join(work, "rich-issue-forms");
  cpSync(join(root, "sample/rich-issue-forms"), definitions, {
    recursive: true,
  });
  // The linter's command compares the emitted issue forms (decision 35).
  cpSync(
    join(root, "sample/.github/ISSUE_TEMPLATE"),
    join(work, ".github/ISSUE_TEMPLATE"),
    { recursive: true },
  );
  return () => rmSync(work, { recursive: true, force: true });
});

function setCheck(source: string, name = "network-range"): void {
  writeFileSync(join(definitions, "checks", `${name}.mjs`), source);
}

function node(script: string, args: string[], input?: string) {
  const run = spawnSync(process.execPath, [join(prebuilt, script), ...args], {
    input,
    encoding: "utf8",
    timeout: 20_000,
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

const lint = () => node("lint-definitions.js", [definitions]);

// Values that pass every rule of the sample form except, for a stage of
// production, the network range check: a /24 is too small.
const values = (networkRange: string, stage = "staging") =>
  JSON.stringify({
    project: "web",
    stage,
    environmentName: `web-${stage}`,
    region: "east",
    zone: "zone-4",
    services: ["none"],
    instances: "2",
    networkRange,
    ...(stage === "production"
      ? { approver: "approver-1", justification: "Traffic." }
      : {}),
  });

const draft = (input: string) =>
  node("check-issue.js", ["--draft", "new-environment", definitions], input);

// The result line, and that standard output holds nothing else.
function result(stdout: string): Record<string, unknown> {
  const lines = stdout.split("\n");
  expect(lines).toHaveLength(2);
  expect(lines[1]).toBe("");
  return JSON.parse(lines[0] as string);
}

describe("the linter", () => {
  it.each([
    ["a relative path", 'import x from "./other.mjs";'],
    ["a built-in module", 'import { readFileSync } from "node:fs";'],
    ["a package", 'import x from "yaml";'],
    [
      "a URL, which a browser would load",
      'import x from "https://example.test/x.mjs";',
    ],
    ["a data: URL", 'import "data:text/javascript,export default 1";'],
  ])("refuses an import declaration of %s", (_name, declaration) => {
    setCheck(`${declaration}\nexport default () => true;\n`);
    const run = lint();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(
      /checks\/network-range\.mjs: error check-load-failure: custom check: it cannot be loaded: Error: a custom check must not import anything: file:\S+network-range\.mjs imports "/,
    );
  });

  it("refuses an awaited import() at the top level", () => {
    setCheck('await import("node:fs");\nexport default () => true;\n');
    expect(lint().stdout).toMatch(
      /error check-load-failure: .*must not import anything/,
    );
  });

  it("loads a check whose top-level import() failure is handled", () => {
    setCheck(
      'await import("node:fs").catch(() => {});\nexport default (v) => v === null || v.length > 0;\n',
    );
    expect(lint()).toMatchObject({ status: 0, stdout: "" });
  });

  it("reports a rejection the top-level code leaves unhandled, without crashing", () => {
    setCheck('import("node:fs");\nexport default () => true;\n');
    const run = lint();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(
      /network-range\.mjs: error check-load-failure: custom check: its top-level code left an error: Error: a custom check must not import anything/,
    );
    expect(run.stdout).toMatch(/1 error\(s\), 0 warning\(s\)\n$/);
  });

  it("reports an exception a timer of the top-level code throws later", () => {
    setCheck(
      'setTimeout(() => { throw new Error("later"); }, 50);\nexport default () => true;\n',
    );
    const run = lint();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(
      /network-range\.mjs: error check-load-failure: custom check: its top-level code left an error that was raised later: Error: later/,
    );
  });

  it("names the check a later error comes from, not the check being loaded meanwhile", () => {
    setCheck(
      'setTimeout(() => { throw new Error("from aa"); }, 20);\nexport default () => true;\n',
      "aa-timer",
    );
    setCheck(
      "await new Promise((done) => setTimeout(done, 200));\nexport default () => true;\n",
      "bb-slow",
    );
    const run = lint();
    expect(run.stdout).toMatch(
      /aa-timer\.mjs: error check-load-failure: custom check: its top-level code left an error that was raised later: Error: from aa/,
    );
    expect(run.stdout).not.toMatch(/bb-slow\.mjs: error check-load-failure/);
  });

  it("reports a top-level await that never settles", () => {
    setCheck("await new Promise(() => {});\nexport default () => true;\n");
    const run = lint();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(
      /network-range\.mjs: error check-load-failure: custom check: its top-level code never finished/,
    );
  });

  it("does not end with exit status 0 when a check calls process.exit(0) while it is loaded", () => {
    setCheck("process.exit(0);\nexport default () => true;\n");
    const run = lint();
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/ended with exit status 0 before it reported/);
  });

  it("reports a rejection with a value that is not an error", () => {
    setCheck('Promise.reject("no");\nexport default () => true;\n');
    expect(lint().stdout).toMatch(
      /error check-load-failure: custom check: its top-level code left an error: no/,
    );
  });
});

describe("the issue check", () => {
  it("reports a failing check with the rule check and the check name", () => {
    const run = draft(values("10.20.0.0/24", "production"));
    expect(run.status).toBe(1);
    expect(result(run.stdout)).toMatchObject({
      result: "fail",
      findings: [
        {
          type: "violation",
          field: "networkRange",
          rule: "check",
          check: "network-range",
        },
      ],
    });
  });

  it("gives the check the normalized value", () => {
    expect(draft(values("  10.20.0.0/24 \r\n")).status).toBe(0);
  });

  it.each([
    ["throws", 'throw new Error("boom\\n::warning::x");'],
    ["returns a string", 'return "yes";'],
    ["returns undefined", "return undefined;"],
    ["returns a promise", "return Promise.resolve(true);"],
  ])("is could-not-run, exit status 2, for a check that %s", (_name, body) => {
    setCheck(`export default function (value, values) { ${body} }\n`);
    const run = draft(values("10.20.0.0/24"));
    expect(run.status).toBe(2);
    const output = result(run.stdout);
    expect(output.result).toBe("could-not-run");
    expect(output.message).toMatch(
      /^custom check "network-range" on field "networkRange" (threw|returned)/,
    );
  });

  it("gives the check frozen values of only its field and the fields it names", () => {
    setCheck(`export default function (value, values) {
  if (Object.getPrototypeOf(values) !== null) throw new Error("prototype");
  if (!Object.isFrozen(values)) throw new Error("not frozen");
  if (Object.keys(values).join() !== "networkRange,stage") throw new Error(Object.keys(values).join());
  if (values.networkRange !== value) throw new Error("value");
  return true;
}
`);
    expect(draft(values("10.20.0.0/24")).status).toBe(0);
  });

  it("is could-not-run, never a pass, for a rejection the check leaves unhandled", () => {
    setCheck(
      'export default function () { import("node:fs"); return true; }\n',
    );
    const run = draft(values("10.20.0.0/24"));
    expect(run.status).toBe(2);
    const output = result(run.stdout);
    expect(output.result).toBe("could-not-run");
    expect(output.message).toMatch(/must not import anything/);
  });

  it("is could-not-run for an exception a timer started by the check throws later", () => {
    setCheck(
      'export default function () { setTimeout(() => { throw new Error("later"); }, 20); return true; }\n',
    );
    const run = draft(values("10.20.0.0/24"));
    expect(run.status).toBe(2);
    expect(result(run.stdout).message).toMatch(/Error: later/);
  });

  it("names the check whose top-level code throws later, as a lint error", () => {
    setCheck(
      'setTimeout(() => { throw new Error("later"); }, 50);\nexport default () => true;\n',
    );
    const run = draft(values("10.20.0.0/24"));
    expect(run.status).toBe(2);
    expect(result(run.stdout).result).toBe("could-not-run");
    expect(run.stderr).toMatch(
      /network-range\.mjs: error check-load-failure: .*Error: later/,
    );
  });

  it("is could-not-run for a check with an import declaration", () => {
    setCheck('import "node:fs";\nexport default () => true;\n');
    const run = node("check-issue.js", [
      definitions,
      join(root, "fixtures/sample-form-bodies/every-field-filled.md"),
    ]);
    expect(run.status).toBe(2);
    expect(result(run.stdout).result).toBe("could-not-run");
    expect(run.stderr).toMatch(/check-load-failure/);
  });

  it.each([
    ["the check of an issue body", "body"],
    ["draft mode", "draft"],
    ["fixture test mode", "cases"],
  ])(
    "is could-not-run, exit status 2, when a check calls process.exit(0), in %s",
    (_name, mode) => {
      setCheck("export default function () { process.exit(0); }\n");
      const summary = join(work, "summary.md");
      const run =
        mode === "draft"
          ? draft(values("10.20.0.0/24"))
          : mode === "cases"
            ? node("check-issue.js", [
                "--cases",
                definitions,
                join(definitions, "cases"),
              ])
            : node("check-issue.js", [
                "--job-summary",
                summary,
                definitions,
                join(root, "fixtures/sample-form-bodies/every-field-filled.md"),
              ]);
      expect(run.status).toBe(2);
      const output = result(run.stdout);
      expect(output.result).toBe("could-not-run");
      expect(output.message).toMatch(/process\.exit/);
      if (mode === "body")
        expect(readFileSync(summary, "utf8")).toContain("**Could not run.**");
    },
  );

  it("keeps a check's console output off standard output", () => {
    setCheck(`export default function (value, values) {
  console.log("::warning::from the check", value, values);
  console.info("info");
  return true;
}
`);
    const run = draft(values("10.20.0.0/24"));
    expect(run.status).toBe(0);
    expect(result(run.stdout).result).toBe("pass");
    expect(run.stderr).toContain("::warning::from the check 10.20.0.0/24");
  });

  it("runs the check of the sample's cases", () => {
    const run = node("check-issue.js", [
      "--cases",
      definitions,
      join(definitions, "cases"),
    ]);
    expect(run.status).toBe(0);
  });
});

describe("the site generator", () => {
  it("copies the check byte for byte and refuses a check that leaves an error", () => {
    const out = join(work, "site");
    const ok = node("generate-site.js", [definitions, out, "octo-org/forms"]);
    expect(ok.status).toBe(0);
    expect(existsSync(join(out, "_assets/checks/network-range.js"))).toBe(true);

    setCheck('import("node:fs");\nexport default () => true;\n');
    const failed = node("generate-site.js", [
      definitions,
      join(work, "other"),
      "octo-org/forms",
    ]);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toMatch(/check-load-failure/);
    expect(existsSync(join(work, "other"))).toBe(false);
  });

  it("does not end with exit status 0 when a check calls process.exit(0) while it is loaded", () => {
    setCheck("process.exit(0);\nexport default () => true;\n");
    const run = node("generate-site.js", [
      definitions,
      join(work, "site"),
      "octo-org/forms",
    ]);
    expect(run.status).toBe(1);
    expect(existsSync(join(work, "site"))).toBe(false);
  });

  it.each([
    ["--issue-forms", []],
    ["--preview", ["octo-org/forms"]],
  ])(
    "does not end with exit status 0 when a check calls process.exit(0) while it is loaded, with %s",
    (mode, repository) => {
      setCheck("process.exit(0);\nexport default () => true;\n");
      const run = node("generate-site.js", [mode, definitions, ...repository]);
      expect(run.status).toBe(1);
      expect(run.stderr).toMatch(/ended with exit status 0 before it finished/);
    },
  );

  it("writes the issue forms, and ends with exit status 0", () => {
    const run = node("generate-site.js", ["--issue-forms", definitions]);
    expect(run).toMatchObject({ status: 0, stderr: "" });
    expect(run.stdout).toMatch(/^unchanged /);
  });

  it("reports a definition error with --issue-forms once, without blaming a check", () => {
    writeFileSync(join(definitions, "site/_page.yaml"), "title: [");
    const run = node("generate-site.js", ["--issue-forms", definitions]);
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/yaml-syntax/);
    expect(run.stderr).not.toMatch(/process\.exit/);
  });
});

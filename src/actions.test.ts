// The actions that repositories run (actions/), and the workflows that call
// them: the skill's templates, and this repository's own. What the workflows
// are allowed to do, and the scripts of the issue check action run as the
// runner runs them, with bash, on event payloads whose issue body is hostile.
// The scripts run the committed prebuilt files, which CI compares with a build
// of the source.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
const TEMPLATES = "skills/rich-issue-forms/templates/workflows";

function read(path: string): string {
  return readFileSync(join(root, path), "utf8");
}

interface Step {
  name?: string;
  uses?: string;
  run?: string;
  shell?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Workflow {
  "run-name"?: string;
  on: unknown;
  permissions: unknown;
  jobs: Record<
    string,
    { permissions: unknown; steps: Step[]; [key: string]: unknown }
  >;
}
interface Action {
  inputs?: Record<string, unknown>;
  runs: { using: string; steps: Step[] };
}

const actions = readdirSync(join(root, "actions"));
const action = (name: string) =>
  parse(read(`actions/${name}/action.yml`)) as Action;
const template = (name: string) =>
  read(`${TEMPLATES}/rich-issue-forms-${name}.yml`);

// Renovate pins an action of this repository as `<action>@<commit> # v7`. This
// reads it as `<action>@v7`, the form the skill's workflows name it in. A commit
// without the version in a comment stays as it is, and matches no tag.
function byTag(source: string): string {
  return source.replace(/@[0-9a-f]{40} # (v\d+)(?:\.\d+)*$/gm, "@$1");
}

function expressions(source: string): string[] {
  return [...source.matchAll(/\$\{\{(.*?)\}\}/g)].map((match) =>
    (match[1] ?? "").trim(),
  );
}

function fixture(name: string): string {
  return read(`fixtures/sample-form-bodies/${name}.md`);
}

describe.each(actions)("the action %s", (name) => {
  const { runs } = parse(byTag(read(`actions/${name}/action.yml`))) as Action;

  it("runs only prebuilt files that exist, on the Node.js version they are built for", () => {
    expect(runs.using).toBe("composite");
    expect(runs.steps[0]).toEqual({
      uses: "actions/setup-node@v7",
      with: { "node-version": "26" },
    });
    const source = read(`actions/${name}/action.yml`);
    const programs = [
      ...source.matchAll(/"\$GITHUB_ACTION_PATH\/\.\.\/\.\.\/([^"]+)"/g),
    ].map((match) => match[1] ?? "");
    expect(programs.length).toBeGreaterThan(0);
    for (const program of programs) {
      expect(existsSync(join(root, program)), program).toBe(true);
    }
  });

  it("uses no secret, and no expression inside a script", () => {
    const source = read(`actions/${name}/action.yml`);
    expect(source).not.toMatch(/secrets\.|github\.token/);
    for (const step of runs.steps) {
      expect(step.run ?? "").not.toContain("${{");
    }
  });
});

describe("the skill's workflows", () => {
  const names = readdirSync(join(root, TEMPLATES));

  it.each(names)(
    "%s calls an action of a release, in a job that can only read the repository",
    (name) => {
      const workflow = parse(read(`${TEMPLATES}/${name}`)) as Workflow;
      expect(workflow.permissions).toEqual({});
      const calling = Object.values(workflow.jobs).filter((job) =>
        job.steps.some((step) =>
          step.uses?.startsWith("aoshimash/rich-issue-forms/"),
        ),
      );
      expect(calling).toHaveLength(1);
      expect(calling[0]?.permissions).toEqual({ contents: "read" });
      for (const step of calling[0]?.steps ?? []) {
        const own = /^aoshimash\/rich-issue-forms\/actions\/(.+)@VERSION$/.exec(
          step.uses ?? "",
        );
        if (own !== null) {
          expect(actions).toContain(own[1]);
          // Every input the workflow passes is one the action has.
          const inputs = Object.keys(action(own[1] ?? "").inputs ?? {});
          expect(inputs).toEqual(Object.keys(step.with ?? {}));
        } else {
          expect(step.uses).toMatch(/^actions\/[a-z-]+@v\d+$/);
        }
      }
      expect(calling[0]?.steps[0]).toEqual({
        uses: "actions/checkout@v7",
        with: { "persist-credentials": false },
      });
    },
  );

  it("deploys as this repository does, apart from what is generated", () => {
    const parts = (source: string) => {
      const { on, jobs, ...rest } = parse(source) as Workflow;
      const { generate, ...others } = jobs;
      const steps = (generate?.steps ?? []).map(({ uses, run }) => uses ?? run);
      return {
        rest,
        others,
        generate: { ...generate, steps: [steps[0], steps.at(-1)] },
      };
    };
    expect(
      parts(byTag(read(".github/workflows/rich-issue-forms-deploy.yml"))),
    ).toEqual(parts(template("deploy")));
  });

  it("run actions that are tried on every pull request to this repository", () => {
    const { check } = (parse(read(".github/workflows/ci.yml")) as Workflow)
      .jobs;
    const used = check?.steps.map((step) => step.uses);
    expect(used).toContain("$/actions/check-definitions");
    expect(used).toContain("$/actions/generate-site");
  });
});

describe("the issue check workflow", () => {
  const source = template("issue-check");
  const workflow = parse(source) as Workflow;

  it("runs on an issue being opened or edited, and on nothing else", () => {
    expect(workflow.on).toEqual({ issues: { types: ["opened", "edited"] } });
  });

  it("passes no issue-controlled string through an expression", () => {
    // The issue number is an integer from GitHub, not from the issue author.
    expect(expressions(source)).toEqual(["github.event.issue.number"]);
    expect(workflow["run-name"]).toContain(`\${{ github.event.issue.number }}`);
    expect(expressions(read("actions/check-issue/action.yml"))).toEqual([]);
  });
});

describe("the scripts of the issue check action", () => {
  const { steps } = action("check-issue").runs;
  let work: string;
  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), "issue-check-workflow-"));
    return () => rmSync(work, { recursive: true, force: true });
  });

  // Runs every `run:` step in order, as the runner does with `shell: bash`
  // (`bash --noprofile --norc -eo pipefail {0}`), in `cwd` (the repository
  // root by default), with the issue body in the event payload file. Returns the last
  // step's exit status, its output with standard error merged as the runner
  // logs it, and the job summary.
  function runSteps(body: string | null, cwd = join(root, "sample")) {
    const event = join(work, "event.json");
    writeFileSync(event, JSON.stringify({ action: "opened", issue: { body } }));
    const summary = join(work, "summary.md");
    writeFileSync(summary, "");
    let result = { status: 0, output: "" };
    for (const [index, step] of steps.entries()) {
      if (step.run === undefined) continue;
      const script = join(work, `step-${index}.sh`);
      writeFileSync(script, step.run);
      // Both streams into one, in the order written, as the runner logs them.
      const run = spawnSync(
        "bash",
        ["-c", 'exec bash --noprofile --norc -eo pipefail "$0" 2>&1', script],
        {
          cwd,
          encoding: "utf8",
          env: {
            PATH: process.env.PATH,
            GITHUB_ACTION_PATH: join(root, "actions/check-issue"),
            GITHUB_EVENT_PATH: event,
            GITHUB_STEP_SUMMARY: summary,
            RUNNER_TEMP: work,
          },
        },
      );
      result = { status: run.status ?? -1, output: run.stdout + run.stderr };
      if (result.status !== 0) break;
    }
    return { ...result, summary: readFileSync(summary, "utf8") };
  }

  // The output's lines between the stop and the resume command, which the
  // runner does not process as workflow commands.
  function stoppedLines(output: string): string[] {
    const lines = output.trimEnd().split("\n");
    const start = /^::stop-commands::([0-9a-f]{32})$/.exec(lines[0] ?? "");
    expect(start).not.toBeNull();
    const token = start?.[1] as string;
    expect(lines.at(-1)).toBe(`::${token}::`);
    const inner = lines.slice(1, -1);
    for (const line of inner) {
      expect(line).not.toContain(token);
    }
    return inner;
  }

  it("passes an issue written by the form site, and says so in the summary", () => {
    const run = runSteps(fixture("every-field-filled"));
    expect(run.status).toBe(0);
    expect(stoppedLines(run.output).at(-1)).toBe(
      '{"result":"pass","form":"new-environment","findings":[]}',
    );
    expect(run.summary).toContain("**Pass.**");
  });

  it("passes an issue created from the emitted issue form, and fails it edited to break a rule", () => {
    const body = readFileSync(
      join(
        root,
        "fixtures/github-issue-forms/issue-template-output/sample-web-ui.md",
      ),
      "utf8",
      // Captured before the sample gained the required field `networkRange`.
    ).replace(
      "### Approver",
      "### Network range\n\n10.20.0.0/22\n\n### Approver",
    );
    const run = runSteps(body);
    expect(run.status).toBe(0);
    expect(stoppedLines(run.output).at(-1)).toBe(
      '{"result":"pass","form":"new-environment","findings":[]}',
    );
    const broken = runSteps(
      body.replace("### Project name\n\nweb", "### Project name\n\nWeb App"),
    );
    expect(broken.status).toBe(1);
    expect(broken.summary).toContain(
      "| violation | field &#34;project&#34;, rule &#34;regex&#34; |",
    );
  });

  it("fails the run for an issue with an edited value, naming the field and rule", () => {
    const body = fixture("every-field-filled").replace(
      '"project":"web"',
      '"project":"Web App"',
    );
    const run = runSteps(body);
    expect(run.status).toBe(1);
    expect(run.summary).toContain("**Fail.**");
    expect(run.summary).toContain(
      "| disagreement | reason &#34;parts&#45;differ&#34; |",
    );
    expect(run.summary).toContain(
      "| violation | field &#34;project&#34;, rule &#34;regex&#34; |",
    );
  });

  it("fails the run with status 2 when the definitions do not lint clean", () => {
    // A checkout whose form definition uses an unsupported field type.
    const checkout = join(work, "checkout");
    cpSync(
      join(root, "sample/rich-issue-forms"),
      join(checkout, "rich-issue-forms"),
      {
        recursive: true,
      },
    );
    const form = join(
      checkout,
      "rich-issue-forms/site/infrastructure/new-environment.yaml",
    );
    writeFileSync(
      form,
      readFileSync(form, "utf8").replace("type: text", "type: rating"),
    );
    const run = runSteps(fixture("every-field-filled"), checkout);
    expect(run.status).toBe(2);
    expect(stoppedLines(run.output).at(-1)).toMatch(
      /^\{"result":"could-not-run"/,
    );
    expect(run.summary).toContain("**Could not run.**");
  });

  // A custom check runs in the command's process and can end it without a
  // result: process.reallyExit skips the command's own exit handler.
  it("fails the run as could not run for exit status 0 without a pass result", () => {
    const checkout = join(work, "checkout");
    cpSync(
      join(root, "sample/rich-issue-forms"),
      join(checkout, "rich-issue-forms"),
      {
        recursive: true,
      },
    );
    writeFileSync(
      join(checkout, "rich-issue-forms/checks/network-range.mjs"),
      'export default function () { process.stdout.write("{\\"result\\":\\"fail\\"}\\n"); process.reallyExit(0); }\n',
    );
    const run = runSteps(fixture("every-field-filled"), checkout);
    expect(run.status).toBe(2);
    expect(run.output).toContain(
      "The issue check ended with status 0 without the result it stands for",
    );
    expect(run.summary).toContain("**Could not run.**");
  });

  it.each([
    ["a plain body", "Something is broken."],
    ["no body", null],
  ])("does not fail the run for %s, an unidentified form", (_name, body) => {
    const run = runSteps(body);
    expect(run.status).toBe(0);
    expect(stoppedLines(run.output).at(-1)).toBe(
      '{"result":"unidentified-form","form":null,"reason":"no-data-block","findings":[]}',
    );
    expect(run.summary).toContain("**Unidentified form**");
  });

  // Names that the check prints: field names and the form ID come from the
  // body. Each tries to run a shell command, start a workflow command, be
  // read as an expression, or break the summary's Markdown or HTML.
  const hostile = [
    "$(touch PWNED)",
    "`touch PWNED`",
    "'; touch PWNED; '",
    "::set-output name=x::y",
    "::warning::injected",
    "##[warning]injected",
    "x\n::error::injected",
    `\${{ github.token }}`,
    "<img src=x onerror=alert(1)>",
    "</td></tr></table><script>alert(1)</script>",
    "a | b",
    "**bold** _em_ [link](https://example.com)",
  ];

  it("treats hostile names in the body as data", () => {
    const fields = Object.fromEntries(hostile.map((name) => [name, "v"]));
    const body = [
      hostile.join("\n"),
      "",
      "<details>",
      "<summary>Form data</summary>",
      "",
      "```json",
      JSON.stringify({ form: "new-environment", fields }),
      "```",
      "",
      "</details>",
      "",
    ].join("\n");
    const run = runSteps(body);
    expect(run.status).toBe(1);
    expect(existsSync(join(root, "sample/PWNED"))).toBe(false);
    expect(existsSync(join(work, "PWNED"))).toBe(false);

    // No printed line can start a workflow command: each name is printed as
    // a JSON string, so a line break in it stays `\n`. The `##[` form is
    // matched anywhere in a line, so the stop command is what keeps it inert.
    const lines = stoppedLines(run.output);
    for (const line of lines) {
      expect(line.trimStart().startsWith("::")).toBe(false);
    }
    expect(lines.some((line) => line.includes("##[warning]"))).toBe(true);

    // Every hostile character is a character reference in the summary, so the
    // Markdown has only the structure the summary writes.
    const rows = run.summary
      .split("\n")
      .filter((line) => line.startsWith("| "));
    const unknown = rows.filter((row) =>
      row.endsWith("rule &#34;unknown&#45;field&#34; |"),
    );
    expect(unknown).toHaveLength(hostile.length);
    for (const row of rows) {
      expect(row.match(/\|/g)).toHaveLength(3);
      expect(row.replace(/&#\d+;/g, "")).not.toMatch(/[<>`*_[\]$:#{}\\&]/);
    }
    expect(run.summary).toContain(
      "field &#34;&#36;&#40;touch PWNED&#41;&#34;, rule &#34;unknown&#45;field&#34;",
    );
  });

  it("treats a hostile form ID as data", () => {
    const body = [
      "<details>",
      "<summary>Form data</summary>",
      "",
      "```json",
      JSON.stringify({
        form: "<script>alert(1)</script>\n::warning::injected",
        fields: {},
      }),
      "```",
      "",
      "</details>",
      "",
    ].join("\n");
    const run = runSteps(body);
    expect(run.status).toBe(0);
    for (const line of stoppedLines(run.output)) {
      expect(line.trimStart().startsWith("::")).toBe(false);
    }
    expect(run.summary).toContain(
      "Form: &#34;&#60;script&#62;alert&#40;1&#41;&#60;&#47;script&#62;&#92;n&#58;&#58;warning&#58;&#58;injected&#34;.",
    );
  });
});

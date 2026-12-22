// The issue check's command line (docs/issue-check.md):
//
//   check-issue [--job-summary <file>] <definitions-dir> [<body-file>]
//   check-issue --draft <form-id> <definitions-dir> [<values-file>]
//   check-issue --cases <definitions-dir> <cases-path>
//   check-issue --parity <definitions-dir> <cases-path>
//
// Without a file, or with `-`, the input is read from standard input. The
// result is printed as one JSON object on standard output, and as a readable
// summary on standard error. With `--job-summary`, the result is also appended
// to the file as Markdown, for a GitHub Actions job summary. src/check-issue.ts
// runs it as a process.
import { appendFileSync, readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { registerCheck } from "./custom-check";
import type { FormDefinition } from "./definition";
import {
  caseFiles,
  type FixtureFinding,
  type FixtureResult,
  type Outcome,
  runFixtureTests,
} from "./fixture-tests";
import {
  type CheckResult,
  checkBody,
  checkDraft,
  type DraftResult,
  type Finding,
} from "./issue-check";
import { formatJobSummary } from "./job-summary";
import { formatFinding, lintDefinitions } from "./lint";
import { observedErrors, ticks } from "./load-checks";
import { type ParityFinding, type ParityResult, runParityTest } from "./parity";
import { parseStrictJson } from "./strict-json";

// Exit statuses. Every status other than PASS means "not a pass".
export const exitStatus = {
  pass: 0,
  fail: 1,
  "could-not-run": 2,
  "unidentified-form": 3,
} as const;

export type Output =
  | CheckResult
  | DraftResult
  | FixtureResult
  | ParityResult
  | { result: "could-not-run"; message: string };

export interface CommandResult {
  status: number;
  output: Output;
  // Lines of the readable summary.
  summary: string[];
}

// Reads a file, or standard input for `-`.
export type ReadInput = (path: string) => string;

// Appends text to a file: the job summary.
export type AppendOutput = (path: string, text: string) => void;

export const usage = [
  "usage: check-issue [--job-summary <file>] <definitions-dir> [<body-file>]",
  "       check-issue --draft <form-id> <definitions-dir> [<values-file>]",
  "       check-issue --cases <definitions-dir> <cases-path>",
  "       check-issue --parity <definitions-dir> <cases-path>",
].join("\n");

export interface RunOptions {
  // Awaited after the custom checks are loaded, before they are linted, and
  // again once the result is known and before it is final. The process
  // waits until Node.js has nothing left to run (untilIdle in
  // src/load-checks.ts), so that work a custom check left behind has ended;
  // the default lets the current turn finish.
  settle?: () => Promise<void>;
}

// Runs the command. Any error, in the arguments, the input, the definitions,
// or the check itself, ends as "could-not-run": never as a pass. So does a
// job summary that cannot be written, and an unhandled rejection or uncaught
// exception while the command runs, such as one from work a custom check
// left behind (docs/custom-checks.md, "Work left behind").
export async function runIssueCheck(
  args: string[],
  readInput: ReadInput = defaultReadInput,
  appendOutput: AppendOutput = appendFileSync,
  options: RunOptions = {},
): Promise<CommandResult> {
  const lintErrors: string[] = [];
  const jobSummary = { path: undefined as string | undefined };
  const before = observedErrors().length;
  const settle = options.settle ?? ticks;
  let result = await run(args, readInput, lintErrors, jobSummary, settle);
  await settle();
  const raised = observedErrors().slice(before);
  if (raised.length > 0) {
    const message = `an unhandled rejection or uncaught exception was raised while the issue check ran, for example by work a custom check left behind: ${raised[0]}${raised.length > 1 ? ` (and ${raised.length - 1} more)` : ""}`;
    result = {
      status: exitStatus["could-not-run"],
      output: { result: "could-not-run", message },
      summary: [...lintErrors, `could-not-run: ${message}`],
    };
  }
  if (jobSummary.path === undefined) {
    return result;
  }
  try {
    appendOutput(
      jobSummary.path,
      formatJobSummary(
        result.output as
          | CheckResult
          | { result: "could-not-run"; message: string },
        lintErrors,
      ),
    );
    return result;
  } catch (error) {
    const message = `the job summary cannot be written: ${error instanceof Error ? error.message : String(error)}`;
    return {
      status: exitStatus["could-not-run"],
      output: { result: "could-not-run", message },
      summary: [...lintErrors, `could-not-run: ${message}`],
    };
  }
}

async function run(
  args: string[],
  readInput: ReadInput,
  summary: string[],
  jobSummary: { path: string | undefined },
  settle: () => Promise<void>,
): Promise<CommandResult> {
  try {
    const {
      values: options,
      positionals,
      tokens,
    } = parseArgs({
      args,
      options: {
        draft: { type: "string" },
        cases: { type: "boolean" },
        parity: { type: "boolean" },
        "job-summary": { type: "string" },
      },
      allowPositionals: true,
      strict: true,
      tokens: true,
    });
    const [definitionsDir, inputPath = "-"] = positionals;
    const optionNames = tokens.flatMap((token) =>
      token.kind === "option" ? [token.name] : [],
    );
    const modes = optionNames.filter((name) => name !== "job-summary").length;
    const jobSummaries = optionNames.length - modes;
    // Only the check of an issue body writes a job summary.
    jobSummary.path =
      jobSummaries === 1 && modes === 0 ? options["job-summary"] : undefined;
    if (
      definitionsDir === undefined ||
      positionals.length > 2 ||
      modes > 1 ||
      jobSummaries > 1 ||
      (jobSummaries === 1 && modes === 1) ||
      ((options.cases === true || options.parity === true) &&
        positionals.length !== 2)
    ) {
      throw new Error(usage);
    }
    const forms = await loadDefinitions(definitionsDir, summary, settle);
    if (options.cases === true) {
      // Fixture tests (docs/fixture-tests.md): the cases path is read here,
      // not through readInput, because it can be a directory.
      const output = runFixtureTests(forms, caseFiles(inputPath));
      return {
        status: exitStatus[output.result],
        output,
        summary: [...summary, ...describeFixtures(output)],
      };
    }
    if (options.parity === true) {
      // The parity test (docs/parity-test.md) runs on the same case files.
      const output = runParityTest(definitionsDir, forms, caseFiles(inputPath));
      return {
        status: exitStatus[output.result],
        output,
        summary: [...summary, ...describeParity(output)],
      };
    }
    const input = readInput(inputPath);
    const output =
      options.draft === undefined
        ? checkBody(forms, input)
        : checkDraft(forms, options.draft, parseValues(input));
    return {
      status: exitStatus[output.result],
      output,
      summary: [...summary, ...describe(output)],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      status: exitStatus["could-not-run"],
      output: { result: "could-not-run", message },
      summary: [...summary, `could-not-run: ${message}`],
    };
  }
}

// The job summary file the arguments ask for, if the command would write
// one; undefined for arguments it would refuse. For a result written outside
// runIssueCheck (src/check-issue.ts).
export function jobSummaryPathOf(args: string[]): string | undefined {
  try {
    const { values, tokens } = parseArgs({
      args,
      options: {
        draft: { type: "string" },
        cases: { type: "boolean" },
        parity: { type: "boolean" },
        "job-summary": { type: "string" },
      },
      allowPositionals: true,
      strict: true,
      tokens: true,
    });
    const names = tokens.flatMap((token) =>
      token.kind === "option" ? [token.name] : [],
    );
    return names.length === 1 && names[0] === "job-summary"
      ? values["job-summary"]
      : undefined;
  } catch {
    return undefined;
  }
}

function defaultReadInput(path: string): string {
  return readFileSync(path === "-" ? 0 : path, "utf8");
}

// The form definitions, by form ID. Definitions that the linter reports an
// error for are not checked against: the command does not run. Linting loads
// every custom check of the definitions, with every import from one refused;
// the checks are then registered for the evaluation.
async function loadDefinitions(
  dir: string,
  summary: string[],
  settle: () => Promise<void>,
): Promise<Map<string, FormDefinition>> {
  if (!statSync(dir).isDirectory())
    throw new Error(`${dir} is not a directory`);
  // Waiting as the linter's command does, so that an error a check's
  // top-level code leaves behind is a lint error that names the check.
  const { findings, forms, checks } = await lintDefinitions(dir, { settle });
  const errors = findings.filter((finding) => finding.severity === "error");
  if (errors.length > 0) {
    summary.push(...errors.map(formatFinding));
    throw new Error(
      `the definitions in ${dir} have ${errors.length} lint error(s)`,
    );
  }
  for (const [name, { run }] of checks) registerCheck(name, run);
  return forms;
}

// Draft mode's input: one JSON object of field values.
function parseValues(text: string): Record<string, unknown> {
  const parsed = parseStrictJson(text.trim());
  if (!parsed.ok) {
    throw new Error(
      parsed.reason === "duplicate-member"
        ? `the values name ${JSON.stringify(parsed.name)} twice`
        : "the values are not valid JSON",
    );
  }
  const value = parsed.value;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("the values are not a JSON object");
  }
  return value;
}

function describe(output: CheckResult | DraftResult): string[] {
  // The form ID comes from the body, so it is printed as JSON: one line, and
  // never the start of a workflow command.
  const form =
    output.form === null ? "" : ` (form ${JSON.stringify(output.form)})`;
  if (output.result === "unidentified-form") {
    return [`unidentified-form: ${output.reason}${form}`];
  }
  return [
    `${output.result}${form}`,
    ...output.findings.map((finding) => `  ${describeFinding(finding)}`),
  ];
}

function describeFixtures(output: FixtureResult): string[] {
  const lines = output.findings.flatMap(describeFixtureFinding);
  const differences = output.findings.filter(
    (finding) => finding.type === "difference",
  ).length;
  const invalid = output.findings.length - differences;
  lines.push(
    `${output.result}: ${output.cases} case(s) run, ${differences} difference(s), ${invalid} invalid case file finding(s)`,
  );
  return lines;
}

function describeParity(output: ParityResult): string[] {
  const lines = output.findings.flatMap(describeParityFinding);
  lines.push(
    `${output.result}: ${output.forms} form(s) and ${output.cases} case(s) compared, ${output.notWritable} case(s) with values the form site cannot write, ${output.findings.length} finding(s)`,
  );
  return lines;
}

function describeParityFinding(finding: ParityFinding): string[] {
  switch (finding.type) {
    case "invalid-case-file":
      return [
        `${finding.file}: ${finding.path}: ${finding.reason}: ${finding.message}`,
      ];
    case "no-cases":
      return [
        `form ${JSON.stringify(finding.form)} emits an issue form but has no case to compare`,
      ];
    case "unreadable-issue-form":
      return [`${finding.file}: cannot be read: ${finding.message}`];
    case "element":
      return [
        `${finding.file}: element ${finding.reason}${finding.id === null ? "" : ` ${JSON.stringify(finding.id)}`}`,
      ];
    case "difference":
      return [
        `${finding.file}: case ${JSON.stringify(finding.case)}: field ${JSON.stringify(finding.field)} differs`,
        `  form site: ${JSON.stringify(finding.expected)}`,
        finding.actual === null
          ? `  GitHub: cannot be entered: ${finding.message}`
          : `  GitHub:    ${JSON.stringify(finding.actual)}`,
      ];
  }
}

function describeFixtureFinding(finding: FixtureFinding): string[] {
  if (finding.type === "invalid-case-file") {
    return [
      `${finding.file}: ${finding.path}: ${finding.reason}: ${finding.message}`,
    ];
  }
  const { expected, actual } = finding;
  const lines = (label: string, value: Outcome) =>
    value === "pass"
      ? [`  ${label}: pass`]
      : [`  ${label}:`, ...value.map((item) => `    ${describeFinding(item)}`)];
  return [
    `${finding.file}: case ${JSON.stringify(finding.case)} differs`,
    ...lines("expected", expected),
    ...lines("actual", actual),
  ];
}

function describeFinding(finding: Finding): string {
  const { type, ...rest } = finding;
  if (Object.keys(rest).length === 0) return type;
  return `${type}: ${Object.entries(rest)
    .map(([key, value]) => `${key} ${JSON.stringify(value)}`)
    .join(", ")}`;
}

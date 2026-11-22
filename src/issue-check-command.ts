// The issue check's command line (docs/issue-check.md):
//
//   check-issue <definitions-dir> [<body-file>]
//   check-issue --draft <form-id> <definitions-dir> [<values-file>]
//
// Without a file, or with `-`, the input is read from standard input. The
// result is printed as one JSON object on standard output, and as a readable
// summary on standard error. src/check-issue.ts runs it as a process.
import { readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import type { FormDefinition } from "./form";
import {
  type CheckResult,
  checkBody,
  checkDraft,
  type DraftResult,
  type Finding,
} from "./issue-check";
import { formatFinding, lintDefinitions } from "./lint";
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
  | { result: "could-not-run"; message: string };

export interface CommandResult {
  status: number;
  output: Output;
  // Lines of the readable summary.
  summary: string[];
}

// Reads a file, or standard input for `-`.
export type ReadInput = (path: string) => string;

export const usage = [
  "usage: check-issue <definitions-dir> [<body-file>]",
  "       check-issue --draft <form-id> <definitions-dir> [<values-file>]",
].join("\n");

// Runs the command. Any error, in the arguments, the input, the definitions,
// or the check itself, ends as "could-not-run": never as a pass.
export function runIssueCheck(
  args: string[],
  readInput: ReadInput = defaultReadInput,
): CommandResult {
  const summary: string[] = [];
  try {
    const {
      values: options,
      positionals,
      tokens,
    } = parseArgs({
      args,
      options: { draft: { type: "string" } },
      allowPositionals: true,
      strict: true,
      tokens: true,
    });
    const [definitionsDir, inputPath = "-"] = positionals;
    const drafts = tokens.filter((token) => token.kind === "option").length;
    if (definitionsDir === undefined || positionals.length > 2 || drafts > 1) {
      throw new Error(usage);
    }
    const forms = loadDefinitions(definitionsDir, summary);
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

function defaultReadInput(path: string): string {
  return readFileSync(path === "-" ? 0 : path, "utf8");
}

// The form definitions, by form ID. Definitions that the linter reports an
// error for are not checked against: the command does not run.
function loadDefinitions(
  dir: string,
  summary: string[],
): Map<string, FormDefinition> {
  if (!statSync(dir).isDirectory())
    throw new Error(`${dir} is not a directory`);
  const { findings, forms } = lintDefinitions(dir);
  const errors = findings.filter((finding) => finding.severity === "error");
  if (errors.length > 0) {
    summary.push(...errors.map(formatFinding));
    throw new Error(
      `the definitions in ${dir} have ${errors.length} lint error(s)`,
    );
  }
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
  const form = output.form === null ? "" : ` (form ${output.form})`;
  if (output.result === "unidentified-form") {
    return [`unidentified-form: ${output.reason}${form}`];
  }
  return [
    `${output.result}${form}`,
    ...output.findings.map((finding) => `  ${describeFinding(finding)}`),
  ];
}

function describeFinding(finding: Finding): string {
  const { type, ...rest } = finding;
  return `${type}: ${Object.entries(rest)
    .map(([key, value]) => `${key} ${JSON.stringify(value)}`)
    .join(", ")}`;
}

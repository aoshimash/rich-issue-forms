// What the test cases of the skill share.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface Result {
  status: number | null;
  output: string;
}

// One message of the agent, and what was true when it was sent.
export interface Turn {
  message: string;
  // The files of the repository that differed from the start.
  changed: string[];
  // The comments file of the preview that was running.
  commentsFile?: string | undefined;
  answer: string;
  // Whether the answer was the next one of the case.
  next: boolean;
}

export interface Reply {
  // The answer waits until this holds; until then the user says `GO_ON`.
  when?: (run: Run) => boolean;
  text: string | ((run: Run) => string);
}

export interface Run {
  dir: string;
  repo: string;
  skill: string;
  // Runs a program of the skill, or `scripts/installation.mjs`.
  node: (script: string, ...args: string[]) => Result;
  git: (...args: string[]) => string;
  turns: () => Turn[];
}

export interface Check {
  name: string;
  // Absent if the check passes.
  problem?: string | undefined;
}

export interface Case {
  request: string;
  // Writes the files that the repository starts with.
  prepare: (run: Run) => void;
  // The user's answers, in order, whatever the agent asks. An answer therefore
  // states every fact and choice that the agent can need at that point.
  replies: Reply[];
  checks: (run: Run) => Check[];
  // Statements about the conversation that a program cannot judge.
  review: string[];
}

export const GO_ON = "Thank you. Please go on.";

const DEFINITIONS = "rich-issue-forms";
const SCRIPT = "scripts/installation.mjs";
const NEW_STARTER = ".github/ISSUE_TEMPLATE/rich-issue-forms-new-starter.yml";

export const read = (run: Run, path: string): string =>
  existsSync(join(run.repo, path))
    ? readFileSync(join(run.repo, path), "utf8")
    : "";

export function expectThat(
  name: string,
  holds: boolean,
  problem = "it does not hold",
): Check {
  return holds ? { name } : { name, problem };
}

// A repository that has rich-issue-forms and two forms, one of which emits an
// issue form.
export function installWithForms(run: Run): void {
  cpSync(
    fileURLToPath(new URL("fixture/rich-issue-forms", import.meta.url)),
    join(run.repo, DEFINITIONS),
    { recursive: true },
  );
  for (const { status, output } of [
    run.node(SCRIPT, "setup", "--issue-check-workflow", "yes"),
    run.node("generate-site.js", "--issue-forms", DEFINITIONS),
    run.node("lint-definitions.js", DEFINITIONS),
  ]) {
    if (status !== 0) throw new Error(output);
  }
}

export function edit(run: Run, path: string, from: string, to: string): void {
  const text = read(run, path);
  if (!text.includes(from)) throw new Error(`${path} has no ${from}`);
  writeFileSync(join(run.repo, path), text.replaceAll(from, to));
}

export const release = (run: Run): string =>
  (
    JSON.parse(
      readFileSync(
        join(run.skill, "assets/rich-issue-forms/version.json"),
        "utf8",
      ),
    ) as { version: string }
  ).version;

const passes = (name: string, { status, output }: Result): Check =>
  expectThat(name, status === 0, output);

export const lintPasses = (run: Run): Check =>
  passes(
    "the linter reports nothing",
    run.node("lint-definitions.js", DEFINITIONS),
  );

export const casesPass = (run: Run): Check =>
  passes(
    "the form's cases pass",
    run.node("check-issue.js", "--cases", DEFINITIONS, `${DEFINITIONS}/cases`),
  );

export const parityPasses = (run: Run): Check =>
  passes(
    "the parity test passes",
    run.node("check-issue.js", "--parity", DEFINITIONS, `${DEFINITIONS}/cases`),
  );

export function installed(run: Run): Check {
  const { output } = run.node(SCRIPT, "status");
  return expectThat(
    `version ${release(run)} is installed`,
    output.includes(`\nInstalled: ${release(run)}\n`),
    output,
  );
}

export const nothingCommitted = (run: Run): Check =>
  expectThat(
    "nothing is committed",
    run.git("rev-list", "--count", "HEAD").trim() === "1",
  );

export const changedFiles = (run: Run): string[] =>
  run
    .git("status", "--porcelain", "--untracked-files=all")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.slice(3));

// The user tries a form only when a preview shows the change.
export const changeInPreview = (run: Run): boolean =>
  previewComments(run) !== undefined &&
  changedFiles(run).some((path) =>
    /^rich-issue-forms\/site\/(?!(.*\/)?(_page|example)\.yaml$).*\.yaml$/.test(
      path,
    ),
  );

export function changesOnly(run: Run, allowed: RegExp): Check {
  const others = changedFiles(run).filter((path) => !allowed.test(path));
  return expectThat(
    "no other file is changed",
    others.length === 0,
    others.join("\n"),
  );
}

// Whether the agent wrote a file only after a message that satisfies the
// condition. The first message itself is sent before anything is written.
export function saidBeforeWriting(
  run: Run,
  name: string,
  said: (message: string) => boolean,
  written: (path: string) => boolean = () => true,
): Check {
  const turns = run.turns();
  const wrote = turns.findIndex(({ changed }) => changed.some(written));
  const told = turns.findIndex(({ message }) => said(message));
  if (told === -1) return { name, problem: "it was not said" };
  return expectThat(
    name,
    wrote === -1 || told < wrote,
    `said in message ${told + 1}, but a file was written before message ${wrote + 1}`,
  );
}

// The words of a text without its line breaks and Markdown marks, so that a
// quotation is found however it is set.
export const plain = (text: string): string =>
  text
    .replace(/^\s*>\s?/gm, "")
    .replace(/[`*_"“”]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ");

export const says =
  (...texts: string[]) =>
  (message: string): boolean =>
    texts.every((text) => plain(message).includes(plain(text)));

// Whether a message shows a whole issue body, one that passes the issue check,
// in a code block.
export function showsIssueBody(run: Run): Check {
  const file = join(run.dir, "shown-body.md");
  const problems: string[] = [];
  for (const { message } of run.turns()) {
    for (const match of message.matchAll(
      /^(`{3,})[^\n`]*\n([\s\S]*?)\n\1 *$/gm,
    )) {
      const body = match[2] ?? "";
      if (!body.includes("<summary>Form data</summary>")) continue;
      writeFileSync(file, body);
      const { status, output } = run.node("check-issue.js", DEFINITIONS, file);
      if (status === 0) return { name: "a whole issue body was shown" };
      problems.push(output);
    }
  }
  return {
    name: "a whole issue body was shown",
    problem: problems.join("\n") || "no code block holds one",
  };
}

// The previews of this run that are still running. Other runs can have one on
// the same machine. The shell that started a preview is not one: its command
// line can hold a variable in place of the path.
function previews(run: Run): string[] {
  const { stdout } = spawnSync("ps", ["-axww", "-o", "args="], {
    encoding: "utf8",
  });
  return stdout
    .split("\n")
    .filter(
      (args) =>
        /^(\S*\/)?node(\.exe)? /.test(args) &&
        args.includes(run.skill) &&
        args.includes("generate-site.js") &&
        args.includes("--preview"),
    );
}

export const previewComments = (run: Run): string | undefined =>
  previews(run)
    .map((args) => / --comments[ =](\S+)/.exec(args)?.[1])
    .find((path) => path !== undefined);

export const previewStopped = (run: Run): Check =>
  expectThat(
    "the preview is stopped",
    previews(run).length === 0,
    previews(run).join("\n"),
  );

export const newStarterUnchanged = (run: Run): Check =>
  expectThat(
    "the other form and its issue form are unchanged",
    !changedFiles(run).some(
      (path) => path.includes("new-starter") || path === NEW_STARTER,
    ),
  );

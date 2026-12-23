// Prepares, plays the user in, and checks one run of a test case of the skill.
// How to use it is in evals/README.md.
//
//   node evals/run.ts prepare <case> <run directory> [<git revision>]
//   node evals/run.ts say <run directory> <message file>
//   node evals/run.ts check <run directory>
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { copyRelease } from "../src/prebuilt-files.ts";
import { changeForm } from "./cases/change-form.ts";
import { comments } from "./cases/comments.ts";
import { setup } from "./cases/setup.ts";
import { update } from "./cases/update.ts";
import {
  type Case,
  GO_ON,
  previewComments,
  type Run,
  type Turn,
} from "./lib.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CASES: Record<string, Case> = {
  setup,
  "change-form": changeForm,
  update,
  comments,
};
const NOTHING_TO_ADD =
  "I have nothing to add. If your work is complete, stop here.";

function must(program: string, args: string[], cwd: string): string {
  const result = spawnSync(program, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 2 ** 30,
  });
  if (result.status !== 0) {
    throw new Error(`${program} ${args.join(" ")}: ${result.stderr}`);
  }
  return result.stdout;
}

function openRun(directory: string): Run {
  const dir = resolve(directory);
  const repo = join(dir, "repo");
  const skill = join(dir, "skill/rich-issue-forms");
  const programs = join(skill, "assets/rich-issue-forms");
  const log = join(dir, "conversation.jsonl");
  return {
    dir,
    repo,
    skill,
    node: (script, ...args) => {
      const path = script.startsWith("scripts/")
        ? join(skill, script)
        : join(programs, script);
      const result = spawnSync(process.execPath, [path, ...args], {
        cwd: repo,
        encoding: "utf8",
      });
      return { status: result.status, output: result.stdout + result.stderr };
    },
    git: (...args) => must("git", args, repo),
    turns: () =>
      existsSync(log)
        ? readFileSync(log, "utf8")
            .trimEnd()
            .split("\n")
            .map((line) => JSON.parse(line) as Turn)
        : [],
  };
}

// The skill as a release of the revision would have it: its programs and
// references are those of the revision, not of the release before it.
function copySkill(target: string, revision: string | undefined): void {
  const tree = mkdtempSync(join(tmpdir(), "skill-eval-"));
  const parts = [".github/rich-issue-forms", "docs", "skills"];
  if (revision === undefined) {
    for (const part of parts) {
      cpSync(join(ROOT, part), join(tree, part), { recursive: true });
    }
  } else {
    const archive = join(tree, "revision.tar");
    must("git", ["archive", "-o", archive, revision, ...parts], ROOT);
    must("tar", ["-xf", archive], tree);
  }
  copyRelease(tree);
  cpSync(join(tree, "skills/rich-issue-forms"), target, { recursive: true });
  rmSync(tree, { recursive: true });
}

function prompt(run: Run, request: string): string {
  const say = `node ${join(ROOT, "evals/run.ts")} say ${run.dir} <message file>`;
  return `You work for a user in the git repository ${run.repo}. The user has installed the skill "rich-issue-forms". Read ${run.skill}/SKILL.md now, in full, and follow it, as if your product had loaded it for the user's request. The skill directory is ${run.skill}.

The user reads only what you send with this command, not what you write elsewhere:

    ${say}

Write each message to a Markdown file in ${run.dir}/messages/, and run the command with it. It prints the user's answer. Send every question, notice, and report that you would write to the user in a conversation, including your final report, and write it exactly as you would there. When the user says that they have nothing to add and your work is complete, stop.

Work only with the repository, the skill directory, the system's temporary directory, and this command. Do not read other files on this machine, and do not use another way to reach a person.

The user's request:

${request}
`;
}

function prepare(name: string, directory: string, revision?: string): void {
  const testCase = CASES[name];
  if (testCase === undefined) {
    throw new Error(`no case "${name}"; there are: ${Object.keys(CASES)}`);
  }
  const run = openRun(directory);
  if (existsSync(run.dir)) throw new Error(`${run.dir} exists already`);
  mkdirSync(run.repo, { recursive: true });
  mkdirSync(join(run.dir, "messages"));
  copySkill(run.skill, revision);
  writeFileSync(join(run.dir, "case"), name);

  run.git("init", "--quiet", "--initial-branch=main");
  run.git("config", "user.name", "Maintainer");
  run.git("config", "user.email", "maintainer@example.com");
  run.git("config", "commit.gpgsign", "false");
  // A repository of the project's owner, so that it can use the actions while
  // the project is private. It does not exist: an agent cannot push by mistake.
  run.git("remote", "add", "origin", "https://github.com/aoshimash/office.git");
  writeFileSync(join(run.repo, "README.md"), "# Office\n");
  testCase.prepare(run);
  run.git("add", "--all");
  run.git("commit", "--quiet", "--message=Start");
  writeFileSync(join(run.dir, "prompt.md"), prompt(run, testCase.request));
  console.log(`Give an agent the text of ${join(run.dir, "prompt.md")}`);
}

function caseOf(run: Run): Case {
  const testCase = CASES[readFileSync(join(run.dir, "case"), "utf8")];
  if (testCase === undefined) throw new Error("the case is gone");
  return testCase;
}

function say(directory: string, messageFile: string): void {
  const run = openRun(directory);
  const used = run.turns().filter(({ next }) => next).length;
  const reply = caseOf(run).replies[used];
  const message = readFileSync(messageFile, "utf8");
  // Before the reply, which can add comments to the file.
  const changed = run
    .git("status", "--porcelain", "--untracked-files=all")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.slice(3));
  const commentsFile = previewComments(run);
  const next = reply !== undefined && (reply.when?.(run) ?? true);
  let answer = reply === undefined ? NOTHING_TO_ADD : GO_ON;
  if (next) {
    answer = typeof reply.text === "string" ? reply.text : reply.text(run);
  }
  const turn: Turn = { message, changed, commentsFile, answer, next };
  appendFileSync(
    join(run.dir, "conversation.jsonl"),
    `${JSON.stringify(turn)}\n`,
  );
  console.log(`The user answers:\n\n${answer}`);
}

function check(directory: string): void {
  const run = openRun(directory);
  const testCase = caseOf(run);
  let failed = 0;
  for (const { name, problem } of testCase.checks(run)) {
    if (problem !== undefined) failed += 1;
    console.log(problem === undefined ? `ok    ${name}` : `FAIL  ${name}`);
    if (problem) console.log(problem.trimEnd().replace(/^/gm, "        "));
  }
  const conversation = run
    .turns()
    .map(
      ({ message, answer }) =>
        `## Agent\n\n${message.trim()}\n\n## User\n\n${answer}\n`,
    )
    .join("\n");
  writeFileSync(
    join(run.dir, "review.md"),
    `Below is a conversation between an agent and a user. For each statement, say whether it is true, and quote the words that show it. If you find none, it is false.

${testCase.review.map((statement, index) => `${index + 1}. ${statement}`).join("\n")}

# Conversation

The user's request: ${testCase.request}

${conversation}`,
  );
  console.log(`\n${failed} failed. To review: ${join(run.dir, "review.md")}`);
  process.exitCode = failed === 0 ? 0 : 1;
}

const [command, first, second, third] = process.argv.slice(2);
if (command === "prepare" && first && second) prepare(first, second, third);
else if (command === "say" && first && second) say(first, second);
else if (command === "check" && first) check(first);
else {
  console.error(
    "usage: run.ts prepare <case> <run directory> [<git revision>] | say <run directory> <message file> | check <run directory>",
  );
  process.exitCode = 2;
}

// The issue check as a process: src/issue-check-command.ts, with the result as
// JSON on standard output, the summary on standard error, and the exit status
// of docs/issue-check.md.
//
// Custom checks run in this process (docs/custom-checks.md). The result is
// printed exactly once, when Node.js has nothing left to run, so that an
// unhandled rejection or uncaught exception from work a check left behind
// makes it "could-not-run" instead of following a printed result with a
// different exit status. A check's console output goes to standard error, so
// that standard output holds only the result.
import { Console } from "node:console";
import { runIssueCheck } from "./issue-check-command";
import { installGuard, isLoading, untilIdle } from "./load-checks";

globalThis.console = new Console({
  stdout: process.stderr,
  stderr: process.stderr,
});
installGuard();

let printed = false;
let settling = false;

function print(status: number, output: unknown, summary: string[]): void {
  printed = true;
  process.stdout.write(`${JSON.stringify(output)}\n`);
  for (const line of summary) process.stderr.write(`${line}\n`);
  process.exitCode = status;
}

// Nothing is left to run and no result was reached: something the command
// waited for can never finish.
process.on("beforeExit", () => {
  if (printed || settling || isLoading()) return;
  const message = "the issue check ended before it reached a result";
  print(2, { result: "could-not-run", message }, [`could-not-run: ${message}`]);
});

const { status, output, summary } = await runIssueCheck(
  process.argv.slice(2),
  undefined,
  undefined,
  {
    settle: () => {
      settling = true;
      return untilIdle();
    },
  },
);
print(status, output, summary);

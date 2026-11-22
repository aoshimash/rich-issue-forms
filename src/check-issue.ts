// The issue check as a process: src/issue-check-command.ts, with the result as
// JSON on standard output, the summary on standard error, and the exit status
// of docs/issue-check.md.
//
// Custom checks run in this process (docs/custom-checks.md). The result is
// printed exactly once, when Node.js has nothing left to run, so that an
// unhandled rejection or uncaught exception from work a check left behind
// makes it "could-not-run" instead of following a printed result with a
// different exit status. A check's console output goes to standard error, so
// that standard output holds only the result. A check that ends the process
// with process.exit before the result is printed makes it "could-not-run"
// with exit status 2, never a silent exit status 0.

import { Console } from "node:console";
import { appendFileSync } from "node:fs";
import {
  exitStatus,
  jobSummaryPathOf,
  runIssueCheck,
} from "./issue-check-command";
import { formatJobSummary } from "./job-summary";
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

// The process is ending before the result was printed: something called
// process.exit, such as a custom check. Everything here is synchronous.
process.on("exit", (code) => {
  if (printed) return;
  const message = `the process was ended with exit status ${code} before the issue check printed its result; a custom check may have called process.exit`;
  const output = { result: "could-not-run" as const, message };
  const path = jobSummaryPathOf(process.argv.slice(2));
  if (path !== undefined) {
    try {
      appendFileSync(path, formatJobSummary(output));
    } catch {
      // The exit status and the printed result still say could-not-run.
    }
  }
  print(exitStatus["could-not-run"], output, [`could-not-run: ${message}`]);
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

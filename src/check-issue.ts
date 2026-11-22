// The issue check as a process: src/issue-check-command.ts, with the result as
// JSON on standard output, the summary on standard error, and the exit status
// of docs/issue-check.md.
import { runIssueCheck } from "./issue-check-command";

const { status, output, summary } = runIssueCheck(process.argv.slice(2));
process.stdout.write(`${JSON.stringify(output)}\n`);
for (const line of summary) process.stderr.write(`${line}\n`);
process.exitCode = status;

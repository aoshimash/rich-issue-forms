// The issue check as a process: src/issue-check-command.ts, with the result as
// JSON on standard output, the summary on standard error, and the exit status
// of docs/issue-check.md.
import { runIssueCheck } from "./issue-check-command";
import { loadChecks } from "./load-checks";

const args = process.argv.slice(2);
const positionals = args.filter(
  (arg, index) => !arg.startsWith("--") && args[index - 1] !== "--draft",
);
let loadError: unknown;
try {
  if (positionals[0] !== undefined) await loadChecks(positionals[0]);
} catch (error) {
  loadError = error;
}
if (loadError !== undefined) {
  const message =
    loadError instanceof Error ? loadError.message : String(loadError);
  process.stdout.write(
    `${JSON.stringify({ result: "could-not-run", message })}\n`,
  );
  process.stderr.write(`could-not-run: ${message}\n`);
  process.exitCode = 2;
} else {
  const { status, output, summary } = runIssueCheck(args);
  process.stdout.write(`${JSON.stringify(output)}\n`);
  for (const line of summary) process.stderr.write(`${line}\n`);
  process.exitCode = status;
}

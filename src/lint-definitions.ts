// The linter's command line: lint-definitions <input-dir>. It also compares
// the emitted issue forms in the repository with the definitions (decision 35).
// Exit status: 0 no findings, 1 findings, 2 could not run.
import { statSync } from "node:fs";
import { formatFinding, lintDefinitions } from "./lint";

const args = process.argv.slice(2);
const [inputDir] = args;
if (inputDir === undefined || args.length !== 1) {
  console.error("usage: lint-definitions <input-dir>");
  process.exit(2);
}
try {
  if (!statSync(inputDir).isDirectory())
    throw new Error(`${inputDir} is not a directory`);
  const { findings } = lintDefinitions(inputDir, { issueForms: true });
  for (const finding of findings) console.log(formatFinding(finding));
  if (findings.length > 0) {
    const errors = findings.filter((f) => f.severity === "error").length;
    console.log(`${errors} error(s), ${findings.length - errors} warning(s)`);
    process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}

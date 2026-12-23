// The linter's command line: lint-definitions [--allow-warnings] <input-dir>.
// It also compares the emitted issue forms in the repository with the
// definitions (decision 35). Exit status: 0 no findings, 1 findings, 2 could
// not run. With --allow-warnings, warnings are printed and only an error is 1.
import { statSync } from "node:fs";
import { parseArgs } from "node:util";
import { formatFinding, lintDefinitions } from "./lint";
import { guardExit, installGuard, untilIdle } from "./load-checks";

function readArguments(): { inputDir: string; allowWarnings: boolean } {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { "allow-warnings": { type: "boolean", default: false } },
    });
    const [inputDir] = positionals;
    if (inputDir !== undefined && positionals.length === 1) {
      return { inputDir, allowWarnings: values["allow-warnings"] };
    }
  } catch {
    // An unknown option: the usage says which there are.
  }
  console.error("usage: lint-definitions [--allow-warnings] <input-dir>");
  process.exit(2);
}

const { inputDir, allowWarnings } = readArguments();
try {
  if (!statSync(inputDir).isDirectory())
    throw new Error(`${inputDir} is not a directory`);
  // Loading the custom checks runs their top-level code; the findings are
  // reported once Node.js has nothing left to run, so that what a check
  // leaves behind is one of them (docs/custom-checks.md).
  installGuard();
  const finished = guardExit(2, "the linter", "reported its findings");
  const { findings } = await lintDefinitions(inputDir, {
    settle: untilIdle,
    issueForms: true,
  });
  finished();
  for (const finding of findings) console.log(formatFinding(finding));
  if (findings.length > 0) {
    const errors = findings.filter((f) => f.severity === "error").length;
    console.log(`${errors} error(s), ${findings.length - errors} warning(s)`);
    if (errors > 0 || !allowWarnings) process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}

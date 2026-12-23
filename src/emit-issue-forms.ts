// Writes the emitted files (src/issue-form.ts) into the repository: the
// site generator's `--issue-forms` mode (docs/issue-template-output.md).
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareEmittedFiles, emittedFiles, issueFormDir } from "./issue-form";
import { formatFinding, type LintOptions, lintDefinitions } from "./lint";
import { DefinitionError } from "./site-definition";

export interface EmitResult {
  written: string[];
  removed: string[];
  unchanged: string[];
}

// Writes the issue form of every form that opts in and the metadata template
// of every form with issue metadata, and removes the files the emitter wrote
// that no form emits any more. Nothing is written if a
// definition has an error or a file the emitter did not write is in the way.
export async function emitIssueForms(
  inputDir: string,
  options: Pick<LintOptions, "settle"> = {},
): Promise<EmitResult> {
  // Linting loads the custom checks, which an issue form does not use.
  const { findings, forms } = await lintDefinitions(inputDir, options);
  const errors = findings.filter((finding) => finding.severity === "error");
  if (errors.length > 0) {
    throw new DefinitionError(errors.map(formatFinding).join("\n"));
  }
  const emitted = emittedFiles(forms);
  const differences = compareEmittedFiles(inputDir, emitted, true);
  const blocked = differences.filter((d) => d.kind === "not-emitted");
  if (blocked.length > 0) {
    throw new DefinitionError(
      blocked
        .map(
          (d) =>
            `${d.file}: not written by rich-issue-forms; rename or remove it to write the file that "${d.emitted?.formId}" emits there`,
        )
        .join("\n"),
    );
  }
  const result: EmitResult = { written: [], removed: [], unchanged: [] };
  const dir = issueFormDir(inputDir);
  for (const { name, text } of emitted) {
    const file = join(dir, name);
    if (differences.some((d) => d.file === file)) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, text);
      result.written.push(file);
    } else {
      result.unchanged.push(file);
    }
  }
  for (const { kind, file } of differences) {
    if (kind !== "orphaned") continue;
    unlinkSync(file);
    result.removed.push(file);
  }
  return result;
}

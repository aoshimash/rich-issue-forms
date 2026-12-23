// Tries the sample forms on this computer:
//
//   node try.mjs                  completing a form shows the issue it writes
//   node try.mjs <owner>/<name>   completing a form opens the new-issue page of
//                                 that repository on GitHub
//
// It is the local preview of sample/rich-issue-forms/ with the prebuilt files,
// so nothing has to be installed.
import { fileURLToPath } from "node:url";

const repository = process.argv.slice(2);
process.argv.splice(
  2,
  repository.length,
  "--preview",
  ...(repository.length === 0 ? ["--show-issue"] : []),
  fileURLToPath(new URL("sample/rich-issue-forms", import.meta.url)),
  ...repository,
);
await import("./.github/rich-issue-forms/generate-site.js");

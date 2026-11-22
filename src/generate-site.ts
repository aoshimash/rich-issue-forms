// The site generator's command line:
//
//   generate-site <input-dir> <output-dir> [<owner>/<name>]
//
// The repository whose new-issue page the forms open is the third argument.
// Without it, it is read from the `origin` remote of the git repository that
// holds the input directory (decision 28). The built script finds the form
// site runtime next to itself.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { repositoryFromRemote } from "./new-issue";
import { generateSite } from "./site-generator";

const args = process.argv.slice(2);
const [inputDir, outDir, repositoryArg] = args;
if (inputDir === undefined || outDir === undefined || args.length > 3) {
  console.error(
    "usage: generate-site <input-dir> <output-dir> [<owner>/<name>]",
  );
  process.exit(2);
}

function originRepository(dir: string): string {
  let remote: string;
  try {
    remote = execFileSync("git", ["-C", dir, "remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error(
      "no repository given, and the git remote origin cannot be read; pass <owner>/<name>",
    );
  }
  const { owner, name } = repositoryFromRemote(remote);
  return `${owner}/${name}`;
}

try {
  generateSite({
    inputDir,
    outDir,
    runtimeDir: fileURLToPath(new URL("./form-site/", import.meta.url)),
    repository: repositoryArg ?? originRepository(inputDir),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

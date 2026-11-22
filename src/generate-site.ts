// The site generator's command line: generate-site <input-dir> <output-dir>.
// The built script finds the form site runtime next to itself.
import { fileURLToPath } from "node:url";
import { generateSite } from "./site-generator";

const [inputDir, outDir] = process.argv.slice(2);
if (inputDir === undefined || outDir === undefined) {
  console.error("usage: generate-site <input-dir> <output-dir>");
  process.exit(2);
}
try {
  generateSite({
    inputDir,
    outDir,
    runtimeDir: fileURLToPath(new URL("./form-site/", import.meta.url)),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

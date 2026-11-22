import { defineConfig } from "vitest/config";

// The Node.js programs, each built as one self-contained script into dist/.
const NODE_PROGRAMS: Record<string, string> = {
  generator: "src/generate-site.ts",
  linter: "src/lint-definitions.ts",
  "issue-check": "src/check-issue.ts",
};

// `vite build` builds the form site runtime for the browser into
// dist/form-site/. `vite build --mode generator` builds the site generator
// into dist/, next to the runtime it copies; `--mode linter` the linter;
// `--mode issue-check` the issue check.
export default defineConfig(({ mode }) =>
  NODE_PROGRAMS[mode] !== undefined
    ? {
        build: {
          ssr: NODE_PROGRAMS[mode],
          outDir: "dist",
          emptyOutDir: false,
          target: "node26",
        },
        ssr: {
          noExternal: true,
          target: "node",
        },
      }
    : {
        // Preview serves only files that exist, as a static host does.
        appType: "mpa",
        build: {
          outDir: "dist/form-site",
          lib: {
            entry: "src/form-site.ts",
            formats: ["es"],
            fileName: () => "form-site.js",
            cssFileName: "form-site",
          },
        },
        test: {
          passWithNoTests: true,
        },
      },
);

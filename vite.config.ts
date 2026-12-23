import { defineConfig } from "vitest/config";

// The prebuilt files are built into this directory and committed
// (decision 31).
const PREBUILT_DIR = ".github/rich-issue-forms";

// `vite build` builds the form site runtime for the browser into
// .github/rich-issue-forms/form-site/. `vite build --mode node` builds the
// Node.js programs into .github/rich-issue-forms/, next to the runtime that the
// site generator copies: one script each, and the code that more than one of
// them uses in shared.js. The first build also copies public/, which holds the
// licenses of everything that either build includes.
export default defineConfig(({ mode }) =>
  mode === "node"
    ? {
        build: {
          ssr: true,
          outDir: PREBUILT_DIR,
          emptyOutDir: false,
          copyPublicDir: false,
          target: "node26",
          rolldownOptions: {
            input: {
              "generate-site": "src/generate-site.ts",
              "lint-definitions": "src/lint-definitions.ts",
              "check-issue": "src/check-issue.ts",
            },
            output: {
              // Without a content hash, so that a build changes the content of
              // the files and not their names.
              entryFileNames: "[name].js",
              chunkFileNames: "[name].js",
              codeSplitting: { groups: [{ name: "shared", minShareCount: 2 }] },
            },
          },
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
          outDir: `${PREBUILT_DIR}/form-site`,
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

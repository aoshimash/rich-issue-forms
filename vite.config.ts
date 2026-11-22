import { defineConfig } from "vitest/config";

// `vite build` builds the form site runtime for the browser into
// dist/form-site/. `vite build --mode generator` builds the site generator, a
// self-contained Node.js script, into dist/, next to the runtime it copies.
export default defineConfig(({ mode }) =>
  mode === "generator"
    ? {
        build: {
          ssr: "src/generate-site.ts",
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

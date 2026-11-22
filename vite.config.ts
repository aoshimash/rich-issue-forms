import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    lib: {
      entry: "src/form-site.ts",
      formats: ["es"],
      fileName: "form-site",
    },
  },
  test: {
    passWithNoTests: true,
  },
});

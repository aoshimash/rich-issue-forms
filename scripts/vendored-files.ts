// This repository's own tool for the vendored files (decision 31), run with
// Node.js from source:
//
//   node scripts/vendored-files.ts write-record   writes the version record
//   node scripts/vendored-files.ts copy-release   replaces the skill's assets
//                                                 and references with the
//                                                 vendored files and the
//                                                 format references
//   node scripts/vendored-files.ts check-release  compares them
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  copyRelease,
  formatVersionRecord,
  releaseDifferences,
  VERSION_RECORD,
  versionRecord,
} from "../src/vendored-files.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

switch (process.argv[2]) {
  case "write-record": {
    const { version } = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    writeFileSync(
      new URL(`../${VERSION_RECORD}`, import.meta.url),
      formatVersionRecord(versionRecord(root, version)),
    );
    break;
  }
  case "copy-release":
    copyRelease(root);
    break;
  case "check-release": {
    const differences = releaseDifferences(root);
    for (const difference of differences) {
      console.error(difference);
    }
    process.exit(differences.length === 0 ? 0 : 1);
    break;
  }
  default:
    console.error(
      "usage: vendored-files.ts write-record | copy-release | check-release",
    );
    process.exit(2);
}

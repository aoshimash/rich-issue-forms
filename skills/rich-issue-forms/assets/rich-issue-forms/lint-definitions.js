import { c as guardExit, i as lintDefinitions, l as installGuard, m as untilIdle, r as formatFinding } from "./shared.js";
import { statSync } from "node:fs";
// src/lint-definitions.ts
var args = process.argv.slice(2);
var [inputDir] = args;
if (inputDir === void 0 || args.length !== 1) {
	console.error("usage: lint-definitions <input-dir>");
	process.exit(2);
}
try {
	if (!statSync(inputDir).isDirectory()) throw new Error(`${inputDir} is not a directory`);
	installGuard();
	const finished = guardExit(2, "the linter", "reported its findings");
	const { findings } = await lintDefinitions(inputDir, {
		settle: untilIdle,
		issueForms: true
	});
	finished();
	for (const finding of findings) console.log(formatFinding(finding));
	if (findings.length > 0) {
		const errors = findings.filter((f) => f.severity === "error").length;
		console.log(`${errors} error(s), ${findings.length - errors} warning(s)`);
		process.exit(1);
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(2);
}
export {};

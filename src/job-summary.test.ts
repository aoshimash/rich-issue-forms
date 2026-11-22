// The issue check's job summary (src/job-summary.ts) and the command's
// `--job-summary` option (docs/issue-check.md, "Job summary").
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Finding } from "./issue-check";
import { runIssueCheck } from "./issue-check-command";
import {
  escapeText,
  formatJobSummary,
  MAX_LISTED_FINDINGS,
} from "./job-summary";
import { sampleDir } from "./sample-definition";

const passBody = readFileSync(
  new URL(
    "../fixtures/sample-form-bodies/every-field-filled.md",
    import.meta.url,
  ),
  "utf8",
);

describe("escapeText", () => {
  it("keeps letters, digits, and spaces, and writes everything else as references", async () => {
    expect(escapeText("Zone 4")).toBe("Zone 4");
    expect(escapeText("<b>|`*_\n")).toBe(
      "&#60;b&#62;&#124;&#96;&#42;&#95;&#10;",
    );
  });

  it("writes a character outside the BMP as one reference", async () => {
    expect(escapeText("😀")).toBe("&#128512;");
  });
});

describe("formatJobSummary", () => {
  it("states a pass with the form", async () => {
    expect(
      formatJobSummary({
        result: "pass",
        form: "new-environment",
        findings: [],
      }),
    ).toBe(
      "## Issue check\n\n**Pass.** Form: &#34;new&#45;environment&#34;. The issue satisfies its form's rules.\n",
    );
  });

  it("lists each finding of a fail in a table", async () => {
    const summary = formatJobSummary({
      result: "fail",
      form: "new-environment",
      findings: [
        { type: "disagreement", reason: "parts-differ" },
        { type: "violation", field: "a|b", rule: "unknown-field" },
      ],
    });
    expect(summary.split("\n")).toEqual([
      "## Issue check",
      "",
      "**Fail.** Form: &#34;new&#45;environment&#34;. 2 finding(s).",
      "",
      "| Finding | Details |",
      "| --- | --- |",
      "| disagreement | reason &#34;parts&#45;differ&#34; |",
      "| violation | field &#34;a&#124;b&#34;, rule &#34;unknown&#45;field&#34; |",
      "",
    ]);
  });

  it(`lists at most ${MAX_LISTED_FINDINGS} findings and counts the rest`, async () => {
    const findings = Array.from(
      { length: MAX_LISTED_FINDINGS + 5 },
      (_, index): Finding => ({
        type: "violation",
        field: `f${index}`,
        rule: "unknown-field",
      }),
    );
    const summary = formatJobSummary({ result: "fail", form: "x", findings });
    expect(
      summary.split("\n").filter((line) => line.startsWith("| violation")),
    ).toHaveLength(MAX_LISTED_FINDINGS);
    expect(summary).toContain("5 more finding(s) are not listed here");
  });

  it("stays below 1 MiB for the longest body GitHub accepts, every character escaped to the most bytes", async () => {
    // 65,536 characters of U+10FFFF, each written as `&#1114111;`, spread
    // over more findings than are listed.
    const name = String.fromCodePoint(0x10ffff).repeat(64);
    const findings = Array.from(
      { length: 65536 / 64 },
      (): Finding => ({
        type: "violation",
        field: name,
        rule: "unknown-field",
      }),
    );
    const summary = formatJobSummary({ result: "fail", form: "x", findings });
    expect(Buffer.byteLength(summary)).toBeLessThan(1024 * 1024);
  });

  it("describes a finding without members", () => {
    const summary = formatJobSummary({
      result: "fail",
      form: "x",
      findings: [{ type: "unread-text" }],
    });
    expect(summary).toContain(
      "| unread&#45;text | Text before the first section, which belongs to no field |",
    );
  });

  it("says that an unidentified form is not a pass", async () => {
    expect(
      formatJobSummary({
        result: "unidentified-form",
        form: null,
        reason: "no-data-block",
        findings: [],
      }),
    ).toContain("**Unidentified form** (`no-data-block`)");
    const unknown = formatJobSummary({
      result: "unidentified-form",
      form: "<x>",
      reason: "unknown-form",
      findings: [],
    });
    expect(unknown).toContain("(`unknown-form`). Form: &#34;&#60;x&#62;&#34;.");
    expect(unknown).toContain("it is not a pass");
    expect(
      formatJobSummary({
        result: "unidentified-form",
        form: null,
        reason: "invalid-form-id-section",
        findings: [],
      }),
    ).toContain("**Unidentified form** (`invalid-form-id-section`)");
  });

  it("states why the check could not run, with the lint errors", async () => {
    expect(
      formatJobSummary({ result: "could-not-run", message: "bad <x>" }, [
        "forms/a.yaml: error",
      ]),
    ).toBe(
      "## Issue check\n\n**Could not run.** bad &#60;x&#62;\n\n- forms&#47;a&#46;yaml&#58; error\n",
    );
  });
});

describe("the command's --job-summary option", () => {
  async function run(args: string[], body = passBody) {
    const appended: [string, string][] = [];
    const result = await runIssueCheck(
      args,
      () => body,
      (path, text) => {
        appended.push([path, text]);
      },
    );
    return { result, appended };
  }

  it("appends the summary to the file and prints the result as before", async () => {
    const { result, appended } = await run([
      "--job-summary",
      "out.md",
      sampleDir,
    ]);
    expect(result.status).toBe(0);
    expect(result.output.result).toBe("pass");
    expect(appended).toEqual([
      ["out.md", expect.stringContaining("**Pass.**")],
    ]);
  });

  it("appends the summary of could-not-run", async () => {
    const { result, appended } = await run([
      "--job-summary",
      "out.md",
      `${sampleDir}/missing`,
    ]);
    expect(result.status).toBe(2);
    expect(appended[0]?.[1]).toContain("**Could not run.**");
  });

  it.each([
    ["with --draft", ["--job-summary", "a", "--draft", "x", sampleDir]],
    ["with --cases", ["--job-summary", "a", "--cases", sampleDir, "cases"]],
    ["twice", ["--job-summary", "a", "--job-summary", "b", sampleDir]],
  ])("is a usage error %s, and writes no summary", async (_name, args) => {
    const { result, appended } = await run(args);
    expect(result.status).toBe(2);
    expect(appended).toEqual([]);
  });

  it("ends as could-not-run when the summary cannot be written", async () => {
    const result = await runIssueCheck(
      ["--job-summary", "out.md", sampleDir],
      () => passBody,
      () => {
        throw new Error("EACCES");
      },
    );
    expect(result).toEqual({
      status: 2,
      output: {
        result: "could-not-run",
        message: "the job summary cannot be written: EACCES",
      },
      summary: ["could-not-run: the job summary cannot be written: EACCES"],
    });
  });
});

// Completing a form without a browser: normalization, completion gating, the
// written issue, and how it reaches the new-issue page.
import { readFileSync } from "node:fs";
import type { Model } from "survey-core";
import { describe, expect, it } from "vitest";
import { writeOnCompletion } from "./completion";
import { createForm, type FormDefinition } from "./form";
import { writeIssue } from "./issue-body";
import {
  type Handover,
  MAX_URL_BYTES,
  newIssueUrl,
  type Repository,
} from "./new-issue";
import { parseYaml } from "./yaml";

const sample = parseYaml(
  readFileSync(
    new URL("../sample/forms/new-environment.yaml", import.meta.url),
    "utf8",
  ),
) as FormDefinition;

const repository: Repository = {
  owner: "octo-org",
  name: "rich-issue-forms-sandbox",
};

const validProduction = {
  project: "web",
  stage: "production",
  environmentName: "web-production",
  region: "east",
  zone: "east-1",
  services: ["database", "public-endpoint"],
  databaseSize: "small",
  instances: "3",
  approver: "approver-1",
  justification: "Customer traffic.",
};

interface Outcome {
  form: Model;
  completed: boolean;
  written: Handover[];
  failed: unknown[];
}

function complete(
  definition: FormDefinition,
  values: Record<string, unknown>,
): Outcome {
  const form = createForm(definition);
  const written: Handover[] = [];
  const failed: unknown[] = [];
  writeOnCompletion(form, definition, repository, {
    written: (handover) => written.push(handover),
    failed: (error) => failed.push(error),
  });
  form.data = values;
  form.currentPage = form.visiblePages[form.visiblePages.length - 1];
  const completed = form.completeLastPage();
  return { form, completed, written, failed };
}

describe("completing a form", () => {
  it("opens the new-issue page with the written title and body", () => {
    const { completed, written, failed } = complete(sample, validProduction);
    expect(completed).toBe(true);
    expect(failed).toEqual([]);
    const issue = writeIssue(sample, validProduction);
    expect(issue.title).toBe("New environment: web-production");
    expect(written).toEqual([
      {
        kind: "prefilled",
        url: newIssueUrl(repository, issue.title, issue.body),
      },
    ]);
  });

  it("normalizes text values before validating and writing", () => {
    const { form, written } = complete(sample, {
      ...validProduction,
      justification: "  Customer\r\ntraffic.\r  \n",
    });
    expect(form.data.justification).toBe("Customer\ntraffic.");
    const issue = writeIssue(sample, {
      ...validProduction,
      justification: "Customer\ntraffic.",
    });
    expect(written).toEqual([
      {
        kind: "prefilled",
        url: newIssueUrl(repository, issue.title, issue.body),
      },
    ]);
  });

  it("is blocked by a rule that holds only for the value as typed", () => {
    const definition: FormDefinition = {
      formId: "f",
      defaultLocale: "en",
      issueTitle: "T",
      pages: [
        {
          name: "p",
          elements: [
            {
              type: "text",
              name: "t",
              title: "T",
              validators: [{ type: "regex", regex: "^web $" }],
            },
          ],
        },
      ],
    };
    const { form, completed, written } = complete(definition, { t: "web " });
    expect(completed).toBe(false);
    expect(form.state).toBe("running");
    expect(form.getQuestionByName("t").errors).toHaveLength(1);
    expect(written).toEqual([]);
  });

  it("writes nothing while an error remains", () => {
    const { completed, written, failed } = complete(sample, {
      ...validProduction,
      instances: "1",
    });
    expect(completed).toBe(false);
    expect(written).toEqual([]);
    expect(failed).toEqual([]);
  });

  it("hands an over-long body over through the clipboard", () => {
    const values = {
      ...validProduction,
      justification: "word ".repeat(1000).trim(),
    };
    const { completed, written } = complete(sample, values);
    expect(completed).toBe(true);
    const issue = writeIssue(sample, values);
    expect(
      newIssueUrl(repository, issue.title, issue.body).length,
    ).toBeGreaterThan(MAX_URL_BYTES);
    expect(written).toEqual([
      {
        kind: "clipboard",
        url: newIssueUrl(repository, issue.title),
        body: issue.body,
      },
    ]);
  });

  it("reports a lone surrogate in the input without completing", () => {
    const { completed, written, failed } = complete(sample, {
      ...validProduction,
      justification: "broken \ud83d emoji",
    });
    expect(completed).toBe(false);
    expect(written).toEqual([]);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toBeInstanceOf(URIError);
  });

  it("writes the new values when a refused attempt is followed by another", () => {
    const form = createForm(sample);
    const written: Handover[] = [];
    writeOnCompletion(form, sample, repository, {
      written: (handover) => written.push(handover),
      failed: () => {},
    });
    form.data = { ...validProduction, instances: "1" };
    form.currentPage = form.visiblePages[form.visiblePages.length - 1];
    expect(form.completeLastPage()).toBe(false);
    form.setValue("instances", "4");
    form.currentPage = form.visiblePages[form.visiblePages.length - 1];
    expect(form.completeLastPage()).toBe(true);
    const issue = writeIssue(sample, { ...validProduction, instances: "4" });
    expect(written).toEqual([
      {
        kind: "prefilled",
        url: newIssueUrl(repository, issue.title, issue.body),
      },
    ]);
  });

  it("does not complete, and reports, when the issue cannot be written", () => {
    // A definition the linter reports (label-line-break) that the form
    // library still renders.
    const definition: FormDefinition = {
      formId: "f",
      defaultLocale: "en",
      issueTitle: "T",
      pages: [
        {
          name: "p",
          elements: [{ type: "text", name: "t", title: "Two\nlines" }],
        },
      ],
    };
    const { form, completed, written, failed } = complete(definition, {
      t: "x",
    });
    expect(completed).toBe(false);
    expect(form.state).toBe("running");
    expect(written).toEqual([]);
    expect(failed).toHaveLength(1);
    expect(String(failed[0])).toMatch(/line break in a label/);
  });
});

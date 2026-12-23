// Pins how the form library reads the properties a form definition adds to its
// survey object (decisions 20, 25, and 35). createForm is what the form site and
// browserless evaluation both use, so the definition loads the same way in
// each.
import { Model, Serializer } from "survey-core";
import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./definition";
import { createForm } from "./form";

const ADDED = [
  "formId",
  "defaultLocale",
  "issueTitle",
  "fixedValues",
  "issueMetadata",
  "emitIssueForm",
  "recordField",
];

const definition: FormDefinition = {
  formId: "test",
  defaultLocale: "en",
  issueTitle: "Request: {name}",
  fixedValues: [
    { name: "queue", value: "infrastructure" },
    { name: "2", value: "second" },
  ],
  issueMetadata: { labels: ["bug"] },
  emitIssueForm: true,
  recordField: "account",
  pages: [{ name: "p0", elements: [{ type: "text", name: "name" }] }],
};

describe("added survey properties", () => {
  it("are registered with the library", () => {
    for (const name of ADDED) {
      expect(Serializer.findProperty("survey", name)).not.toBeNull();
    }
  });

  it("load without errors and are kept as written, in order", () => {
    const form = createForm(definition);
    expect(form.jsonErrors ?? []).toEqual([]);
    const json = form.toJSON();
    expect(json.issueTitle).toBe("Request: {name}");
    expect(json.fixedValues).toEqual([
      { name: "queue", value: "infrastructure" },
      { name: "2", value: "second" },
    ]);
    expect(json.issueMetadata).toEqual({ labels: ["bug"] });
    expect(json.emitIssueForm).toBe(true);
  });

  it("would be reported as unknown without registration", () => {
    // The reason they are registered. Removed for this test, then restored.
    for (const name of [
      "issueTitle",
      "fixedValues",
      "issueMetadata",
      "emitIssueForm",
    ]) {
      Serializer.removeProperty("survey", name);
    }
    try {
      const messages = (new Model(definition).jsonErrors ?? []).map(
        (error) => error.message,
      );
      expect(messages).toEqual([
        "Unknown property in class 'survey': 'issueTitle'.",
        "Unknown property in class 'survey': 'fixedValues'.",
        "Unknown property in class 'survey': 'issueMetadata'.",
        "Unknown property in class 'survey': 'emitIssueForm'.",
      ]);
    } finally {
      for (const name of [
        "issueTitle",
        "fixedValues",
        "issueMetadata",
        "emitIssueForm",
      ]) {
        Serializer.addProperty("survey", { name, visible: false });
      }
    }
  });
});

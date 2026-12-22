// A form definition that names a JSON Schema (docs/json-schema.md): what the
// linter returns for it, and how the form site and the issue check apply the
// rules it adds. Each finding of the linter has its case in
// src/lint.test.ts.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Question } from "survey-core";
import { beforeEach, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import type { FormDefinition } from "./definition";
import { evaluate } from "./evaluate";
import { createForm } from "./form";
import { writeIssueForm } from "./issue-form";
import { checkSchema } from "./json-schema";
import { lintLoaded } from "./lint";

// biome-ignore lint/suspicious/noExplicitAny: definitions under test are edited freely.
type Definition = any;

let work: string;

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "json-schema-"));
  return () => rmSync(work, { recursive: true, force: true });
});

function formDefinition(): Definition {
  return {
    formId: "request",
    defaultLocale: "en",
    title: "Request",
    description: "d",
    issueTitle: "Request {name}",
    schema: "request",
    fixedValues: [{ name: "queue", value: "infrastructure" }],
    pages: [
      {
        name: "p",
        elements: [
          {
            type: "text",
            name: "name",
            title: "Name",
            patternText: { default: "Lowercase letters", ja: "英小文字" },
          },
          { type: "comment", name: "notes", title: "Notes" },
          {
            type: "dropdown",
            name: "size",
            title: "Size",
            choices: ["s", "m"],
          },
          {
            type: "checkbox",
            name: "zones",
            title: "Zones",
            referenceData: "zones",
          },
          {
            type: "text",
            name: "approver",
            title: "Approver",
            visibleIf: "{size} = 'm'",
          },
        ],
      },
    ],
  };
}

function schema(): Definition {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $comment: "Shared with the tool that reads the data.",
    type: "object",
    additionalProperties: false,
    properties: {
      name: { type: "string", pattern: "^[a-z]+$", maxLength: 8 },
      notes: { type: ["string", "null"], minLength: 3 },
      size: { enum: ["s", "m", "l", null] },
      zones: { type: "array", items: { type: "string", pattern: "^z" } },
      approver: { type: "string" },
      queue: { enum: ["infrastructure"] },
    },
    required: ["name", "approver", "queue"],
  };
}

function lint(
  form: Definition = formDefinition(),
  json: unknown = schema(),
): ReturnType<typeof lintLoaded> {
  const inputDir = join(work, "input");
  const files: Record<string, string> = {
    "site.yaml": stringify({
      defaultLocale: "en",
      top: {
        title: "Requests",
        description: "d",
        choices: [{ label: "Request", form: "request" }],
      },
    }),
    "forms/request.yaml": stringify(form),
    "data/zones.yaml": stringify({
      defaultLocale: "en",
      choices: [{ value: "z1" }, { value: "z2" }],
    }),
    "schemas/request.json": JSON.stringify(json),
  };
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(inputDir, name)), { recursive: true });
    writeFileSync(join(inputDir, name), content);
  }
  return lintLoaded(inputDir, {
    dir: join(inputDir, "checks"),
    checks: new Map(),
    invalidFiles: [],
    unattributed: [],
  });
}

function merged(): FormDefinition {
  const result = lint();
  expect(result.findings).toEqual([]);
  const definition = result.forms.get("request");
  expect(definition).toBeDefined();
  return definition as FormDefinition;
}

const field = (definition: FormDefinition, name: string): Definition =>
  (definition.pages as { elements: Definition[] }[])[0]?.elements.find(
    (element) => element.name === name,
  );

describe("the linter's result", () => {
  it("has the schema's rules merged into the fields, and no schema or patternText", () => {
    const definition = merged();
    expect(definition.schema).toBeUndefined();
    expect(field(definition, "name")).toEqual({
      type: "text",
      name: "name",
      title: "Name",
      isRequired: true,
      validators: [
        {
          type: "schema",
          pattern: "^[a-z]+$",
          text: { default: "Lowercase letters", ja: "英小文字" },
        },
        { type: "schema", maxLength: 8 },
      ],
    });
    expect(field(definition, "notes").validators).toEqual([
      { type: "schema", minLength: 3 },
    ]);
    // A choice field gets nothing: its choices were checked.
    expect(field(definition, "size").validators).toBeUndefined();
    expect(field(definition, "zones").validators).toBeUndefined();
    expect(field(definition, "approver").isRequired).toBe(true);
  });

  it("keeps the form's own validators before the schema's", () => {
    const form = formDefinition();
    form.pages[0].elements[0].validators = [{ type: "regex", regex: "^a" }];
    const definition = lint(form).forms.get("request") as FormDefinition;
    expect(
      field(definition, "name").validators.map((v: Definition) => v.type),
    ).toEqual(["regex", "schema", "schema"]);
  });

  it("checks the rows of reference data against items", () => {
    const json = schema();
    json.properties.zones.items.enum = ["z1"];
    const result = lint(formDefinition(), json);
    expect(result.findings).toEqual([
      expect.objectContaining({
        rule: "schema-loosened",
        path: "pages[0].elements[3].referenceData",
      }),
    ]);
    expect(result.forms.has("request")).toBe(false);
  });

  it("reports a fixed value that breaks its property", () => {
    const json = schema();
    json.properties.queue.enum = ["other"];
    expect(lint(formDefinition(), json).findings).toEqual([
      expect.objectContaining({
        rule: "schema-loosened",
        path: "fixedValues[0].value",
      }),
    ]);
  });

  it("reports requiredIf and isRequired: false on a required field", () => {
    const form = formDefinition();
    form.pages[0].elements[0].requiredIf = "{size} = 'm'";
    form.pages[0].elements[4].isRequired = false;
    expect(lint(form).findings.map((f) => [f.rule, f.path])).toEqual([
      ["schema-loosened", "pages[0].elements[0].requiredIf"],
      ["schema-loosened", "pages[0].elements[4].isRequired"],
    ]);
  });

  it("counts a field the schema requires as a dependency", () => {
    // `notes` depends on `name`, required by the schema only, on its page.
    const form = formDefinition();
    form.pages[0].elements[1].requiredIf = "{name} = 'x'";
    expect(lint(form).findings.map((f) => f.rule)).toEqual([
      "dependent-field-not-hidden",
    ]);
  });

  it("takes a pattern or maxLength as bounding a field the issue title refers to", () => {
    const json = schema();
    delete json.properties.name.pattern;
    const form = formDefinition();
    delete form.pages[0].elements[0].patternText;
    expect(lint(form, json).findings).toEqual([]);
    delete json.properties.name.maxLength;
    expect(lint(form, json).findings.map((f) => f.rule)).toEqual([
      "issue-title-unbounded",
    ]);
  });

  it("checks the validators of a field that the schema bounds", () => {
    const form = formDefinition();
    form.pages[0].elements[0].validators = [
      { type: "regex", regex: "(" },
      { type: "check", check: "missing", text: "t" },
    ];
    expect(lint(form).findings.map((f) => f.rule)).toEqual([
      "invalid-regex",
      "missing-check",
    ]);
  });

  it("leaves out a form whose schema has an error, and reports it in the schema file", () => {
    const json = schema();
    json.properties.name.$ref = "#/$defs/name";
    const result = lint(formDefinition(), json);
    // Without the schema's rules, the issue title's field is unbounded too.
    expect(
      result.findings.filter((f) => f.rule !== "issue-title-unbounded"),
    ).toEqual([
      expect.objectContaining({
        file: join(work, "input", "schemas", "request.json"),
        rule: "unsupported-schema-keyword",
        path: "properties.name.$ref",
      }),
    ]);
    expect(result.forms.size).toBe(0);
  });
});

describe("checkSchema", () => {
  it.each([
    [{ type: "array" }, "type", "unsupported-schema-keyword"],
    [
      { $schema: "https://example.com/s" },
      "$schema",
      "unsupported-schema-keyword",
    ],
    [
      { properties: { a: { type: "integer" } } },
      "properties.a.type",
      "unsupported-schema-keyword",
    ],
    [
      { properties: { a: { enum: [1] } } },
      "properties.a.enum[0]",
      "unsupported-schema-keyword",
    ],
    [
      { properties: { a: { pattern: "(" } } },
      "properties.a.pattern",
      "invalid-regex",
    ],
    [
      { properties: { a: { pattern: "\\-" } } },
      "properties.a.pattern",
      "invalid-regex",
    ],
    [
      { properties: { a: { minLength: -1 } } },
      "properties.a.minLength",
      "invalid-type",
    ],
    [
      { properties: { a: { items: { type: "array" } } } },
      "properties.a.items.type",
      "unsupported-schema-keyword",
    ],
    [{ required: "a" }, "required", "invalid-type"],
    [
      { additionalProperties: {} },
      "additionalProperties",
      "unsupported-schema-keyword",
    ],
  ])("reports %j at %s", (value, path, rule) => {
    const { reporter, info } = checkSchema(value);
    expect(info).toBeUndefined();
    expect(
      reporter.issues.map((issue) => [issue.rule, issue.path.join(".")]),
    ).toEqual([[rule, path.replace(/\[(\d+)\]/g, ".$1")]]);
  });
});

describe("the issue check", () => {
  it("reports pattern, length, and required, and passes values that satisfy both", () => {
    const definition = merged();
    expect(
      evaluate(definition, { name: "Abc", notes: "ab", size: "s" }),
    ).toEqual([
      { field: "name", rule: "pattern" },
      { field: "notes", rule: "length" },
    ]);
    expect(evaluate(definition, { name: "abcdefghi" })).toEqual([
      { field: "name", rule: "length" },
    ]);
    expect(evaluate(definition, { size: "m", approver: "x" })).toEqual([
      { field: "name", rule: "required" },
    ]);
    expect(evaluate(definition, { name: "abc", notes: "abc" })).toEqual([]);
  });

  it("counts length in code points", () => {
    const json = schema();
    json.properties.name = { type: "string", maxLength: 2 };
    const form = formDefinition();
    delete form.pages[0].elements[0].patternText;
    const definition = lint(form, json).forms.get("request") as FormDefinition;
    // Two code points, four UTF-16 code units.
    expect(evaluate(definition, { name: "😀😀" })).toEqual([]);
    expect(evaluate(definition, { name: "😀😀😀" })).toEqual([
      { field: "name", rule: "length" },
    ]);
  });

  it("reads the pattern in Unicode mode", () => {
    const json = schema();
    json.properties.name = { type: "string", pattern: "^.$" };
    const form = formDefinition();
    delete form.pages[0].elements[0].patternText;
    const definition = lint(form, json).forms.get("request") as FormDefinition;
    expect(evaluate(definition, { name: "😀" })).toEqual([]);
  });

  it("does not apply a hidden field's schema rules", () => {
    // `approver` is required by the schema and hidden unless size is m.
    expect(evaluate(merged(), { name: "abc", size: "s" })).toEqual([]);
  });

  it("rejects a choice outside the form's choices, which the schema's enum may allow", () => {
    expect(evaluate(merged(), { name: "abc", size: "l" })).toEqual([
      { field: "size", rule: "not-a-choice" },
    ]);
  });
});

describe("the form site", () => {
  function errorsOf(
    definition: FormDefinition,
    locale: string,
    values: object,
  ) {
    const form = createForm(definition);
    form.locale = locale;
    form.data = values;
    const texts: Record<string, string[]> = {};
    for (const question of form.getAllQuestions() as Question[]) {
      question.validate(true);
      if (question.errors.length > 0)
        texts[question.name] = question.errors.map((error) => error.text);
    }
    return texts;
  }

  it("shows patternText, or a message of its own, in the display locale", () => {
    const definition = merged();
    expect(
      errorsOf(definition, "", { name: "ABCDEFGHI", notes: "ab" }),
    ).toEqual({
      name: ["Lowercase letters", "Enter at most 8 characters."],
      notes: ["Enter at least 3 characters."],
    });
    expect(
      errorsOf(definition, "ja", { name: "ABCDEFGHI", notes: "ab" }),
    ).toEqual({
      name: ["英小文字", "8 文字以内で入力してください。"],
      notes: ["3 文字以上で入力してください。"],
    });
  });

  it("shows a message of its own for a pattern without patternText, and for both bounds", () => {
    const json = schema();
    json.properties.name = {
      type: "string",
      pattern: "^a",
      minLength: 2,
      maxLength: 4,
    };
    const form = formDefinition();
    delete form.pages[0].elements[0].patternText;
    const definition = lint(form, json).forms.get("request") as FormDefinition;
    expect(errorsOf(definition, "fr", { name: "b" })).toEqual({
      name: [
        "The value is not in the expected format.",
        "Enter 2 to 4 characters.",
      ],
    });
  });
});

describe("the emitted issue form", () => {
  it("requires a field the schema requires", () => {
    const definition = merged();
    definition.emitIssueForm = true;
    const body = parse(writeIssueForm(definition)).body;
    expect(body[0]).toEqual(
      expect.objectContaining({
        id: "name",
        validations: { required: true },
      }),
    );
  });
});

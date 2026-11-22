// The issue template output (SPEC 6.5, decision 35): what each field type and
// feature becomes (docs/form-definition.md), and which files of
// `.github/ISSUE_TEMPLATE/` the emitter writes, leaves alone, and removes.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import type { FormDefinition } from "./form";
import {
  EMIT_COMMAND,
  emitIssueForms,
  MARKER,
  writeIssueForm,
} from "./issue-form";
import { lintDefinitions } from "./lint";

// One of every supported field type and of every feature, so that each
// mapping and each loss is visible in one expected issue form.
const definition: FormDefinition = {
  formId: "every-feature",
  defaultLocale: "en",
  emitIssueForm: true,
  title: { default: "Every feature", ja: "すべての機能" },
  description: { default: "One of each.", ja: "一つずつ。" },
  issueTitle: "Request: {name} for {pick}",
  fixedValues: [{ name: "queue", value: "infrastructure" }],
  pages: [
    {
      name: "first",
      title: { default: "First page", ja: "最初のページ" },
      elements: [
        {
          type: "text",
          name: "name",
          title: { default: "Name", ja: "名前" },
          description: { default: "Your name.", ja: "名前。" },
          isRequired: true,
          validators: [{ type: "regex", regex: "^.{1,30}$" }],
        },
        {
          type: "comment",
          name: "notes",
          title: "Notes",
          description: "  ",
          enableIf: "{name} notempty",
          defaultValueExpression: "'draft'",
        },
        {
          type: "dropdown",
          name: "pick",
          title: "Pick",
          isRequired: true,
          choices: [
            "a",
            { value: "b", text: { default: "B", ja: "ビー" } },
            { value: "c", text: "C", visibleIf: "{name} notempty" },
          ],
        },
        {
          type: "checkbox",
          name: "many",
          title: "Many",
          isRequired: true,
          visibleIf: "{pick} = 'a'",
          choicesVisibleIf: "{item} != {pick}",
          choices: [
            { value: "x", text: "X", enableIf: "{pick} = 'a'" },
            { value: "none", text: "Nothing", isExclusive: true },
          ],
        },
        {
          type: "dropdown",
          name: "region",
          title: "Region",
          requiredIf: "{pick} = 'b'",
          // As the linter hands it over: reference data resolved into choices.
          choices: [
            { value: "north", text: { default: "North", ja: "北" } },
            { value: "south", region: "s" },
          ],
        },
      ],
    },
    {
      name: "second",
      visibleIf: "{pick} = 'b'",
      elements: [
        {
          type: "text",
          name: "approver",
          title: "Approver",
          isRequired: true,
        },
      ],
    },
  ],
};

describe("writeIssueForm", () => {
  it("maps each field type and feature as docs/form-definition.md says", () => {
    expect(parse(writeIssueForm(definition))).toEqual({
      name: "Every feature",
      description: "One of each.",
      title: "Request:  for",
      body: [
        {
          type: "input",
          id: "name",
          attributes: { label: "Name", description: "Your name." },
          validations: { required: true },
        },
        // A blank description is left out; enableIf and the computed default
        // are dropped.
        { type: "textarea", id: "notes", attributes: { label: "Notes" } },
        {
          type: "dropdown",
          id: "pick",
          attributes: { label: "Pick", options: ["a", "B", "C"] },
          validations: { required: true },
        },
        // Required, but it can be hidden: not required in the issue form.
        {
          type: "dropdown",
          id: "many",
          attributes: {
            label: "Many",
            multiple: true,
            options: ["X", "Nothing"],
          },
        },
        // requiredIf is dropped.
        {
          type: "dropdown",
          id: "region",
          attributes: { label: "Region", options: ["North", "south"] },
        },
        // On a page that can be hidden: not required either.
        { type: "input", id: "approver", attributes: { label: "Approver" } },
        {
          type: "dropdown",
          id: "form-id",
          attributes: {
            label: "Form ID",
            options: ["every-feature"],
            default: 0,
          },
        },
      ],
    });
  });

  it("starts with the marker and the command that writes it", () => {
    const lines = writeIssueForm(definition).split("\n");
    expect(lines[0]).toBe(MARKER);
    expect(lines[1]).toBe(
      `# Form ID: every-feature. Written by: ${EMIT_COMMAND}`,
    );
  });

  it("sets no permission-gated key", () => {
    expect(Object.keys(parse(writeIssueForm(definition)))).toEqual([
      "name",
      "description",
      "title",
      "body",
    ]);
  });

  it("keeps a value from the definition a string, whatever it contains", () => {
    const hostile = [
      'Label"\nbody:\n  - type: markdown',
      "Yes",
      "on",
      "1.0",
      "~",
      "# not a comment",
      "key: value",
      "- item",
      "&anchor *alias",
      "日本語 \t tab",
    ];
    const text = writeIssueForm({
      formId: "f",
      defaultLocale: "en",
      emitIssueForm: true,
      title: hostile[1],
      description: hostile[0],
      issueTitle: hostile[5] ?? "",
      pages: [
        {
          name: "p",
          elements: [
            {
              type: "dropdown",
              name: "d",
              title: hostile[6],
              choices: hostile.slice(1),
            },
          ],
        },
      ],
    });
    // GitHub reads issue forms as YAML 1.1, where `Yes` and `on` are booleans.
    for (const version of ["1.1", "1.2"] as const) {
      const form = parse(text, { version });
      expect(form.name).toBe("Yes");
      expect(form.description).toBe(hostile[0]);
      expect(form.title).toBe("# not a comment");
      expect(form.body).toHaveLength(2);
      expect(form.body[0].attributes.label).toBe("key: value");
      expect(form.body[0].attributes.options).toEqual(hostile.slice(1));
    }
  });
});

describe("emitIssueForms", () => {
  let repo: string;
  let input: string;
  let templates: string;
  // The definition as a file: the region field refers to reference data.
  const form = (overrides: Record<string, unknown> = {}) => {
    const file = structuredClone({ ...definition, ...overrides });
    const pages = file.pages as { elements: Record<string, unknown>[] }[];
    const region = pages[0]?.elements[4] as Record<string, unknown>;
    delete region.choices;
    region.referenceData = "regions";
    return stringify(file);
  };

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "issue-form-"));
    input = join(repo, "rich-issue-forms");
    templates = join(repo, ".github", "ISSUE_TEMPLATE");
    mkdirSync(join(input, "forms"), { recursive: true });
    mkdirSync(join(input, "data"), { recursive: true });
    writeFileSync(
      join(input, "data", "regions.yaml"),
      stringify({
        defaultLocale: "en",
        choices: [
          { value: "north", text: { default: "North", ja: "北" }, region: "n" },
          { value: "south", region: "s" },
        ],
      }),
    );
    mkdirSync(templates, { recursive: true });
    writeFileSync(
      join(input, "site.yaml"),
      stringify({
        defaultLocale: "en",
        top: {
          title: "Requests",
          description: "Choose.",
          choices: [{ label: "Every feature", form: "every-feature" }],
        },
      }),
    );
    writeFileSync(join(input, "forms", "every-feature.yaml"), form());
    return () => rmSync(repo, { recursive: true, force: true });
  });

  const emitted = () => join(templates, "rich-issue-forms-every-feature.yml");
  const lintRules = () =>
    lintDefinitions(input, { issueForms: true }).findings.map((f) => f.rule);

  it("writes the issue form, which the linter then accepts", () => {
    expect(lintRules()).toEqual(["issue-form-missing"]);
    const result = emitIssueForms(input);
    expect(result.written).toEqual([emitted()]);
    expect(readFileSync(emitted(), "utf8")).toBe(
      writeIssueForm(definition as FormDefinition),
    );
    expect(lintRules()).toEqual([]);
    expect(emitIssueForms(input).unchanged).toEqual([emitted()]);
  });

  it("reports a definition change until the issue form is written again", () => {
    emitIssueForms(input);
    writeFileSync(
      join(input, "forms", "every-feature.yaml"),
      form({ title: "Renamed" }),
    );
    expect(lintRules()).toEqual(["issue-form-outdated"]);
    emitIssueForms(input);
    expect(lintRules()).toEqual([]);
  });

  it("leaves hand-written issue templates untouched", () => {
    const own = {
      "bug.yml": 'name: "Bug"\ndescription: "d"\nbody: []\n',
      "config.yml": "blank_issues_enabled: true\n",
      "feature.md": "---\nname: Feature\n---\n",
      // The emitter's prefix, but not its marker.
      "rich-issue-forms-mine.yml": 'name: "Mine"\n',
    };
    for (const [name, text] of Object.entries(own))
      writeFileSync(join(templates, name), text);
    emitIssueForms(input);
    for (const [name, text] of Object.entries(own))
      expect(readFileSync(join(templates, name), "utf8")).toBe(text);
    expect(lintRules()).toEqual([]);
  });

  it("refuses to write over a file it did not write, and writes nothing", () => {
    writeFileSync(emitted(), 'name: "Mine"\n');
    const orphan = join(templates, "rich-issue-forms-gone.yml");
    writeFileSync(orphan, `${MARKER}\nname: "Gone"\n`);
    expect(() => emitIssueForms(input)).toThrow(/not written by/);
    expect(readFileSync(emitted(), "utf8")).toBe('name: "Mine"\n');
    expect(existsSync(orphan)).toBe(true);
  });

  it("removes the issue form of a form that no longer emits one", () => {
    emitIssueForms(input);
    writeFileSync(
      join(input, "forms", "every-feature.yaml"),
      form({ emitIssueForm: false }),
    );
    expect(lintRules()).toEqual(["issue-form-orphaned"]);
    expect(emitIssueForms(input).removed).toEqual([emitted()]);
    expect(existsSync(emitted())).toBe(false);
    expect(lintRules()).toEqual([]);
  });

  it("does not report an issue form as orphaned while its reference data has an error", () => {
    emitIssueForms(input);
    writeFileSync(join(input, "data", "regions.yaml"), "choices: [\n");
    expect(lintRules()).not.toContain("issue-form-orphaned");
    expect(() => emitIssueForms(input)).toThrow(/yaml-syntax/);
    expect(existsSync(emitted())).toBe(true);
  });

  it("does not report an issue form as orphaned while its form has an error", () => {
    emitIssueForms(input);
    writeFileSync(
      join(input, "forms", "every-feature.yaml"),
      form({ placeholder: "x" }),
    );
    expect(lintRules()).toEqual(["unsupported-property"]);
    expect(() => emitIssueForms(input)).toThrow(/unsupported-property/);
    expect(existsSync(emitted())).toBe(true);
  });
});

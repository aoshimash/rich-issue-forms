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
import type { FormDefinition } from "./definition";
import { emitIssueForms } from "./emit-issue-forms";
import {
  EMIT_COMMAND,
  MARKER,
  writeIssueForm,
  writeMetadataTemplate,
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
            { value: "c", text: "C", visibleIf: "{notes} notempty" },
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
          // Hidden until the field it depends on is answered
          // (docs/form-definition.md, Dependent fields).
          visibleIf: "{pick} notempty",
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
  it("maps each field type and feature as docs/form-definition.md says", async () => {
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

  it("starts with the marker and the command that writes it", async () => {
    const lines = writeIssueForm(definition).split("\n");
    expect(lines[0]).toBe(MARKER);
    expect(lines[1]).toBe(
      `# Form ID: every-feature. Written by: ${EMIT_COMMAND}`,
    );
  });

  it("sets the form's issue metadata", () => {
    const issueMetadata = {
      labels: ["bug", "needs triage"],
      assignees: ["octocat"],
      type: "Bug",
    };
    expect(
      parse(writeIssueForm({ ...definition, issueMetadata })),
    ).toMatchObject(issueMetadata);
  });

  it("sets no other key without issue metadata", () => {
    expect(Object.keys(parse(writeIssueForm(definition)))).toEqual([
      "name",
      "description",
      "title",
      "body",
    ]);
  });

  it("writes the first paragraph of the form's description, and a field's description as it is", () => {
    const description = "One.\n\n- not a list";
    const form = parse(
      writeIssueForm({
        formId: "f",
        defaultLocale: "en",
        emitIssueForm: true,
        title: "t",
        description: "## When\n\nTo change\nsomething.\n\n- item",
        issueTitle: "t",
        pages: [
          {
            name: "p",
            elements: [{ type: "text", name: "a", title: "A", description }],
          },
        ],
      }),
    );
    expect(form.description).toBe("To change something.");
    expect(form.body[0].attributes.description).toBe(description);
  });

  it("keeps a value from the definition a string, whatever it contains", async () => {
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
              description: hostile[0],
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
      // The first paragraph: the next line starts a list.
      expect(form.description).toBe('Label" body:');
      expect(form.body[0].attributes.description).toBe(hostile[0]);
      expect(form.title).toBe("# not a comment");
      expect(form.body).toHaveLength(2);
      expect(form.body[0].attributes.label).toBe("key: value");
      expect(form.body[0].attributes.options).toEqual(hostile.slice(1));
    }
  });
});

describe("writeMetadataTemplate", () => {
  // The front matter as GitHub reads it, and the text after it.
  const read = (template: string) => {
    const [, frontMatter, text] =
      /^---\n(.*?)\n---\n(.*)$/s.exec(template) ?? [];
    return { frontMatter: parse(frontMatter ?? "", { version: "1.1" }), text };
  };

  it("carries the metadata in the front matter and has no text", () => {
    const { frontMatter, text } = read(
      writeMetadataTemplate("bug-report", {
        labels: ["bug", "needs triage"],
        assignees: ["octocat", "hubot"],
        type: "Bug",
      }),
    );
    expect(frontMatter).toEqual({
      name: "rich-issue-forms: bug-report",
      about: expect.any(String),
      labels: "bug, needs triage",
      assignees: "octocat, hubot",
      type: "Bug",
    });
    expect(text).toBe("");
  });

  it("leaves out what the form does not set", () => {
    const { frontMatter } = read(writeMetadataTemplate("f", { type: "Bug" }));
    expect(Object.keys(frontMatter)).toEqual(["name", "about", "type"]);
  });

  it("keeps a value a string, whatever it contains", () => {
    for (const label of ["on", "1.0", "---", "# x", 'a": b', "日本語"]) {
      const { frontMatter, text } = read(
        writeMetadataTemplate("f", { labels: [label], type: label }),
      );
      expect(frontMatter).toMatchObject({ labels: label, type: label });
      expect(text).toBe("");
    }
  });
});

describe("emitIssueForms", () => {
  let repo: string;
  let input: string;
  let templates: string;
  // The definition as a file: the region field refers to reference data.
  const form = (overrides: Record<string, unknown> = {}) => {
    // The form ID is the file's name.
    const { formId, ...file } = structuredClone({
      ...definition,
      ...overrides,
    });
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
    mkdirSync(join(input, "site"), { recursive: true });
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
      join(input, "site", "_page.yaml"),
      stringify({
        defaultLocale: "en",
        title: "Requests",
        description: "Choose.",
        choices: [{ label: "Every feature", form: "every-feature" }],
      }),
    );
    writeFileSync(join(input, "site", "every-feature.yaml"), form());
    return () => rmSync(repo, { recursive: true, force: true });
  });

  const emitted = () => join(templates, "rich-issue-forms-every-feature.yml");
  const lintRules = async () =>
    (await lintDefinitions(input, { issueForms: true })).findings.map(
      (f) => f.rule,
    );

  it("writes the issue form, which the linter then accepts", async () => {
    expect(await lintRules()).toEqual(["issue-form-missing"]);
    const result = await emitIssueForms(input);
    expect(result.written).toEqual([emitted()]);
    expect(readFileSync(emitted(), "utf8")).toBe(
      writeIssueForm(definition as FormDefinition),
    );
    expect(await lintRules()).toEqual([]);
    expect((await emitIssueForms(input)).unchanged).toEqual([emitted()]);
  });

  it("reports a definition change until the issue form is written again", async () => {
    await emitIssueForms(input);
    writeFileSync(
      join(input, "site", "every-feature.yaml"),
      form({ title: "Renamed" }),
    );
    expect(await lintRules()).toEqual(["issue-form-outdated"]);
    await emitIssueForms(input);
    expect(await lintRules()).toEqual([]);
  });

  it("drops a custom check, which the issue form cannot run, and lints clean with one", async () => {
    const withCheck = structuredClone(definition);
    const pages = withCheck.pages as { elements: Record<string, unknown>[] }[];
    const name = pages[0]?.elements[0] as { validators: unknown[] };
    name.validators.push({
      type: "check",
      check: "short",
      fields: ["notes"],
      text: "Too long",
    });
    expect(writeIssueForm(withCheck)).toBe(writeIssueForm(definition));
    mkdirSync(join(input, "checks"));
    writeFileSync(
      join(input, "checks", "short.mjs"),
      "export default (value) => value === null || value.length < 10;\n",
    );
    writeFileSync(
      join(input, "site", "every-feature.yaml"),
      form({ pages: withCheck.pages }),
    );
    expect(await lintRules()).toEqual(["issue-form-missing"]);
    expect((await emitIssueForms(input)).written).toEqual([emitted()]);
    expect(await lintRules()).toEqual([]);
  });

  it("leaves hand-written issue templates untouched", async () => {
    const own = {
      "bug.yml": 'name: "Bug"\ndescription: "d"\nbody: []\n',
      "config.yml": "blank_issues_enabled: true\n",
      "feature.md": "---\nname: Feature\n---\n",
      // The emitter's prefix, but not its marker.
      "rich-issue-forms-mine.yml": 'name: "Mine"\n',
    };
    for (const [name, text] of Object.entries(own))
      writeFileSync(join(templates, name), text);
    await emitIssueForms(input);
    for (const [name, text] of Object.entries(own))
      expect(readFileSync(join(templates, name), "utf8")).toBe(text);
    expect(await lintRules()).toEqual([]);
  });

  it("refuses to write over a file it did not write, and writes nothing", async () => {
    writeFileSync(emitted(), 'name: "Mine"\n');
    const orphan = join(templates, "rich-issue-forms-gone.yml");
    writeFileSync(orphan, `${MARKER}\nname: "Gone"\n`);
    await expect(emitIssueForms(input)).rejects.toThrow(/not written by/);
    expect(readFileSync(emitted(), "utf8")).toBe('name: "Mine"\n');
    expect(existsSync(orphan)).toBe(true);
  });

  it("removes the issue form of a form that no longer emits one", async () => {
    await emitIssueForms(input);
    writeFileSync(
      join(input, "site", "every-feature.yaml"),
      form({ emitIssueForm: false }),
    );
    expect(await lintRules()).toEqual(["issue-form-orphaned"]);
    expect((await emitIssueForms(input)).removed).toEqual([emitted()]);
    expect(existsSync(emitted())).toBe(false);
    expect(await lintRules()).toEqual([]);
  });

  it("writes, checks, and removes the metadata template on its own", async () => {
    const template = join(templates, "rich-issue-forms-every-feature.md");
    const file = join(input, "site", "every-feature.yaml");
    const only = (labels: string[]) =>
      form({ emitIssueForm: false, issueMetadata: { labels } });

    writeFileSync(file, only(["bug"]));
    expect(await lintRules()).toEqual(["issue-form-missing"]);
    expect((await emitIssueForms(input)).written).toEqual([template]);
    expect(await lintRules()).toEqual([]);

    writeFileSync(file, only(["support"]));
    const { findings } = await lintDefinitions(input, { issueForms: true });
    expect(findings).toMatchObject([
      { rule: "issue-form-outdated", path: "issueMetadata", file },
    ]);
    expect((await emitIssueForms(input)).written).toEqual([template]);

    writeFileSync(file, form());
    expect(await lintRules()).toEqual([
      "issue-form-missing",
      "issue-form-orphaned",
    ]);
    const result = await emitIssueForms(input);
    expect(result.written).toEqual([emitted()]);
    expect(result.removed).toEqual([template]);
  });

  it("refuses to write a metadata template over a file it did not write", async () => {
    const template = join(templates, "rich-issue-forms-every-feature.md");
    const own = "---\nname: Mine\nabout: Mine\n---\n";
    writeFileSync(template, own);
    writeFileSync(
      join(input, "site", "every-feature.yaml"),
      form({ issueMetadata: { type: "Bug" } }),
    );
    await expect(emitIssueForms(input)).rejects.toThrow(/not written by/);
    expect(readFileSync(template, "utf8")).toBe(own);
    expect(existsSync(emitted())).toBe(false);
  });

  it("does not report an issue form as orphaned while its reference data has an error", async () => {
    await emitIssueForms(input);
    writeFileSync(join(input, "data", "regions.yaml"), "choices: [\n");
    expect(await lintRules()).not.toContain("issue-form-orphaned");
    await expect(emitIssueForms(input)).rejects.toThrow(/yaml-syntax/);
    expect(existsSync(emitted())).toBe(true);
  });

  it("does not report an issue form as orphaned while its form has an error", async () => {
    await emitIssueForms(input);
    writeFileSync(
      join(input, "site", "every-feature.yaml"),
      form({ placeholder: "x" }),
    );
    expect(await lintRules()).toEqual(["unsupported-property"]);
    await expect(emitIssueForms(input)).rejects.toThrow(/unsupported-property/);
    expect(existsSync(emitted())).toBe(true);
  });
});

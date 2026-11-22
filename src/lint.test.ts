import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Serializer } from "survey-core";
import { beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import "./form";
import { type Finding, lintDefinitions } from "./lint";
import { SUPPORTED_PROPERTIES } from "./lint-form";
import { type RuleId, rules } from "./lint-rules";

const sampleDir = fileURLToPath(new URL("../sample", import.meta.url));

// biome-ignore lint/suspicious/noExplicitAny: definitions under test are edited freely.
type Definition = any;

interface Definitions {
  site: Definition | undefined;
  forms: Record<string, Definition>;
  // Files written as given, replacing the above.
  text: Record<string, string>;
}

// A small site and form without findings, which each case below breaks in
// one way.
function valid(): Definitions {
  return {
    site: {
      defaultLocale: "en",
      top: {
        title: { default: "Requests", ja: "依頼" },
        description: "Choose.",
        choices: [
          { label: "A form", form: "f" },
          {
            label: "More",
            description: "More choices",
            page: {
              id: "more",
              title: "More",
              description: "d",
              choices: [{ label: "Same form", form: "f" }],
            },
          },
        ],
      },
    },
    forms: {
      "f.yaml": {
        formId: "f",
        defaultLocale: "en",
        title: "A form",
        description: "d",
        issueTitle: "Request: {name} {pick}",
        fixedValues: [{ name: "queue", value: "infrastructure" }],
        pages: [
          {
            name: "p",
            title: { default: "Page", ja: "ページ" },
            elements: [
              {
                type: "text",
                name: "name",
                title: "Name",
                isRequired: true,
                validators: [
                  { type: "regex", regex: "^.{1,30}$", text: "Too long" },
                  {
                    type: "expression",
                    expression: "{name} empty or {pick} != 'a'",
                  },
                ],
              },
              {
                type: "dropdown",
                name: "pick",
                title: "Pick",
                choices: [
                  "a",
                  { value: "b", text: { default: "B", ja: "ビー" } },
                ],
              },
              {
                type: "checkbox",
                name: "many",
                title: "Many",
                choicesVisibleIf: "{item} != {pick}",
                choices: [
                  { value: "x", enableIf: "{pick} = 'a'" },
                  { value: "y", visibleIf: "{pick} notempty" },
                  { value: "none", text: "No choice", isExclusive: true },
                ],
              },
            ],
          },
          {
            name: "q",
            visibleIf: "{pick} = 'b'",
            elements: [
              {
                type: "comment",
                name: "notes",
                title: "Notes",
                description: "Anything else",
                requiredIf: "{many} contains 'x'",
                enableIf: "iif({pick} = 'b', true, false)",
                defaultValueExpression: "iif({name} notempty, {name}, '')",
              },
            ],
          },
        ],
      },
    },
    text: {},
  };
}

let work: string;

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "lint-"));
  return () => rmSync(work, { recursive: true, force: true });
});

function lint(definitions: Definitions): Finding[] {
  const inputDir = join(work, "input");
  rmSync(inputDir, { recursive: true, force: true });
  mkdirSync(join(inputDir, "forms"), { recursive: true });
  const files: Record<string, string> = {};
  if (definitions.site !== undefined)
    files["site.yaml"] = stringify(definitions.site);
  for (const [name, form] of Object.entries(definitions.forms))
    files[`forms/${name}`] = stringify(form);
  Object.assign(files, definitions.text);
  for (const [name, content] of Object.entries(files))
    writeFileSync(join(inputDir, name), content);
  return lintDefinitions(inputDir).findings.map((finding) => ({
    ...finding,
    file: finding.file.slice(inputDir.length + 1),
  }));
}

const field = (d: Definitions, index: number, page = 0): Definition =>
  d.forms["f.yaml"].pages[page].elements[index];
const form = (d: Definitions): Definition => d.forms["f.yaml"];
const top = (d: Definitions): Definition => d.site.top;

const SITE = "site.yaml";
const FORM = "forms/f.yaml";
const FIELD = (index: number) => `pages[0].elements[${index}]`;

// Each case: the finding it must produce, in which file and at which path,
// and the change to the valid definitions that triggers it.
const cases: [string, RuleId, string, string, (d: Definitions) => void][] = [
  // Any file
  [
    "broken YAML",
    "yaml-syntax",
    FORM,
    "(root)",
    (d) => {
      d.text["forms/f.yaml"] = "formId: [f\n";
    },
  ],
  [
    "a repeated key",
    "yaml-syntax",
    SITE,
    "(root)",
    (d) => {
      d.text["site.yaml"] = "defaultLocale: en\ndefaultLocale: ja\n";
    },
  ],
  [
    "a label that is a number",
    "invalid-type",
    SITE,
    "top.choices[0].label",
    (d) => {
      top(d).choices[0].label = 5;
    },
  ],
  [
    "a page that is a string",
    "invalid-type",
    SITE,
    "top.choices[1].page",
    (d) => {
      top(d).choices[1].page = "more";
    },
  ],
  [
    "isRequired that is a string",
    "invalid-type",
    FORM,
    `${FIELD(0)}.isRequired`,
    (d) => {
      field(d, 0).isRequired = "yes";
    },
  ],
  [
    "a choice value that is a number",
    "invalid-type",
    FORM,
    `${FIELD(1)}.choices[1].value`,
    (d) => {
      field(d, 1).choices[1].value = 2;
    },
  ],
  [
    "a choice that is a number",
    "invalid-type",
    FORM,
    `${FIELD(1)}.choices[0]`,
    (d) => {
      field(d, 1).choices[0] = 1;
    },
  ],
  [
    "a fixed value that is not a string",
    "invalid-type",
    FORM,
    "fixedValues[0].value",
    (d) => {
      form(d).fixedValues[0].value = true;
    },
  ],
  [
    "a fixed value with an empty name",
    "invalid-type",
    FORM,
    "fixedValues[0].name",
    (d) => {
      form(d).fixedValues[0].name = "";
    },
  ],
  [
    "a field name that is a number",
    "invalid-type",
    FORM,
    `${FIELD(0)}.name`,
    (d) => {
      field(d, 0).name = 1;
    },
  ],
  [
    "a condition that is a boolean",
    "invalid-type",
    FORM,
    "pages[1].visibleIf",
    (d) => {
      form(d).pages[1].visibleIf = false;
    },
  ],
  [
    "validators that are a mapping",
    "invalid-type",
    FORM,
    `${FIELD(0)}.validators`,
    (d) => {
      field(d, 0).validators = { type: "regex" };
    },
  ],
  [
    "isExclusive that is a string",
    "invalid-type",
    FORM,
    `${FIELD(2)}.choices[2].isExclusive`,
    (d) => {
      field(d, 2).choices[2].isExclusive = "yes";
    },
  ],
  [
    "a navigation page without title",
    "missing-key",
    SITE,
    "top",
    (d) => {
      delete top(d).title;
    },
  ],
  [
    "a navigation page without id",
    "missing-key",
    SITE,
    "top.choices[1].page",
    (d) => {
      delete top(d).choices[1].page.id;
    },
  ],
  [
    "a form without issueTitle",
    "missing-key",
    FORM,
    "(root)",
    (d) => {
      delete form(d).issueTitle;
    },
  ],
  [
    "a field without title",
    "missing-key",
    FORM,
    FIELD(0),
    (d) => {
      delete field(d, 0).title;
    },
  ],
  [
    "a regex validator without regex",
    "missing-key",
    FORM,
    `${FIELD(0)}.validators[0]`,
    (d) => {
      delete field(d, 0).validators[0].regex;
    },
  ],
  [
    "a choice mapping without value",
    "missing-key",
    FORM,
    `${FIELD(1)}.choices[1]`,
    (d) => {
      delete field(d, 1).choices[1].value;
    },
  ],
  [
    "a fixed value without value",
    "missing-key",
    FORM,
    "fixedValues[0]",
    (d) => {
      delete form(d).fixedValues[0].value;
    },
  ],
  [
    "a page without choices",
    "empty-sequence",
    SITE,
    "top.choices",
    (d) => {
      top(d).choices = [];
    },
  ],
  [
    "a form without pages",
    "empty-sequence",
    FORM,
    "pages",
    (d) => {
      form(d).pages = [];
    },
  ],
  [
    "empty fixedValues",
    "empty-sequence",
    FORM,
    "fixedValues",
    (d) => {
      form(d).fixedValues = [];
    },
  ],
  [
    "a translated title without default",
    "localizable-missing-default",
    SITE,
    "top.title",
    (d) => {
      top(d).title = { ja: "依頼" };
    },
  ],
  [
    "a translated choice text without default",
    "localizable-missing-default",
    FORM,
    `${FIELD(1)}.choices[1].text`,
    (d) => {
      field(d, 1).choices[1].text = { ja: "ビー" };
    },
  ],
  [
    "a default locale that is not a locale code",
    "invalid-locale",
    SITE,
    "defaultLocale",
    (d) => {
      d.site.defaultLocale = "en_US";
    },
  ],
  [
    "a translation key that is not a locale code",
    "invalid-locale",
    SITE,
    "top.title.en_US",
    (d) => {
      top(d).title.en_US = "Requests";
    },
  ],
  [
    "a form default locale that is not a locale code",
    "invalid-locale",
    FORM,
    "defaultLocale",
    (d) => {
      form(d).defaultLocale = 1;
    },
  ],
  [
    "a page identifier with an upper-case letter",
    "invalid-identifier",
    SITE,
    "top.choices[1].page.id",
    (d) => {
      top(d).choices[1].page.id = "More";
    },
  ],
  [
    "a choice form that is a number",
    "invalid-identifier",
    SITE,
    "top.choices[0].form",
    (d) => {
      top(d).choices[0].form = 2024;
    },
  ],
  [
    "a form ID with two hyphens",
    "invalid-identifier",
    FORM,
    "formId",
    (d) => {
      form(d).formId = "a--b";
    },
  ],

  // Site definition
  [
    "no site definition",
    "missing-site-definition",
    SITE,
    "(root)",
    (d) => {
      d.site = undefined;
    },
  ],
  [
    "an unknown root key",
    "unknown-key",
    SITE,
    "locale",
    (d) => {
      d.site.locale = "en";
    },
  ],
  [
    "an unknown choice key",
    "unknown-key",
    SITE,
    "top.choices[0].url",
    (d) => {
      top(d).choices[0].url = "https://example.com";
    },
  ],
  [
    "a top page with an id",
    "top-page-id",
    SITE,
    "top.id",
    (d) => {
      top(d).id = "top";
    },
  ],
  [
    "a choice with both page and form",
    "choice-target",
    SITE,
    "top.choices[1]",
    (d) => {
      top(d).choices[1].form = "f";
    },
  ],
  [
    "a choice with neither page nor form",
    "choice-target",
    SITE,
    "top.choices[0]",
    (d) => {
      delete top(d).choices[0].form;
    },
  ],
  [
    "two children with one identifier",
    "duplicate-page-id",
    SITE,
    "top.choices[2].page.id",
    (d) => {
      top(d).choices.push(structuredClone(top(d).choices[1]));
    },
  ],
  [
    "a child of the top page named forms",
    "reserved-page-id",
    SITE,
    "top.choices[1].page.id",
    (d) => {
      top(d).choices[1].page.id = "forms";
    },
  ],
  [
    "a choice whose form does not exist",
    "missing-form",
    SITE,
    "top.choices[1].page.choices[0].form",
    (d) => {
      top(d).choices[1].page.choices[0].form = "other";
    },
  ],
  [
    "a form no choice targets",
    "untargeted-form",
    "forms/g.yaml",
    "formId",
    (d) => {
      d.forms["g.yaml"] = { ...structuredClone(form(d)), formId: "g" };
    },
  ],

  // Form definitions
  [
    "two forms with one form ID",
    "duplicate-form-id",
    "forms/g.yaml",
    "formId",
    (d) => {
      d.forms["g.yaml"] = structuredClone(form(d));
    },
  ],
  [
    "an unsupported survey property",
    "unsupported-property",
    FORM,
    "locale",
    (d) => {
      form(d).locale = "ja";
    },
  ],
  [
    "an unsupported field property",
    "unsupported-property",
    FORM,
    `${FIELD(0)}.placeholder`,
    (d) => {
      field(d, 0).placeholder = "x";
    },
  ],
  [
    "a property the library does not have",
    "unsupported-property",
    FORM,
    `${FIELD(0)}.colour`,
    (d) => {
      field(d, 0).colour = "red";
    },
  ],
  [
    "choices on a text field",
    "unsupported-property",
    FORM,
    `${FIELD(0)}.choices`,
    (d) => {
      field(d, 0).choices = ["a"];
    },
  ],
  [
    "referenceData on a text field",
    "unsupported-property",
    FORM,
    `${FIELD(0)}.referenceData`,
    (d) => {
      field(d, 0).referenceData = "regions";
    },
  ],
  [
    "isExclusive on a dropdown choice",
    "unsupported-property",
    FORM,
    `${FIELD(1)}.choices[1].isExclusive`,
    (d) => {
      field(d, 1).choices[1].isExclusive = true;
    },
  ],
  [
    "an unsupported page property",
    "unsupported-property",
    FORM,
    "pages[0].description",
    (d) => {
      form(d).pages[0].description = "d";
    },
  ],
  [
    "an unsupported validator property",
    "unsupported-property",
    FORM,
    `${FIELD(0)}.validators[0].caseInsensitive`,
    (d) => {
      field(d, 0).validators[0].caseInsensitive = true;
    },
  ],
  [
    "an extra fixed value property",
    "unsupported-property",
    FORM,
    "fixedValues[0].label",
    (d) => {
      form(d).fixedValues[0].label = "Queue";
    },
  ],
  [
    "a radiogroup",
    "unsupported-field-type",
    FORM,
    `${FIELD(1)}.type`,
    (d) => {
      field(d, 1).type = "radiogroup";
    },
  ],
  [
    "a panel",
    "unsupported-field-type",
    FORM,
    `${FIELD(0)}.type`,
    (d) => {
      field(d, 0).type = "panel";
    },
  ],
  [
    "a numeric validator",
    "unsupported-validator-type",
    FORM,
    `${FIELD(0)}.validators[0].type`,
    (d) => {
      field(d, 0).validators[0] = { type: "numeric", minValue: 1 };
    },
  ],
  [
    "a function other than iif",
    "unsupported-function",
    FORM,
    `pages[1].elements[0].defaultValueExpression`,
    (d) => {
      field(d, 0, 1).defaultValueExpression = "today()";
    },
  ],
  [
    "a function inside iif",
    "unsupported-function",
    FORM,
    "pages[1].elements[0].enableIf",
    (d) => {
      field(d, 0, 1).enableIf = "iif(age({name}) > 1, true, false)";
    },
  ],
  [
    "an expression that cannot be parsed",
    "expression-syntax",
    FORM,
    "pages[1].visibleIf",
    (d) => {
      form(d).pages[1].visibleIf = "{pick} =";
    },
  ],
  [
    "a reference to no field",
    "unknown-reference",
    FORM,
    `${FIELD(0)}.validators[1].expression`,
    (d) => {
      field(d, 0).validators[1].expression = "{nmae} empty";
    },
  ],
  [
    "a reference that differs in case",
    "unknown-reference",
    FORM,
    `${FIELD(2)}.choices[0].enableIf`,
    (d) => {
      field(d, 2).choices[0].enableIf = "{Pick} = 'a'";
    },
  ],
  [
    "{item} outside choicesVisibleIf",
    "misplaced-item-reference",
    FORM,
    "pages[1].visibleIf",
    (d) => {
      form(d).pages[1].visibleIf = "{item} = 'b'";
    },
  ],
  [
    "{$item.x} on a field with choices",
    "misplaced-item-reference",
    FORM,
    `${FIELD(2)}.choicesVisibleIf`,
    (d) => {
      field(d, 2).choicesVisibleIf = "{$item.region} = {pick}";
    },
  ],
  [
    "a regex that does not compile",
    "invalid-regex",
    FORM,
    `${FIELD(0)}.validators[0].regex`,
    (d) => {
      field(d, 0).validators[0].regex = "(";
    },
  ],
  [
    "two pages with one name",
    "duplicate-page-name",
    FORM,
    "pages[1].name",
    (d) => {
      form(d).pages[1].name = "p";
    },
  ],
  [
    "two fields with one name",
    "duplicate-field-name",
    FORM,
    "pages[1].elements[0].name",
    (d) => {
      field(d, 0, 1).name = "name";
    },
  ],
  [
    "two fields with one label",
    "duplicate-field-label",
    FORM,
    "pages[1].elements[0].title",
    (d) => {
      field(d, 0, 1).title = { default: "Name", ja: "名前" };
    },
  ],
  [
    "a field label with a line break",
    "label-line-break",
    FORM,
    `${FIELD(0)}.title`,
    (d) => {
      field(d, 0).title = { default: "First\nname", ja: "名前" };
    },
  ],
  [
    "a choice label with a line break",
    "label-line-break",
    FORM,
    `${FIELD(1)}.choices[1].text`,
    (d) => {
      field(d, 1).choices[1].text = "b\r";
    },
  ],
  [
    "a choice value with a line break, without text",
    "label-line-break",
    FORM,
    `${FIELD(1)}.choices[0]`,
    (d) => {
      field(d, 1).choices[0] = "a\nb";
    },
  ],
  [
    "a dropdown without choices",
    "choices-or-reference-data",
    FORM,
    FIELD(1),
    (d) => {
      delete field(d, 1).choices;
    },
  ],
  [
    "a checkbox with choices and referenceData",
    "choices-or-reference-data",
    FORM,
    FIELD(2),
    (d) => {
      field(d, 2).referenceData = "regions";
    },
  ],
  [
    "referenceData",
    "reference-data-not-implemented",
    FORM,
    `${FIELD(1)}.referenceData`,
    (d) => {
      delete field(d, 1).choices;
      field(d, 1).referenceData = "regions";
    },
  ],
  [
    "two choices with one value",
    "duplicate-choice-value",
    FORM,
    `${FIELD(1)}.choices[1].value`,
    (d) => {
      field(d, 1).choices[1].value = "a";
    },
  ],
  [
    "two choices with one label",
    "duplicate-choice-label",
    FORM,
    `${FIELD(1)}.choices[1].text`,
    (d) => {
      field(d, 1).choices[1].text = "a";
    },
  ],
  [
    "a choice label with a comma and a space",
    "choice-label-separator",
    FORM,
    `${FIELD(2)}.choices[2].text`,
    (d) => {
      field(d, 2).choices[2].text = "None, really";
    },
  ],
  [
    "a choice label None",
    "choice-label-none",
    FORM,
    `${FIELD(1)}.choices[0]`,
    (d) => {
      field(d, 1).choices[0] = "None";
    },
  ],
  [
    "a choice whose value is None, without text",
    "choice-label-none",
    FORM,
    `${FIELD(2)}.choices[2]`,
    (d) => {
      field(d, 2).choices[2] = { value: "None", isExclusive: true };
    },
  ],
  [
    "two fixed values with one name",
    "duplicate-fixed-value",
    FORM,
    "fixedValues[1].name",
    (d) => {
      form(d).fixedValues.push({ name: "queue", value: "other" });
    },
  ],
  [
    "an issue title with a line break",
    "issue-title-line-break",
    FORM,
    "issueTitle",
    (d) => {
      form(d).issueTitle = "Request:\n{name}";
    },
  ],
  [
    "an issue title with an unclosed reference",
    "issue-title-brace",
    FORM,
    "issueTitle",
    (d) => {
      form(d).issueTitle = "Request: {name";
    },
  ],
  [
    "an issue title with a stray }",
    "issue-title-brace",
    FORM,
    "issueTitle",
    (d) => {
      form(d).issueTitle = "Request } {name}";
    },
  ],
  [
    "an issue title with { inside a reference",
    "issue-title-brace",
    FORM,
    "issueTitle",
    (d) => {
      form(d).issueTitle = "Request: {a{name}";
    },
  ],
  [
    "an issue title that refers to no field",
    "issue-title-reference",
    FORM,
    "issueTitle",
    (d) => {
      form(d).issueTitle = "Request: {nmae}";
    },
  ],
  [
    "an issue title that refers to a comment",
    "issue-title-reference",
    FORM,
    "issueTitle",
    (d) => {
      form(d).issueTitle = "Request: {notes}";
    },
  ],
  [
    "an issue title of references only",
    "issue-title-empty",
    FORM,
    "issueTitle",
    (d) => {
      form(d).issueTitle = " {name} ";
    },
  ],
  [
    "an issue title that refers to an unbounded text field",
    "issue-title-unbounded",
    FORM,
    "issueTitle",
    (d) => {
      field(d, 0).validators = [];
    },
  ],
];

describe("lintDefinitions", () => {
  it("reports nothing for valid definitions", () => {
    expect(lint(valid())).toEqual([]);
  });

  it("reports nothing for the sample", () => {
    expect(lintDefinitions(sampleDir).findings).toEqual([]);
  });

  it.each(cases)("reports %s", (_name, rule, file, path, change) => {
    const definitions = valid();
    change(definitions);
    const findings = lint(definitions).filter((f) => f.rule === rule);
    // Exactly one finding of the rule, where the change was made.
    expect(findings).toEqual([
      expect.objectContaining({ file, path, severity: rules[rule] }),
    ]);
  });

  it("has a case for every finding", () => {
    const covered = new Set(cases.map(([, rule]) => rule));
    expect(
      Object.keys(rules).filter((rule) => !covered.has(rule as RuleId)),
    ).toEqual([]);
  });

  it("reports every finding of a run, in every file", () => {
    const definitions = valid();
    top(definitions).id = "top";
    top(definitions).choices[0].form = "other";
    field(definitions, 0).placeholder = "x";
    field(definitions, 1).type = "radiogroup";
    definitions.forms["g.yaml"] = {
      ...structuredClone(form(definitions)),
      formId: "g",
    };
    const rulesFound = lint(definitions).map((f) => `${f.file} ${f.rule}`);
    expect(rulesFound).toEqual(
      expect.arrayContaining([
        "site.yaml top-page-id",
        "site.yaml missing-form",
        "forms/f.yaml unsupported-property",
        "forms/f.yaml unsupported-field-type",
        "forms/g.yaml unsupported-property",
        "forms/g.yaml untargeted-form",
      ]),
    );
  });

  it("places a finding at its line and column", () => {
    const definitions = valid();
    definitions.text["site.yaml"] = [
      "defaultLocale: en",
      "top:",
      "  title: Requests",
      "  description: Choose.",
      "  colour: red",
      "  choices:",
      "    - label: A form",
      "      form: other",
      "",
    ].join("\n");
    definitions.forms = {};
    definitions.text["forms/f.yaml"] = [
      "formId: f",
      "defaultLocale: en",
      'issueTitle: "Request: {name}"',
      "pages:",
      "  - name: p",
      "    elements:",
      "      - type: rating",
      "        name: name",
      "        title: Name",
      "",
    ].join("\n");
    const at = (rule: RuleId) => {
      const found = lint(definitions).find((f) => f.rule === rule);
      return found && [found.line, found.column];
    };
    // A key not listed: the key. A value: the value.
    expect(at("unknown-key")).toEqual([5, 3]);
    expect(at("missing-form")).toEqual([8, 13]);
    expect(at("unsupported-field-type")).toEqual([7, 15]);
    // A missing key: the mapping that lacks it.
    delete definitions.text["forms/f.yaml"];
    definitions.text["forms/f.yaml"] =
      "formId: f\ndefaultLocale: en\npages:\n  - name: p\n    elements: []\n";
    expect(at("missing-key")).toEqual([1, 1]);
    expect(at("empty-sequence")).toEqual([5, 15]);
  });

  it("places a YAML syntax error at its line and column", () => {
    const definitions = valid();
    definitions.text["forms/f.yaml"] = "formId: f\npages: [\n";
    const found = lint(definitions).find((f) => f.rule === "yaml-syntax");
    expect([found?.line, found?.column]).toEqual([3, 1]);
    expect(found?.message).not.toMatch(/at line/);
  });

  it("reports aliases that expand too far as a syntax error", () => {
    const definitions = valid();
    const row = (alias: string) => `[${Array(10).fill(alias).join(", ")}]`;
    definitions.text["forms/f.yaml"] = [
      "a: &a [x, x, x, x, x, x, x, x, x, x]",
      `b: &b ${row("*a")}`,
      `c: &c ${row("*b")}`,
      `d: ${row("*c")}`,
      "",
    ].join("\n");
    expect(lint(definitions).map((f) => `${f.file} ${f.rule}`)).toEqual([
      "forms/f.yaml yaml-syntax",
    ]);
  });

  it("does not report a choice as targeting no form while a form's ID is unknown", () => {
    const definitions = valid();
    definitions.text["forms/f.yaml"] = "formId: f\npages: [\n";
    expect(lint(definitions).map((f) => f.rule)).toEqual(["yaml-syntax"]);
  });

  it("skips a directory whose name ends in .yaml", () => {
    const definitions = valid();
    const findings = lint(definitions);
    mkdirSync(join(work, "input/forms/x.yaml"));
    expect(lintDefinitions(join(work, "input")).findings).toEqual(findings);
  });

  it("places a finding at a key, for keys and null keys", () => {
    const definitions = valid();
    definitions.text["site.yaml"] = [
      "defaultLocale: en",
      "top:",
      "  id: top",
      "  title: {default: T, en_US: x}",
      "  description: D",
      "  choices:",
      "    - label: A form",
      "      form: f",
      "~: 1",
      "",
    ].join("\n");
    const at = (rule: RuleId) =>
      lint(definitions)
        .filter((f) => f.rule === rule)
        .map((f) => [f.line, f.column, f.path]);
    expect(at("top-page-id")).toEqual([[3, 3, "top.id"]]);
    expect(at("invalid-locale")).toEqual([[4, 23, "top.title.en_US"]]);
    expect(at("unknown-key")).toEqual([[9, 1, '""']]);
  });

  it("does not report forms as untargeted when the site definition is unreadable", () => {
    const definitions = valid();
    definitions.text["site.yaml"] = "top: [\n";
    expect(lint(definitions).map((f) => f.rule)).toEqual(["yaml-syntax"]);
  });

  it("does not evaluate expressions", () => {
    const definitions = valid();
    // Parsed, never run: a function call is reported, not executed.
    field(definitions, 0, 1).defaultValueExpression = "iif(true, now(), '')";
    expect(lint(definitions).map((f) => f.rule)).toEqual([
      "unsupported-function",
    ]);
  });
});

describe("supported properties", () => {
  // The project's own properties (decisions 20, 25, 26): the library has
  // none of them, and `formId` and the others are registered by ./form.
  const ADDED: Record<string, string[]> = {
    dropdown: ["referenceData"],
    checkbox: ["referenceData"],
  };

  it.each(
    Object.entries(SUPPORTED_PROPERTIES).filter(
      ([place]) => place !== "fixedValue",
    ),
  )("of %s are properties of the form library", (place, properties) => {
    expect(Serializer.findClass(place)).toBeTruthy();
    const unknown = properties.filter(
      (name) =>
        // `type` selects the class; it is not a property of it.
        name !== "type" &&
        !ADDED[place]?.includes(name) &&
        Serializer.findProperty(place, name) === null,
    );
    expect(unknown).toEqual([]);
  });

  it("are the classes the library builds for each place", () => {
    expect(Serializer.findClass("dropdown")?.name).toBe("dropdown");
    expect(Serializer.findProperty("dropdown", "choices")?.className).toBe(
      "choiceitem",
    );
    expect(Serializer.findProperty("checkbox", "choices")?.className).toBe(
      "checkboxitem",
    );
  });
});

describe("docs/lint-rules.md", () => {
  it("lists every finding identifier with its severity, and no other", () => {
    const text = readFileSync(
      fileURLToPath(new URL("../docs/lint-rules.md", import.meta.url)),
      "utf8",
    );
    const listed = Object.fromEntries(
      [...text.matchAll(/^\| `([a-z-]+)` \| (error|warning) \|/gm)].map(
        (match) => [match[1], match[2]],
      ),
    );
    expect(listed).toEqual(rules);
  });
});

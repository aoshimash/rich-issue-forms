import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Serializer } from "survey-core";
import { beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { createForm } from "./form";
import { MARKER } from "./issue-form";
import { type Finding, lintDefinitions, lintLoaded } from "./lint";
import { SUPPORTED_PROPERTIES } from "./lint-form";
import { type RuleId, rules } from "./lint-rules";
import type { LoadedChecks } from "./load-checks";

// These definitions have no custom checks: they are linted without loading
// any (src/custom-check-lint.test.ts covers the checks directory).
function noChecks(inputDir: string): LoadedChecks {
  return {
    dir: join(inputDir, "checks"),
    checks: new Map(),
    invalidFiles: [],
    unattributed: [],
  };
}

const sampleDir = fileURLToPath(
  new URL("../sample/rich-issue-forms", import.meta.url),
);

// biome-ignore lint/suspicious/noExplicitAny: definitions under test are edited freely.
type Definition = any;

interface Definitions {
  // The page files, by folder below `site/`; "" is the top page's.
  pages: Record<string, Definition>;
  // Form definition files, by path below `site/`.
  forms: Record<string, Definition>;
  // Reference data files, by file name in `data/`.
  data: Record<string, Definition>;
  // The JSON Schema `schemas/request.json` (useSchema).
  schema?: Definition;
  // Files written as given, replacing the above.
  text: Record<string, string>;
  // Files of the repository's .github/ISSUE_TEMPLATE/, by name (decision 35).
  issueForms?: Record<string, string>;
}

// A small site and form without findings, which each case below breaks in
// one way.
function valid(): Definitions {
  return {
    pages: {
      "": {
        defaultLocale: "en",
        title: { default: "Requests", ja: "依頼" },
        description: "Choose.",
        choices: [
          { label: "A form", form: "f" },
          { label: "More", description: "More choices", page: "more" },
        ],
      },
      more: {
        title: "More",
        description: "d",
        choices: [{ label: "Same form", form: "f" }],
      },
    },
    forms: {
      "f.yaml": {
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
              {
                type: "dropdown",
                name: "region",
                title: "Region",
                referenceData: "regions",
              },
              {
                type: "checkbox",
                name: "zones",
                title: "Zones",
                visibleIf: "{region} notempty",
                referenceData: "zones",
                choicesVisibleIf: "{region} = {$item.region}",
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
    data: {
      "regions.yaml": {
        defaultLocale: "en",
        choices: [
          { value: "north", text: { default: "North", ja: "北" } },
          { value: "south" },
        ],
      },
      "zones.yaml": {
        defaultLocale: "en",
        choices: [
          { value: "n1", text: "North 1", region: "north", tier: "a" },
          {
            value: "n2",
            text: { default: "North 2" },
            region: "north",
            tier: "b",
          },
          { value: "s1", region: "south", tier: "a" },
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
  const inputDir = write(definitions);
  return relativeTo(
    inputDir,
    lintLoaded(inputDir, noChecks(inputDir), { issueForms: true }).findings,
  );
}

// Lints as the linter's command does, loading the custom checks in `checks/`.
async function lintWithChecks(definitions: Definitions): Promise<Finding[]> {
  const inputDir = write(definitions);
  return relativeTo(
    inputDir,
    (await lintDefinitions(inputDir, { issueForms: true })).findings,
  );
}

function relativeTo(inputDir: string, findings: Finding[]): Finding[] {
  return findings.map((finding) => ({
    ...finding,
    file: relative(inputDir, finding.file),
  }));
}

function write(definitions: Definitions): string {
  const inputDir = join(work, "input");
  rmSync(inputDir, { recursive: true, force: true });
  mkdirSync(join(inputDir, "data"), { recursive: true });
  const files: Record<string, string> = {};
  for (const [folder, page] of Object.entries(definitions.pages))
    files[join("site", folder, "_page.yaml")] = stringify(page);
  for (const [name, form] of Object.entries(definitions.forms))
    files[`site/${name}`] = stringify(form);
  for (const [name, file] of Object.entries(definitions.data))
    files[`data/${name}`] = stringify(file);
  if (definitions.schema !== undefined)
    files[SCHEMA] = JSON.stringify(definitions.schema);
  Object.assign(files, definitions.text);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(inputDir, name)), { recursive: true });
    writeFileSync(join(inputDir, name), content);
  }
  const issueFormDir = join(work, ".github", "ISSUE_TEMPLATE");
  rmSync(issueFormDir, { recursive: true, force: true });
  if (definitions.issueForms !== undefined) {
    mkdirSync(issueFormDir, { recursive: true });
    for (const [name, content] of Object.entries(definitions.issueForms)) {
      // A name ending in "/" is a directory.
      if (name.endsWith("/")) mkdirSync(join(issueFormDir, name));
      else writeFileSync(join(issueFormDir, name), content);
    }
  }
  return inputDir;
}

const PASSING_CHECK = "export default function (value) { return true; }\n";

// Applies the custom check `name`, with the file `checks/<name>.mjs`, to the
// first field of the valid form.
function useCheck(
  d: Definitions,
  name = "ok",
  // null: no file.
  source: string | null = PASSING_CHECK,
  validator: Record<string, unknown> = {},
): Definition {
  const added = { type: "check", check: name, text: "Wrong", ...validator };
  d.forms["f.yaml"].pages[0].elements[0].validators.push(added);
  if (source !== null) d.text[`checks/${name}.mjs`] = source;
  return added;
}

const field = (d: Definitions, index: number, page = 0): Definition =>
  d.forms["f.yaml"].pages[page].elements[index];
const form = (d: Definitions): Definition => d.forms["f.yaml"];
const top = (d: Definitions): Definition => d.pages[""];
const more = (d: Definitions): Definition => d.pages.more;
const zones = (d: Definitions): Definition => d.data["zones.yaml"];
const row = (d: Definitions, index: number): Definition =>
  zones(d).choices[index];

// Makes the valid form name the JSON Schema `schemas/request.json`, which
// describes its fields without a finding, and returns the schema to change.
function useSchema(d: Definitions): Definition {
  form(d).schema = "request";
  d.schema = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: {
      name: { type: "string", pattern: "^[a-z]+$", maxLength: 30 },
      pick: { type: ["string", "null"], enum: ["a", "b", null] },
      many: { type: "array", items: { enum: ["x", "y", "none"] } },
      region: { enum: ["north", "south"] },
      queue: { type: "string" },
    },
    required: ["name"],
  };
  return d.schema;
}

// Makes the valid form change a record: a first page with the record field
// `account`, and current values for `name`, `pick`, and `notes`, which are
// then on the pages 1 and 2. Returns the records.
function useRecord(d: Definitions): Definition[] {
  const rows = [
    {
      value: "a1",
      text: "Account 1",
      nameNow: "web",
      pickNow: "a",
      notesNow: "One\nTwo",
    },
    { value: "a2", nameNow: "", pickNow: "", notesNow: "" },
    { value: "a3", nameNow: "api", pickNow: " b ", notesNow: "" },
  ];
  d.data["accounts.yaml"] = { defaultLocale: "en", choices: rows };
  form(d).recordField = "account";
  form(d).pages.unshift({
    name: "target",
    elements: [
      {
        type: "dropdown",
        name: "account",
        title: "Account",
        isRequired: true,
        referenceData: "accounts",
      },
    ],
  });
  field(d, 0, 1).currentValue = "nameNow";
  field(d, 1, 1).currentValue = "pickNow";
  delete field(d, 0, 2).defaultValueExpression;
  field(d, 0, 2).currentValue = "notesNow";
  return rows;
}

const SITE = "site/_page.yaml";
const MORE = "site/more/_page.yaml";
const FORM = "site/f.yaml";
const FIELD = (index: number) => `pages[0].elements[${index}]`;
const DATA = "data/zones.yaml";
const SCHEMA = "schemas/request.json";
const ROW = (index: number) => `choices[${index}]`;

// Each case: the finding it must produce, in which file and at which path,
// and the change to the valid definitions that triggers it.
type Case = [string, RuleId, string, string, (d: Definitions) => void];

const cases: Case[] = [
  // Any file
  [
    "broken YAML",
    "yaml-syntax",
    FORM,
    "(root)",
    (d) => {
      d.text["site/f.yaml"] = "pages: [f\n";
    },
  ],
  [
    "a repeated key",
    "yaml-syntax",
    SITE,
    "(root)",
    (d) => {
      d.text[SITE] = "defaultLocale: en\ndefaultLocale: ja\n";
    },
  ],
  [
    "a label that is a number",
    "invalid-type",
    SITE,
    "choices[0].label",
    (d) => {
      top(d).choices[0].label = 5;
    },
  ],
  [
    "a page file that is a sequence",
    "invalid-type",
    MORE,
    "(root)",
    (d) => {
      d.pages.more = [];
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
    "an issueMetadata that is a sequence",
    "invalid-type",
    FORM,
    "issueMetadata",
    (d) => {
      form(d).issueMetadata = ["bug"];
    },
  ],
  [
    "an issueMetadata with nothing in it",
    "invalid-issue-metadata",
    FORM,
    "issueMetadata",
    (d) => {
      form(d).issueMetadata = {};
    },
  ],
  [
    "an issueMetadata property that GitHub gates by permission",
    "unsupported-property",
    FORM,
    "issueMetadata.projects",
    (d) => {
      form(d).issueMetadata = { type: "Bug", projects: ["octo-org/1"] };
    },
  ],
  [
    "issue labels written as a string",
    "invalid-type",
    FORM,
    "issueMetadata.labels",
    (d) => {
      form(d).issueMetadata = { labels: "bug, triage" };
    },
  ],
  [
    "an empty sequence of assignees",
    "empty-sequence",
    FORM,
    "issueMetadata.assignees",
    (d) => {
      form(d).issueMetadata = { assignees: [] };
    },
  ],
  ...["", " bug", "bug, triage", "bug\ntriage"].map(
    (label): Case => [
      `the issue label ${JSON.stringify(label)}`,
      "invalid-issue-metadata",
      FORM,
      "issueMetadata.labels[1]",
      (d) => {
        form(d).issueMetadata = { labels: ["ok", label] };
      },
    ],
  ),
  [
    "an issue label listed twice, in another case",
    "invalid-issue-metadata",
    FORM,
    "issueMetadata.labels[1]",
    (d) => {
      form(d).issueMetadata = { labels: ["bug", "Bug"] };
    },
  ],
  ...["@octocat", "octo cat", "octo,cat", ""].map(
    (login): Case => [
      `the assignee ${JSON.stringify(login)}`,
      "invalid-issue-metadata",
      FORM,
      "issueMetadata.assignees[0]",
      (d) => {
        form(d).issueMetadata = { assignees: [login] };
      },
    ],
  ),
  [
    "a blank issue type",
    "invalid-issue-metadata",
    FORM,
    "issueMetadata.type",
    (d) => {
      form(d).issueMetadata = { type: " " };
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
    "(root)",
    (d) => {
      delete top(d).title;
    },
  ],
  [
    "a page below the top page without choices",
    "missing-key",
    MORE,
    "(root)",
    (d) => {
      delete more(d).choices;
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
    "a form that emits an issue form without a title",
    "missing-key",
    FORM,
    "(root)",
    (d) => {
      form(d).emitIssueForm = true;
      delete form(d).title;
    },
  ],
  [
    "a form that emits an issue form without a description",
    "missing-key",
    FORM,
    "(root)",
    (d) => {
      form(d).emitIssueForm = true;
      delete form(d).description;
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
    "choices",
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
    "title",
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
      top(d).defaultLocale = "en_US";
    },
  ],
  [
    "a translation key that is not a locale code",
    "invalid-locale",
    SITE,
    "title.en_US",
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
    "a choice page with an upper-case letter",
    "invalid-identifier",
    SITE,
    "choices[1].page",
    (d) => {
      top(d).choices[1].page = "More";
    },
  ],
  [
    "a page written in the choice instead of its own folder",
    "invalid-identifier",
    SITE,
    "choices[1].page",
    (d) => {
      top(d).choices[1].page = structuredClone(more(d));
    },
  ],
  [
    "a folder whose name has an upper-case letter",
    "invalid-identifier",
    "site/more/Other",
    "(root)",
    (d) => {
      d.pages["more/Other"] = structuredClone(more(d));
    },
  ],
  [
    "a choice form that is a number",
    "invalid-identifier",
    SITE,
    "choices[0].form",
    (d) => {
      top(d).choices[0].form = 2024;
    },
  ],
  [
    "a form file whose name has two hyphens",
    "invalid-identifier",
    "site/a--b.yaml",
    "(root)",
    (d) => {
      d.forms["a--b.yaml"] = structuredClone(form(d));
    },
  ],

  // Site definition
  [
    "the site definition of an earlier release",
    "outdated-layout",
    "site.yaml",
    "(root)",
    (d) => {
      d.text["site.yaml"] = "defaultLocale: en\n";
    },
  ],
  [
    "the form definitions of an earlier release",
    "outdated-layout",
    "forms",
    "(root)",
    (d) => {
      d.text["forms/f.yaml"] = "formId: f\n";
    },
  ],
  [
    "no site definition",
    "missing-site-definition",
    "site",
    "(root)",
    (d) => {
      d.pages = {};
      d.forms = {};
    },
  ],
  [
    "no page file for the top page",
    "missing-site-definition",
    SITE,
    "(root)",
    (d) => {
      delete d.pages[""];
    },
  ],
  [
    "a folder without a page file",
    "missing-page-file",
    MORE,
    "(root)",
    (d) => {
      delete d.pages.more;
      d.forms["more/g.yaml"] = structuredClone(form(d));
    },
  ],
  [
    "a file that is neither a page file nor a form definition",
    "invalid-site-file",
    "site/more/g.yml",
    "(root)",
    (d) => {
      d.text["site/more/g.yml"] = "defaultLocale: en\n";
    },
  ],
  [
    "an unknown root key",
    "unknown-key",
    SITE,
    "locale",
    (d) => {
      top(d).locale = "en";
    },
  ],
  [
    "an unknown choice key",
    "unknown-key",
    SITE,
    "choices[0].url",
    (d) => {
      top(d).choices[0].url = "https://example.com";
    },
  ],
  [
    "an identifier in a page file",
    "unknown-key",
    MORE,
    "id",
    (d) => {
      more(d).id = "more";
    },
  ],
  [
    "a default locale below the top page",
    "unknown-key",
    MORE,
    "defaultLocale",
    (d) => {
      more(d).defaultLocale = "en";
    },
  ],
  [
    "a choice with both page and form",
    "choice-target",
    SITE,
    "choices[1]",
    (d) => {
      top(d).choices[1].form = "f";
    },
  ],
  [
    "a choice with neither page nor form",
    "choice-target",
    SITE,
    "choices[0]",
    (d) => {
      delete top(d).choices[0].form;
    },
  ],
  [
    "two children with one identifier",
    "duplicate-page-id",
    SITE,
    "choices[2].page",
    (d) => {
      top(d).choices.push(structuredClone(top(d).choices[1]));
    },
  ],
  [
    "a child of the top page named forms",
    "reserved-page-id",
    "site/forms",
    "(root)",
    (d) => {
      top(d).choices[1].page = "forms";
      d.pages.forms = more(d);
      delete d.pages.more;
    },
  ],
  [
    "a choice whose page has no folder",
    "missing-page",
    SITE,
    "choices[1].page",
    (d) => {
      top(d).choices[1].page = "others";
    },
  ],
  [
    "a choice whose page is in another folder",
    "missing-page",
    MORE,
    "choices[0].page",
    (d) => {
      more(d).choices[0] = { label: "Itself", page: "more" };
    },
  ],
  [
    "a folder that no choice of the page above it leads to",
    "unlisted-page",
    "site/more",
    "(root)",
    (d) => {
      top(d).choices.pop();
    },
  ],
  [
    "a choice whose form does not exist",
    "missing-form",
    MORE,
    "choices[0].form",
    (d) => {
      more(d).choices[0].form = "other";
    },
  ],
  [
    "a form that only other pages lead to",
    "unlisted-form",
    FORM,
    "(root)",
    (d) => {
      top(d).choices.shift();
    },
  ],
  [
    "a form no choice targets",
    "untargeted-form",
    "site/g.yaml",
    "(root)",
    (d) => {
      d.forms["g.yaml"] = structuredClone(form(d));
    },
  ],

  // Form definitions
  [
    "a form without a title",
    "missing-form-title",
    FORM,
    "(root)",
    (d) => {
      delete form(d).title;
    },
  ],
  [
    "a form whose title in the default locale is blank",
    "missing-form-title",
    FORM,
    "title",
    (d) => {
      form(d).title = { default: " ", ja: "依頼" };
    },
  ],
  [
    "two forms with one form ID",
    "duplicate-form-id",
    "site/more/f.yaml",
    "(root)",
    (d) => {
      d.forms["more/f.yaml"] = structuredClone(form(d));
    },
  ],
  [
    "a form ID in the file",
    "unsupported-property",
    FORM,
    "formId",
    (d) => {
      form(d).formId = "f";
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
    "a boolean",
    "unsupported-field-type",
    FORM,
    `${FIELD(1)}.type`,
    (d) => {
      field(d, 1).type = "boolean";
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
    "a comparison with a value that no choice has",
    "unknown-choice-value",
    FORM,
    `${FIELD(0)}.validators[1].expression`,
    (d) => {
      field(d, 0).validators[1].expression = "{name} empty or {pick} != 'c'";
    },
  ],
  [
    "a comparison of {item} with a value that no choice has",
    "unknown-choice-value",
    FORM,
    `${FIELD(2)}.choicesVisibleIf`,
    (d) => {
      field(d, 2).choicesVisibleIf = "{item} != 'z' or {pick} notempty";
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
    "a dropdown that takes own entries, without choices",
    "choices-or-reference-data",
    FORM,
    FIELD(1),
    (d) => {
      field(d, 1).allowCustomChoices = true;
      delete field(d, 1).choices;
    },
  ],
  [
    "an allowCustomChoices that is not a boolean",
    "invalid-type",
    FORM,
    `${FIELD(1)}.allowCustomChoices`,
    (d) => {
      field(d, 1).allowCustomChoices = "yes";
    },
  ],
  [
    "a choice with the value that the library uses for Other",
    "reserved-choice-value",
    FORM,
    `${FIELD(1)}.allowCustomChoices`,
    (d) => {
      field(d, 1).type = "radiogroup";
      field(d, 1).allowCustomChoices = true;
      field(d, 1).choices.push("other");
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
    "a referenceData that names no file",
    "missing-reference-data",
    FORM,
    `${FIELD(3)}.referenceData`,
    (d) => {
      field(d, 3).referenceData = "areas";
    },
  ],
  [
    "a referenceData that names a file with a syntax error",
    "yaml-syntax",
    DATA,
    "(root)",
    (d) => {
      d.text["data/zones.yaml"] = "choices: [\n";
    },
  ],
  [
    "a referenceData that is not a reference data name",
    "invalid-identifier",
    FORM,
    `${FIELD(3)}.referenceData`,
    (d) => {
      field(d, 3).referenceData = "Regions";
    },
  ],
  [
    "a form whose default locale differs from its reference data's",
    "reference-data-locale",
    FORM,
    `${FIELD(4)}.referenceData`,
    (d) => {
      zones(d).defaultLocale = "ja";
    },
  ],
  [
    "{$item.x} with an attribute the file does not have",
    "unknown-attribute",
    FORM,
    `${FIELD(4)}.choicesVisibleIf`,
    (d) => {
      field(d, 4).choicesVisibleIf = "{region} = {$item.area}";
    },
  ],
  [
    "{$item.value}, which is not an attribute",
    "unknown-attribute",
    FORM,
    `${FIELD(4)}.choicesVisibleIf`,
    (d) => {
      field(d, 4).choicesVisibleIf = "{region} = {$item.value}";
    },
  ],
  [
    "a recordField that names no field",
    "invalid-record-field",
    FORM,
    "recordField",
    (d) => {
      useRecord(d);
      form(d).recordField = "accounts";
    },
  ],
  [
    "a recordField with its own choices",
    "invalid-record-field",
    FORM,
    "recordField",
    (d) => {
      useRecord(d);
      form(d).recordField = "pick";
    },
  ],
  [
    "a recordField that is a checkbox",
    "invalid-record-field",
    FORM,
    "recordField",
    (d) => {
      useRecord(d);
      field(d, 0).type = "checkbox";
    },
  ],
  [
    "a recordField that takes own entries",
    "invalid-record-field",
    FORM,
    "recordField",
    (d) => {
      useRecord(d);
      field(d, 0).allowCustomChoices = true;
    },
  ],
  [
    "a recordField that is not required",
    "invalid-record-field",
    FORM,
    "recordField",
    (d) => {
      useRecord(d);
      delete field(d, 0).isRequired;
    },
  ],
  [
    "a recordField without a currentValue",
    "unused-record-field",
    FORM,
    "recordField",
    (d) => {
      useRecord(d);
      for (const [index, page] of [
        [0, 1],
        [1, 1],
        [0, 2],
      ] as const) {
        delete field(d, index, page).currentValue;
      }
    },
  ],
  [
    "a recordField in a form that emits an issue form",
    "issue-form-record-field",
    FORM,
    "recordField",
    (d) => {
      useRecord(d);
      form(d).emitIssueForm = true;
    },
  ],
  [
    "a currentValue without a recordField",
    "misplaced-current-value",
    FORM,
    `${FIELD(0)}.currentValue`,
    (d) => {
      field(d, 0).currentValue = "nameNow";
    },
  ],
  [
    "a currentValue on the record field",
    "misplaced-current-value",
    FORM,
    `${FIELD(0)}.currentValue`,
    (d) => {
      useRecord(d);
      field(d, 0).currentValue = "nameNow";
    },
  ],
  [
    "a currentValue with a defaultValueExpression",
    "misplaced-current-value",
    FORM,
    "pages[2].elements[0].currentValue",
    (d) => {
      useRecord(d);
      field(d, 0, 2).defaultValueExpression = "'x'";
    },
  ],
  [
    "a currentValue on a code field",
    "misplaced-current-value",
    FORM,
    "pages[2].elements[0].currentValue",
    (d) => {
      useRecord(d);
      field(d, 0, 2).type = "comment";
      field(d, 0, 2).codeLanguage = "json";
    },
  ],
  [
    "a currentValue on a date and time",
    "misplaced-current-value",
    FORM,
    "pages[1].elements[0].currentValue",
    (d) => {
      useRecord(d);
      field(d, 0, 1).inputType = "datetime-local";
      delete field(d, 0, 1).validators;
    },
  ],
  [
    "a current value that a number field cannot hold",
    "invalid-current-value",
    FORM,
    "pages[1].elements[0].currentValue",
    (d) => {
      for (const record of useRecord(d)) record.nameNow = "1,000";
      field(d, 0, 1).inputType = "number";
      delete field(d, 0, 1).validators;
    },
  ],
  [
    "a regex validator on a number",
    "unsupported-validator-type",
    FORM,
    `${FIELD(0)}.validators[0].type`,
    (d) => {
      field(d, 0).inputType = "number";
      field(d, 0).validators = [{ type: "regex", regex: "^1$" }];
    },
  ],
  [
    "a codeLanguage with a space",
    "invalid-code-language",
    FORM,
    `${FIELD(0)}.codeLanguage`,
    (d) => {
      field(d, 0).type = "comment";
      field(d, 0).codeLanguage = "plain text";
    },
  ],
  [
    "a codeLanguage that is not a string",
    "invalid-type",
    FORM,
    `${FIELD(0)}.codeLanguage`,
    (d) => {
      field(d, 0).type = "comment";
      field(d, 0).codeLanguage = 1;
    },
  ],
  [
    "an inputType that is not supported",
    "invalid-input-type",
    FORM,
    `${FIELD(0)}.inputType`,
    (d) => {
      field(d, 0).inputType = "time";
    },
  ],
  [
    "an inputType that is not a string",
    "invalid-input-type",
    FORM,
    `${FIELD(0)}.inputType`,
    (d) => {
      field(d, 0).inputType = 1;
    },
  ],
  [
    "a min on a field without inputType",
    "invalid-bound",
    FORM,
    `${FIELD(0)}.min`,
    (d) => {
      field(d, 0).min = 1;
    },
  ],
  [
    "a min on a date and time",
    "invalid-bound",
    FORM,
    `${FIELD(0)}.min`,
    (d) => {
      field(d, 0).inputType = "datetime-local";
      field(d, 0).min = "2026-12-24";
    },
  ],
  [
    "a min that is not a date",
    "invalid-bound",
    FORM,
    `${FIELD(0)}.min`,
    (d) => {
      field(d, 0).inputType = "date";
      field(d, 0).min = "2026-02-31";
    },
  ],
  [
    "a max that is not a number",
    "invalid-bound",
    FORM,
    `${FIELD(0)}.max`,
    (d) => {
      field(d, 0).inputType = "number";
      field(d, 0).max = "10";
    },
  ],
  [
    "a max that is less than min",
    "invalid-bound",
    FORM,
    `${FIELD(0)}.max`,
    (d) => {
      field(d, 0).inputType = "number";
      field(d, 0).min = 10;
      field(d, 0).max = 9;
    },
  ],
  [
    "a codeLanguage on a text field",
    "unsupported-property",
    FORM,
    `${FIELD(0)}.codeLanguage`,
    (d) => {
      field(d, 0).type = "text";
      field(d, 0).codeLanguage = "text";
    },
  ],
  [
    "a currentValue that is not an attribute of the records",
    "unknown-attribute",
    FORM,
    "pages[1].elements[0].currentValue",
    (d) => {
      useRecord(d);
      field(d, 0, 1).currentValue = "name";
    },
  ],
  [
    "a current value that is not a choice",
    "invalid-current-value",
    FORM,
    "pages[1].elements[1].currentValue",
    (d) => {
      for (const record of useRecord(d)) record.pickNow = "c";
    },
  ],
  [
    "a current value of a text field with a line break",
    "invalid-current-value",
    FORM,
    "pages[1].elements[0].currentValue",
    (d) => {
      for (const record of useRecord(d)) record.nameNow = "One\nTwo";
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

  // Dependent fields
  [
    "a field that depends on a required field of its page without being hidden until it is answered",
    "dependent-field-not-hidden",
    FORM,
    FIELD(0),
    (d) => {
      field(d, 3).isRequired = true;
      field(d, 0).defaultValueExpression = "{region}";
    },
  ],
  [
    "a field that depends on a required field of a later page",
    "dependency-on-later-page",
    FORM,
    FIELD(0),
    (d) => {
      field(d, 0, 1).isRequired = true;
      field(d, 0).defaultValueExpression = "{notes}";
    },
  ],

  // JSON Schema files (docs/json-schema.md)
  [
    "a schema file that is not valid JSON",
    "invalid-json",
    SCHEMA,
    "(root)",
    (d) => {
      useSchema(d);
      d.text[SCHEMA] = "{";
    },
  ],
  [
    "a keyword outside the supported subset",
    "unsupported-schema-keyword",
    SCHEMA,
    "properties.name.format",
    (d) => {
      useSchema(d).properties.name.format = "email";
    },
  ],
  [
    "a schema without a file",
    "missing-schema",
    FORM,
    "schema",
    (d) => {
      useSchema(d);
      form(d).schema = "other";
    },
  ],
  [
    "a schema property without a field",
    "schema-property-without-field",
    FORM,
    "schema",
    (d) => {
      useSchema(d).properties.extra = { type: "string" };
    },
  ],
  [
    "a field that a closed schema does not describe",
    "field-not-in-schema",
    FORM,
    "pages[1].elements[0].name",
    (d) => {
      const schema = useSchema(d);
      schema.additionalProperties = false;
      schema.properties.zones = { type: "array" };
    },
  ],
  [
    "a string property for a number field",
    "schema-field-mismatch",
    FORM,
    `${FIELD(0)}.type`,
    (d) => {
      useSchema(d).properties.name = { type: "string" };
      field(d, 0).inputType = "number";
      delete field(d, 0).validators;
    },
  ],
  [
    "a pattern for a date and time",
    "schema-field-mismatch",
    FORM,
    `${FIELD(0)}.type`,
    (d) => {
      useSchema(d).properties.name = { type: "string", pattern: "^2026" };
      field(d, 0).inputType = "datetime-local";
      delete field(d, 0).validators;
    },
  ],
  [
    "enum on a text field",
    "schema-field-mismatch",
    FORM,
    `${FIELD(0)}.type`,
    (d) => {
      useSchema(d).properties.name.enum = ["a"];
    },
  ],
  [
    "an enum in the schema for a field that takes own entries",
    "schema-field-mismatch",
    FORM,
    `${FIELD(1)}.allowCustomChoices`,
    (d) => {
      useSchema(d);
      field(d, 1).allowCustomChoices = true;
    },
  ],
  [
    "a choice that the schema's enum does not allow",
    "schema-loosened",
    FORM,
    `${FIELD(1)}.choices[1].value`,
    (d) => {
      useSchema(d).properties.pick.enum = ["a"];
    },
  ],
  [
    "patternText for a property without a pattern",
    "pattern-text-without-pattern",
    FORM,
    `${FIELD(0)}.patternText`,
    (d) => {
      delete useSchema(d).properties.name.pattern;
      field(d, 0).patternText = "Lowercase letters";
    },
  ],

  // Reference data files
  [
    "a reference data file name that is not a reference data name",
    "invalid-identifier",
    "data/zone_list.yaml",
    "(root)",
    (d) => {
      d.data["zone_list.yaml"] = zones(d);
    },
  ],
  [
    "a reference data file that is a sequence",
    "invalid-type",
    DATA,
    "(root)",
    (d) => {
      d.text["data/zones.yaml"] = "- n1\n";
    },
  ],
  [
    "an unknown key in a reference data file",
    "unknown-key",
    DATA,
    "rows",
    (d) => {
      zones(d).rows = [];
    },
  ],
  [
    "a reference data file without defaultLocale",
    "missing-key",
    DATA,
    "(root)",
    (d) => {
      delete zones(d).defaultLocale;
    },
  ],
  [
    "a reference data file whose defaultLocale is not a locale code",
    "invalid-locale",
    DATA,
    "defaultLocale",
    (d) => {
      zones(d).defaultLocale = "en_US";
    },
  ],
  [
    "a reference data file without rows",
    "empty-sequence",
    DATA,
    "choices",
    (d) => {
      zones(d).choices = [];
    },
  ],
  [
    "a reference data file whose choices are a mapping",
    "invalid-type",
    DATA,
    "choices",
    (d) => {
      zones(d).choices = { n1: "North 1" };
    },
  ],
  [
    "a row that is a string",
    "invalid-type",
    DATA,
    ROW(0),
    (d) => {
      zones(d).choices[0] = "n1";
    },
  ],
  [
    "a row without a value",
    "missing-key",
    DATA,
    ROW(2),
    (d) => {
      delete row(d, 2).value;
    },
  ],
  [
    "a row whose value is a number",
    "invalid-type",
    DATA,
    `${ROW(2)}.value`,
    (d) => {
      row(d, 2).value = 1;
    },
  ],
  [
    "an attribute value that is not a string",
    "invalid-type",
    DATA,
    `${ROW(1)}.tier`,
    (d) => {
      row(d, 1).tier = true;
    },
  ],
  [
    "a row with visibleIf",
    "unsupported-property",
    DATA,
    `${ROW(0)}.visibleIf`,
    (d) => {
      row(d, 0).visibleIf = "{stage} = 'a'";
    },
  ],
  [
    "a row with isExclusive",
    "unsupported-property",
    DATA,
    `${ROW(0)}.isExclusive`,
    (d) => {
      row(d, 0).isExclusive = true;
    },
  ],
  [
    "two rows with one value",
    "duplicate-choice-value",
    DATA,
    `${ROW(2)}.value`,
    (d) => {
      row(d, 2).value = "n1";
    },
  ],
  [
    "two rows with one label, one of them without text",
    "duplicate-choice-label",
    DATA,
    `${ROW(2)}.value`,
    (d) => {
      row(d, 1).text = { default: "s1", ja: "南 1" };
    },
  ],
  [
    "a row label with a comma and a space",
    "choice-label-separator",
    DATA,
    `${ROW(0)}.text`,
    (d) => {
      row(d, 0).text = "North, 1";
    },
  ],
  [
    "a row value None without text",
    "choice-label-none",
    DATA,
    `${ROW(2)}.value`,
    (d) => {
      row(d, 2).value = "None";
    },
  ],
  [
    "a row label with a line break",
    "label-line-break",
    DATA,
    `${ROW(1)}.text`,
    (d) => {
      row(d, 1).text = { default: "North\n2" };
    },
  ],
  [
    "a row text mapping without default",
    "localizable-missing-default",
    DATA,
    `${ROW(1)}.text`,
    (d) => {
      row(d, 1).text = { ja: "北 2" };
    },
  ],
  [
    "an attribute name that does not match the pattern, on every row",
    "invalid-attribute-name",
    DATA,
    `${ROW(0)}.Tier`,
    (d) => {
      for (const item of zones(d).choices) {
        item.Tier = item.tier;
        delete item.tier;
      }
    },
  ],
  [
    "an attribute name that is a member of the library's choice object",
    "invalid-attribute-name",
    DATA,
    `${ROW(0)}.title`,
    (d) => {
      for (const item of zones(d).choices) item.title = "x";
    },
  ],
  [
    "an attribute name that is a property of the library's choice class",
    "invalid-attribute-name",
    DATA,
    `${ROW(0)}.randomize`,
    (d) => {
      for (const item of zones(d).choices) item.randomize = "x";
    },
  ],
  [
    "a row without an attribute that the first row has",
    "inconsistent-attributes",
    DATA,
    ROW(1),
    (d) => {
      delete row(d, 1).tier;
    },
  ],
  [
    "a row with an attribute that the first row lacks",
    "inconsistent-attributes",
    DATA,
    ROW(2),
    (d) => {
      row(d, 2).size = "s";
    },
  ],
  [
    "a field labeled Form ID",
    "reserved-field-label",
    FORM,
    `${FIELD(0)}.title`,
    (d) => {
      field(d, 0).title = "Form ID";
    },
  ],
  [
    "emitIssueForm that is a string",
    "invalid-type",
    FORM,
    "emitIssueForm",
    (d) => {
      form(d).emitIssueForm = "yes";
    },
  ],
  [
    "a field name with a character other than ASCII letters, digits, - and _",
    "invalid-name",
    FORM,
    "pages[1].elements[0].name",
    (d) => {
      field(d, 0, 1).name = "more notes";
    },
  ],
  [
    "a field name in another script",
    "invalid-name",
    FORM,
    "pages[1].elements[0].name",
    (d) => {
      field(d, 0, 1).name = "備考";
    },
  ],
  [
    "a fixed value name with a character other than ASCII letters, digits, - and _",
    "invalid-name",
    FORM,
    "fixedValues[0].name",
    (d) => {
      form(d).fixedValues[0].name = "キュー";
    },
  ],
  [
    "a choice written as a string in another script",
    "non-ascii-value",
    FORM,
    `${FIELD(1)}.choices[0]`,
    (d) => {
      field(d, 1).choices[0] = "本番";
    },
  ],
  [
    "a choice value in another script, with text",
    "non-ascii-value",
    FORM,
    `${FIELD(2)}.choices[2].value`,
    (d) => {
      field(d, 2).choices[2] = { value: "なし", text: "None of these" };
    },
  ],
  [
    "a fixed value in another script",
    "non-ascii-value",
    FORM,
    "fixedValues[0].value",
    (d) => {
      form(d).fixedValues[0].value = "インフラ";
    },
  ],
  [
    "a row value in another script",
    "non-ascii-value",
    DATA,
    `${ROW(1)}.value`,
    (d) => {
      row(d, 1).value = "北";
    },
  ],
  [
    "a field named form-id, in a form that emits an issue form",
    "issue-form-field-id",
    FORM,
    "pages[1].elements[0].name",
    (d) => {
      form(d).emitIssueForm = true;
      field(d, 0, 1).name = "form-id";
    },
  ],
  [
    "a blank description, in a form that emits an issue form",
    "issue-form-blank-text",
    FORM,
    "description",
    (d) => {
      form(d).emitIssueForm = true;
      form(d).description = "  ";
    },
  ],
  [
    "a blank choice label, in a form that emits an issue form",
    "issue-form-blank-text",
    FORM,
    `${FIELD(1)}.choices[1].text`,
    (d) => {
      form(d).emitIssueForm = true;
      field(d, 1).choices[1].text.default = " ";
    },
  ],
  [
    "a choice labeled none, in a form that emits an issue form",
    "issue-form-reserved-option",
    FORM,
    `${FIELD(1)}.choices[0]`,
    (d) => {
      form(d).emitIssueForm = true;
      field(d, 1).choices[0] = "none";
    },
  ],
  [
    "a reference data row labeled none, in a form that emits an issue form",
    "issue-form-reserved-option",
    FORM,
    `${FIELD(3)}.referenceData`,
    (d) => {
      form(d).emitIssueForm = true;
      d.data["regions.yaml"].choices[1] = { value: "none" };
    },
  ],
  [
    "a blank reference data row label, in a form that emits an issue form",
    "issue-form-blank-text",
    FORM,
    `${FIELD(3)}.referenceData`,
    (d) => {
      form(d).emitIssueForm = true;
      d.data["regions.yaml"].choices[1] = { value: "south", text: "  " };
    },
  ],
  [
    "a directory at the emitted issue form's path",
    "issue-form-not-emitted",
    FORM,
    "emitIssueForm",
    (d) => {
      form(d).emitIssueForm = true;
      d.issueForms = { "rich-issue-forms-f.yml/": "" };
    },
  ],
  [
    "the form ID none, in a form that emits an issue form",
    "issue-form-reserved-option",
    "site/none.yaml",
    "(root)",
    (d) => {
      form(d).emitIssueForm = true;
      d.forms = { "none.yaml": form(d) };
      top(d).choices[0].form = "none";
      more(d).choices[0].form = "none";
    },
  ],
  [
    "two forms that emit issue forms with the same name",
    "duplicate-issue-form-name",
    "site/g.yaml",
    "title",
    (d) => {
      form(d).emitIssueForm = true;
      d.forms["g.yaml"] = structuredClone(form(d));
    },
  ],
  [
    "a form that emits an issue form, without the emitted file",
    "issue-form-missing",
    FORM,
    "emitIssueForm",
    (d) => {
      form(d).emitIssueForm = true;
    },
  ],
  [
    "an emitted issue form that differs from the definition",
    "issue-form-outdated",
    FORM,
    "emitIssueForm",
    (d) => {
      form(d).emitIssueForm = true;
      d.issueForms = { "rich-issue-forms-f.yml": `${MARKER}\nname: "Old"\n` };
    },
  ],
  [
    "a hand-written file at the emitted issue form's path",
    "issue-form-not-emitted",
    FORM,
    "emitIssueForm",
    (d) => {
      form(d).emitIssueForm = true;
      d.issueForms = { "rich-issue-forms-f.yml": 'name: "Mine"\n' };
    },
  ],
  [
    "an emitted issue form of a form that does not emit one",
    "issue-form-orphaned",
    "../.github/ISSUE_TEMPLATE/rich-issue-forms-f.yml",
    "(root)",
    (d) => {
      d.issueForms = { "rich-issue-forms-f.yml": `${MARKER}\nname: "Old"\n` };
    },
  ],
  [
    "a reference data file that no form refers to",
    "unreferenced-reference-data",
    "data/unused.yaml",
    "(root)",
    (d) => {
      d.data["unused.yaml"] = structuredClone(zones(d));
    },
  ],
  // Custom checks
  [
    "a check's fields naming the field the validator is on",
    "check-own-field",
    FORM,
    `${FIELD(0)}.validators[2].fields[0]`,
    (d) => {
      useCheck(d, "ok", PASSING_CHECK, { fields: ["name"] });
    },
  ],
  [
    "a check's fields naming a field twice",
    "duplicate-check-field",
    FORM,
    `${FIELD(0)}.validators[2].fields[1]`,
    (d) => {
      useCheck(d, "ok", PASSING_CHECK, { fields: ["pick", "pick"] });
    },
  ],
  [
    "a check that names no file",
    "missing-check",
    FORM,
    `${FIELD(0)}.validators[2].check`,
    (d) => {
      useCheck(d, "absent", null);
    },
  ],
  [
    "a file of the checks directory that is not a check",
    "invalid-check-file",
    "checks/notes.txt",
    "(root)",
    (d) => {
      d.text["checks/notes.txt"] = "not a check";
    },
  ],
  [
    "a check with a syntax error",
    "check-load-failure",
    "checks/ok.mjs",
    "(root)",
    (d) => {
      useCheck(d, "ok", "export default function (value) {\n");
    },
  ],
  [
    "a check whose default export is not a function",
    "check-not-a-function",
    "checks/ok.mjs",
    "(root)",
    (d) => {
      useCheck(d, "ok", "export default true;\n");
    },
  ],
  [
    "a check that no form uses",
    "unused-check",
    "checks/spare.mjs",
    "(root)",
    (d) => {
      d.text["checks/spare.mjs"] = PASSING_CHECK;
    },
  ],
];

describe("lintDefinitions", () => {
  it("reports nothing for valid definitions", () => {
    expect(lint(valid())).toEqual([]);
  });

  it("reports nothing for a form that changes a record", async () => {
    const definitions = valid();
    useRecord(definitions);
    expect(await lintWithChecks(definitions)).toEqual([]);
  });

  it("checks current values against choices from reference data", async () => {
    const definitions = valid();
    const records = useRecord(definitions);
    for (const record of records) record.regionNow = "north";
    field(definitions, 3, 1).currentValue = "regionNow";
    expect(await lintWithChecks(definitions)).toEqual([]);
    for (const record of records) record.regionNow = "east";
    expect(await lintWithChecks(definitions)).toEqual([
      expect.objectContaining({
        rule: "invalid-current-value",
        message:
          'the row "a1" of "accounts" (and 2 more rows) has the regionNow "east", which is not a choice of "region"',
      }),
    ]);
  });

  it("does not support currentValue on a checkbox", async () => {
    const definitions = valid();
    useRecord(definitions);
    field(definitions, 2, 1).currentValue = "nameNow";
    expect(
      (await lintWithChecks(definitions)).map(({ rule, path }) => [rule, path]),
    ).toEqual([["unsupported-property", "pages[1].elements[2].currentValue"]]);
  });

  it("warns for a current value on the page of the record field, or before it", () => {
    const same = valid();
    useRecord(same);
    form(same).pages[0].elements.push({
      type: "text",
      name: "owner",
      title: "Owner",
      currentValue: "nameNow",
    });
    expect(lint(same)).toEqual([
      expect.objectContaining({
        rule: "dependent-field-not-hidden",
        path: "pages[0].elements[1]",
        message: expect.stringContaining(
          '"owner" depends on "account" (currentValue)',
        ),
      }),
    ]);
    field(same, 1).visibleIf = "{account} notempty";
    expect(lint(same)).toEqual([]);
    const later = valid();
    useRecord(later);
    form(later).pages.reverse();
    expect(lint(later).map(({ rule }) => rule)).toContain(
      "dependency-on-later-page",
    );
  });

  it("reports nothing for the sample", async () => {
    expect(
      (await lintDefinitions(sampleDir, { issueForms: true })).findings,
    ).toEqual([]);
  });

  it.each(cases)("reports %s", async (_name, rule, file, path, change) => {
    const definitions = valid();
    change(definitions);
    const findings = (await lintWithChecks(definitions)).filter(
      (f) => f.rule === rule,
    );
    // Exactly one finding of the rule, where the change was made.
    expect(findings).toEqual([
      expect.objectContaining({ file, path, severity: rules[rule] }),
    ]);
  });

  it.each([
    ["absent", undefined, "missing-key"],
    ["blank", " ", "issue-form-blank-text"],
  ])(
    "reports only the error for an %s title of a form that emits an issue form",
    async (_, title, rule) => {
      const d = valid();
      form(d).emitIssueForm = true;
      if (title === undefined) delete form(d).title;
      else form(d).title = title;
      const found = (await lintWithChecks(d)).map((f) => f.rule);
      expect(found).toContain(rule);
      expect(found).not.toContain("missing-form-title");
    },
  );

  // The same finding for the other multiple-choice type, whose choices, and
  // reference data, follow the same rules.
  it.each(cases)(
    "reports %s, with every checkbox a tagbox",
    async (_name, rule, file, path, change) => {
      const definitions = valid();
      change(definitions);
      for (const definition of Object.values(definitions.forms)) {
        for (const page of definition?.pages ?? []) {
          for (const element of page?.elements ?? []) {
            if (element?.type === "checkbox") element.type = "tagbox";
          }
        }
      }
      expect(
        (await lintWithChecks(definitions))
          .filter((f) => f.rule === rule)
          .map((f) => [f.file, f.path]),
      ).toEqual([[file, path]]);
    },
  );

  it("accepts a label in another script with an ASCII value", async () => {
    const d = valid();
    field(d, 1).choices[0] = { value: "production", text: { default: "本番" } };
    row(d, 1).text = { default: "北" };
    expect(
      (await lintWithChecks(d)).filter((f) =>
        ["invalid-name", "non-ascii-value"].includes(f.rule),
      ),
    ).toEqual([]);
  });

  it("has a case for every finding", () => {
    const covered = new Set(cases.map(([, rule]) => rule));
    expect(
      Object.keys(rules).filter((rule) => !covered.has(rule as RuleId)),
    ).toEqual([]);
  });

  it("reports every finding of a run, in every file", () => {
    const definitions = valid();
    top(definitions).colour = "red";
    top(definitions).choices[0].form = "other";
    field(definitions, 0).placeholder = "x";
    field(definitions, 1).type = "boolean";
    definitions.forms["g.yaml"] = structuredClone(form(definitions));
    const rulesFound = lint(definitions).map((f) => `${f.file} ${f.rule}`);
    expect(rulesFound).toEqual(
      expect.arrayContaining([
        "site/_page.yaml unknown-key",
        "site/_page.yaml missing-form",
        "site/f.yaml unsupported-property",
        "site/f.yaml unsupported-field-type",
        "site/g.yaml unsupported-property",
        "site/g.yaml untargeted-form",
      ]),
    );
  });

  it("places a finding at its line and column", () => {
    const definitions = valid();
    definitions.text[SITE] = [
      "defaultLocale: en",
      "title: Requests",
      "description: Choose.",
      "colour: red",
      "choices:",
      "  - label: A form",
      "    form: other",
      "",
    ].join("\n");
    definitions.forms = {};
    definitions.text["site/f.yaml"] = [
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
    expect(at("unknown-key")).toEqual([4, 1]);
    expect(at("missing-form")).toEqual([7, 11]);
    expect(at("unsupported-field-type")).toEqual([6, 15]);
    // A missing key: the mapping that lacks it.
    delete definitions.text["site/f.yaml"];
    definitions.text["site/f.yaml"] =
      "defaultLocale: en\npages:\n  - name: p\n    elements: []\n";
    expect(at("missing-key")).toEqual([1, 1]);
    expect(at("empty-sequence")).toEqual([4, 15]);
  });

  it("places a YAML syntax error at its line and column", () => {
    const definitions = valid();
    definitions.text["site/f.yaml"] = "pages: [\n";
    const found = lint(definitions).find((f) => f.rule === "yaml-syntax");
    expect([found?.line, found?.column]).toEqual([2, 1]);
    expect(found?.message).not.toMatch(/at line/);
  });

  it("reports aliases that expand too far as a syntax error", () => {
    const definitions = valid();
    const row = (alias: string) => `[${Array(10).fill(alias).join(", ")}]`;
    definitions.text["site/f.yaml"] = [
      "a: &a [x, x, x, x, x, x, x, x, x, x]",
      `b: &b ${row("*a")}`,
      `c: &c ${row("*b")}`,
      `d: ${row("*c")}`,
      "",
    ].join("\n");
    expect(lint(definitions).map((f) => `${f.file} ${f.rule}`)).toEqual([
      "site/f.yaml yaml-syntax",
    ]);
  });

  it("does not report a choice as targeting no form when the form is not valid YAML", () => {
    const definitions = valid();
    definitions.text["site/f.yaml"] = "pages: [\n";
    expect(lint(definitions).map((f) => f.rule)).toEqual(["yaml-syntax"]);
  });

  it("skips files whose names start with a dot, and an empty forms directory", () => {
    const definitions = valid();
    definitions.text["site/.DS_Store"] = "x";
    definitions.text["site/more/.f.yaml.swp"] = "x";
    const inputDir = write(definitions);
    mkdirSync(join(inputDir, "forms"));
    expect(lintLoaded(inputDir, noChecks(inputDir)).findings).toEqual([]);
  });

  it("does not follow a link to a directory", () => {
    const inputDir = write(valid());
    symlinkSync("..", join(inputDir, "site/more/up"));
    expect(
      relativeTo(
        inputDir,
        lintLoaded(inputDir, noChecks(inputDir)).findings,
      ).map((f) => `${f.file} ${f.rule}`),
    ).toEqual(["site/more/up invalid-site-file"]);
  });

  it("reports an earlier release's layout alone, and what to do", () => {
    const definitions = valid();
    definitions.pages = {};
    definitions.forms = {};
    definitions.text["site.yaml"] = "defaultLocale: en\n";
    definitions.text["forms/f.yaml"] = "formId: f\n";
    const findings = lint(definitions);
    expect(findings.map((f) => `${f.file} ${f.rule}`)).toEqual([
      "site.yaml outdated-layout",
      "forms outdated-layout",
    ]);
    expect(findings[0]?.message).toContain("Moving from an earlier layout");
  });

  it("does not report what is below a page file that is not valid YAML as unlisted", () => {
    const definitions = valid();
    definitions.text[SITE] = "title: [\n";
    expect(lint(definitions).map((f) => f.rule)).toEqual(["yaml-syntax"]);
  });

  it("returns the navigation pages as a tree, with the forms of each folder", () => {
    const definitions = valid();
    definitions.forms["more/g.yaml"] = structuredClone(form(definitions));
    more(definitions).choices.push({ label: "G", form: "g" });
    const inputDir = write(definitions);
    const { site, forms } = lintLoaded(inputDir, noChecks(inputDir));
    expect(site).toEqual({
      defaultLocale: "en",
      top: {
        title: { default: "Requests", ja: "依頼" },
        description: "Choose.",
        choices: [
          { label: "A form", form: "f" },
          {
            label: "More",
            description: "More choices",
            page: { id: "more", ...more(definitions), forms: ["g"] },
          },
        ],
        forms: ["f"],
      },
    });
    expect([...forms].map(([id, { formId }]) => [id, formId])).toEqual([
      ["f", "f"],
      ["g", "g"],
    ]);
  });

  it("places a finding at a key, for keys and null keys", () => {
    const definitions = valid();
    definitions.text[SITE] = [
      "defaultLocale: en",
      "title: {default: T, en_US: x}",
      "description: D",
      "id: top",
      "choices:",
      "  - label: A form",
      "    form: f",
      "  - label: More",
      "    page: more",
      "~: 1",
      "",
    ].join("\n");
    const at = (rule: RuleId) =>
      lint(definitions)
        .filter((f) => f.rule === rule)
        .map((f) => [f.line, f.column, f.path]);
    expect(at("invalid-locale")).toEqual([[2, 21, "title.en_US"]]);
    expect(at("unknown-key")).toEqual([
      [4, 1, "id"],
      [10, 1, '""'],
    ]);
  });

  it("does not report forms as untargeted when the site definition is unreadable", () => {
    const definitions = valid();
    definitions.text[SITE] = "title: [\n";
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

describe("reference data", () => {
  const resolved = (definitions: Definitions) => {
    lint(definitions);
    const inputDir = join(work, "input");
    return lintLoaded(inputDir, noChecks(inputDir));
  };
  const elements = (definition: Definition) => definition.pages[0].elements;

  it("returns forms with the rows as the choices of each field that refers to them", () => {
    const definitions = valid();
    const { forms } = resolved(definitions);
    const [, , , region, zone] = elements(forms.get("f"));
    expect(region).toEqual({
      type: "dropdown",
      name: "region",
      title: "Region",
      choices: definitions.data["regions.yaml"].choices,
    });
    expect(zone.referenceData).toBeUndefined();
    expect(zone.choices).toEqual(zones(definitions).choices);
    expect(zone.choicesVisibleIf).toBe("{region} = {$item.region}");
  });

  it("leaves out a form that refers to a file with an error", () => {
    const definitions = valid();
    row(definitions, 0).value = 1;
    const { forms, findings } = resolved(definitions);
    expect(findings.map((f) => f.rule)).toEqual(["invalid-type"]);
    expect(forms.size).toBe(0);
  });

  it("places a finding in a reference data file at its line and column", () => {
    const definitions = valid();
    definitions.text["data/zones.yaml"] = [
      "defaultLocale: en",
      "choices:",
      "  - value: n1",
      "    region: north",
      "    tier: a",
      "  - value: n2",
      "    region: north",
      "    Tier: b",
      "",
    ].join("\n");
    const at = lint(definitions)
      .filter((f) => f.file === DATA)
      .map((f) => [f.rule, f.line, f.column]);
    expect(at).toEqual([
      ["invalid-attribute-name", 8, 5],
      ["inconsistent-attributes", 6, 5],
    ]);
  });

  it("reports an attribute name once per file", () => {
    const definitions = valid();
    for (const item of zones(definitions).choices) item.data = "x";
    expect(
      lint(definitions).filter((f) => f.rule === "invalid-attribute-name"),
    ).toHaveLength(1);
  });

  it("does not count an attribute registered earlier in the process as the library's", () => {
    const definitions = valid();
    const { forms } = resolved(definitions);
    createForm(forms.get("f") as Definition);
    expect(lint(definitions)).toEqual([]);
  });

  it("does not report a reference data file as unreferenced while a form is not valid YAML", () => {
    const definitions = valid();
    definitions.text["site/f.yaml"] = "pages: [\n";
    expect(lint(definitions).map((f) => f.rule)).toEqual(["yaml-syntax"]);
  });

  it("does not report a reference data file as unreferenced while a form has an error", () => {
    const definitions = valid();
    field(definitions, 4).type = "dropdwn";
    expect(lint(definitions).map((f) => f.rule)).toEqual([
      "unsupported-field-type",
    ]);
  });

  it("does not check attribute references against a file with a syntax error", () => {
    const definitions = valid();
    definitions.text["data/zones.yaml"] = "choices: [\n";
    expect(lint(definitions).map((f) => `${f.file} ${f.rule}`)).toEqual([
      "data/zones.yaml yaml-syntax",
    ]);
  });

  it("skips a directory whose name ends in .yaml, and files of other types", async () => {
    const definitions = valid();
    const findings = lint(definitions);
    mkdirSync(join(work, "input/data/x.yaml"));
    writeFileSync(join(work, "input/data/notes.txt"), "not data");
    expect((await lintDefinitions(join(work, "input"))).findings).toEqual(
      findings.map((f) => ({ ...f, file: join(work, "input", f.file) })),
    );
  });

  // Reference data is repository data; whatever a file holds is a finding,
  // never an exception.
  it.each([
    ["an empty file", ""],
    ["null", "~\n"],
    ["a scalar", "rows\n"],
    ["a null key", "~: 1\n"],
    ["null rows", "defaultLocale: en\nchoices: [~, ~]\n"],
    ["nested rows", "defaultLocale: en\nchoices: [[a], {value: [b]}]\n"],
    [
      "a text sequence",
      "defaultLocale: en\nchoices: [{value: a, text: [x]}]\n",
    ],
    [
      "a null attribute",
      "defaultLocale: en\nchoices: [{value: a, region: ~}]\n",
    ],
    [
      "a mapping attribute",
      "defaultLocale: en\nchoices: [{value: a, region: {x: 1}}]\n",
    ],
    [
      "an attribute named __proto__",
      "defaultLocale: en\nchoices: [{value: a, __proto__: x}]\n",
    ],
    [
      "an attribute named constructor",
      "defaultLocale: en\nchoices: [{value: a, constructor: x}]\n",
    ],
    ["a non-string locale", "defaultLocale: 1\nchoices: [{value: a}]\n"],
    ["a merge key", "defaultLocale: en\nchoices: [{<<: {value: a}}]\n"],
  ])("reports %s as findings", (_name, text) => {
    const definitions = valid();
    definitions.text["data/zones.yaml"] = text;
    let findings: Finding[] = [];
    expect(() => {
      findings = lint(definitions);
    }).not.toThrow();
    expect(
      findings.some((f) => f.file === DATA && f.severity === "error"),
    ).toBe(true);
  });
});

describe("supported properties", () => {
  // The project's own properties (decisions 20, 25, 26): the library has
  // none of them, and `defaultLocale` and the others are registered by ./form.
  // Properties of the format that the library never receives: the linter
  // resolves or merges them first (src/reference-data.ts,
  // src/json-schema.ts).
  const ADDED: Record<string, string[]> = {
    survey: ["schema"],
    text: ["patternText"],
    comment: ["patternText"],
    dropdown: ["referenceData"],
    radiogroup: ["allowCustomChoices"],
    checkbox: ["referenceData", "allowCustomChoices"],
  };

  it.each(
    Object.entries(SUPPORTED_PROPERTIES).filter(
      ([place]) => place !== "fixedValue" && place !== "issueMetadata",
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

// docs/form-definition.md, Dependent fields.
describe("dependent fields", () => {
  const a = {
    type: "dropdown",
    name: "a",
    title: "A",
    isRequired: true,
    choices: ["x", "y"],
  };
  const c = { type: "text", name: "c", title: "C", isRequired: true };

  // The dependent-field findings for a form whose pages hold these fields.
  function dependencyFindings(...pages: Definition[][]): Finding[] {
    const d = valid();
    form(d).issueTitle = "Request";
    form(d).pages = pages.map((elements, index) => ({
      name: `p${index}`,
      elements,
    }));
    return lint(d).filter(
      (f) =>
        f.rule === "dependent-field-not-hidden" ||
        f.rule === "dependency-on-later-page",
    );
  }

  const b = (properties: Definition): Definition => ({
    type: "dropdown",
    name: "b",
    title: "B",
    choices: ["x", "y"],
    ...properties,
  });

  it.each<[string, Definition, string]>([
    [
      "choicesVisibleIf",
      { choicesVisibleIf: "{item} != {a}" },
      "choicesVisibleIf",
    ],
    [
      "a choice's visibleIf",
      { choices: [{ value: "x", visibleIf: "{a} = 'y'" }] },
      "a choice's visibleIf",
    ],
    [
      "a choice's enableIf",
      { choices: [{ value: "x", enableIf: "{a} = 'y'" }] },
      "a choice's enableIf",
    ],
    [
      "defaultValueExpression",
      { defaultValueExpression: "{a}" },
      "defaultValueExpression",
    ],
    ["requiredIf", { requiredIf: "{a} = 'x'" }, "requiredIf"],
    [
      "an expression validator",
      {
        validators: [
          { type: "expression", expression: "{b} empty or {b} != {a}" },
        ],
      },
      "an expression validator",
    ],
    [
      "a check validator's fields",
      {
        validators: [
          { type: "check", check: "rule", text: "t", fields: ["a"] },
        ],
      },
      "a check validator's fields",
    ],
  ])("warns for a dependency through %s", (_name, properties, via) => {
    expect(dependencyFindings([a, b(properties)])).toEqual([
      expect.objectContaining({
        rule: "dependent-field-not-hidden",
        severity: "warning",
        path: "pages[0].elements[1]",
        message: `"b" depends on "a" (${via}), on the same page, and has no visibleIf to hide it until that field is answered; for example, visibleIf: "{a} notempty"`,
      }),
    ]);
  });

  it.each([
    "{a} empty",
    "{a} != 'x'",
    "{a} = ''",
    "{a} notcontains 'x'",
    "{a} anyof []",
    "{a} > 0",
    "!({a} empty)",
    "iif({a} notempty, true, false)",
    "{a} = {c}",
    "{a} notempty or {c} notempty",
    "{c} notempty",
  ])(
    "warns when visibleIf is %s, which does not hide the field while a is empty",
    (visibleIf) => {
      expect(
        dependencyFindings([
          a,
          c,
          b({ visibleIf, defaultValueExpression: "{a}" }),
        ]),
      ).toEqual([
        expect.objectContaining({
          rule: "dependent-field-not-hidden",
          path: "pages[0].elements[2].visibleIf",
          message: `"b" depends on "a" (defaultValueExpression), on the same page, and its visibleIf does not hide it until that field is answered; for example, visibleIf: "{a} notempty and (${visibleIf})"`,
        }),
      ]);
    },
  );

  it.each([
    "{a} notempty",
    "{a} = 'x'",
    "'x' = {a}",
    "{a} = 1",
    "{a} = 0",
    "{a} contains 'x'",
    "{a} anyof ['x', 'y']",
    "{a} allof ['x']",
    "{c} notempty and {a} = 'y'",
    "({a} = 'x' or {a} = 'y') and {c} empty",
    "{a} notempty and ({c} notempty or {c} empty)",
  ])("does not warn when visibleIf is %s", (visibleIf) => {
    expect(
      dependencyFindings([
        a,
        c,
        b({ visibleIf, defaultValueExpression: "{a}" }),
      ]),
    ).toEqual([]);
  });

  it("names every field it depends on that the condition does not wait for, with the ways it depends on it", () => {
    const d = { type: "text", name: "d", title: "D", isRequired: true };
    expect(
      dependencyFindings([
        a,
        c,
        d,
        b({
          visibleIf: "{d} notempty",
          defaultValueExpression: "{a} + {c} + {d}",
          requiredIf: "{a} = 'x'",
        }),
      ]),
    ).toEqual([
      expect.objectContaining({
        rule: "dependent-field-not-hidden",
        message: `"b" depends on "a" (defaultValueExpression, requiredIf) and "c" (defaultValueExpression), on the same page, and its visibleIf does not hide it until those fields are answered; for example, visibleIf: "{a} notempty and {c} notempty and ({d} notempty)"`,
      }),
    ]);
  });

  it("warns for a dependency on a later page, whatever the condition", () => {
    expect(
      dependencyFindings(
        [b({ visibleIf: "{a} notempty", defaultValueExpression: "{a}" })],
        [a],
      ),
    ).toEqual([
      expect.objectContaining({
        rule: "dependency-on-later-page",
        severity: "warning",
        path: "pages[0].elements[0]",
        message: `"b" depends on "a" (defaultValueExpression), on a later page, which the requester answers after this one; move "b" to that page or a later one`,
      }),
    ]);
  });

  it("does not warn for a dependency on an earlier page", () => {
    expect(
      dependencyFindings([a], [b({ defaultValueExpression: "{a}" })]),
    ).toEqual([]);
  });

  it("does not count a field that is not required by isRequired: true", () => {
    const optional = { ...a, isRequired: false };
    const conditional = {
      type: "text",
      name: "c",
      title: "C",
      requiredIf: "{a} = 'x'",
    };
    expect(
      dependencyFindings([
        optional,
        conditional,
        b({ defaultValueExpression: "{a} + {c}" }),
      ]),
    ).toEqual([]);
    expect(
      dependencyFindings([b({ defaultValueExpression: "{a}" })], [optional]),
    ).toEqual([]);
  });

  it("does not count the field's own visibleIf and enableIf, or references to itself", () => {
    expect(
      dependencyFindings([
        a,
        b({
          enableIf: "{a} = 'x'",
          validators: [
            { type: "expression", expression: "{b} empty or {b} = 'x'" },
          ],
        }),
        { type: "text", name: "e", title: "E", visibleIf: "{a} = 'y'" },
      ]),
    ).toEqual([]);
  });

  it("checks only direct dependencies: each link of a chain waits for the field it reads", () => {
    const bLink = b({
      isRequired: true,
      visibleIf: "{a} notempty",
      defaultValueExpression: "{a}",
    });
    const cLink = {
      type: "text",
      name: "c",
      title: "C",
      visibleIf: "{b} notempty",
      defaultValueExpression: "{b}",
    };
    expect(dependencyFindings([a, bLink, cLink])).toEqual([]);
  });

  it("counts nothing for an expression that cannot be parsed", () => {
    const d = valid();
    form(d).issueTitle = "Request";
    form(d).pages = [
      { name: "p", elements: [a, b({ defaultValueExpression: "{a} +" })] },
    ];
    expect(lint(d).map((f) => f.rule)).not.toContain(
      "dependent-field-not-hidden",
    );
    expect(lint(d).map((f) => f.rule)).toContain("expression-syntax");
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

// Every finding docs/custom-checks.md names under "What the linter reports".
// Vitest imports modules through its own loader, so refusing imports from a
// check, and errors left behind, are tested by running the built linter:
// src/custom-check-process.test.ts.
describe("custom checks", () => {
  const rulesOf = async (definitions: Definitions) =>
    (await lintWithChecks(definitions)).map(
      (f) => `${f.file} ${f.path} ${f.rule}`,
    );
  const V = `${FIELD(0)}.validators[2]`;

  it("accepts a check validator with an existing check, and no longer reports it as unsupported", async () => {
    const d = valid();
    useCheck(d, "ok", PASSING_CHECK, { fields: ["pick", "many"] });
    expect(await lintWithChecks(d)).toEqual([]);
  });

  it("reports a check validator without check or text", async () => {
    const d = valid();
    const validator = useCheck(d);
    delete validator.check;
    delete validator.text;
    // The form has an error, so the check it may use is not reported unused.
    expect(await rulesOf(d)).toEqual([
      `${FORM} ${V} missing-key`,
      `${FORM} ${V} missing-key`,
    ]);
  });

  it("reports a check that is not a check name, and one that names no file", async () => {
    const d = valid();
    useCheck(d, "Not_A_Name", null);
    useCheck(d, "absent", null);
    expect(await rulesOf(d)).toEqual([
      `${FORM} ${V}.check invalid-identifier`,
      `${FORM} ${FIELD(0)}.validators[3].check missing-check`,
    ]);
  });

  it("reports fields that is not a sequence of strings", async () => {
    const d = valid();
    useCheck(d, "ok", PASSING_CHECK, { fields: "pick" });
    useCheck(d, "ok", null, { fields: ["pick", 3] });
    expect(await rulesOf(d)).toEqual([
      `${FORM} ${V}.fields invalid-type`,
      `${FORM} ${FIELD(0)}.validators[3].fields[1] invalid-type`,
    ]);
  });

  it("reports fields naming no field, the field itself, or a field twice", async () => {
    const d = valid();
    useCheck(d, "ok", PASSING_CHECK, {
      fields: ["pikc", "name", "pick", "pick"],
    });
    expect(await rulesOf(d)).toEqual([
      `${FORM} ${V}.fields[0] unknown-reference`,
      `${FORM} ${V}.fields[1] check-own-field`,
      `${FORM} ${V}.fields[3] duplicate-check-field`,
    ]);
  });

  it.each(["Bad.mjs", "bad_name.mjs", "check.js", "README.md"])(
    "reports the file %s, whose name is not a check name followed by .mjs",
    async (name) => {
      const d = valid();
      d.text[`checks/${name}`] = PASSING_CHECK;
      expect(await rulesOf(d)).toEqual([
        `checks/${name} (root) invalid-check-file`,
      ]);
    },
  );

  it("does not read a directory in the checks directory", async () => {
    const d = valid();
    d.text["checks/nested.mjs/inner.mjs"] = PASSING_CHECK;
    expect(await rulesOf(d)).toEqual([]);
  });

  it.each([
    ["a syntax error", "export default function (value) {\n"],
    ["an error thrown at the top level", 'throw new Error("top");\n'],
  ])("reports a check that cannot be loaded: %s", async (_name, source) => {
    const d = valid();
    useCheck(d, "ok", source);
    const findings = (await lintWithChecks(d)).filter(
      (f) => f.file === "checks/ok.mjs",
    );
    expect(findings).toEqual([
      expect.objectContaining({ rule: "check-load-failure", path: "(root)" }),
    ]);
  });

  it.each([
    ["true", "export default true;\n"],
    ["no default export", "export const check = () => true;\n"],
  ])(
    "reports a check whose default export is not a function: %s",
    async (_name, source) => {
      const d = valid();
      useCheck(d, "ok", source);
      expect(await rulesOf(d)).toEqual([
        "checks/ok.mjs (root) check-not-a-function",
      ]);
    },
  );

  it("warns about a check no form uses, unless a form definition has an error", async () => {
    const d = valid();
    d.text["checks/spare.mjs"] = PASSING_CHECK;
    expect(await rulesOf(d)).toEqual(["checks/spare.mjs (root) unused-check"]);
    field(d, 0).placeholder = "x";
    expect(await rulesOf(d)).toEqual([
      `${FORM} ${FIELD(0)}.placeholder unsupported-property`,
    ]);
  });

  it("leaves out a form that uses a check that cannot be used", async () => {
    const d = valid();
    useCheck(d, "ok", "export default 1;\n");
    const inputDir = write(d);
    const { forms, checks } = await lintDefinitions(inputDir);
    expect(forms.size).toBe(0);
    expect(checks.size).toBe(0);
  });

  it("reads a changed check again when linted again", async () => {
    const d = valid();
    useCheck(d, "ok", "export default 1;\n");
    expect(await rulesOf(d)).toEqual([
      "checks/ok.mjs (root) check-not-a-function",
    ]);
    d.text["checks/ok.mjs"] = PASSING_CHECK;
    expect(await rulesOf(d)).toEqual([]);
  });
});

// The choices of `pick` are a and b, those of `many` x, y, and none.
describe("unknown-choice-value", () => {
  const findings = (
    expression: string,
    change: (d: Definitions) => void = () => {},
  ) => {
    const definitions = valid();
    field(definitions, 0).validators[1].expression = expression;
    change(definitions);
    return lint(definitions).filter((f) => f.rule === "unknown-choice-value");
  };

  it.each([
    "{pick} = 'c'",
    "'c' = {pick}",
    "{pick} <> 'c'",
    "{pick} anyof ['a', 'c']",
    "{pick} contains 'c'",
    "['a', 'c'] contains {pick}",
    "{many} contains 'z'",
    "{many} notcontains 'z'",
    "{many} allof ['x', 'z']",
    "{many} noneof ['z']",
    // A part of a value is not one of several values.
    "{many} contains 'no'",
    "{name} notempty and ({pick} = 'a' or !({pick} = 'c'))",
    "iif({pick} = 'c', 'a', 'b') = 'a'",
    "{pick} = 1",
  ])("reports %s", (expression) => {
    expect(findings(expression)).toHaveLength(1);
  });

  it.each([
    "{pick} = 'b'",
    // The library compares without regard to case.
    "{pick} = 'B'",
    "{pick} = ''",
    "{pick} notempty",
    "{pick} = {name}",
    "{pick} anyof ['a', 'b']",
    "{many} contains 'none'",
    "{many} = ['x', 'y']",
    "{name} = 'c'",
  ])("does not report %s", (expression) => {
    expect(findings(expression)).toEqual([]);
  });

  it("names the values", () => {
    expect(findings("{pick} = 'c'")[0]?.message).toBe(
      '{pick} is compared with "c", which is not the value of a choice of "pick"; the values are a, b',
    );
  });

  it("does not report a field that takes own entries", () => {
    expect(
      findings("{pick} = 'c'", (d) => {
        field(d, 1).allowCustomChoices = true;
      }),
    ).toEqual([]);
  });

  it("reads the values of reference data", () => {
    expect(findings("{region} = 'south'")).toEqual([]);
    expect(findings("{region} = 'west'")).toHaveLength(1);
  });
});

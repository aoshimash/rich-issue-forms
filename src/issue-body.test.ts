// Writes and reads the issue body of SPEC 6.3. The full bodies written for the
// sample form are committed under fixtures/sample-form-bodies/ and compared
// byte for byte; fixtures/sample-form-bodies/README.md lists the cases.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./form";
import {
  compareParts,
  type DataBlock,
  type FieldValue,
  FORM_ID_HEADING,
  readBody,
  readFormIdSection,
  readSections,
  UnwritableValueError,
  writeIssue,
} from "./issue-body";
import { FORM_ID_LABEL } from "./issue-form";
import { sampleDefinition } from "./sample-definition";

const sample = await sampleDefinition();

const { fixedValues: _, ...sampleWithoutFixedValues } = sample;

function fixture(name: string): string {
  return readFileSync(
    new URL(`../fixtures/sample-form-bodies/${name}.md`, import.meta.url),
    "utf8",
  );
}

function capture(name: string): string {
  return readFileSync(
    new URL(
      `../fixtures/github-issue-forms/bodies/${name}.md`,
      import.meta.url,
    ),
    "utf8",
  );
}

// A value that looks like a data block, inside a `comment` value.
const lookAlike = [
  "<details>",
  "<summary>Form data</summary>",
  "",
  "```json",
  '{"form":"new-environment","fields":{"project":"look-alike"}}',
  "```",
  "",
  "</details>",
].join("\n");

interface Case {
  name: string;
  definition: FormDefinition;
  values: Record<string, unknown>;
  title: string;
  // The `fields` member the body is read back as.
  fields: Record<string, FieldValue>;
}

const fixed = { queue: "infrastructure" };

const cases: Case[] = [
  {
    // Every field included and filled. `services` is given out of the order
    // of its choice list.
    name: "every-field-filled",
    definition: sample,
    values: {
      project: "web",
      stage: "production",
      environmentName: "web-production",
      region: "east",
      zone: "zone-4",
      services: ["public-endpoint", "database", "queue", "cache"],
      databaseSize: "medium",
      instances: "3",
      networkRange: "10.20.0.0/22",
      approver: "approver-1",
      justification: "Customer traffic.\nIt needs a service level agreement.",
    },
    title: "New environment: web-production",
    fields: {
      project: "web",
      stage: "production",
      environmentName: "web-production",
      region: "east",
      zone: "zone-4",
      services: ["database", "cache", "queue", "public-endpoint"],
      databaseSize: "medium",
      instances: "3",
      networkRange: "10.20.0.0/22",
      approver: "approver-1",
      justification: "Customer traffic.\nIt needs a service level agreement.",
    },
  },
  {
    // Every included field empty: text, single choice, and multiple choice.
    // White space only is empty after normalization. The sample form has no
    // optional field, so this body fails `isRequired` in the issue check; the
    // writer does not evaluate rules. `environmentName` is hidden until the
    // project and the stage are answered, so it is not an included field.
    name: "empty-values",
    definition: sample,
    values: {
      project: " \r\n ",
      services: [],
    },
    title: "New environment:",
    fields: {
      project: null,
      stage: null,
      region: null,
      services: null,
      instances: null,
      networkRange: null,
    },
  },
  {
    // `databaseSize` is hidden (no database), and so is the `approval` page
    // (not production). Their values are given and left out.
    name: "hidden-field-and-page",
    definition: sample,
    values: {
      project: "web",
      stage: "development",
      environmentName: "web-development",
      region: "north",
      zone: "zone-2",
      services: ["cache"],
      databaseSize: "large",
      instances: "1",
      networkRange: "10.20.0.0/22",
      approver: "approver-1",
      justification: "Not asked.",
    },
    title: "New environment: web-development",
    fields: {
      project: "web",
      stage: "development",
      environmentName: "web-development",
      region: "north",
      zone: "zone-2",
      services: ["cache"],
      instances: "1",
      networkRange: "10.20.0.0/22",
    },
  },
  {
    // The same values without fixed values in the definition: no `fixed`.
    name: "no-fixed-values",
    definition: sampleWithoutFixedValues,
    values: {
      project: "web",
      stage: "staging",
      environmentName: "web-staging",
      region: "west",
      zone: "zone-6",
      services: ["queue", "cache"],
      instances: "2",
      networkRange: "10.20.0.0/22",
    },
    title: "New environment: web-staging",
    fields: {
      project: "web",
      stage: "staging",
      environmentName: "web-staging",
      region: "west",
      zone: "zone-6",
      services: ["cache", "queue"],
      instances: "2",
      networkRange: "10.20.0.0/22",
    },
  },
  {
    // Non-ASCII text stays as itself in both parts; `"`, `\`, and a tab are
    // escaped in the JSON text. Trailing white space is removed.
    name: "non-ascii",
    definition: sample,
    values: {
      project: "web",
      stage: "production",
      environmentName: "web-production",
      region: "south",
      zone: "zone-3",
      services: ["database"],
      databaseSize: "small",
      instances: "2",
      networkRange: "10.20.0.0/22",
      approver: "approver-1",
      justification:
        '本番のトラフィックに対応するため。\r\n絵文字 🚀、"引用符"、\\、タブ\tを含む。  \n',
    },
    title: "New environment: web-production",
    fields: {
      project: "web",
      stage: "production",
      environmentName: "web-production",
      region: "south",
      zone: "zone-3",
      services: ["database"],
      databaseSize: "small",
      instances: "2",
      networkRange: "10.20.0.0/22",
      approver: "approver-1",
      justification:
        '本番のトラフィックに対応するため。\n絵文字 🚀、"引用符"、\\、タブ\tを含む。',
    },
  },
  {
    // Markdown, a line `### <label>` of another field (one before, one after
    // in the form), and a look-alike data block, written as they are.
    name: "markdown-and-look-alike",
    definition: sample,
    values: {
      project: "web",
      stage: "production",
      environmentName: "web-production",
      region: "north",
      zone: "zone-1",
      services: ["queue"],
      instances: "4",
      networkRange: "10.20.0.0/22",
      approver: "approver-1",
      justification: [
        "# Heading",
        "- list item with **strong** and <b>tag</b> &amp;",
        "### Project name",
        "### Approver",
        "```",
        "fenced line",
        "```",
        lookAlike,
      ].join("\n"),
    },
    title: "New environment: web-production",
    fields: {
      project: "web",
      stage: "production",
      environmentName: "web-production",
      region: "north",
      zone: "zone-1",
      services: ["queue"],
      instances: "4",
      networkRange: "10.20.0.0/22",
      approver: "approver-1",
      justification: [
        "# Heading",
        "- list item with **strong** and <b>tag</b> &amp;",
        "### Project name",
        "### Approver",
        "```",
        "fenced line",
        "```",
        lookAlike,
      ].join("\n"),
    },
  },
];

describe("writing the sample form's bodies", () => {
  for (const item of cases) {
    it(`writes ${item.name} byte for byte`, () => {
      const written = writeIssue(item.definition, item.values);
      expect(written.body).toBe(fixture(item.name));
      expect(written.title).toBe(item.title);
    });
  }

  it("never writes a CR or a final line break", () => {
    for (const item of cases) {
      const body = fixture(item.name);
      expect(body).not.toContain("\r");
      expect(body.endsWith("\n")).toBe(false);
    }
  });
});

describe("reading the sample form's bodies", () => {
  for (const item of cases) {
    it(`reads ${item.name} back as the values it was written from`, () => {
      const read = readBody(fixture(item.name));
      if (read.kind !== "data-block") throw new Error(read.kind);
      const expected: DataBlock = {
        form: "new-environment",
        fields: item.fields,
      };
      if (item.definition.fixedValues !== undefined) expected.fixed = fixed;
      expect(read.data).toEqual(expected);
      expect(Object.keys(read.data.fields)).toEqual(Object.keys(item.fields));
      expect(read.trailingText).toBeNull();
      expect(compareParts(item.definition, read)).toEqual([]);
    });

    it(`reads the sections of ${item.name} without its data block`, () => {
      const read = readBody(fixture(item.name));
      if (read.kind !== "data-block") throw new Error(read.kind);
      const { values } = readSections(item.definition, read.humanReadablePart);
      const nonEmpty = Object.fromEntries(
        Object.entries(item.fields).filter(([, value]) => value !== null),
      );
      expect({ ...values }).toEqual(nonEmpty);
    });
  }

  it("reads a CR LF body as LF", () => {
    const body = fixture("every-field-filled").replaceAll("\n", "\r\n");
    const read = readBody(body);
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(compareParts(sample, read)).toEqual([]);
  });
});

describe("a look-alike data block", () => {
  it("in a value does not change which block is read", () => {
    const body = fixture("markdown-and-look-alike");
    // In the value's section, in the value in the JSON text, and the real one.
    expect(body.split("<summary>Form data</summary>").length).toBe(4);
    const read = readBody(body);
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(read.data.fields.project).toBe("web");
    expect(read.humanReadablePart).toContain(lookAlike);
  });

  it("after the data block is the one read, and the real one is then part of the human-readable part", () => {
    const body = `${fixture("hidden-field-and-page")}\n\n${lookAlike}`;
    const read = readBody(body);
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(read.data.fields).toEqual({ project: "look-alike" });
    expect(compareParts(sample, read)).toEqual([
      { reason: "parts-differ", expected: "### Project name\n\nlook-alike" },
    ]);
  });
});

describe("JSON text", () => {
  const ordered: FormDefinition = {
    formId: "ordered",
    defaultLocale: "en",
    issueTitle: "Ordered",
    fixedValues: [
      { name: "z", value: "last letter" },
      { name: "10", value: "ten" },
      { name: "1", value: "one" },
    ],
    pages: [
      {
        name: "p",
        elements: [
          { type: "text", name: "b", title: "B" },
          { type: "text", name: "2", title: "Two" },
          { type: "text", name: "a", title: "A" },
          { type: "text", name: "0", title: "Zero" },
        ],
      },
    ],
  };

  it("keeps declaration order for integer-like names", () => {
    const { body } = writeIssue(ordered, { b: "x", 2: "y", a: "z", 0: "w" });
    expect(body.split("\n").at(-4)).toBe(
      '{"form":"ordered","fields":{"b":"x","2":"y","a":"z","0":"w"},"fixed":{"z":"last letter","10":"ten","1":"one"}}',
    );
  });

  it("is the data block alone when no field is included", () => {
    const hidden: FormDefinition = {
      formId: "hidden",
      defaultLocale: "en",
      issueTitle: "Hidden {a}",
      pages: [
        {
          name: "p",
          visibleIf: "false",
          elements: [{ type: "text", name: "a", title: "A" }],
        },
      ],
    };
    const written = writeIssue(hidden, { a: "value" });
    expect(written).toEqual({
      title: "Hidden",
      body: [
        "<details>",
        "<summary>Form data</summary>",
        "",
        "```json",
        '{"form":"hidden","fields":{}}',
        "```",
        "",
        "</details>",
      ].join("\n"),
    });
    const read = readBody(written.body);
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(read.humanReadablePart).toBe("");
    expect(compareParts(hidden, read)).toEqual([]);
  });
});

describe("writing values that cannot be written", () => {
  const values = cases[0]?.values ?? {};
  for (const [field, value] of [
    ["project", 3],
    ["project", "two\nlines"],
    ["stage", "nowhere"],
    ["stage", ["production"]],
    ["services", "database"],
    ["services", ["database", "database"]],
    ["services", ["database", "elsewhere"]],
    ["justification", { text: "object" }],
  ] as const) {
    it(`throws for ${field} = ${JSON.stringify(value)}`, () => {
      expect(() => writeIssue(sample, { ...values, [field]: value })).toThrow(
        UnwritableValueError,
      );
    });
  }

  it("ignores such a value for a field that is not included", () => {
    expect(() =>
      writeIssue(sample, { ...values, stage: "staging", approver: 3 }),
    ).not.toThrow();
  });
});

// The human-readable sections of fields GitHub issue forms can represent equal
// the captured layout (SPEC 6.5). The definition mirrors the captured issue
// form, fixtures/github-issue-forms/every-element.yml.
describe("parity with the captured issue form bodies", () => {
  const mirror: FormDefinition = {
    formId: "every-element",
    defaultLocale: "en",
    issueTitle: "Capture",
    pages: [
      {
        name: "p",
        elements: [
          { type: "text", name: "single-line", title: "Input" },
          { type: "comment", name: "multi-line", title: "Textarea" },
          {
            type: "dropdown",
            name: "single-choice",
            title: "Dropdown",
            choices: ["Alpha", "Beta", "Gamma"],
          },
          {
            type: "checkbox",
            name: "multiple-choice",
            title: "Dropdown with multiple",
            choices: ["Red", "Green", "Blue"],
          },
        ],
      },
    ],
  };

  // The sections of a captured body, by heading.
  function sectionsOf(body: string): Map<string, string> {
    const sections = new Map<string, string>();
    for (const section of body.split(/\n\n(?=### )/)) {
      sections.set(section.slice(0, section.indexOf("\n")), section);
    }
    return sections;
  }

  function writtenSections(values: Record<string, unknown>) {
    const { body } = writeIssue(mirror, values);
    return sectionsOf(body.slice(0, body.indexOf("\n\n<details>")));
  }

  // Which captured body pins which kind: `### Input` (text), `### Textarea`
  // (multi-line text), `### Dropdown` (single choice), `### Dropdown with
  // multiple` (multiple choice); each with and without a value.
  const pinned: [string, Record<string, unknown>, string[]][] = [
    [
      "all-filled",
      {
        "single-line": "Single line value",
        "multi-line": "First line\nSecond line",
        "single-choice": "Beta",
        "multiple-choice": ["Red", "Blue"],
      },
      [
        "### Input",
        "### Textarea",
        "### Dropdown",
        "### Dropdown with multiple",
      ],
    ],
    [
      "all-empty",
      {},
      [
        "### Input",
        "### Textarea",
        "### Dropdown",
        "### Dropdown with multiple",
      ],
    ],
    [
      "all-chosen",
      { "multiple-choice": ["Red", "Green", "Blue"] },
      ["### Dropdown with multiple"],
    ],
    [
      "markdown-and-html",
      {
        "single-line": "**bold** <i>tag</i> &amp; ### Label",
        "multi-line": [
          "# Heading",
          "- list item",
          "*emphasis* and **strong**",
          "```",
          "fenced line",
          "```",
          "### Input",
          "<b>tag</b> &amp; &lt;entity&gt;",
          "<details><summary>Summary</summary>Hidden</details>",
        ].join("\n"),
      },
      ["### Input", "### Textarea"],
    ],
  ];

  for (const [name, values, headings] of pinned) {
    it(`matches ${name}`, () => {
      const captured = sectionsOf(capture(name));
      const written = writtenSections(values);
      for (const heading of headings) {
        expect(written.get(heading)).toBe(captured.get(heading));
      }
    });
  }

  // Captured bodies have no data block. Their sections for the mirrored
  // fields are read as the values entered.
  function capturedSections(name: string): string {
    const captured = sectionsOf(capture(name));
    return [
      "### Input",
      "### Textarea",
      "### Dropdown",
      "### Dropdown with multiple",
    ]
      .map((heading) => captured.get(heading))
      .join("\n\n");
  }

  it("reads chosen labels in any order", () => {
    for (const name of ["multiple-reverse-order", "multiple-mixed-order"]) {
      const read = readBody(capture(name));
      expect(read.kind).toBe("no-data-block");
      expect({
        ...readSections(mirror, capturedSections(name)).values,
      }).toEqual({
        "multiple-choice": ["Red", "Green", "Blue"],
      });
    }
  });

  it("trims text and reads white space only as empty", () => {
    expect({
      ...readSections(mirror, capturedSections("surrounding-white-space"))
        .values,
    }).toEqual({
      "single-line": "two spaces before and after",
      "multi-line": "indented first line\nsecond line",
    });
    expect({
      ...readSections(mirror, capturedSections("white-space-only")).values,
    }).toEqual({});
  });

  it("reports a label the field does not have", () => {
    const { sections } = readSections(
      mirror,
      "### Dropdown\n\nDelta\n\n### Dropdown with multiple\n\nRed, Red",
    );
    expect(sections).toEqual([
      { name: "single-choice", text: "\nDelta\n", problem: "unknown-label" },
      {
        name: "multiple-choice",
        text: "\nRed, Red",
        problem: "repeated-label",
      },
    ]);
  });

  it("reads a long run of line breaks in linear time", () => {
    const started = performance.now();
    readSections(mirror, `### Dropdown\n${"\n".repeat(60_000)}x`);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("leaves out a field without a section", () => {
    const { sections, values } = readSections(mirror, "### Textarea\n\nOnly");
    expect(sections).toEqual([
      { name: "multi-line", text: "\nOnly", value: "Only" },
    ]);
    expect({ ...values }).toEqual({ "multi-line": "Only" });
  });
});

// SPEC 6.3, "Reading a body": every malformed case, each a distinct result.
describe("malformed data blocks", () => {
  const body = fixture("hidden-field-and-page");
  const json = body.split("\n").at(-4) ?? "";

  function withJson(text: string) {
    return readBody(body.replace(json, text));
  }

  for (const [description, text, malformation] of [
    ["not valid JSON", "{form:1}", { reason: "invalid-json" }],
    ["truncated JSON", json.slice(0, -1), { reason: "invalid-json" }],
    ["trailing comma", '{"form":"f","fields":{},}', { reason: "invalid-json" }],
    ["text after the JSON value", `${json} x`, { reason: "invalid-json" }],
    [
      "a lone control character in a string",
      '{"form":"a\tb","fields":{}}',
      { reason: "invalid-json" },
    ],
    [
      "a leading zero",
      '{"form":"f","fields":{"a":01}}',
      { reason: "invalid-json" },
    ],
    [
      "a duplicate top-level member",
      '{"form":"f","fields":{},"form":"g"}',
      { reason: "duplicate-member", name: "form" },
    ],
    [
      "a duplicate member in fields",
      '{"form":"f","fields":{"a":"1","a":"2"}}',
      { reason: "duplicate-member", name: "a" },
    ],
    [
      "a duplicate member in fixed",
      '{"form":"f","fields":{},"fixed":{"q":"1","q":"1"}}',
      { reason: "duplicate-member", name: "q" },
    ],
    [
      "a duplicate escaped the same",
      '{"form":"f","fields":{"a":"1","\\u0061":"2"}}',
      { reason: "duplicate-member", name: "a" },
    ],
    ["an array", "[]", { reason: "not-an-object" }],
    ["a string", '"form"', { reason: "not-an-object" }],
    ["null", "null", { reason: "not-an-object" }],
    ["no form", '{"fields":{}}', { reason: "missing-member", member: "form" }],
    [
      "no fields",
      '{"form":"f"}',
      { reason: "missing-member", member: "fields" },
    ],
    [
      "another member",
      '{"form":"f","fields":{},"version":1}',
      { reason: "unexpected-member", member: "version" },
    ],
    [
      "a member named __proto__",
      '{"form":"f","fields":{},"__proto__":{}}',
      { reason: "unexpected-member", member: "__proto__" },
    ],
    [
      "form not a string",
      '{"form":1,"fields":{}}',
      { reason: "wrong-member-type", member: "form" },
    ],
    [
      "fields an array",
      '{"form":"f","fields":[]}',
      { reason: "wrong-member-type", member: "fields" },
    ],
    [
      "fields null",
      '{"form":"f","fields":null}',
      { reason: "wrong-member-type", member: "fields" },
    ],
    [
      "fixed not an object",
      '{"form":"f","fields":{},"fixed":"q"}',
      { reason: "wrong-member-type", member: "fixed" },
    ],
    [
      "a boolean field value",
      '{"form":"f","fields":{"a":true}}',
      { reason: "invalid-field-value", field: "a" },
    ],
    [
      "an object field value",
      '{"form":"f","fields":{"a":{}}}',
      { reason: "invalid-field-value", field: "a" },
    ],
    [
      "an array with null",
      '{"form":"f","fields":{"a":["x",null]}}',
      { reason: "invalid-field-value", field: "a" },
    ],
    [
      "a nested array",
      '{"form":"f","fields":{"a":[["x"]]}}',
      { reason: "invalid-field-value", field: "a" },
    ],
  ] as const) {
    it(`detects ${description}`, () => {
      const read = withJson(text);
      expect(read).toMatchObject({
        kind: "malformed-data-block",
        malformation,
      });
    });
  }

  it("detects a data block that does not end as written", () => {
    for (const broken of [
      body.replace(/\n```\n\n<\/details>$/, ""),
      body.replace(/\n\n<\/details>$/, "\n</details>"),
      body.replace(/<\/details>$/, "</details >"),
      body.slice(0, body.lastIndexOf("\n")),
    ]) {
      expect(readBody(broken)).toMatchObject({
        kind: "malformed-data-block",
        malformation: { reason: "unterminated" },
      });
    }
  });

  it("does not let an earlier well-formed block stand in for a broken last one", () => {
    const read = readBody(`${body}\n\n${lookAlike.replace("</details>", "")}`);
    expect(read).toMatchObject({
      kind: "malformed-data-block",
      malformation: { reason: "unterminated" },
    });
  });

  it("accepts well-formed JSON that is not byte-equal to the writer's", () => {
    const read = withJson(
      ' { "fixed" : {"queue":"infrastructure"}, "fields":{"project":"w\\u0065b","n":1.5e2,"m":["a",2]}, "form":"new-environment" } ',
    );
    expect(read).toMatchObject({
      kind: "data-block",
      data: {
        form: "new-environment",
        fields: { project: "web", n: 150, m: ["a", 2] },
        fixed: { queue: "infrastructure" },
      },
    });
  });

  it("keeps member names such as __proto__ as data", () => {
    const read = withJson(
      '{"form":"f","fields":{"__proto__":"x","constructor":["y"]}}',
    );
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(Object.keys(read.data.fields)).toEqual(["__proto__", "constructor"]);
    expect(Object.getPrototypeOf(read.data.fields)).toBeNull();
    expect(Object.hasOwn(read.data.fields, "__proto__")).toBe(true);
  });

  it("parses deeply nested JSON without exhausting the stack", () => {
    const depth = 100_000;
    const read = withJson(
      `{"form":"f","fields":{},"fixed":{"a":${"[".repeat(depth)}${"]".repeat(depth)}}}`,
    );
    expect(read.kind).toBe("data-block");
  });
});

describe("disagreement", () => {
  const body = fixture("hidden-field-and-page");

  it("reports text after the data block", () => {
    const read = readBody(`${body}\nappended`);
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(read.trailingText).toBe("appended");
    expect(compareParts(sample, read)).toEqual([
      { reason: "trailing-text", text: "appended" },
    ]);
  });

  it("does not count the line break that ends the last line as text", () => {
    const read = readBody(`${body}\n`);
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(read.trailingText).toBeNull();
    expect(readBody(`${body}\n\n`)).toMatchObject({ trailingText: "\n" });
  });

  it("reports an edited value in the human-readable part", () => {
    const read = readBody(body.replace("\nweb-development\n", "\nweb-dev\n"));
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(compareParts(sample, read)).toMatchObject([
      { reason: "parts-differ" },
    ]);
  });

  it("reports an edited value in the data block", () => {
    const read = readBody(body.replace('"instances":"1"', '"instances":"2"'));
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(compareParts(sample, read)).toMatchObject([
      { reason: "parts-differ" },
    ]);
  });

  it("reports a second empty line before the data block", () => {
    const read = readBody(body.replace("\n\n<details>", "\n\n\n<details>"));
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(compareParts(sample, read)).toMatchObject([
      { reason: "parts-differ" },
    ]);
  });

  it("reports a value it cannot render instead of comparing", () => {
    const read = readBody(body.replace('"instances":"1"', '"instances":1'));
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(compareParts(sample, read)).toEqual([
      { reason: "unrenderable-value", field: "instances" },
    ]);
  });

  it("does not compare a member that is not a field", () => {
    const read = readBody(
      body.replace('"instances":"1"', '"instances":"1","other":"x"'),
    );
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(compareParts(sample, read)).toEqual([]);
  });
});

describe("issue title", () => {
  const base = cases[0]?.values ?? {};
  function titled(issueTitle: string, values = base) {
    return writeIssue({ ...sample, issueTitle }, values).title;
  }

  it("uses the labels of choices, in the order of the choice list", () => {
    expect(titled("{stage}: {services} ({instances})")).toBe(
      "Production: Database, Cache, Queue, Public endpoint (3)",
    );
  });

  it("writes an empty or not included field as the empty string, then trims", () => {
    expect(titled("{approver} for {zone}", { ...base, stage: "staging" })).toBe(
      "for Zone 4",
    );
    expect(titled("  New {project}  ", { ...base, project: "  " })).toBe("New");
  });

  for (const template of [
    "{justification}",
    "{nowhere}",
    "a } b",
    "a { b",
    "{a{b}",
  ]) {
    it(`rejects ${JSON.stringify(template)}`, () => {
      expect(() => titled(template)).toThrow(Error);
    });
  }
});

describe("normalization", () => {
  it("is applied before rendering a data block's value for comparison", () => {
    // The data block holds a value that is not normalized; the part written
    // from it is normalized, so the parts agree. The issue check evaluates
    // the value as it is in the data block.
    const body = fixture("hidden-field-and-page").replace(
      '"instances":"1"',
      '"instances":" 1 "',
    );
    const read = readBody(body);
    if (read.kind !== "data-block") throw new Error(read.kind);
    expect(compareParts(sample, read)).toEqual([]);
  });

  it("decides inclusion on the normalized values", () => {
    const conditional: FormDefinition = {
      formId: "conditional",
      defaultLocale: "en",
      issueTitle: "Conditional",
      pages: [
        {
          name: "p",
          elements: [
            { type: "text", name: "a", title: "A" },
            { type: "text", name: "b", title: "B", visibleIf: "{a} = 'web'" },
          ],
        },
      ],
    };
    expect(writeIssue(conditional, { a: "web ", b: "x" }).body).toContain(
      '"fields":{"a":"web","b":"x"}',
    );
  });
});

describe("definitions the writer cannot use", () => {
  function single(elements: Record<string, unknown>[]): FormDefinition {
    return {
      formId: "f",
      defaultLocale: "en",
      issueTitle: "T",
      pages: [{ name: "p", elements }],
    };
  }

  it("rejects a field name declared twice", () => {
    const definition = single([
      { type: "text", name: "a", title: "A" },
      { type: "text", name: "a", title: "B" },
    ]);
    expect(() => writeIssue(definition, {})).toThrow("declared twice");
  });

  it("rejects a line break in a label or a choice label", () => {
    for (const element of [
      { type: "text", name: "a", title: "A\n\n```json" },
      { type: "dropdown", name: "a", title: "A", choices: ["x\ry"] },
    ]) {
      expect(() => writeIssue(single([element]), {})).toThrow("line break");
    }
  });
});

describe("included fields", () => {
  it("are decided on the values of included fields only", () => {
    // `a` is hidden, so its value does not make `b` visible.
    const chain: FormDefinition = {
      formId: "chain",
      defaultLocale: "en",
      issueTitle: "Chain",
      pages: [
        {
          name: "p",
          elements: [
            { type: "text", name: "c", title: "C" },
            { type: "text", name: "a", title: "A", visibleIf: "{c} = 'show'" },
            { type: "text", name: "b", title: "B", visibleIf: "{a} = 'z'" },
          ],
        },
      ],
    };
    expect(writeIssue(chain, { a: "z", b: "y" }).body).toContain(
      '"fields":{"c":null}',
    );
    expect(writeIssue(chain, { c: "show", a: "z", b: "y" }).body).toContain(
      '"fields":{"c":"show","a":"z","b":"y"}',
    );
  });

  function oneOf(
    elements: Record<string, unknown>[],
    values: Record<string, unknown>,
  ) {
    return writeIssue(
      {
        formId: "f",
        defaultLocale: "en",
        issueTitle: "T",
        pages: [{ name: "p", elements }],
      },
      values,
    ).body;
  }

  it("do not get a removed value back when they become visible again", () => {
    // b is hidden (c is empty) and removed; a then becomes visible, but its
    // value was removed while b hid it, as the library's completion does.
    expect(
      oneOf(
        [
          { type: "text", name: "c", title: "C" },
          { type: "text", name: "a", title: "A", visibleIf: "{b} empty" },
          { type: "text", name: "b", title: "B", visibleIf: "{c} = 'show'" },
        ],
        { a: "1", b: "2" },
      ),
    ).toContain('"fields":{"c":null,"a":null}');
  });

  it("settle when two fields hide each other", () => {
    expect(
      oneOf(
        [
          { type: "text", name: "x", title: "X", visibleIf: "{y} empty" },
          { type: "text", name: "y", title: "Y", visibleIf: "{x} empty" },
        ],
        { x: "1", y: "2" },
      ),
    ).toContain('"fields":{"x":null,"y":null}');
  });
});

describe("the form ID section", () => {
  it("has the heading of the emitted issue form's last element", () => {
    expect(FORM_ID_HEADING).toBe(`### ${FORM_ID_LABEL}`);
  });

  it("is read from the last line `### Form ID` to the end, trimmed", () => {
    expect(
      readFormIdSection("### A\n\n### Form ID\n\nx\n\n### Form ID\n\n y \n"),
    ).toEqual({ value: "y", sectionsPart: "### A\n\n### Form ID\n\nx\n" });
    expect(readFormIdSection("### Form ID")).toEqual({
      value: "",
      sectionsPart: "",
    });
  });

  it("is absent without a line that is exactly `### Form ID`", () => {
    for (const text of [
      "",
      "### Form ID x",
      " ### Form ID",
      "text ### Form ID",
    ]) {
      expect(readFormIdSection(text)).toBeNull();
    }
  });
});

describe("text before the sections", () => {
  const definition = {
    formId: "f",
    defaultLocale: "en",
    issueTitle: "t",
    pages: [{ name: "p", elements: [{ type: "text", name: "a", title: "A" }] }],
  } as unknown as FormDefinition;

  it("is reported when it is not only white space", () => {
    expect(readSections(definition, "Hi\n\n### A\n\nx").leadingText).toBe(
      "Hi\n",
    );
    expect(readSections(definition, "Hi").leadingText).toBe("Hi");
    expect(readSections(definition, " \n\n### A\n\nx").leadingText).toBeNull();
    expect(readSections(definition, "").leadingText).toBeNull();
  });
});

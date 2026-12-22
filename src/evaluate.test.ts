import type { QuestionCheckboxModel } from "survey-core";
import { describe, expect, it } from "vitest";
import type { FieldElement, FormDefinition } from "./definition";
import { evaluate, rules } from "./evaluate";
import { createForm } from "./form";
import { sampleDefinition } from "./sample-definition";

const sample = await sampleDefinition();

function definition(...pages: unknown[][]): FormDefinition {
  return {
    formId: "test",
    defaultLocale: "en",
    pages: pages.map((elements, index) => ({
      name: `p${index}`,
      elements: elements as FieldElement[],
    })),
  };
}

// A staging request that passes, as the data block would hold it.
const staging = {
  project: "web",
  stage: "staging",
  environmentName: "web-staging",
  region: "east",
  zone: "zone-4",
  services: ["database", "public-endpoint"],
  databaseSize: "small",
  instances: "1",
  networkRange: "10.20.0.0/22",
};

const production = {
  ...staging,
  stage: "production",
  environmentName: "web-production",
  instances: "2",
  networkRange: "10.20.0.0/22",
  approver: "approver-1",
  justification: "Customer traffic.\nAnd more.",
};

describe("passing values", () => {
  it("reports nothing for valid values of the sample form", () => {
    expect(evaluate(sample, staging)).toEqual([]);
    expect(evaluate(sample, production)).toEqual([]);
  });

  it("reports nothing for an empty optional field, whether null or absent", () => {
    const form = definition([{ type: "text", name: "note" }]);
    expect(evaluate(form, { note: null })).toEqual([]);
    expect(evaluate(form, {})).toEqual([]);
  });
});

describe("applied only in the UI", () => {
  it("text: a line break, LF or CR", () => {
    expect(evaluate(sample, { ...staging, project: "web\nshop" })).toEqual([
      { field: "project", rule: "line-break" },
      { field: "project", rule: "regex" },
    ]);
    const form = definition([{ type: "text", name: "t" }]);
    expect(evaluate(form, { t: "one\rtwo" })).toEqual([
      { field: "t", rule: "line-break" },
    ]);
    // A multi-line field takes it.
    expect(
      evaluate(sample, { ...production, justification: "a\r\nb" }),
    ).toEqual([]);
  });

  it("value type: anything but a string, or for a checkbox an array of strings", () => {
    const form = definition([
      { type: "text", name: "t" },
      { type: "comment", name: "m" },
      { type: "dropdown", name: "d", choices: ["a"] },
      { type: "checkbox", name: "c", choices: ["a"] },
      { type: "checkbox", name: "n", choices: ["1"] },
      { type: "text", name: "o" },
    ]);
    expect(
      evaluate(form, { t: 5, m: true, d: ["a"], c: "a", n: [1], o: {} }),
    ).toEqual([
      { field: "t", rule: "value-type" },
      { field: "m", rule: "value-type" },
      { field: "d", rule: "value-type" },
      { field: "c", rule: "value-type" },
      { field: "n", rule: "value-type" },
      { field: "o", rule: "value-type" },
    ]);
  });

  it("a wrongly typed value is not given to the library, so its rules are not reported", () => {
    expect(evaluate(sample, { ...staging, instances: 1 })).toEqual([
      { field: "instances", rule: "value-type" },
    ]);
  });

  it("dropdown and checkbox: a value outside the choices", () => {
    expect(
      evaluate(sample, {
        ...staging,
        databaseSize: "huge",
        services: ["database", "storage"],
      }),
    ).toEqual([
      { field: "services", rule: "not-a-choice" },
      // The library also fails isRequired when no element of the value is a
      // choice it offers (pinned in supported-subset.test.ts).
      { field: "databaseSize", rule: "not-a-choice" },
      { field: "databaseSize", rule: "required" },
    ]);
    expect(evaluate(sample, { ...staging, databaseSize: "" })).toEqual([
      { field: "databaseSize", rule: "not-a-choice" },
      { field: "databaseSize", rule: "required" },
    ]);
  });

  it("hidden choice: hidden by a value given in the same set", () => {
    expect(
      evaluate(sample, { ...staging, region: "west", zone: "zone-4" }),
    ).toEqual([
      { field: "zone", rule: "hidden-choice" },
      { field: "zone", rule: "required" },
    ]);

    const form = definition([
      { type: "dropdown", name: "region", choices: ["east", "west"] },
      {
        type: "checkbox",
        name: "zones",
        choices: [{ value: "east-2", visibleIf: "{region} = 'east'" }, "any"],
      },
    ]);
    expect(
      evaluate(form, { region: "west", zones: ["any", "east-2"] }),
    ).toEqual([{ field: "zones", rule: "hidden-choice" }]);
    expect(evaluate(form, { region: "east", zones: ["east-2"] })).toEqual([]);
  });

  it("disabled choice", () => {
    expect(
      evaluate(sample, {
        ...staging,
        stage: "development",
        environmentName: "web-development",
      }),
    ).toEqual([{ field: "services", rule: "disabled-choice" }]);
  });

  it("exclusive choice with another choice", () => {
    // The module reads the choice's isExclusive, which survey-core declares
    // on CheckboxItem only; this test fails if that property goes away.
    expect(
      evaluate(sample, {
        ...staging,
        services: ["database", "none"],
      }),
    ).toEqual([{ field: "services", rule: "exclusive-choice" }]);
    const { databaseSize: _, ...withoutDatabase } = staging;
    expect(
      evaluate(sample, { ...withoutDatabase, services: ["none"] }),
    ).toEqual([]);
  });

  it("repeated choice", () => {
    expect(
      evaluate(sample, { ...staging, services: ["database", "database"] }),
    ).toEqual([{ field: "services", rule: "repeated-choice" }]);
    expect(
      evaluate(sample, { ...staging, services: ["database", "none", "none"] }),
    ).toEqual([
      { field: "services", rule: "repeated-choice" },
      { field: "services", rule: "exclusive-choice" },
    ]);
  });

  it("a value for a hidden field, a field on a hidden page, or null for either", () => {
    const { databaseSize: _, ...withoutDatabase } = staging;
    expect(
      evaluate(sample, {
        ...withoutDatabase,
        services: ["cache"],
        databaseSize: null,
        approver: "approver-1",
        justification: "x",
      }),
    ).toEqual([
      { field: "databaseSize", rule: "not-included" },
      { field: "approver", rule: "not-included" },
      { field: "justification", rule: "not-included" },
    ]);
  });

  it("a hidden field's other rules are not applied", () => {
    const { databaseSize: _, ...withoutDatabase } = staging;
    expect(
      evaluate(sample, {
        ...withoutDatabase,
        services: ["cache"],
        approver: "not a user name\n",
        justification: 5,
      }),
    ).toEqual([
      { field: "approver", rule: "not-included" },
      { field: "justification", rule: "not-included" },
    ]);
  });

  it("read-only field: its rules are not applied; its type and choice checks are", () => {
    const form = definition([
      {
        type: "dropdown",
        name: "stage",
        choices: ["development", "production"],
      },
      {
        type: "text",
        name: "owner",
        isRequired: true,
        enableIf: "{stage} = 'production'",
        validators: [
          { type: "regex", regex: "^[a-z]+$" },
          { type: "expression", expression: "{owner} = 'ok'" },
        ],
      },
      {
        type: "checkbox",
        name: "services",
        enableIf: "{stage} = 'production'",
        isRequired: true,
        choices: [
          { value: "endpoint", enableIf: "{stage} = 'production'" },
          { value: "none", isExclusive: true },
          "cache",
        ],
      },
    ]);
    expect(evaluate(form, { stage: "development" })).toEqual([]);
    expect(
      evaluate(form, { stage: "development", owner: "BAD", services: [] }),
    ).toEqual([]);
    expect(
      evaluate(form, {
        stage: "development",
        owner: "a\nb",
        services: ["endpoint", "none", "z", "cache", "cache"],
      }),
    ).toEqual([
      { field: "owner", rule: "line-break" },
      { field: "services", rule: "not-a-choice" },
      { field: "services", rule: "disabled-choice" },
      { field: "services", rule: "repeated-choice" },
      { field: "services", rule: "exclusive-choice" },
    ]);
    expect(evaluate(form, { stage: "development", owner: 3 })).toEqual([
      { field: "owner", rule: "value-type" },
    ]);
    expect(evaluate(form, { stage: "production", owner: "BAD" })).toEqual([
      { field: "owner", rule: "regex" },
      { field: "owner", rule: "expression" },
      { field: "services", rule: "required" },
    ]);
  });

  it("a field name the form does not declare", () => {
    const values = JSON.parse(
      '{"zz":"x","__proto__":"y","project":"web","constructor":null}',
    );
    expect(evaluate(sample, { ...staging, ...values })).toEqual([
      { field: "zz", rule: "unknown-field" },
      { field: "__proto__", rule: "unknown-field" },
      { field: "constructor", rule: "unknown-field" },
    ]);
    expect(evaluate(sample, { ...staging, " zone": "zone-6" })).toEqual([
      { field: " zone", rule: "unknown-field" },
    ]);
  });

  it("a value the library does not hold after assignment is reported, not lost", () => {
    // Each choice is offered only while the other field is empty. Every
    // assignment starts with one choice offered and the other hidden, so the
    // library keeps one value and drops the other, in turn: the values never
    // settle, and both are reported.
    const elements = [
      {
        type: "dropdown",
        name: "x",
        choices: [{ value: "a", visibleIf: "{y} empty" }, "z"],
      },
      {
        type: "dropdown",
        name: "y",
        choices: [{ value: "b", visibleIf: "{x} empty" }, "z"],
      },
    ];
    const expected = [
      { field: "x", rule: "value-not-held" },
      { field: "y", rule: "hidden-choice" },
      { field: "y", rule: "value-not-held" },
    ];
    expect(evaluate(definition(elements), { x: "a", y: "b" })).toEqual(
      expected,
    );
    // An unrelated field does not change the result.
    expect(
      evaluate(definition([...elements, { type: "text", name: "note" }]), {
        x: "a",
        y: "b",
      }),
    ).toEqual(expected);
  });
});

describe("rules the library evaluates", () => {
  it("a field name declared twice is reported once", () => {
    const field = { type: "text", name: "t", isRequired: true };
    expect(evaluate(definition([field], [field]), {})).toEqual([
      { field: "t", rule: "required" },
    ]);
  });

  it("isRequired: absent, null, blank text, and an empty array", () => {
    const { instances: _, databaseSize: __, ...rest } = staging;
    expect(
      evaluate(sample, {
        ...rest,
        networkRange: null,
        environmentName: "   ",
        services: [],
      }),
    ).toEqual([
      { field: "environmentName", rule: "required" },
      { field: "services", rule: "required" },
      { field: "instances", rule: "required" },
      { field: "networkRange", rule: "required" },
    ]);
  });

  it("does not fill a missing value from defaultValueExpression", () => {
    const { environmentName: _, ...values } = staging;
    expect(evaluate(sample, values)).toEqual([
      { field: "environmentName", rule: "required" },
    ]);
  });

  it("requiredIf", () => {
    const form = definition([
      {
        type: "dropdown",
        name: "stage",
        choices: ["development", "production"],
      },
      { type: "text", name: "reason", requiredIf: "{stage} = 'production'" },
    ]);
    expect(evaluate(form, { stage: "development" })).toEqual([]);
    expect(evaluate(form, { stage: "production" })).toEqual([
      { field: "reason", rule: "required" },
    ]);
  });

  it("regex and expression validators, told apart", () => {
    expect(evaluate(sample, { ...production, instances: "1" })).toEqual([
      { field: "instances", rule: "expression" },
    ]);
    expect(evaluate(sample, { ...production, instances: "11" })).toEqual([
      { field: "instances", rule: "regex" },
    ]);
    expect(evaluate(sample, { ...production, instances: "x" })).toEqual([
      { field: "instances", rule: "regex" },
      { field: "instances", rule: "expression" },
    ]);
  });

  it("a value is data: an expression in it is not evaluated", () => {
    expect(evaluate(sample, { ...staging, instances: "{stage}" })).toEqual([
      { field: "instances", rule: "regex" },
    ]);
  });
});

// Drives the form site's model the way a requester does and returns the
// values it holds on completion.
function completed(steps: (form: ReturnType<typeof createForm>) => void) {
  const form = createForm(sample);
  steps(form);
  form.currentPage = form.visiblePages[form.visiblePages.length - 1];
  expect(form.completeLastPage()).toBe(true);
  return form.data as Record<string, unknown>;
}

function fill(
  form: ReturnType<typeof createForm>,
  values: Record<string, unknown>,
) {
  for (const [name, value] of Object.entries(values))
    form.setValue(name, value);
}

describe("values the form site produces for the sample form", () => {
  it("a production request", () => {
    const values = completed((form) => fill(form, production));
    expect(evaluate(sample, values)).toEqual([]);
  });

  it("with the environment name left as derived", () => {
    const values = completed((form) => {
      const { environmentName: _, ...rest } = staging;
      fill(form, rest);
    });
    expect(values.environmentName).toBe("web-staging");
    expect(evaluate(sample, values)).toEqual([]);
  });

  it("after a selected choice became disabled", () => {
    const values = completed((form) => {
      fill(form, staging);
      form.setValue("stage", "development");
    });
    expect(values.services).toEqual(["database"]);
    expect(evaluate(sample, values)).toEqual([]);
  });

  it("after a selected choice became hidden", () => {
    const values = completed((form) => {
      fill(form, staging);
      form.setValue("region", "west");
      form.setValue("zone", "zone-6");
    });
    expect(evaluate(sample, values)).toEqual([]);
  });

  it("after fields became hidden", () => {
    const values = completed((form) => {
      fill(form, production);
      form.setValue("stage", "staging");
      form.setValue("services", ["cache"]);
    });
    expect(values).not.toHaveProperty("approver");
    expect(values).not.toHaveProperty("databaseSize");
    expect(evaluate(sample, values)).toEqual([]);
  });

  it("after None excluded the other services", () => {
    const values = completed((form) => {
      fill(form, staging);
      const services = form.getQuestionByName(
        "services",
      ) as QuestionCheckboxModel;
      const none = services.visibleChoices.find(
        (item) => item.value === "none",
      );
      if (none === undefined) throw new Error("no none choice");
      services.clickItemHandler(none, true);
    });
    expect(values.services).toEqual(["none"]);
    expect(evaluate(sample, values)).toEqual([]);
  });

  it("after a field became read-only", () => {
    // The sample form has no read-only field; this definition adds one to it.
    const withReadOnly = structuredClone(sample) as FormDefinition & {
      pages: { elements: unknown[] }[];
    };
    withReadOnly.pages[0]?.elements.push({
      type: "text",
      name: "owner",
      title: "Owner",
      isRequired: true,
      enableIf: "{stage} = 'production'",
      validators: [{ type: "regex", regex: "^[a-z]+$" }],
    });
    const form = createForm(withReadOnly);
    fill(form, production);
    form.setValue("owner", "someone");
    fill(form, { stage: "staging", environmentName: "web-staging" });
    form.setValue("instances", "1");
    form.currentPage = form.visiblePages[form.visiblePages.length - 1];
    expect(form.getQuestionByName("owner").isReadOnly).toBe(true);
    expect(form.completeLastPage()).toBe(true);
    const values = form.data as Record<string, unknown>;
    expect(evaluate(withReadOnly, values)).toEqual([]);
    expect(evaluate(withReadOnly, { ...values, owner: "Someone" })).toEqual([]);
    expect(evaluate(withReadOnly, { ...values, owner: null })).toEqual([]);
  });
});

it("lists each rule identifier once", () => {
  expect(new Set(rules).size).toBe(rules.length);
});

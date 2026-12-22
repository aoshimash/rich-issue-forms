// The `check` validator (docs/custom-checks.md): what a check receives, when
// the form site runs it again, how its faults are handled, and how the issue
// check's evaluation reports it. Loading check files is tested in
// src/lint.test.ts and src/custom-check-process.test.ts.
import type { Question } from "survey-core";
import { afterEach, describe, expect, it } from "vitest";
import {
  CheckFault,
  type CheckFunction,
  type CheckValues,
  checksOf,
  registerCheck,
  revalidateDependents,
  setFaultPolicy,
} from "./custom-check";
import type { FieldElement, FormDefinition } from "./definition";
import { evaluate } from "./evaluate";
import { createForm } from "./form";

function definition(
  validators: FieldElement["validators"],
  extra: FieldElement[] = [],
): FormDefinition {
  return {
    formId: "f",
    defaultLocale: "en",
    pages: [
      {
        name: "p",
        elements: [
          { type: "text", name: "range", validators },
          {
            type: "dropdown",
            name: "stage",
            choices: ["staging", "production"],
          },
          {
            type: "checkbox",
            name: "many",
            choices: ["x", "y", "z"],
          },
          { type: "comment", name: "note", visibleIf: "{stage} = 'staging'" },
          ...extra,
        ],
      },
      {
        name: "hidden",
        visibleIf: "{stage} = 'nothing'",
        elements: [{ type: "text", name: "elsewhere" }],
      },
    ],
  };
}

const seen: { value: unknown; values: CheckValues }[] = [];
function recording(result: unknown = true): CheckFunction {
  return (value, values) => {
    seen.push({ value, values });
    return result;
  };
}

afterEach(() => {
  seen.length = 0;
  setFaultPolicy((fault) => {
    throw fault;
  });
});

describe("what a check receives", () => {
  it("is the normalized values of its field and the fields it names, null for empty or not included", () => {
    registerCheck("record", recording());
    const form = createForm(
      definition([
        {
          type: "check",
          check: "record",
          fields: ["stage", "many", "note", "elsewhere"],
          text: "x",
        },
      ]),
    );
    form.data = {
      range: "  10.0.0.0/16\r\n",
      stage: "production",
      many: ["z", "w", "x", "x"],
      note: "hidden by the stage",
      elsewhere: "on a hidden page",
    };
    (form.getQuestionByName("range") as Question).validate(true);
    const { value, values } = seen.at(-1) ?? {};
    expect(value).toBe("10.0.0.0/16");
    expect({ ...values }).toEqual({
      range: "10.0.0.0/16",
      stage: "production",
      many: ["x", "z"],
      note: null,
      elsewhere: null,
    });
    expect(Object.getPrototypeOf(values)).toBeNull();
    expect(Object.isFrozen(values)).toBe(true);
    expect(Object.isFrozen(values?.many)).toBe(true);
  });

  it("is called for an empty value, with null", () => {
    registerCheck("record", recording());
    const form = createForm(
      definition([{ type: "check", check: "record", text: "x" }]),
    );
    expect((form.getQuestionByName("range") as Question).validate(true)).toBe(
      true,
    );
    expect(seen.at(-1)?.value).toBeNull();
    expect(Object.keys(seen.at(-1)?.values ?? {})).toEqual(["range"]);
  });
});

describe("the form site's re-run", () => {
  it("runs a check again when a field it names changes, on a field with a value or an error", () => {
    registerCheck("production-22", (value, values) =>
      value === null
        ? true
        : values.stage !== "production" || String(value).endsWith("/22"),
    );
    const form = createForm(
      definition([
        {
          type: "check",
          check: "production-22",
          fields: ["stage"],
          text: "Too small",
        },
      ]),
    );
    revalidateDependents(form);
    const range = form.getQuestionByName("range") as Question;
    form.setValue("stage", "staging");
    form.setValue("range", "10.0.0.0/24");
    expect(range.errors).toHaveLength(0);
    form.setValue("stage", "production");
    expect(range.errors.map((error) => error.text)).toEqual(["Too small"]);
    form.setValue("stage", "staging");
    expect(range.errors).toHaveLength(0);
  });

  it("runs a check again when a field it names is hidden or shown, which changes its value to null", () => {
    registerCheck("no-note", (_value, values) => values.note === null);
    const form = createForm(
      definition([
        { type: "check", check: "no-note", fields: ["note"], text: "A note" },
      ]),
    );
    revalidateDependents(form);
    const range = form.getQuestionByName("range") as Question;
    form.setValue("stage", "staging");
    form.setValue("note", "x");
    form.setValue("range", "10.0.0.0/24");
    expect(range.errors.map((error) => error.text)).toEqual(["A note"]);
    form.setValue("stage", "production");
    expect(range.errors).toHaveLength(0);
    form.setValue("stage", "staging");
    expect(range.errors.map((error) => error.text)).toEqual(["A note"]);
  });

  it("does not show an error on an empty field the requester has not touched", () => {
    registerCheck("never", () => false);
    const form = createForm(
      definition([
        { type: "check", check: "never", fields: ["stage"], text: "No" },
      ]),
    );
    revalidateDependents(form);
    form.setValue("stage", "production");
    expect((form.getQuestionByName("range") as Question).errors).toHaveLength(
      0,
    );
  });
});

describe("faults", () => {
  it.each([
    [
      "throws",
      () => {
        throw new Error("boom");
      },
      /threw "boom"/,
    ],
    ["returns a string", () => "yes", /returned string/],
    ["returns undefined", () => undefined, /returned undefined/],
    ["returns null", () => null, /returned null/],
    ["returns a promise", () => Promise.resolve(true), /returned object/],
  ])(
    "in the issue check, a check that %s throws a fault naming the check and the field",
    (_name, run, reason) => {
      registerCheck("faulty", run as CheckFunction);
      const form = definition([{ type: "check", check: "faulty", text: "x" }]);
      expect(() => evaluate(form, { range: "a" })).toThrow(CheckFault);
      expect(() => evaluate(form, { range: "a" })).toThrow(
        /^custom check "faulty" on field "range" /,
      );
      expect(() => evaluate(form, { range: "a" })).toThrow(reason);
    },
  );

  it("in the issue check, a check that is not loaded is a fault", () => {
    const form = definition([
      { type: "check", check: "never-loaded", text: "x" },
    ]);
    expect(() => evaluate(form, {})).toThrow(/is not loaded/);
  });

  it("in the form site, shows the policy's text on the field and blocks completion", () => {
    const faults: CheckFault[] = [];
    setFaultPolicy((fault) => {
      faults.push(fault);
      return "Could not be checked";
    });
    registerCheck("faulty", () => {
      throw new Error("boom");
    });
    const form = createForm(
      definition([{ type: "check", check: "faulty", text: "x" }]),
    );
    form.setValue("range", "a");
    const range = form.getQuestionByName("range") as Question;
    expect(range.errors.map((error) => error.text)).toEqual([
      "Could not be checked",
    ]);
    expect(faults[0]?.message).toMatch(
      /custom check "faulty" on field "range" threw/,
    );
    form.doComplete();
    expect(form.state).not.toBe("completed");
  });
});

describe("evaluate", () => {
  it("reports the rule check with the check name, once per field and check, after expression", () => {
    registerCheck("never", () => false);
    registerCheck("never-too", () => false);
    registerCheck("always", () => true);
    const form = definition([
      { type: "check", check: "always", text: "a" },
      { type: "check", check: "never-too", text: "b" },
      { type: "expression", expression: "{range} empty", text: "e" },
      { type: "check", check: "never", text: "c" },
      { type: "check", check: "never-too", fields: ["stage"], text: "d" },
      { type: "check", check: "always", fields: ["stage"], text: "f" },
    ]);
    expect(evaluate(form, { range: "a" })).toEqual([
      { field: "range", rule: "expression" },
      { field: "range", rule: "check", check: "never-too" },
      { field: "range", rule: "check", check: "never" },
    ]);
  });

  it("orders checks by the first validator that names each, failing or not", () => {
    registerCheck("odd", (_value, values) => values.stage !== "staging");
    registerCheck("never", () => false);
    const form = definition([
      { type: "check", check: "odd", text: "a" },
      { type: "check", check: "never", text: "b" },
      { type: "check", check: "odd", fields: ["stage"], text: "c" },
    ]);
    expect(evaluate(form, { range: "a", stage: "staging" })).toEqual([
      { field: "range", rule: "check", check: "odd" },
      { field: "range", rule: "check", check: "never" },
    ]);
  });

  it("gives a check null for a named field whose value breaks value-type, and skips the field's own checks", () => {
    registerCheck("record", recording());
    const form = definition([
      { type: "check", check: "record", fields: ["many"], text: "x" },
    ]);
    expect(evaluate(form, { range: "a", many: "x" })).toEqual([
      { field: "many", rule: "value-type" },
    ]);
    expect({ ...seen.at(-1)?.values }).toEqual({ range: "a", many: null });
    seen.length = 0;
    expect(evaluate(form, { range: 5 })).toEqual([
      { field: "range", rule: "value-type" },
    ]);
    expect(seen).toEqual([]);
  });

  it("does not run a check on a field that is not included or fails isRequired", () => {
    registerCheck("record", recording(false));
    const form = definition(
      [],
      [
        {
          type: "text",
          name: "late",
          isRequired: true,
          visibleIf: "{stage} = 'production'",
          validators: [{ type: "check", check: "record", text: "x" }],
        },
      ],
    );
    expect(evaluate(form, {})).toEqual([]);
    expect(evaluate(form, { stage: "production" })).toEqual([
      { field: "late", rule: "required" },
    ]);
    expect(seen).toEqual([]);
  });
});

describe("checksOf", () => {
  it("lists the check names a definition uses, in the order of first use", () => {
    expect(
      checksOf(
        definition(
          [
            { type: "check", check: "b", text: "x" },
            { type: "regex", regex: "a", text: "x" },
            { type: "check", check: "a", text: "x" },
            { type: "check", check: "b", text: "x" },
          ],
          [
            {
              type: "dropdown",
              name: "d",
              choices: [{ value: "v", type: "check", check: "c" }],
            },
          ],
        ),
      ),
    ).toEqual(["b", "a"]);
  });
});

// A `text` field with `inputType` (SPEC 6.3: "Date", "Date and time", and
// "Number"; decision 57).
import { afterEach, describe, expect, it } from "vitest";
import "survey-core/i18n/japanese";
import { writeOnCompletion } from "./completion";
import type { FieldElement, FormDefinition } from "./definition";
import { evaluate } from "./evaluate";
import { createForm } from "./form";
import { parseNumber } from "./input-type";
import { checkBody, checkDraft } from "./issue-check";
import { writeIssueForm } from "./issue-form";

function formOf(...elements: Partial<FieldElement>[]): FormDefinition {
  return {
    formId: "f",
    defaultLocale: "en",
    emitIssueForm: true,
    title: "t",
    description: "d",
    issueTitle: "Order {amount}",
    pages: [
      {
        name: "p",
        elements: elements.map((element) => ({
          type: "text",
          name: "",
          title: element.name ?? "",
          ...element,
        })) as FieldElement[],
      },
    ],
  };
}

const definition = formOf(
  { name: "day", inputType: "date", min: "2026-01-01", max: "2026-12-31" },
  { name: "start", inputType: "datetime-local" },
  { name: "amount", inputType: "number", min: 0, max: 100 },
);
const forms = new Map([["f", definition]]);
const VALUES = {
  day: "2026-12-24",
  start: "2026-12-24T14:30+09:00",
  amount: 1.5,
};
const brokenBy = (values: Record<string, unknown>) =>
  evaluate(definition, values).map(({ field, rule }) => `${field} ${rule}`);

describe("the body", () => {
  it("has the value in both parts, a number as a JSON number", () => {
    const draft = checkDraft(forms, "f", VALUES);
    expect(draft).toMatchObject({ result: "pass", findings: [] });
    expect(draft.issue?.title).toBe("Order 1.5");
    expect(draft.issue?.body).toContain(
      "### day\n\n2026-12-24\n\n### start\n\n2026-12-24T14:30+09:00\n\n### amount\n\n1.5\n\n",
    );
    expect(draft.issue?.body).toContain(
      '"fields":{"day":"2026-12-24","start":"2026-12-24T14:30+09:00","amount":1.5}',
    );
  });

  it("tells the number 0 from an empty value", () => {
    const zero = checkDraft(forms, "f", { ...VALUES, amount: 0 });
    expect(zero.result).toBe("pass");
    expect(zero.issue?.body).toContain('"amount":0}');
    const empty = checkDraft(forms, "f", {
      day: null,
      start: null,
      amount: null,
    });
    expect(empty.result).toBe("pass");
    expect(empty.issue?.body).toContain("### amount\n\n_No response_");
    expect(empty.issue?.body).toContain('"amount":null}');
  });

  it("does not pass when one part was changed", () => {
    const body = checkDraft(forms, "f", VALUES).issue?.body ?? "";
    expect(checkBody(forms, body.replace("\n1.5\n", "\n15\n")).result).toBe(
      "fail",
    );
  });

  it("is read from the sections of an issue without a data block", () => {
    const check = (day: string, start: string, amount: string) =>
      checkBody(
        forms,
        `### day\n\n${day}\n\n### start\n\n${start}\n\n### amount\n\n${amount}\n\n### Form ID\n\nf`,
      ).findings;
    expect(check("2026-12-24", "2026-12-24T14:30+09:00", "1.50")).toEqual([]);
    expect(check("_No response_", "_No response_", "_No response_")).toEqual(
      [],
    );
    expect(check("24 December", "2026-12-24 14:30", "1,000")).toEqual([
      { type: "violation", field: "day", rule: "invalid-date" },
      { type: "violation", field: "start", rule: "invalid-date" },
      { type: "violation", field: "amount", rule: "value-type" },
    ]);
  });
});

describe("the issue check", () => {
  it("rejects a date that does not exist or is in another notation", () => {
    for (const day of ["2026-02-31", "2026-2-3", "2026-12-24T00:00", "x"]) {
      expect(brokenBy({ day })).toEqual(["day invalid-date"]);
    }
    for (const start of [
      "2026-02-31T10:00+09:00",
      "2026-12-24T25:00+09:00",
      "2026-12-24T14:30",
      "2026-12-24T14:30Z",
      "2026-12-24",
    ]) {
      expect(brokenBy({ start })).toEqual(["start invalid-date"]);
    }
  });

  it("rejects a number of another JSON type", () => {
    expect(brokenBy({ amount: "5" })).toEqual(["amount value-type"]);
    expect(brokenBy({ day: 20261224 })).toEqual(["day value-type"]);
  });

  it("applies min and max, which are allowed values themselves", () => {
    expect(brokenBy({ day: "2026-01-01", amount: 0 })).toEqual([]);
    expect(brokenBy({ day: "2026-12-31", amount: 100 })).toEqual([]);
    expect(brokenBy({ day: "2025-12-31", amount: -0.1 })).toEqual([
      "day range",
      "amount range",
    ]);
    expect(brokenBy({ day: "2027-01-01", amount: 100.1 })).toEqual([
      "day range",
      "amount range",
    ]);
  });

  it("evaluates expressions on dates, times, and numbers", () => {
    const notBefore = (field: string, other: string) => [
      { type: "expression", expression: `{${field}} >= {${other}}` },
    ];
    const compared = formOf(
      { name: "from", inputType: "date" },
      { name: "to", inputType: "date", validators: notBefore("to", "from") },
      { name: "a", inputType: "datetime-local" },
      {
        name: "b",
        inputType: "datetime-local",
        validators: notBefore("b", "a"),
      },
      {
        name: "count",
        inputType: "number",
        validators: [{ type: "expression", expression: "{count} % 1 = 0" }],
      },
    );
    const broken = (values: Record<string, unknown>) =>
      evaluate(compared, values).map(({ field }) => field);
    expect(
      broken({
        from: "2026-09-30",
        to: "2026-10-01",
        a: "2026-12-24T09:00+09:00",
        b: "2026-12-24T10:00+09:00",
        count: 10,
      }),
    ).toEqual([]);
    expect(
      broken({
        from: "2026-10-01",
        to: "2026-09-30",
        a: "2026-12-24T10:00+09:00",
        b: "2026-12-24T09:00+09:00",
        count: 9.5,
      }),
    ).toEqual(["to", "b", "count"]);
  });
});

describe("the form", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  function complete(values: Record<string, unknown>): string {
    const model = createForm(definition);
    let url = "";
    writeOnCompletion(
      model,
      definition,
      { owner: "o", name: "r" } as never,
      undefined,
      {
        written: (handover) => {
          url = decodeURIComponent(handover.url);
        },
        failed: (error) => {
          throw error;
        },
        noChange: () => {},
      },
    );
    for (const [name, value] of Object.entries(values)) {
      model.getQuestionByName(name).value = value;
    }
    model.doComplete();
    return url;
  }

  it("writes a time with the requester's UTC offset on that day", () => {
    const start = (local: string) =>
      /"start":"([^"]*)/.exec(complete({ start: local }))?.[1];
    process.env.TZ = "Asia/Tokyo";
    expect(start("2026-12-24T14:30")).toBe("2026-12-24T14:30+09:00");
    process.env.TZ = "America/St_Johns";
    expect(start("2026-12-24T14:30")).toBe("2026-12-24T14:30-03:30");
    expect(start("2026-07-24T14:30")).toBe("2026-07-24T14:30-02:30");
    process.env.TZ = "UTC";
    expect(start("2026-12-24T14:30")).toBe("2026-12-24T14:30+00:00");
  });

  it("names a bound as it is declared, in the display locale", () => {
    const model = createForm(definition);
    model.locale = "ja";
    const last = model.getQuestionByName("day");
    last.value = "2027-01-01";
    last.validate(true);
    expect(last.errors[0]?.getText()).toMatch(
      /^[^A-Za-z]*2026-12-31[^A-Za-z]*$/,
    );
    model.locale = "";
    const day = model.getQuestionByName("day");
    day.value = "2025-01-01";
    day.validate(true);
    expect(day.errors.map((error) => error.getText())).toEqual([
      "The value should not be less than 2026-01-01",
    ]);
    const amount = model.getQuestionByName("amount");
    amount.value = 101;
    amount.validate(true);
    expect(amount.errors.map((error) => error.getText())).toEqual([
      "The value should not be greater than 100",
    ]);
  });
});

it("an emitted issue form shows the notation of a date", () => {
  const yaml = writeIssueForm(definition);
  expect(yaml).toContain('placeholder: "2026-12-24"');
  expect(yaml).toContain('placeholder: "2026-12-24T14:30+09:00"');
});

it("a number is read only when the text is one", () => {
  expect(["0", "-1.50", "1e3", "007"].map(parseNumber)).toEqual([
    0, -1.5, 1000, 7,
  ]);
  for (const text of ["", "1,000", "0x10", "5 days", "1.", "1e999"]) {
    expect(parseNumber(text)).toBeUndefined();
  }
});

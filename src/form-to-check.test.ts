// From filling in a form to checking its issue. What the requester sees when
// they complete a form is what the issue states, and the issue passes the
// issue check, whatever the form and the order of the edits.
import type { ItemValue, Model, Question } from "survey-core";
import { describe, expect, it } from "vitest";
import { writeOnCompletion } from "./completion";
import {
  type FormDefinition,
  isChoiceType,
  isMultipleChoice,
} from "./definition";
import { normalizeInput } from "./form";
import { isIncluded } from "./included";
import { localPart } from "./input-type";
import { readBody } from "./issue-body";
import { checkBody } from "./issue-check";
import { openForm } from "./live-form";
import { normalizeFieldText } from "./text";

type Element = Record<string, unknown>;

function formOf(...pages: (Element[] | Element)[]): FormDefinition {
  return {
    formId: "f",
    defaultLocale: "en",
    issueTitle: "T",
    pages: pages.map((page, index) => ({
      name: `p${index}`,
      ...(Array.isArray(page) ? { elements: page } : page),
    })) as unknown as FormDefinition["pages"],
  };
}

function open(definition: FormDefinition) {
  const { model, record } = openForm(definition);
  let body: string | undefined;
  writeOnCompletion(model, definition, { owner: "o", name: "r" }, record, {
    written: (handover) => {
      body =
        handover.kind === "clipboard"
          ? handover.body
          : (new URL(handover.url).searchParams.get("body") ?? "");
    },
    failed: (error) => {
      throw error;
    },
    noChange: () => {},
  });
  return {
    model,
    get shown() {
      return Object.keys(shownIn(model));
    },
    // Enters a value and leaves the field.
    set(name: string, value: unknown) {
      model.getQuestionByName(name).value = value;
      normalizeInput(model);
    },
    // The body of the issue; undefined when an error stops the completion.
    complete(): string | undefined {
      body = undefined;
      model.currentPage = model.visiblePages.at(-1);
      model.completeLastPage();
      return body;
    },
  };
}

function statedIn(body: string | undefined): Record<string, unknown> {
  const read = readBody(body ?? "");
  if (read.kind !== "data-block") throw new Error(`no data block: ${body}`);
  return { ...read.data.fields };
}

function check(definition: FormDefinition, body: string | undefined) {
  return checkBody(new Map([["f", definition]]), body ?? "").findings;
}

// The included fields with their values, as the requester sees them. A date
// and time without its UTC offset, and the choices of a list in any order.
function shownIn(model: Model): Record<string, unknown> {
  const questions = (model.getAllQuestions() as Question[]).filter(isIncluded);
  return Object.fromEntries(
    questions.map((question) => [
      question.name,
      seen(question, question.value),
    ]),
  );
}

function seen(question: Question, value: unknown): unknown {
  if (Array.isArray(value)) return value.length === 0 ? null : value.toSorted();
  if (typeof value !== "string") return value ?? null;
  const text = normalizeFieldText(value, question.codeLanguage);
  if (text === "") return null;
  return question.inputType === "datetime-local" ? localPart(text) : text;
}

describe("a condition on a date and time", () => {
  it("shows the same fields in the form and in the issue", () => {
    const definition = formOf([
      { type: "text", name: "start", title: "S", inputType: "datetime-local" },
      {
        type: "text",
        name: "note",
        title: "N",
        visibleIf: "{start} = '2026-12-24T14:30'",
      },
    ]);
    const form = open(definition);
    form.set("start", "2026-12-24T14:30");
    form.set("note", "Kept");
    const body = form.complete();
    expect(statedIn(body)).toMatchObject({ note: "Kept" });
    expect(check(definition, body)).toEqual([]);
  });
});

describe("a field hidden after it was filled in", () => {
  const definition = formOf([
    { type: "dropdown", name: "kind", title: "K", choices: ["team", "person"] },
    { type: "text", name: "team", title: "T", visibleIf: "{kind} = 'team'" },
    { type: "text", name: "lead", title: "L", visibleIf: "{team} notempty" },
    {
      type: "text",
      name: "email",
      title: "E",
      isRequired: true,
      visibleIf: "{team} empty",
    },
  ]);

  it("hides and shows the fields that depend on it, and requires them", () => {
    const form = open(definition);
    form.set("kind", "team");
    form.set("team", "Core");
    form.set("lead", "Kim");
    form.set("kind", "person");
    expect(form.shown).toEqual(["kind", "email"]);
    expect(form.complete()).toBeUndefined();
    form.set("email", "a@example.com");
    const body = form.complete();
    expect(statedIn(body)).toEqual({ kind: "person", email: "a@example.com" });
    expect(check(definition, body)).toEqual([]);
  });

  it("has its value again when it is shown again, and so have they", () => {
    const form = open(definition);
    form.set("kind", "team");
    form.set("team", "Core");
    form.set("lead", "Kim");
    form.set("kind", "person");
    form.set("kind", "team");
    expect(statedIn(form.complete())).toEqual({
      kind: "team",
      team: "Core",
      lead: "Kim",
    });
  });

  it("has a choice again only if it is offered", () => {
    const form = open(
      formOf([
        { type: "dropdown", name: "plan", title: "P", choices: ["a", "b"] },
        {
          type: "checkbox",
          name: "parts",
          title: "Q",
          visibleIf: "{plan} notempty",
          choices: ["x", { value: "y", visibleIf: "{plan} = 'a'" }],
        },
      ]),
    );
    form.set("plan", "a");
    form.set("parts", ["x", "y"]);
    form.set("plan", undefined);
    form.set("plan", "b");
    expect(statedIn(form.complete())).toEqual({ plan: "b", parts: ["x"] });
  });

  it("keeps what the requester made of its default value, emptied included", () => {
    const form = open(
      formOf([
        { type: "text", name: "a", title: "A" },
        ...["b", "c", "d"].map((name) => ({
          type: "text",
          name,
          title: name,
          visibleIf: "{a} notempty",
          defaultValueExpression: "{a} + '-x'",
        })),
      ]),
    );
    form.set("a", "1");
    form.set("b", "Mine");
    form.set("c", undefined);
    form.set("a", undefined);
    form.set("a", "2");
    expect(statedIn(form.complete())).toEqual({
      a: "2",
      b: "Mine",
      c: null,
      d: "2-x",
    });
  });
});

it("a hidden field's default value does not decide what is shown", () => {
  const form = open(
    formOf([
      { type: "text", name: "a", title: "A" },
      {
        type: "text",
        name: "b",
        title: "B",
        visibleIf: "{a} notempty",
        defaultValueExpression: "'x'",
      },
      { type: "text", name: "c", title: "C", visibleIf: "{b} notempty" },
    ]),
  );
  expect(form.shown).toEqual(["a"]);
});

it("white space around a text does not decide what is shown", () => {
  const definition = formOf([
    { type: "text", name: "host", title: "H" },
    { type: "text", name: "why", title: "W", visibleIf: "{host} notempty" },
  ]);
  const form = open(definition);
  form.set("host", "db");
  form.set("why", "New");
  form.set("host", " ");
  expect(form.shown).toEqual(["host"]);
  expect(check(definition, form.complete())).toEqual([]);
});

it("an emptied field is one without a value", () => {
  const definition = formOf([
    { type: "text", name: "n", title: "N", inputType: "number" },
    {
      type: "text",
      name: "why",
      title: "W",
      visibleIf: "{n} < 1",
      isRequired: true,
    },
  ]);
  const form = open(definition);
  form.set("n", 5);
  form.set("n", "");
  const { shown } = form;
  const body = form.complete();
  expect(Object.keys(statedIn(body))).toEqual(shown);
  expect(check(definition, body)).toEqual([]);
});

// Forms with random fields, conditions, and rules, filled in at random.
describe("any form", () => {
  let seed = 0;
  const random = (limit: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * limit);
  };
  const pick = <T>(items: readonly T[]): T => items[random(items.length)] as T;
  const oneIn = (limit: number) => random(limit) === 0;

  const CHOICES = ["a", "b", "c"];
  const VALUES: Record<string, readonly unknown[]> = {
    text: ["a", "b", " b ", " ", "a b"],
    comment: ["a", "b\r\nc", "b\n", " a", "\n"],
    date: ["2026-12-24", "2026-12-25"],
    "datetime-local": ["2026-12-24T14:30", "2026-07-01T00:00"],
    number: [0, 1, 2.5, -3],
  };
  const kindOf = ({ type, inputType }: Element) =>
    (inputType ?? type) as string;

  const condition = (fields: Element[]): string => {
    const field = pick(fields);
    const { name } = field;
    const kind = kindOf(field);
    const values = isChoiceType(kind) ? CHOICES : (VALUES[kind] ?? []);
    const value = JSON.stringify(pick(values)).replaceAll('"', "'");
    const literal = value.includes("\\") ? "'a'" : value;
    const simple = pick([
      `{${name}} empty`,
      `{${name}} notempty`,
      ...(isMultipleChoice(kind)
        ? [`{${name}} contains ${literal}`]
        : [
            `{${name}} = ${literal}`,
            `{${name}} <> ${literal}`,
            `{${name}} > ${literal}`,
            `{${name}} < ${literal}`,
          ]),
    ]);
    return oneIn(4)
      ? `${simple} ${pick(["and", "or"])} (${condition(fields)})`
      : simple;
  };

  const randomField = (name: string, before: Element[]): Element => {
    const type = pick([
      "text",
      "text",
      "comment",
      "dropdown",
      "radiogroup",
      "checkbox",
      "tagbox",
    ]);
    const field: Element = { type, name, title: name.toUpperCase() };
    const when = (limit: number, property: string) => {
      if (before.length > 0 && oneIn(limit))
        field[property] = condition(before);
    };
    if (type === "text" && oneIn(2)) {
      field.inputType = pick(["date", "datetime-local", "number"]);
    }
    if (type === "comment" && oneIn(3)) field.codeLanguage = "sh";
    if (isChoiceType(type)) {
      field.choices = CHOICES.map((value) => {
        if (before.length === 0 || !oneIn(3)) return value;
        return { value, [pick(["visibleIf", "enableIf"])]: condition(before) };
      });
      if (oneIn(4)) field.allowCustomChoices = true;
      else if (isMultipleChoice(type) && oneIn(3)) {
        (field.choices as unknown[])[2] = { value: "c", isExclusive: true };
      }
    }
    when(2, "visibleIf");
    when(5, "enableIf");
    when(5, "requiredIf");
    if (field.requiredIf === undefined && oneIn(4)) field.isRequired = true;
    if (kindOf(field) === "text" && oneIn(4)) {
      const texts = before.filter((other) => kindOf(other) === "text");
      field.defaultValueExpression =
        texts.length === 0 ? "'a'" : `{${pick(texts).name}} + '-x'`;
    }
    if (oneIn(5)) {
      field.validators = [
        { type: "expression", expression: condition([...before, field]) },
      ];
    }
    return field;
  };

  const randomForm = (): FormDefinition => {
    const fields: Element[] = [];
    const pages: Element[] = [];
    for (let page = 1 + random(3); page > 0; page--) {
      const before = [...fields];
      const elements: Element[] = [];
      for (let count = 1 + random(4); count > 0; count--) {
        const field = randomField(`f${fields.length}`, fields);
        fields.push(field);
        elements.push(field);
      }
      const shown = before.length > 0 && oneIn(3);
      pages.push({ elements, ...(shown && { visibleIf: condition(before) }) });
    }
    return formOf(...pages);
  };

  // Enters something that the field's control lets the requester enter.
  const enter = (question: Question): unknown => {
    const entry = pick(["x", " A ", "x y", "b", ""]);
    if (question.isOtherSelected || (question.showOtherItem && oneIn(3))) {
      const multiple = isMultipleChoice(question.getType());
      question.renderedValue = multiple ? ["other"] : "other";
      question.otherValue = entry;
      return ["other", entry];
    }
    const custom = question.allowCustomChoices && !question.showOtherItem;
    const value = custom && oneIn(3) ? entry : entryFor(question);
    question.value =
      typeof value === "string" && isMultipleChoice(question.getType())
        ? [...((question.value as string[]) ?? []), value]
        : value;
    return value;
  };
  const entryFor = (question: Question): unknown => {
    const type = question.getType();
    // A text control that is emptied gives an empty text.
    if (oneIn(5)) return isChoiceType(type) ? undefined : "";
    if (!isChoiceType(type)) {
      const kind = question.inputType ?? type;
      return pick(VALUES[kind] ?? VALUES[type] ?? []);
    }
    const offered = (question.visibleChoices as ItemValue[]).filter(
      (item) => item.isEnabled && CHOICES.includes(item.value),
    );
    if (offered.length === 0) return undefined;
    const choice = pick(offered);
    if (!isMultipleChoice(type)) return choice.value;
    const held = ((question.value as string[]) ?? []).filter(
      (value) => value !== choice.value,
    );
    const exclusive = (value: string) =>
      (
        question.choices.find((item: ItemValue) => item.value === value) as
          | { isExclusive?: boolean }
          | undefined
      )?.isExclusive === true;
    return exclusive(choice.value) || held.some(exclusive)
      ? [choice.value]
      : [choice.value, ...held];
  };

  it.each([1, 2, 3, 4])(
    "is written as it is seen, and its issue passes the check (%i)",
    { timeout: 30_000 },
    (start) => {
      seed = start * 7919;
      let completed = 0;
      for (let round = 0; round < 25; round++) {
        const definition = randomForm();
        const form = open(definition);
        const edits: unknown[] = [];
        for (let edit = 0; edit < 12; edit++) {
          const open = (form.model.getAllQuestions() as Question[]).filter(
            (question) => isIncluded(question) && !question.isReadOnly,
          );
          if (open.length === 0) break;
          const question = pick(open);
          edits.push([question.name, enter(question)]);
          normalizeInput(form.model);
          if (!oneIn(4)) continue;
          const shown = shownIn(form.model);
          const body = form.complete();
          if (body === undefined) continue;
          completed++;
          const stated = Object.fromEntries(
            Object.entries(statedIn(body)).map(([name, value]) => [
              name,
              seen(form.model.getQuestionByName(name), value),
            ]),
          );
          const context = JSON.stringify({ definition, edits }, null, 1);
          expect(check(definition, body), context).toEqual([]);
          expect(stated, context).toEqual(shown);
          break;
        }
      }
      expect(completed).toBeGreaterThan(10);
    },
  );
});

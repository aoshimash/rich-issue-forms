// The record of a form that changes an existing record (docs/form-definition.md,
// "Record forms"): the row of reference data that the record field selects, and
// the current values it gives to the fields that name one of its attributes.
// The form site, the body writer, and the issue check all take them from here,
// so that "current value" and "unchanged" mean the same in each.
import type { Question, QuestionSelectBase } from "survey-core";
import { createForm, type FormDefinition } from "./form";
import { normalizeText } from "./text";

type Values = Readonly<Record<string, unknown>>;

function elementsOf(definition: FormDefinition): Record<string, unknown>[] {
  const pages = Array.isArray(definition.pages) ? definition.pages : [];
  return (pages as { elements?: Record<string, unknown>[] }[]).flatMap(
    (page) => page.elements ?? [],
  );
}

export function fieldNames(definition: FormDefinition): string[] {
  return elementsOf(definition).map((element) => String(element.name));
}

// The attribute that gives the current value of each field that has one, by
// field name, in declaration order. Empty for a form without a record field.
export function trackedFields(definition: FormDefinition): Map<string, string> {
  const fields = new Map<string, string>();
  if (definition.recordField === undefined) return fields;
  for (const { name, currentValue } of elementsOf(definition)) {
    if (typeof name === "string" && typeof currentValue === "string") {
      fields.set(name, currentValue);
    }
  }
  return fields;
}

// The current value of each tracked field in the record that a value of the
// record field selects, by field name: normalized, `null` for an empty one.
// Undefined when it selects none.
export function currentValuesOf(
  definition: FormDefinition,
  value: unknown,
): Map<string, string | null> | undefined {
  const { recordField } = definition;
  if (recordField === undefined) return undefined;
  const field = elementsOf(definition).find(({ name }) => name === recordField);
  const row = ((field?.choices ?? []) as unknown[]).find(
    (choice): choice is Record<string, unknown> =>
      typeof choice === "object" &&
      choice !== null &&
      (choice as { value?: unknown }).value === value,
  );
  if (row === undefined) return undefined;
  const current = new Map<string, string | null>();
  for (const [name, attribute] of trackedFields(definition)) {
    current.set(
      name,
      comparable(Object.hasOwn(row, attribute) ? row[attribute] : null),
    );
  }
  return current;
}

// The same for the record that a set of field values selects.
export function currentValuesIn(
  definition: FormDefinition,
  values: Values,
): Map<string, string | null> | undefined {
  const { recordField } = definition;
  if (recordField === undefined || !Object.hasOwn(values, recordField)) {
    return undefined;
  }
  return currentValuesOf(definition, values[recordField]);
}

// A value of a tracked field as it is compared with its current value: text
// normalized (SPEC 6.3), and `null` for every empty value.
export function comparable(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = normalizeText(value);
  return normalized === "" ? null : normalized;
}

// The state a request describes: `values`, and the current value of each
// tracked field that `values` leaves out and that is shown in that state. The
// form site gives a hidden field no value.
//
// A current value that cannot be selected in that state is left out, because
// the form site leaves such a field empty, unless the record holds it without
// the requested changes. Then the changes rule it out, and the issue has to
// say what the field becomes: the value stays, and breaks a choice rule.
export function withCurrentValues(
  definition: FormDefinition,
  values: Values,
): Record<string, unknown> {
  const { state, unavailable } = fill(definition, values);
  if (unavailable.size > 0) {
    const held = withoutChanges(definition, values);
    for (const [name, value] of unavailable) {
      if (held[name] === value) state[name] = value;
    }
  }
  return state;
}

// The state without the requested changes: `values` without the tracked
// fields, and the current value of each that is shown and can be selected.
export function withoutChanges(
  definition: FormDefinition,
  values: Values,
): Record<string, unknown> {
  const tracked = trackedFields(definition);
  const others: Record<string, unknown> = Object.create(null);
  for (const name of Object.keys(values)) {
    if (!tracked.has(name)) others[name] = values[name];
  }
  return fill(definition, others).state;
}

// `values` with the current value of each tracked field that they leave out,
// that is then shown, and whose value can be selected; and the current values
// that are left out only because they cannot.
//
// A value filled in can show or hide other fields and choices, so the fields
// are filled one after another, in declaration order as the form site does it
// (src/record-form.ts), until nothing changes. Conditions that depend on each
// other in a circle end at the limit.
function fill(
  definition: FormDefinition,
  values: Values,
): { state: Record<string, unknown>; unavailable: Map<string, string> } {
  const state: Record<string, unknown> = Object.create(null);
  for (const name of Object.keys(values)) state[name] = values[name];
  const unavailable = new Map<string, string>();
  const current = currentValuesIn(definition, values);
  if (current === undefined) return { state, unavailable };
  const questions = createForm(
    forConditions(definition, values),
  ).getAllQuestions() as Question[];
  for (let round = 0; round <= questions.length; round++) {
    let moved = false;
    for (const question of questions) {
      const { name } = question;
      let value: unknown;
      if (Object.hasOwn(values, name)) {
        // Set again when the library removed it because a choice was not
        // offered before another field was filled.
        value = fieldValue(values[name]);
      } else {
        delete state[name];
        unavailable.delete(name);
        const own = current.get(name) ?? null;
        if (own !== null && isShown(question)) {
          if (isSelectable(question, own)) {
            state[name] = own;
            value = own;
          } else {
            unavailable.set(name, own);
          }
        }
      }
      if (sameValue(question.value, value)) continue;
      question.value = value;
      moved ||= sameValue(question.value, value);
    }
    if (!moved) break;
  }
  return { state, unavailable };
}

// The definition for deciding which fields and choices are shown under the
// values: without the other rows of the record field, which can be thousands,
// and without default values, which are not part of a request.
function forConditions(
  definition: FormDefinition,
  values: Values,
): FormDefinition {
  const { recordField } = definition;
  const pages = definition.pages as { elements?: Record<string, unknown>[] }[];
  return {
    ...definition,
    pages: pages.map((page) => ({
      ...page,
      elements: page.elements?.map((element) => {
        const { defaultValueExpression: _, ...rest } = element;
        if (element.name !== recordField) return rest;
        const choices = element.choices as { value?: unknown }[];
        return {
          ...rest,
          choices: choices.filter(
            ({ value }) => value === values[recordField as string],
          ),
        };
      }),
    })),
  };
}

function fieldValue(value: unknown): unknown {
  return typeof value === "string" ||
    (Array.isArray(value) && value.every((item) => typeof item === "string"))
    ? value
    : undefined;
}

function sameValue(held: unknown, value: unknown): boolean {
  return JSON.stringify(emptied(held)) === JSON.stringify(emptied(value));
}

function emptied(value: unknown): unknown {
  return value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
    ? null
    : value;
}

export function isShown(question: Question): boolean {
  return question.isVisible && question.isParentVisible;
}

export function isSelectable(question: Question, value: string): boolean {
  if (question.getType() !== "dropdown") return true;
  return (question as QuestionSelectBase).visibleChoices.some(
    (choice) => choice.value === value && choice.isEnabled,
  );
}

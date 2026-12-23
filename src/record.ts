// The record of a form that changes an existing record (docs/form-definition.md,
// "Record forms"): the row of reference data that the record field selects, and
// the current values it gives to the fields that name one of its attributes.
// The form site, the body writer, and the issue check all take them from here,
// so that "current value" and "unchanged" mean the same in each.
import type { ItemValue, Question, QuestionSelectBase } from "survey-core";
import {
  type FormDefinition,
  fieldElements,
  isSingleChoice,
} from "./definition";
import { createForm } from "./form";
import { isIncluded } from "./included";
import { parseNumber, ruleValue } from "./input-type";
import type { Row } from "./reference-data";
import { normalizeText } from "./text";

type Values = Readonly<Record<string, unknown>>;

// A current value: text, a choice, or a number; `null` for an empty one.
export type CurrentValue = string | number | null;

export function fieldNames(definition: FormDefinition): string[] {
  return fieldElements(definition).map(({ field }) => field.name);
}

// The attribute that gives the current value of each field that has one, by
// field name, in declaration order. Empty for a form without a record field.
export function trackedFields(definition: FormDefinition): Map<string, string> {
  const fields = new Map<string, string>();
  if (definition.recordField === undefined) return fields;
  for (const { field } of fieldElements(definition)) {
    if (field.currentValue !== undefined) {
      fields.set(field.name, field.currentValue);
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
): Map<string, CurrentValue> | undefined {
  const { recordField } = definition;
  if (recordField === undefined) return undefined;
  const record = fieldElements(definition).find(
    ({ field }) => field.name === recordField,
  );
  const row = record?.field.choices?.find(
    (choice) => typeof choice !== "string" && choice.value === value,
  ) as Row | undefined;
  if (row === undefined) return undefined;
  const numbers = new Set(
    fieldElements(definition)
      .filter(({ field }) => field.inputType === "number")
      .map(({ field }) => field.name),
  );
  const current = new Map<string, CurrentValue>();
  for (const [name, attribute] of trackedFields(definition)) {
    const own = comparable(
      Object.hasOwn(row, attribute) ? row[attribute] : null,
    );
    // The attributes of a row are strings.
    current.set(
      name,
      numbers.has(name) && typeof own === "string"
        ? (parseNumber(own) ?? null)
        : own,
    );
  }
  return current;
}

// The same for the record that a set of field values selects.
export function currentValuesIn(
  definition: FormDefinition,
  values: Values,
): Map<string, CurrentValue> | undefined {
  const { recordField } = definition;
  if (recordField === undefined || !Object.hasOwn(values, recordField)) {
    return undefined;
  }
  return currentValuesOf(definition, values[recordField]);
}

// A value of a tracked field as it is compared with its current value: text
// normalized (SPEC 6.3), and `null` for every empty value.
export function comparable(value: unknown): CurrentValue {
  if (typeof value === "number") return value;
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
): {
  state: Record<string, unknown>;
  unavailable: Map<string, string | number>;
} {
  const state: Record<string, unknown> = Object.create(null);
  for (const name of Object.keys(values)) state[name] = values[name];
  const unavailable = new Map<string, string | number>();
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
        value = ruleValue(question, fieldValue(values[name]));
      } else {
        delete state[name];
        unavailable.delete(name);
        const own = current.get(name) ?? null;
        if (own !== null && isIncluded(question)) {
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
  return {
    ...definition,
    pages: definition.pages.map((page) => ({
      ...page,
      elements: page.elements.map((field) => {
        const copy = { ...field };
        delete copy.defaultValueExpression;
        if (field.name === recordField) {
          copy.choices = field.choices?.filter(
            (choice) =>
              typeof choice !== "string" &&
              choice.value === values[recordField],
          );
        }
        return copy;
      }),
    })),
  };
}

function fieldValue(value: unknown): unknown {
  return typeof value === "string" ||
    typeof value === "number" ||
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

export function isSelectable(
  question: Question,
  value: string | number,
): boolean {
  if (!isSingleChoice(question.getType())) return true;
  const { choices, visibleChoices, allowCustomChoices } =
    question as QuestionSelectBase;
  const choice = choices.find((item) => item.value === value);
  if (choice === undefined) return allowCustomChoices === true;
  return (visibleChoices as ItemValue[]).includes(choice) && choice.isEnabled;
}

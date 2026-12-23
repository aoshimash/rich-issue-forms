// The values of a `text` field with `inputType` (SPEC 6.3: "Date", "Date and
// time", and "Number"). The form library and a browser's Date both read more
// than the notations below, such as 2026-02-31, so every value is checked
// here.
import type { Question } from "survey-core";
import { type FormDefinition, fieldElements } from "./definition";

export const INPUT_TYPES = ["date", "datetime-local", "number"] as const;
export type InputType = (typeof INPUT_TYPES)[number];

export function isInputType(value: unknown): value is InputType {
  return INPUT_TYPES.includes(value as InputType);
}

// `2026-12-24`, a day that exists.
export function isDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    exists(`${value}T00:00`)
  );
}

// `2026-12-24T14:30+09:00`.
export function isDateTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d[+-]([01]\d|2[0-3]):[0-5]\d$/.test(value) &&
    exists(localPart(value))
  );
}

function exists(minute: string): boolean {
  const date = new Date(`${minute}Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(minute);
}

// A date and time as the form's control holds it: without the UTC offset.
export function localPart(dateTime: string): string {
  return dateTime.slice(0, "2026-12-24T14:30".length);
}

// The value of a field as the conditions and rules of its form read it. The
// form site's control has no UTC offset, so neither have they.
export function ruleValue(question: Question, value: unknown): unknown {
  return question.inputType === "datetime-local" && typeof value === "string"
    ? localPart(value)
    : value;
}

// The number that a text states, such as one that the requester typed into
// GitHub's issue form or that a reference data file holds; undefined when it
// states none.
export function parseNumber(text: string): number | undefined {
  if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text)) return undefined;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
}

// The values of a completed form, with the requester's UTC offset at that time
// added to each date and time, which the browser's control leaves out.
export function withUtcOffsets(
  definition: FormDefinition,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const copy: Record<string, unknown> = Object.create(null);
  for (const name of Object.keys(values)) copy[name] = values[name];
  for (const { field } of fieldElements(definition)) {
    const value = copy[field.name];
    if (field.inputType === "datetime-local" && typeof value === "string") {
      copy[field.name] = value + utcOffset(new Date(value));
    }
  }
  return copy;
}

function utcOffset(local: Date): string {
  const minutes = -local.getTimezoneOffset();
  const two = (part: number) => String(Math.floor(part)).padStart(2, "0");
  const size = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${two(size / 60)}:${two(size % 60)}`;
}

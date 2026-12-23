// Gives a set of field values to a form's model without a browser. The writer
// (src/issue-body.ts) and the issue check (src/evaluate.ts) both use it, so
// that both decide on the same state of the form which fields are shown.
import type { Model, Question } from "survey-core";
import { ruleValue } from "./input-type";

export type HeldValue = string | number | string[];

// Gives the values to the library so that it evaluates every condition on
// them, and returns the names of the fields whose value it does not hold as
// given: a given value it dropped or changed, or a value where none was given.
//
// Assigning data runs the conditions once all values are in, and in that run
// the library clears a selected choice that becomes hidden, or disabled (the
// form site sets clearDisabledChoices). On a new model it also fills a field
// that has no value yet from its defaultValueExpression. Assigning the same
// data again starts from the state the previous run left: a choice that the
// values hide or disable is already hidden or disabled and is kept, and no
// field is filled. So the assignment is repeated until the library holds
// exactly the given values. Whatever it still does not hold is returned, so
// that it is reported instead of disappearing.
export function assignValues(
  form: Model,
  given: ReadonlyMap<string, HeldValue>,
): Set<string> {
  const data: Record<string, unknown> = Object.create(null);
  const names: string[] = [];
  for (const question of form.getAllQuestions() as Question[]) {
    const { name } = question;
    names.push(name);
    if (given.has(name)) data[name] = ruleValue(question, given.get(name));
  }
  const differing = () =>
    new Set(names.filter((name) => !same(form.getValue(name), data[name])));
  // When the values never settle, the library drops values in turn, so the
  // state the rules are evaluated in depends on when the loop stops. The
  // number of rounds is even, so that it does not depend on the number of
  // unrelated fields, and every field that differed in either of the last
  // two rounds is returned.
  const limit = names.length + 1 + ((names.length + 1) % 2);
  let previous = new Set<string>();
  let left = new Set(names);
  for (let round = 0; round < limit && left.size > 0; round++) {
    previous = left;
    form.data = data;
    left = differing();
  }
  return left.size === 0 ? left : new Set([...previous, ...left]);
}

function same(held: unknown, given: unknown): boolean {
  if (!Array.isArray(given)) return held === given;
  return (
    Array.isArray(held) &&
    held.length === given.length &&
    held.every((item, index) => item === given[index])
  );
}

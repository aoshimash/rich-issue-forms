import type {
  ItemValue,
  Model,
  Question,
  QuestionSelectBase,
  SurveyValidator,
} from "survey-core";
import { CheckValidator } from "./custom-check";
import { areCustomEntries } from "./custom-choice";
import { namedChoices } from "./custom-entries";
import {
  type ChoiceFieldType,
  type FormDefinition,
  isChoiceType,
  isMultipleChoice,
} from "./definition";
import { createForm } from "./form";
import { isIncluded } from "./included";
import { type InputType, isDate, isDateTime, localPart } from "./input-type";
import {
  currentValuesIn,
  fieldNames,
  trackedFields,
  withCurrentValues,
  withoutChanges,
} from "./record";
import { SchemaValidator } from "./schema-validator";

// The rules a violation can name. docs/issue-check-rules.md says what each
// one means; issue consumers read these identifiers, so they do not change.
export const rules = [
  "unknown-field",
  "not-included",
  "value-type",
  "invalid-date",
  "line-break",
  "not-a-choice",
  "invalid-custom-choice",
  "hidden-choice",
  "disabled-choice",
  "repeated-choice",
  "exclusive-choice",
  "value-not-held",
  "required",
  "range",
  "regex",
  "expression",
  "check",
  "pattern",
  "length",
  "no-change",
] as const;

export type Rule = (typeof rules)[number];

export interface Violation {
  field: string;
  rule: Rule;
  // For the rule `check`: the check name (docs/custom-checks.md).
  check?: string;
}

// Evaluates a set of field values against a form definition, without a
// browser, and returns the violations; none means the values pass.
//
// `values` has the shape of the `fields` member of an issue body's data block
// (SPEC 6.3): one member per field name, whose value is `null` for an empty
// value. A member that is absent is an empty value too. A member for a field
// that is not an included field under the values is a violation even when it
// is `null`, so a reader leaves out what SPEC 6.3 reads as absent. The values
// are untrusted: they are compared and assigned as data, never evaluated.
//
// Violations come in the order in which the definition declares the fields,
// then unknown field names in the order of `values`, each field and rule at
// most once; the rule `check` once per field and check name. Throws, rather
// than passing the values, when the definition uses a validator outside the
// supported subset, or a custom check throws, returns something other than
// true or false, or is not loaded (src/custom-check.ts).
//
// In a form that changes a record (docs/form-definition.md, "Record forms"),
// when `values` selects one, an absent member of a field with a current value
// is not an empty value but the current value. The issue does not state it, so
// only violations that the requested changes cause are reported for such a
// field, not those that are there without them (decision 46).
export function evaluate(
  definition: FormDefinition,
  values: Readonly<Record<string, unknown>>,
): Violation[] {
  const current = currentValuesIn(definition, values);
  if (current === undefined) {
    const violations = evaluateValues(definition, values);
    const { recordField } = definition;
    if (recordField === undefined || typeof values[recordField] !== "string") {
      return violations;
    }
    // A record that no longer exists: what the issue does not state about it
    // is not known.
    const tracked = trackedFields(definition);
    return violations.filter(
      ({ field }) => !tracked.has(field) || Object.hasOwn(values, field),
    );
  }
  const found = evaluateValues(
    definition,
    withCurrentValues(definition, values),
  );
  const unstated = ({ field }: Violation) =>
    current.has(field) && !Object.hasOwn(values, field);
  let reported = found;
  if (found.some(unstated)) {
    const before = new Set(
      evaluateValues(definition, withoutChanges(definition, values)).map(
        violationKey,
      ),
    );
    reported = found.filter(
      (violation) =>
        !unstated(violation) || !before.has(violationKey(violation)),
    );
  }
  if ([...current.keys()].some((name) => Object.hasOwn(values, name))) {
    return reported;
  }
  return withNoChange(definition, reported);
}

// Adds the violation `no-change` of the record field, in declaration order.
function withNoChange(
  definition: FormDefinition,
  violations: Violation[],
): Violation[] {
  const field = definition.recordField as string;
  const names = fieldNames(definition);
  const upToField = new Set(names.slice(0, names.indexOf(field) + 1));
  const before = violations.filter((violation) =>
    upToField.has(violation.field),
  );
  const after = violations.filter(
    (violation) => !upToField.has(violation.field),
  );
  return [...before, { field, rule: "no-change" }, ...after];
}

function violationKey({ field, rule, check }: Violation): string {
  return JSON.stringify([field, rule, check]);
}

function evaluateValues(
  definition: FormDefinition,
  values: Readonly<Record<string, unknown>>,
): Violation[] {
  const form = createForm(definition);
  const questions = form.getAllQuestions() as Question[];
  const byName = new Map(
    questions.map((question) => [question.name, question]),
  );
  const found = new Violations();

  // The values whose JSON type fits their field are given to the library; any
  // other is reported, and left out so that the library does not read it. So
  // is a date that does not exist or is not in the notation of SPEC 6.3.
  const assigned = new Map<string, HeldValue>();
  for (const question of questions) {
    if (!Object.hasOwn(values, question.name)) continue;
    const value = values[question.name];
    if (value === null) continue;
    if (!hasValueType(question, value) || !isValidDate(question, value)) {
      continue;
    }
    // The form site's control, and so its rules, have no UTC offset.
    assigned.set(
      question.name,
      inputTypeOf(question) === "datetime-local"
        ? localPart(value as string)
        : value,
    );
  }
  for (const name of Object.keys(values)) {
    if (!byName.has(name)) found.add(name, "unknown-field");
  }

  const notHeld = assign(
    form,
    questions.map((question) => question.name),
    assigned,
  );

  for (const question of questions) {
    const name = question.name;
    if (notHeld.has(name)) found.add(name, "value-not-held");
    if (!Object.hasOwn(values, name)) {
      if (isIncluded(question)) checkRules(question, found);
      continue;
    }
    // A hidden field takes no input; none of its other rules applies.
    if (!isIncluded(question)) {
      found.add(name, "not-included");
      continue;
    }
    const value = values[name];
    if (value !== null && !assigned.has(name)) {
      found.add(
        name,
        hasValueType(question, value) ? "invalid-date" : "value-type",
      );
      continue;
    }
    if (typeof value === "string" && question.getType() === "text") {
      if (/[\n\r]/.test(value)) found.add(name, "line-break");
    }
    if (isChoiceField(question) && value !== null) {
      checkChoices(question, value as string | string[], found);
    }
    checkRules(question, found);
  }

  return found.list(questions);
}

class Violations {
  private readonly byField = new Map<string, Set<Rule>>();
  // The failing check names of each field, in the order of the first
  // validator of the field that names each.
  private readonly checksByField = new Map<string, string[]>();

  add(field: string, rule: Rule) {
    let set = this.byField.get(field);
    if (set === undefined) {
      set = new Set();
      this.byField.set(field, set);
    }
    set.add(rule);
  }

  addChecks(field: string, names: string[]) {
    if (names.length === 0) return;
    this.add(field, "check");
    this.checksByField.set(field, names);
  }

  // Declared fields first, in declaration order; unknown names keep the order
  // in which they were added. Rules in the order of `rules`.
  list(questions: Question[]): Violation[] {
    // A name the definition declares twice is listed once.
    const declared = [...new Set(questions.map((question) => question.name))];
    const unknown = [...this.byField.keys()].filter(
      (name) => !declared.includes(name),
    );
    return [...declared, ...unknown].flatMap((field) => {
      const set = this.byField.get(field);
      if (set === undefined) return [];
      return rules
        .filter((rule) => set.has(rule))
        .flatMap((rule): Violation[] =>
          rule === "check"
            ? (this.checksByField.get(field) ?? []).map((check) => ({
                field,
                rule,
                check,
              }))
            : [{ field, rule }],
        );
    });
  }
}

type HeldValue = string | number | string[];

function inputTypeOf(question: Question): InputType | undefined {
  return question.getType() === "text" ? question.inputType : undefined;
}

function isValidDate(question: Question, value: HeldValue): boolean {
  switch (inputTypeOf(question)) {
    case "date":
      return isDate(value);
    case "datetime-local":
      return isDateTime(value);
    default:
      return true;
  }
}

function hasValueType(question: Question, value: unknown): value is HeldValue {
  if (inputTypeOf(question) === "number") return Number.isFinite(value);
  if (isMultipleChoice(question.getType())) {
    return (
      Array.isArray(value) && value.every((item) => typeof item === "string")
    );
  }
  return typeof value === "string";
}

function isChoiceField(question: Question): question is QuestionSelectBase {
  return isChoiceType(question.getType());
}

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
function assign(
  form: Model,
  names: string[],
  values: Map<string, HeldValue>,
): Set<string> {
  const data: Record<string, unknown> = Object.create(null);
  for (const [name, value] of values) data[name] = value;
  const differing = () =>
    new Set(
      names.filter((name) => !same(form.getValue(name), values.get(name))),
    );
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

function same(held: unknown, given: HeldValue | undefined): boolean {
  if (given === undefined) return held === undefined;
  if (!Array.isArray(given)) return held === given;
  return (
    Array.isArray(held) &&
    held.length === given.length &&
    held.every((item, index) => item === given[index])
  );
}

// The constraints the form site applies only in the UI (docs/form-definition.md):
// a value among the choices, not hidden, not disabled, no repetition, and an
// exclusive choice alone. They apply to a read-only field too.
function checkChoices(
  question: QuestionSelectBase,
  value: string | string[],
  found: Violations,
) {
  const name = question.name;
  const elements = typeof value === "string" ? [value] : value;
  const visible = question.visibleChoices as ItemValue[];
  const custom = question.allowCustomChoices === true;
  for (const element of elements) {
    const declared = (question.choices as ItemValue[]).find(
      (item) => item.value === element,
    );
    if (declared === undefined) {
      if (!custom) found.add(name, "not-a-choice");
      // By identity: the library adds a hidden choice that is the value of a
      // field with custom entries to the visible ones, as an entry.
    } else if (!visible.includes(declared)) {
      found.add(name, "hidden-choice");
    } else if (!declared.isEnabled) {
      found.add(name, "disabled-choice");
    }
  }
  if (
    custom &&
    !areCustomEntries(
      elements,
      question.getType() as ChoiceFieldType,
      namedChoices(question),
    )
  ) {
    found.add(name, "invalid-custom-choice");
  }
  if (new Set(elements).size !== elements.length) {
    found.add(name, "repeated-choice");
  }
  const exclusive = elements.some(
    (element) =>
      (
        visible.find((item) => item.value === element) as
          | { isExclusive?: boolean }
          | undefined
      )?.isExclusive === true,
  );
  if (exclusive && new Set(elements).size > 1) {
    found.add(name, "exclusive-choice");
  }
}

// The rules the library evaluates: isRequired, requiredIf, and the
// validators. The library decides whether they apply (not on a read-only
// field) and whether they fail; the failing validators are then told apart by
// running each one alone, the way the library runs them.
function checkRules(question: Question, found: Violations) {
  question.validate(true);
  // The library's error for an entry that is the value of its choice "Other",
  // which checkChoices reports.
  const errors = question.errors.filter(
    (error) => error.getErrorType() !== "otherempty",
  );
  if (errors.length === 0) return;
  if (errors.some((error) => error.getErrorType() === "required")) {
    found.add(question.name, "required");
    return;
  }
  const failing = question
    .getValidators()
    .filter((validator) => fails(question, validator));
  const outOfRange = question.isValueLessMin || question.isValueGreaterMax;
  if (outOfRange) found.add(question.name, "range");
  if (failing.length + (outOfRange ? 1 : 0) !== errors.length) {
    throw new Error(
      `field "${question.name}": the library reported ${errors.length} error(s) that its validators do not account for`,
    );
  }
  const validators = question.getValidators();
  const checks = new Set<string>();
  for (const validator of failing) {
    const rule = ruleOf(validator);
    if (rule === "check") checks.add((validator as CheckValidator).check);
    else found.add(question.name, rule);
  }
  // In the order of the first validator that names each check, failing or not.
  const first = (name: string) =>
    validators.findIndex(
      (validator) =>
        validator instanceof CheckValidator && validator.check === name,
    );
  found.addChecks(
    question.name,
    [...checks].sort((a, b) => first(a) - first(b)),
  );
}

function fails(question: Question, validator: SurveyValidator): boolean {
  const result = validator.validateOnCallback(
    question.validatedValue,
    () => {},
    question.getValidatorTitle(),
    question.getDataFilteredProperties(),
  );
  return result?.error != null;
}

function ruleOf(validator: SurveyValidator): Rule {
  const type = validator.getType();
  if (type === "regexvalidator") return "regex";
  if (type === "expressionvalidator") return "expression";
  if (type === "checkvalidator") return "check";
  if (type === "customentryvalidator") return "invalid-custom-choice";
  if (validator instanceof SchemaValidator) return validator.rule;
  throw new Error(`unsupported validator "${type}"`);
}

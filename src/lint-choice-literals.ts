// The check of the values that conditions and expressions compare a choice field
// with (docs/form-definition.md, Expressions).
import {
  ArrayOperand,
  BinaryOperand,
  Const,
  FunctionOperand,
  Helpers,
  type Operand,
  UnaryOperand,
  Variable,
} from "survey-core";
import { isMultipleChoice } from "./definition";
import type { ExpressionScope, OutlinedFields } from "./form-outline";
import type { Path, Reporter } from "./lint-rules";

// Up to how many choices a finding names.
const NAMED_CHOICES = 10;

// Reports each literal that a choice field is compared with and that none of
// its choices has as its value: the comparison then never holds, or always.
export function checkChoiceLiterals(
  ast: Operand,
  path: Path,
  scope: ExpressionScope,
  fields: OutlinedFields,
  reporter: Reporter,
): void {
  const reported = new Set<string>();
  for (const { name, literal, part } of comparisonsIn(ast)) {
    const choices = choicesOf(name, scope, fields);
    if (choices === undefined || choices.size === 0) continue;
    const { type = "" } = fields.get(name) ?? {};
    const inPart = part && !isMultipleChoice(type);
    if ([...choices].some((choice) => matches(choice, literal, inPart)))
      continue;
    const finding = `{${name}} is compared with "${literal}", which is not the value of ${name === "item" ? "a choice of this field" : `a choice of "${name}"`}`;
    if (reported.has(finding)) continue;
    reported.add(finding);
    const named =
      choices.size <= NAMED_CHOICES
        ? `; the values are ${[...choices].join(", ")}`
        : "";
    reporter.report("unknown-choice-value", path, finding + named);
  }
}

// The values that a reference can have, if they are known.
function choicesOf(
  name: string,
  scope: ExpressionScope,
  fields: OutlinedFields,
): ReadonlySet<string> | undefined {
  if (name === "item") return scope.itemValues;
  const field = fields.get(name);
  return field?.custom ? undefined : field?.choiceValues;
}

interface Comparison {
  name: string;
  literal: string | number;
  // Whether the operator looks for a part of the value of a single choice.
  part: boolean;
}

function* comparisonsIn(operand: unknown): Generator<Comparison> {
  if (operand instanceof UnaryOperand) {
    yield* comparisonsIn(operand.expression);
  } else if (operand instanceof FunctionOperand) {
    for (const value of operand.paramValues) yield* comparisonsIn(value);
  } else if (operand instanceof ArrayOperand) {
    for (const value of operand.values) yield* comparisonsIn(value);
  } else if (operand instanceof BinaryOperand) {
    const { leftOperand: left, rightOperand: right, operator } = operand;
    yield* comparisonsIn(left);
    yield* comparisonsIn(right);
    if (operand.isConjunction) return;
    if (EITHER_SIDE.includes(operator)) {
      yield* compared(left, right, false);
      yield* compared(right, left, false);
    } else if (WHOLE.includes(operator)) {
      yield* compared(left, right, false);
    } else if (PART.includes(operator)) {
      yield* compared(left, right, true);
      if (left instanceof ArrayOperand) yield* compared(right, left, false);
    }
  }
}

const EITHER_SIDE = ["equal", "notequal"];
const WHOLE = ["anyof", "noneof"];
// On a single choice, which is a text, the library looks for a part of it.
const PART = ["contains", "notcontains", "allof"];

function* compared(
  reference: unknown,
  other: unknown,
  part: boolean,
): Generator<Comparison> {
  if (!(reference instanceof Variable)) return;
  for (const operand of other instanceof ArrayOperand
    ? other.values
    : [other]) {
    if (!(operand instanceof Const) || operand instanceof Variable) continue;
    const literal: unknown = operand.correctValue;
    if (typeof literal === "number" || (typeof literal === "string" && literal))
      yield { name: reference.variable, literal, part };
  }
}

function matches(
  choice: string,
  literal: string | number,
  part: boolean,
): boolean {
  return (
    Helpers.isTwoValueEquals(choice, literal) ||
    (part &&
      String(choice).toLowerCase().includes(String(literal).toLowerCase()))
  );
}

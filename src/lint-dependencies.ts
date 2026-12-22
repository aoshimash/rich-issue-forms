// The checks of the fields that depend on other fields
// (docs/form-definition.md, Dependent fields).
import {
  ArrayOperand,
  BinaryOperand,
  ConditionsParser,
  Const,
  type Operand,
  UnaryOperand,
  Variable,
} from "survey-core";
import type { Dependency, FormOutline, OutlinedField } from "./form-outline";
import type { Reporter } from "./lint-rules";
import { isRecord, type UnknownRecord } from "./lint-values";

// The references of a field that make it depend on other fields
// (docs/form-definition.md, Dependent fields). Its own `visibleIf`, which is
// how it waits for them, and its `enableIf` are not among them.
export function dependenciesOf(field: UnknownRecord): Dependency[] {
  const dependencies: Dependency[] = [];
  const add = (via: string, value: unknown) => {
    if (typeof value === "string")
      dependencies.push({ via, names: fieldReferences(value) });
  };
  add("choicesVisibleIf", field.choicesVisibleIf);
  if (Array.isArray(field.choices)) {
    for (const choice of field.choices) {
      if (!isRecord(choice)) continue;
      add("a choice's visibleIf", choice.visibleIf);
      add("a choice's enableIf", choice.enableIf);
    }
  }
  add("defaultValueExpression", field.defaultValueExpression);
  add("requiredIf", field.requiredIf);
  if (Array.isArray(field.validators)) {
    for (const validator of field.validators) {
      if (!isRecord(validator)) continue;
      if (validator.type === "expression")
        add("an expression validator", validator.expression);
      if (validator.type === "check" && Array.isArray(validator.fields)) {
        dependencies.push({
          via: "a check validator's fields",
          names: validator.fields.filter(
            (name: unknown): name is string => typeof name === "string",
          ),
        });
      }
    }
  }
  return dependencies;
}

export function checkDependencies(
  outline: FormOutline,
  reporter: Reporter,
): void {
  for (const field of outline.fields.values()) {
    checkDependent(field, outline, reporter);
  }
}

// docs/form-definition.md, Dependent fields. Only references to fields of
// the form with `isRequired: true` count; an expression that cannot be
// parsed has already been reported and counts for nothing.
function checkDependent(
  field: OutlinedField,
  { fields, recordField }: FormOutline,
  reporter: Reporter,
): void {
  const { path, visibleIf } = field;
  const dependencies = [...field.dependencies];
  if (field.currentValue !== undefined && recordField !== undefined) {
    dependencies.push({ via: "currentValue", names: [recordField] });
  }
  const samePage = new Map<string, string[]>();
  const laterPage = new Map<string, string[]>();
  for (const { via, names } of dependencies) {
    for (const name of names) {
      const other = fields.get(name);
      if (other === undefined || other === field || !other.required) continue;
      const into =
        other.page === field.page
          ? samePage
          : other.page > field.page
            ? laterPage
            : undefined;
      if (into === undefined) continue;
      const vias = into.get(name) ?? [];
      if (!vias.includes(via)) vias.push(via);
      into.set(name, vias);
    }
  }
  if (laterPage.size > 0) {
    reporter.report(
      "dependency-on-later-page",
      path,
      `"${field.name}" depends on ${describeDependencies(laterPage)}, on a later page, which the requester answers after this one; move "${field.name}" to that page or a later one`,
    );
  }
  const guarded =
    visibleIf === undefined ? new Set<string>() : guards(visibleIf);
  const unguarded = new Map(
    [...samePage].filter(([name]) => !guarded.has(name)),
  );
  if (unguarded.size === 0) return;
  const terms = [...unguarded.keys()].map((name) => `{${name}} notempty`);
  const suggestion =
    visibleIf === undefined
      ? terms.join(" and ")
      : `${terms.join(" and ")} and (${visibleIf})`;
  reporter.report(
    "dependent-field-not-hidden",
    visibleIf === undefined ? path : [...path, "visibleIf"],
    `"${field.name}" depends on ${describeDependencies(unguarded)}, on the same page, and ${visibleIf === undefined ? "has no visibleIf to hide it" : "its visibleIf does not hide it"} until ${unguarded.size === 1 ? "that field is" : "those fields are"} answered; for example, visibleIf: "${suggestion}"`,
  );
}

// `"a" (defaultValueExpression) and "b" (requiredIf, choicesVisibleIf)`.
function describeDependencies(dependencies: Map<string, string[]>): string {
  const parts = [...dependencies].map(
    ([name, vias]) => `"${name}" (${vias.join(", ")})`,
  );
  return parts.length <= 1
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

function parse(expression: string): Operand | undefined {
  return new ConditionsParser().parseExpression(expression) ?? undefined;
}

// The names in `{name}` references of an expression, other than `{item}` and
// `{$item.<attribute>}`. None when it cannot be parsed.
function fieldReferences(expression: string): string[] {
  const ast = parse(expression);
  if (ast === undefined) return [];
  const operands: Operand[] = [];
  ast.addOperandsToList(operands);
  return operands
    .filter((operand) => operand instanceof Variable)
    .map((operand) => (operand as Variable).variable)
    .filter((name) => name !== "item" && !name.startsWith("$item."));
}

// A literal that no empty value equals or contains: a string other than ""
// or a number.
function isNonEmptyLiteral(operand: unknown): boolean {
  if (!(operand instanceof Const) || operand instanceof Variable) return false;
  const value = operand.correctValue;
  return (
    (typeof value === "string" && value !== "") || typeof value === "number"
  );
}

// The fields a condition is false for while they are empty, decided from how
// it is written (docs/form-definition.md, Dependent fields): `{a} notempty`;
// `{a} = x` and `x = {a}`, `{a} contains x`, where x is a non-empty literal;
// `{a} anyof [...]` and `{a} allof [...]` over non-empty literals; any operand
// of `and`; every operand of `or`. Anything else hides no field. Nothing is
// evaluated.
export function guards(condition: string): Set<string> {
  const ast = parse(condition);
  return ast === undefined ? new Set() : guardsOf(ast);
}

function guardsOf(operand: Operand): Set<string> {
  if (operand instanceof UnaryOperand) {
    const inner = operand.expression;
    return operand.operator === "notempty" && inner instanceof Variable
      ? new Set([inner.variable])
      : new Set();
  }
  if (!(operand instanceof BinaryOperand)) return new Set();
  const left: unknown = operand.leftOperand;
  const right: unknown = operand.rightOperand;
  if (operand.isConjunction) {
    const a = guardsOf(left as Operand);
    const b = guardsOf(right as Operand);
    return operand.conjunction === "and"
      ? new Set([...a, ...b])
      : new Set([...a].filter((name) => b.has(name)));
  }
  switch (operand.operator) {
    case "equal":
      if (left instanceof Variable && isNonEmptyLiteral(right))
        return new Set([left.variable]);
      if (right instanceof Variable && isNonEmptyLiteral(left))
        return new Set([right.variable]);
      return new Set();
    case "contains":
      return left instanceof Variable && isNonEmptyLiteral(right)
        ? new Set([left.variable])
        : new Set();
    case "anyof":
    case "allof":
      return left instanceof Variable &&
        right instanceof ArrayOperand &&
        right.values.length > 0 &&
        right.values.every(isNonEmptyLiteral)
        ? new Set([left.variable])
        : new Set();
    default:
      return new Set();
  }
}

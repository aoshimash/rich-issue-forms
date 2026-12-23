// The checks of what a form definition's expressions and `check` validators
// refer to (docs/form-definition.md, Expressions; docs/custom-checks.md).
import {
  ConditionsParser,
  FunctionOperand,
  type Operand,
  Variable,
} from "survey-core";
import type {
  CheckFields,
  ExpressionScope,
  FormOutline,
  OutlinedExpression,
  OutlinedFields,
} from "./form-outline";
import { checkChoiceLiterals } from "./lint-choice-literals";
import type { Path, Reporter } from "./lint-rules";

const FUNCTIONS = ["iif"];

export function checkReferences(
  { expressions, checkFields, fields }: FormOutline,
  reporter: Reporter,
): void {
  for (const expression of expressions) {
    checkExpression(expression, fields, reporter);
  }
  for (const named of checkFields) checkCheckFields(named, fields, reporter);
}

// Parses the expression with the library's parser and checks what it
// calls, refers to, and compares choice fields with. Nothing is evaluated.
function checkExpression(
  { text, path, scope }: OutlinedExpression,
  fields: OutlinedFields,
  reporter: Reporter,
): void {
  const parser = new ConditionsParser();
  const ast = parser.parseExpression(text);
  if (!ast) {
    const at = parser.error?.at;
    reporter.report(
      "expression-syntax",
      path,
      `the expression cannot be parsed${at === undefined ? "" : ` (at character ${at + 1})`}: ${text}`,
    );
    return;
  }
  const operands: Operand[] = [];
  ast.addOperandsToList(operands);
  for (const operand of operands) {
    if (operand instanceof FunctionOperand) {
      if (!FUNCTIONS.includes(operand.functionName)) {
        reporter.report(
          "unsupported-function",
          path,
          `function "${operand.functionName}" is not supported; the only supported function is iif`,
        );
      }
    } else if (operand instanceof Variable) {
      checkReference(operand.variable, path, scope, fields, reporter);
    }
  }
  checkChoiceLiterals(ast, path, scope, fields, reporter);
}

function checkReference(
  name: string,
  path: Path,
  scope: ExpressionScope,
  fields: OutlinedFields,
  reporter: Reporter,
): void {
  if (name === "item") {
    if (!scope.item) {
      reporter.report(
        "misplaced-item-reference",
        path,
        "{item} may be used only in choicesVisibleIf",
      );
    }
    return;
  }
  if (name.startsWith("$item.")) {
    const attribute = name.slice("$item.".length);
    if (scope.attributes === undefined) {
      reporter.report(
        "misplaced-item-reference",
        path,
        `{${name}} may be used only in the choicesVisibleIf of a field with referenceData`,
      );
    } else if (
      scope.attributes !== "unknown" &&
      !scope.attributes.has(attribute)
    ) {
      reporter.report(
        "unknown-attribute",
        path,
        `{${name}} does not refer to an attribute of the field's reference data`,
      );
    }
    return;
  }
  if (!fields.has(name)) {
    reporter.report(
      "unknown-reference",
      path,
      `{${name}} does not refer to a field of this form`,
    );
  }
}

function checkCheckFields(
  { names, owner }: CheckFields,
  fields: OutlinedFields,
  reporter: Reporter,
): void {
  const seen = new Set<string>();
  for (const { name, path } of names) {
    if (!fields.has(name)) {
      reporter.report(
        "unknown-reference",
        path,
        `"${name}" is not the name of a field of the form`,
      );
    } else if (name === owner) {
      reporter.report(
        "check-own-field",
        path,
        `"${name}" is the field the validator is on, whose value the check always receives`,
      );
    } else if (seen.has(name)) {
      reporter.report(
        "duplicate-check-field",
        path,
        `"${name}" is already named in these fields`,
      );
    }
    seen.add(name);
  }
}

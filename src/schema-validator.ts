// The validator that carries a JSON Schema rule of a `text` or `comment` field,
// or of a choice field that takes custom entries,
// (docs/json-schema.md): `pattern`, or `minLength` and `maxLength`. Only the
// merge of a schema into a form definition (src/json-schema.ts) adds it; a
// form definition cannot declare it. Registered with the form library like
// the `check` validator, so that it runs where and when a field's other
// validators run, in the form site and in the issue check.
import {
  CustomError,
  Serializer,
  SurveyValidator,
  surveyLocalization,
  ValidatorResult,
} from "survey-core";
import { compilePattern, lengthOf } from "./json-schema";
import { message } from "./messages";

export class SchemaValidator extends SurveyValidator {
  getType(): string {
    return "schemavalidator";
  }

  get pattern(): string | undefined {
    return this.getPropertyValue("pattern");
  }

  set pattern(pattern: string | undefined) {
    this.setPropertyValue("pattern", pattern);
  }

  get minLength(): number | undefined {
    return this.getPropertyValue("minLength");
  }

  set minLength(length: number | undefined) {
    this.setPropertyValue("minLength", length);
  }

  get maxLength(): number | undefined {
    return this.getPropertyValue("maxLength");
  }

  set maxLength(length: number | undefined) {
    this.setPropertyValue("maxLength", length);
  }

  // Which rule this validator carries, for the issue check's violations.
  get rule(): "pattern" | "length" {
    return this.pattern === undefined ? "length" : "pattern";
  }

  // An empty value passes, as with a `regex` validator: requiredness is
  // `required`'s. Of an array, every element has to pass.
  validate(value: unknown, name?: string): ValidatorResult {
    const values = Array.isArray(value) ? value : [value];
    if (values.every((item) => this.passes(item)))
      return null as unknown as ValidatorResult;
    return new ValidatorResult(
      value,
      new CustomError(this.getErrorText(name ?? ""), this.errorOwner as never),
    );
  }

  private passes(value: unknown): boolean {
    if (typeof value !== "string" || value === "") return true;
    if (this.pattern !== undefined)
      return compilePattern(this.pattern).test(value);
    const length = lengthOf(value);
    return (
      (this.minLength === undefined || length >= this.minLength) &&
      (this.maxLength === undefined || length <= this.maxLength)
    );
  }

  // Without a `text` (from the field's `patternText`), a message of the form
  // site's own, in the display locale.
  getDefaultErrorText(): string {
    const locale = this.getLocale() || surveyLocalization.defaultLocale;
    if (this.pattern !== undefined) return message("schemaPattern", locale);
    const { minLength, maxLength } = this;
    if (minLength !== undefined && maxLength !== undefined)
      return message("schemaLength", locale)
        .replace("{min}", String(minLength))
        .replace("{max}", String(maxLength));
    if (minLength !== undefined)
      return message("schemaMinLength", locale).replace(
        "{min}",
        String(minLength),
      );
    return message("schemaMaxLength", locale).replace(
      "{max}",
      String(maxLength),
    );
  }
}

if (!Serializer.findClass("schemavalidator")) {
  Serializer.addClass(
    "schemavalidator",
    [
      { name: "pattern" },
      { name: "minLength:number" },
      { name: "maxLength:number" },
    ],
    () => new SchemaValidator(),
    "surveyvalidator",
  );
}

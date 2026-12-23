import { RegexValidator, Serializer, type ValidatorResult } from "survey-core";

// The library matches a value that is a list entry by entry, and then once
// more as one text joined by commas, which an expression for one entry, such
// as `^[a-z0-9-]+$`, does not match. This one checks the entries only.
class EntryRegexValidator extends RegexValidator {
  override validate(
    value: unknown,
    name?: string,
    properties?: unknown,
  ): ValidatorResult {
    if (!Array.isArray(value)) return super.validate(value, name, properties);
    // The library reads no result as a match, though its type leaves that out.
    return value
      .map((entry) => super.validate(entry, name, properties))
      .find((result) => result) as ValidatorResult;
  }
}

Serializer.overrideClassCreator(
  "regexvalidator",
  () => new EntryRegexValidator(),
);

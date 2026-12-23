# JSON Schema

How a form definition refers to a JSON Schema file, which keywords of the schema are read, how they combine with the form's own rules, and how the form site, the issue check, and the linter apply them. Readers: form authors who keep a JSON Schema for the data an issue is later turned into, the skill that writes form definitions, and whoever implements the linter, the form site, and the issue check. The reasons for this format are in [docs/decisions.md](decisions.md), entry 45.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology). Field types and properties are named as in [form-definition.md](form-definition.md).

## What it is for

A form's values are often checked again after the issue exists, against a JSON Schema for the data they become. A form definition MAY name that schema. The schema's rules for the form's fields then apply **in addition to** the form's own rules, in the form site and in the issue check, so that the form does not restate them and cannot drift from them.

The form definition stays the source of everything else: pages, `visibleIf`, `requiredIf`, `enableIf`, `defaultValueExpression`, choices and their labels, reference data, `regex`, `expression`, and `check` validators, translations, and messages. The schema adds rules; it does not replace or change any property of the form definition.

## Files

Each JSON Schema file is one JSON file in the `schemas` directory next to the `forms` directory that holds the form definitions. Its name is its *JSON Schema name* followed by `.json`. A JSON Schema name MUST match `^[a-z0-9]+(-[a-z0-9]+)*$`, the pattern of a form ID ([site-definition.md](site-definition.md#identifiers)).

A form definition names its schema with the survey property `schema`:

| Property | Required | Value |
| --- | --- | --- |
| `schema` | No | A JSON Schema name. The form's fields are checked against `schemas/<schema>.json` |

```yaml
formId: new-environment
schema: environment-request
```

More than one form MAY name the same schema. The file MUST be valid JSON (RFC 8259) and MUST NOT have the same member name twice in one object.

## Supported keywords

The schema describes the data block's `fields` member ([SPEC 6.3](../SPEC.md#63-issue-body-format)): an object with one member per field, named by the field's `name`. Only the keywords below are supported, at the places below. Any other keyword, or a supported keyword at another place, MUST be reported by the linter: a rule of the schema is never left unapplied without notice. The annotations `$comment`, `title`, `description` (strings), and `examples` (an array) are accepted wherever a schema object is, and carry no rule.

**Root.** An object with:

| Keyword | Value |
| --- | --- |
| `$schema` | One of `https://json-schema.org/draft/2020-12/schema`, `https://json-schema.org/draft/2019-09/schema`, `http://json-schema.org/draft-07/schema#`, `http://json-schema.org/draft-06/schema#`, `http://json-schema.org/draft-04/schema#`. The supported keywords mean the same in each |
| `$id` | A string. Not read |
| `type` | `"object"` |
| `properties` | An object whose members describe properties, below. A property describes the field of the same `name` |
| `required` | An array of property names |
| `additionalProperties` | `true` or `false` |

**Property.** An object with:

| Keyword | Value | Field types |
| --- | --- | --- |
| `type` | A type name or an array of them, among `"string"`, `"number"`, `"array"`, and `"null"` | All. A `text` field with `inputType: number` needs `"number"` among them, any other `text`, `comment`, `dropdown`, or `radiogroup` field `"string"`, a `checkbox` or `tagbox` field `"array"` |
| `enum` | A non-empty array of strings and `null` | `dropdown`, `radiogroup` |
| `pattern` | A regular expression, read as ECMA-262 in Unicode mode (the `u` flag) | `text`, `comment`, `dropdown`, `radiogroup` |
| `minLength`, `maxLength` | A non-negative integer: a length in Unicode code points | `text`, `comment`, `dropdown`, `radiogroup` |
| `items` | An object with `type` (among `"string"` and `"null"`), `enum`, `pattern`, `minLength`, and `maxLength`, which apply to each element | `checkbox`, `tagbox` |

`null` in `type` or `enum` is accepted, because the data block writes an empty value as `null`, and takes no part in the rules below.

Not supported, among others: `$ref`, `$defs`, `allOf`, `anyOf`, `oneOf`, `not`, `if`/`then`/`else`, `const`, `format`, `default`, `dependentRequired`, `patternProperties`, `minItems`, `maxItems`, `uniqueItems`, the number keywords and the type `integer` (use `min`, `max`, and an `expression` validator of the form: [Dates and numbers](form-definition.md#dates-and-numbers)), nested objects, and `type` values other than those above. A field's value is a string, a number, an array of strings, or `null` ([SPEC 6.3](../SPEC.md#63-issue-body-format)); an array of objects, or a list of strings entered as text, has no field type to map to.

## How the rules combine

**Both hold.** A value MUST satisfy the form's rules and the schema's rules. A form rule MUST NOT loosen a schema rule; the linter reports one that does (`schema-loosened`).

**Name mapping.** A property describes the field of the form whose `name` equals the property name. A property for which the form has no field describes the fixed value ([form-definition.md](form-definition.md#fixed-values)) of that name, if there is one. Every property, and every name in `required`, MUST name a field or a fixed value of the form. With `additionalProperties: false`, every field of the form MUST be a property; fixed values are not counted, because they are written in the data block's `fixed` member, not in `fields`.

For each keyword:

| Keyword | On a `text` or `comment` field | On a `dropdown` or `radiogroup` field | On a `checkbox` or `tagbox` field | On a fixed value |
| --- | --- | --- | --- | --- |
| `required` | The field is required, as with `isRequired: true` | As for `text` | As for `text` | Satisfied: a fixed value is always written |
| `pattern` | A value that does not match fails (rule `pattern` in the issue check) | Every choice MUST match | Through `items`: every choice MUST match | The value MUST match |
| `minLength`, `maxLength` | A value outside the bounds fails (rule `length`) | Every choice MUST be within them | Through `items`: every choice MUST be within them | The value MUST be within them |
| `enum` | Not supported on these field types; use a `dropdown` or a `radiogroup` | Every choice MUST be in `enum`. The form MAY offer fewer | Through `items`: every choice MUST be in `enum` | The value MUST be in `enum` |

A field with [`allowCustomChoices`](form-definition.md#custom-entries) also takes values that are not choices. `pattern`, `minLength`, and `maxLength` then apply to those values as they do to a `text` field, and `enum` MUST NOT be set, because it leaves no room for them.

"Every choice" means each choice of `choices`, or each row of the field's reference data. The form offers only its choices, and the issue check rejects any other value ([`dropdown`](form-definition.md#dropdown), [`radiogroup`](form-definition.md#radiogroup), [`checkbox`](form-definition.md#checkbox), [`tagbox`](form-definition.md#tagbox)), so a choice field that passes the linter accepts only values the schema allows. A field the schema requires MUST NOT have `requiredIf` or `isRequired: false`, which would make it optional.

On a field with `inputType` `number` or `datetime-local`, `enum`, `pattern`, `minLength`, and `maxLength` are not supported.

`pattern` matches anywhere in the value, as JSON Schema specifies: anchor it with `^` and `$` to match the whole value. An empty value passes `pattern`, `minLength`, and `maxLength`; whether a value is required is `required`'s rule. The value checked is the one the issue check reads, normalized as [SPEC 6.3](../SPEC.md#63-issue-body-format) defines; the form site checks the value as typed while the requester edits it and the normalized value on completion, as for a `regex` validator ([`validators`](form-definition.md#validators-regex-and-expression)).

### Hidden and read-only fields

The schema's rules apply where the form's own rules do: not to a field that is hidden ([`visibleIf`](form-definition.md#visibleif-on-a-field-or-a-page)) or read-only ([`enableIf`](form-definition.md#enableif-on-a-field)) under the values. A field the schema requires that the form hides is therefore not an included field, and its member is absent from the data block. The data made from such an issue can fail the schema's `required`; a form that hides a field the schema requires accepts that, and the check of that data is the issue consumer's. In a [record form](form-definition.md#record-forms), the member of an unchanged field is absent too, so the data has to be completed from the record before it is checked against the schema.

### Messages

The form site shows a message for a value that fails a schema rule:

- `pattern`: the field's `patternText`, if it has one, else a message of the form site's own ("The value is not in the expected format."), in the display locale.
- `minLength`, `maxLength`: a message of the form site's own that states the bounds.

A `text` or `comment` field MAY have:

| Property | Required | Value |
| --- | --- | --- |
| `patternText` | No | [Localizable string](form-definition.md#localizable-strings). The message for the `pattern` of the field's property. The property MUST have `pattern` |

The messages of the form site's own are in English, with a Japanese translation; another display locale shows the English text.

## Issue check

The issue check applies the schema's rules with the form's ([SPEC 6.4](../SPEC.md#64-issue-check)). A violation of `required` is reported as `required`; of `pattern` and `minLength`/`maxLength` on a `text` or `comment` field, as `pattern` and `length` ([issue-check-rules.md](issue-check-rules.md)); a value outside the choices of a choice field as `not-a-choice`. Its reading of the body is unchanged: the schema describes values, not the body.

## Issue template output

The emitted issue form ([issue-template-output.md](issue-template-output.md)) takes `required` as it takes `isRequired: true`; `pattern`, `minLength`, and `maxLength` are dropped with the other validation rules ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

## Visibility

A schema file is not served by the form site, but the rules it gives a form are: the page of a form contains each `pattern`, `minLength`, and `maxLength` that applies to its fields. Unless the form site is published privately, they MUST be treated as public ([SPEC 8](../SPEC.md#8-trust-and-visibility)).

## Consistency checks

The linter reports, in addition to the findings of the schema file itself:

- a `schema` that names no file in the `schemas` directory (`missing-schema`);
- a property, or a name in `required`, with no field or fixed value of that name (`schema-property-without-field`);
- a field that a schema with `additionalProperties: false` does not describe (`field-not-in-schema`);
- a property whose `type` or keywords do not fit the field's type (`schema-field-mismatch`);
- a form rule that loosens a schema rule (`schema-loosened`);
- a `patternText` for a property without `pattern` (`pattern-text-without-pattern`).

A form whose schema file has an error is not checked against it, and is not published, as with reference data that has an error. A file in the `schemas` directory that no form names is not reported.

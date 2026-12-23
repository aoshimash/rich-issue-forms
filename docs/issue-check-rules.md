# Issue check: rule identifiers

The rules a violation reported by the issue check ([SPEC 6.4](../SPEC.md#64-issue-check)) can name, and what each one means. Readers: issue consumers that read the issue check's output, and whoever implements or changes the issue check. The constraints themselves are defined in [docs/form-definition.md](form-definition.md); this document names them.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology).

## Violations

A violation is a rule identifier and the field it concerns, or, for `fixed-value`, the fixed value (see the table). A set of field values passes when it has no violation.

- The field name is the `name` of a field of the form definition, or, for `unknown-field`, the name as given.
- A field and a rule are reported at most once, however many values or validators break the rule. The exception is `check`: a field and a check name are reported at most once.
- Violations are listed in the order in which the form definition declares the fields, across all pages, then unknown field names in the order in which they were given. The rules of one field are listed in the order of the table below. In a body without a data block, `unknown-label` and `repeated-label` come before the other rules of the field. Violations of `not-normalized` come after the other rules' violations, in the order in which the form definition declares the fields; violations of `fixed-value` come last, in the order of `fixedValues`, then extra members in the order of the data block.
- An identifier MUST NOT change meaning. A rule added later gets a new identifier.

Fields are evaluated in the state the given values produce: visibility, read-only state, and the visibility and enablement of choices are those that the form's conditions yield on the given values. A field with no value, or with `null`, has an empty value.

In a [record form](form-definition.md#record-forms), when the values select a record, a field with a current value that has no member is evaluated on its current value instead, if it is shown. If the current value is a choice that is then hidden or disabled, the field is evaluated as having an empty value, unless the choice is available without the members given for fields with a current value: then those members rule it out, and it is a violation (`hidden-choice` or `disabled-choice`). Any violation of a field without a member is reported only if it is not there without those members. When the record field names a record that does not exist, a field with a current value that has no member is not evaluated.

## Rules

| Identifier | The field … | Defined in |
| --- | --- | --- |
| `unknown-field` | is not declared by the form definition | [SPEC 6.3](../SPEC.md#63-issue-body-format), "Reading a body" |
| `not-included` | has a value, or a `null` member, but is not an included field under the given values: it is hidden, or on a hidden page. No other rule of the field is evaluated | [`visibleIf`](form-definition.md#visibleif-on-a-field-or-a-page) |
| `value-type` | has a value that is not a JSON string (`text`, `comment`, `dropdown`, `radiogroup`) not a JSON number (`text` with `inputType: number`), or not a JSON array of strings (`checkbox`, `tagbox`). In a body without a data block, also a number field whose text is not a number. The value takes no part in evaluating the form's conditions, and the field's `required`, `regex`, and `expression` rules are not evaluated | [Field types](form-definition.md#field-types) |
| `invalid-date` | is a `text` field with `inputType` `date` or `datetime-local` whose value is a date that does not exist, or is not in the notation `2026-12-24` or `2026-12-24T14:30+09:00`. The field's other rules are then not evaluated, as for `value-type` | [Dates and numbers](form-definition.md#dates-and-numbers) |
| `line-break` | is a `text` field whose value contains LF or CR | [`text`](form-definition.md#text) |
| `not-a-choice` | is a `dropdown`, `radiogroup`, `checkbox`, or `tagbox` whose value, or an element of it, is not the `value` of one of the field's choices. Not reported for a field with `allowCustomChoices`. For a field with `referenceData`, the choices are the rows of its file ([reference-data.md](reference-data.md)) | [`dropdown`](form-definition.md#dropdown), [`radiogroup`](form-definition.md#radiogroup), [`checkbox`](form-definition.md#checkbox), [`tagbox`](form-definition.md#tagbox) |
| `invalid-custom-choice` | is a field with `allowCustomChoices` whose value, or an element of it, is not the `value` of a choice and cannot be an entry either: it is empty, has white space at an end or a line break, is a choice's label or differs from its value or label only in letter case, contains `, ` in a `checkbox` or a `tagbox`, is `other` in a `radiogroup` or a `checkbox`, or is the second such element in a `checkbox` | [Custom entries](form-definition.md#custom-entries) |
| `hidden-choice` | has as its value, or an element of it, a choice that is hidden under the given values | [Choice `visibleIf`, `choicesVisibleIf`](form-definition.md#choice-visibleif-and-choicesvisibleif) |
| `disabled-choice` | has as its value, or an element of it, a choice that is disabled under the given values | [Choice `enableIf`](form-definition.md#choice-enableif) |
| `repeated-choice` | is a `checkbox` or `tagbox` whose value holds the same element more than once | [`checkbox`](form-definition.md#checkbox), [`tagbox`](form-definition.md#tagbox) |
| `exclusive-choice` | is a `checkbox` or `tagbox` whose value holds a choice with `isExclusive` and another choice | [Choice `isExclusive`](form-definition.md#choice-isexclusive) |
| `value-not-held` | has a value that the form library did not keep as given when the values were assigned to it, or a value from the library where none was given. The choice and line-break rules are evaluated on the given value; `required`, `regex`, and `expression` on what the library holds | This document; see below |
| `required` | is required (`isRequired`, or `requiredIf` true) and its value is empty: absent, `null`, text of only white space, or an empty array. The form library also reports it for a required `dropdown`, `radiogroup`, `checkbox`, or `tagbox` whose value has no element that is a choice it offers, so it can come with `not-a-choice` or `hidden-choice` | [`isRequired`, `requiredIf`](form-definition.md#isrequired-and-requiredif) |
| `range` | has a value less than `min` or greater than `max`, or, without `max`, a date after 2999-12-31 | [Dates and numbers](form-definition.md#dates-and-numbers) |
| `regex` | fails a `regex` validator | [`validators`](form-definition.md#validators-regex-and-expression) |
| `expression` | fails an `expression` validator | [`validators`](form-definition.md#validators-regex-and-expression) |
| `check` | fails a `check` validator: its custom check returned `false`. The violation also names the check (`check` in the [output](issue-check.md#findings)); it is reported once per field and check name, so one field can have several `check` violations, in the order of the first validator of the field that names each check. Not evaluated on a read-only field or when the field fails `required`; a field it names whose value breaks `value-type` is given to the check as `null` | [custom-checks.md](custom-checks.md#violations-and-messages) |
| `pattern` | is a `text` or `comment` field whose value does not match the `pattern` of its property in the form's JSON Schema | [json-schema.md](json-schema.md#how-the-rules-combine) |
| `length` | is a `text` or `comment` field whose value is shorter than the `minLength` or longer than the `maxLength` of its property in the form's JSON Schema, counted in Unicode code points | [json-schema.md](json-schema.md#how-the-rules-combine) |
| `no-change` | is the record field of a [record form](form-definition.md#record-forms), and the values select a record but have no member for any field with a current value | [Record forms](form-definition.md#record-forms) |
| `not-normalized` | is a `text` or `comment` field whose string value in the data block is not its normalized value ([SPEC 6.3](../SPEC.md#63-issue-body-format), "Kinds of value"): it has CR, white space at either end, or, in a [code](form-definition.md#code) field, ` ``` `. The other rules are evaluated on the normalized value | [SPEC 6.3](../SPEC.md#63-issue-body-format), "Reading a body" |
| `unknown-label` | in a body without a data block, is a `dropdown`, `radiogroup`, `checkbox`, or `tagbox` whose section names a label that is not the label of one of the field's choices in the form's default locale, or is not exactly `None` (`dropdown`, `radiogroup`) or `_No response_` (`checkbox`, `tagbox`) for an empty value. The field is then evaluated as having an empty value. Not reported for a field with `allowCustomChoices` | [SPEC 6.3](../SPEC.md#63-issue-body-format), "Reading a body" |
| `repeated-label` | in a body without a data block, is a `checkbox` or `tagbox` whose section names the same label more than once. The field is then evaluated as having an empty value | [SPEC 6.3](../SPEC.md#63-issue-body-format), "Reading a body" |
| `fixed-value` | is not a field: the violation names a fixed value in place of a field (`fixedValue` in the [output](issue-check.md#findings)). The data block's `fixed` member does not hold the declared value for it, or holds a member that the form does not declare | [Fixed values](form-definition.md#fixed-values) |

The rules from `not-a-choice` to `exclusive-choice`, `line-break`, `invalid-date`, and `value-type` are evaluated on a read-only field too. `required`, `range`, `regex`, `expression`, `check`, `pattern`, and `length` are not evaluated on a read-only field ([`enableIf`](form-definition.md#enableif-on-a-field)), and when a field fails `required`, its validators are not evaluated. A field the form's JSON Schema requires is reported as `required` ([json-schema.md](json-schema.md#issue-check)).

`value-not-held` does not arise from a form definition that uses only the supported subset in the usual way. It is reported, instead of letting a value disappear, when the conditions of a definition never settle on the given values: for example, two fields each of whose choices is offered only while the other field is empty.

## Not covered by this list


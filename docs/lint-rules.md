# Linter: finding identifiers

The findings the linter ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions), [SPEC 6.6](../SPEC.md#66-agent-skill) Verification (a)) reports, and the documented rules it does not check. Readers: form authors and the skill, who read the linter's output, and whoever implements or changes the linter. The rules themselves are defined in [site-definition.md](site-definition.md), [form-definition.md](form-definition.md), [reference-data.md](reference-data.md), [custom-checks.md](custom-checks.md), and [json-schema.md](json-schema.md); this document names them.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology).

## Running the linter

```sh
node lint-definitions.js [--allow-warnings] <input-dir>
```

`<input-dir>` holds the site definition and the form definitions in the folders of `site/` ([site-definition.md](site-definition.md#structure)), the reference data files as `data/*.yaml`, the custom checks as `checks/*.mjs`, and the JSON Schema files as `schemas/*.json`, the layout the site generator reads. The `data`, `checks`, and `schemas` directories MAY be absent. The linter reads every file, loads every custom check in Node.js, which runs its top-level code ([custom-checks.md](custom-checks.md#what-the-linter-reports)), and reports every finding of the run, one per line, once Node.js has nothing left to run:

```text
<file>:<line>:<column>: <severity> <identifier>: <message> (at <path>)
```

- `<line>` and `<column>` are 1-based and point at the offending key or value. For a missing key, they point at the mapping that lacks it. A finding that has no place in a file (one about a file or folder that is missing or misnamed, and every finding in a custom check file or a JSON Schema file) has neither.
- `<path>` is where the value is within the document, such as `pages[0].elements[1].type`; `(root)` is the document itself.
- `<severity>` is `error` for a rule stated with MUST and `warning` for a rule stated with SHOULD.

| Exit status | Meaning |
| --- | --- |
| 0 | No finding |
| 1 | At least one finding, error or warning. With `--allow-warnings`, at least one error; warnings are printed and do not count |
| 2 | The linter could not run: wrong arguments, the input directory does not exist, or a file cannot be read |

The linter also compares the emitted issue forms and metadata templates ([issue-template-output.md](issue-template-output.md)) in `.github/ISSUE_TEMPLATE/` of the repository, the parent directory of `<input-dir>`, with the forms that opt in, and reports the findings under [Emitted issue forms](#emitted-issue-forms).

The site generator applies the same checks, except those of [Emitted issue forms and metadata templates](#emitted-issue-forms-and-metadata-templates), and stops on any error; warnings do not stop it. An outdated issue form therefore does not stop the deploy of the form site.

An identifier MUST NOT change meaning. A rule added later gets a new identifier.

## Findings

### Any file

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `yaml-syntax` | error | A file that is not valid YAML, including a repeated mapping key, more than one document, and aliases that expand too far. The file is not checked further | [Decision 18](decisions.md#18-yaml-is-parsed-with-yaml-yaml-12-core-schema-set-explicitly) |
| `invalid-type` | error | A value of the wrong YAML type: a mapping, sequence, string, or `true`/`false` where another type is expected, or an empty string where a name is expected. In a reference data file: a root or row that is not a mapping, `choices` that is not a sequence, and a `value` or attribute value that is not a string | The format references, the "Value" columns |
| `missing-key` | error | A required key that is absent. Reported at the mapping | The format references, the "Required" columns |
| `empty-sequence` | error | `choices`, `pages`, `elements`, or `fixedValues` that is an empty sequence, including the `choices` of a reference data file | The format references |
| `localizable-missing-default` | error | A localizable string written as a mapping without the `default` key | [Translations](site-definition.md#translations), [Localizable strings](form-definition.md#localizable-strings) |
| `invalid-locale` | error | A `defaultLocale`, or a key of a localizable-string mapping other than `default`, that is not a well-formed locale code | [Translations](site-definition.md#translations) |
| `invalid-identifier` | error | A navigation page identifier, form ID, reference data name, JSON Schema name (`schema`), or the `check` of a `check` validator that does not match the pattern or is not a string. The name of a navigation page is its folder's, and that of a form or of reference data is its file's without `.yaml`; the finding is then at the folder or at the file's root | [Identifiers](site-definition.md#identifiers), [Files](reference-data.md#files) |

### Site definition

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `outdated-layout` | error | A `site.yaml`, or form definitions in `forms/`, which releases up to 2.0.0 read. They are not checked | [Moving from an earlier layout](site-definition.md#moving-from-an-earlier-layout) |
| `missing-site-definition` | error | An input directory without `site/`, or whose `site/` has no `_page.yaml` | [SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions) |
| `missing-page-file` | error | A folder below `site/` without `_page.yaml` | [Structure](site-definition.md#structure) |
| `invalid-site-file` | error | A file in `site/` or a folder in it that is neither `_page.yaml` nor named `<form-id>.yaml`, and a symbolic link to a directory. Not reported for a name that starts with `.` | [Structure](site-definition.md#structure) |
| `unknown-key` | error | A key not listed in site-definition.md, including `defaultLocale` below the top page, and a root key of a reference data file other than `defaultLocale` and `choices`. Keys of a localizable-string mapping are locale codes and are checked by `invalid-locale` instead | [Page file](site-definition.md#page-file) |
| `choice-target` | error | A choice with both or neither of `page` and `form` | [Choice](site-definition.md#choice) |
| `duplicate-page-id` | error | Two choices of a page with the same `page`. Reported at the second | [Choice](site-definition.md#choice) |
| `reserved-page-id` | error | A child of the top page with the identifier `forms` | [Identifiers](site-definition.md#identifiers) |
| `missing-page` | error | A choice whose `page` is not a folder next to the page file | [Choice](site-definition.md#choice) |
| `unlisted-page` | error | A folder that no choice of the page above it targets. Not reported while that page's file is missing or not valid YAML | [Choice](site-definition.md#choice) |
| `missing-form` | error | A choice whose `form` is not the form ID of any form definition. Not reported while the name of a form definition is not a valid form ID | [SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions) |
| `unlisted-form` | error | A form that choices on other pages target, and none on the page whose folder holds it. Reported in the form definition | [Choice](site-definition.md#choice) |
| `untargeted-form` | warning | A form that no choice targets. Reported in the form definition. Not reported while a page file is missing or not valid YAML | [SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions) |

### Form definitions

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `duplicate-form-id` | error | A form definition with the same name as an earlier one in another folder. Earlier is a folder above, or one whose name sorts first | [SPEC section 4](../SPEC.md#4-terminology), Form ID |
| `missing-form-title` | warning | A form without `title`, or whose `title` in the default locale is empty or only white space. Not reported for a form with `emitIssueForm: true`, which `missing-key` or `issue-form-blank-text` reports | [Form](form-definition.md#form) |
| `unsupported-property` | error | A property not listed in form-definition.md at the place it appears, including a listed property at another place (`isExclusive` on a `dropdown` choice, `referenceData` on a `text`), and `formId`, which is the file's name. The message says whether the form library has the property. Also a row of a reference data file with `visibleIf`, `enableIf`, or `isExclusive` | [Rule](form-definition.md#rule), [Row](reference-data.md#row) |
| `unsupported-field-type` | error | A field `type` other than `text`, `comment`, `dropdown`, `radiogroup`, `checkbox`, `tagbox`. The field's other properties are not checked | [Field types](form-definition.md#field-types) |
| `unsupported-validator-type` | error | A validator `type` other than `regex`, `expression`, and `check` | [`validators`](form-definition.md#validators-regex-and-expression), [The `check` validator](custom-checks.md#the-check-validator) |
| `unsupported-function` | error | A function other than `iif` in a condition or expression | [Expressions](form-definition.md#expressions) |
| `expression-syntax` | error | A condition or expression that the form library's parser cannot parse | [Expressions](form-definition.md#expressions) |
| `unknown-reference` | error | A reference `{name}` in a condition or expression, or a name in the `fields` of a `check` validator, that is not the `name` of a field of the form, compared exactly, case included | [Expressions](form-definition.md#expressions), [The `check` validator](custom-checks.md#the-check-validator) |
| `unknown-choice-value` | warning | A condition or expression that compares a field with choices, or `{item}`, with a string or number that is not the `value` of any of its choices. Not reported for a field with `allowCustomChoices: true`, whose value can be another text, nor for `<`, `>`, `<=`, and `>=` | [Expressions](form-definition.md#expressions) |
| `misplaced-item-reference` | error | `{item}` outside `choicesVisibleIf`; `{$item.<attribute>}` outside the `choicesVisibleIf` of a field with `referenceData` | [Expressions](form-definition.md#expressions), [Dependent choices](reference-data.md#dependent-choices) |
| `unknown-attribute` | error | `{$item.<attribute>}` in the `choicesVisibleIf` of a field with `referenceData`, where no row of that file has the attribute, and a `currentValue` that no row of the record field's file has as an attribute. `value` and `text` are not attributes. Not reported while the file is not valid YAML or its `choices` is not a non-empty sequence | [Dependent choices](reference-data.md#dependent-choices), [Record forms](form-definition.md#record-forms) |
| `invalid-regex` | error | A `regex` validator's `regex` that is not a valid regular expression, compiled as the form library compiles it | [`validators`](form-definition.md#validators-regex-and-expression) |
| `duplicate-page-name` | error | Two pages with the same `name` | [Pages](form-definition.md#pages) |
| `duplicate-field-name` | error | Two fields of the form, on any pages, with the same `name` | [Field types](form-definition.md#field-types) |
| `duplicate-field-label` | error | Two fields of the form with the same label in the default locale | [Field types](form-definition.md#field-types) |
| `label-line-break` | error | A field label or a choice label in the default locale that contains LF or CR, including a choice without `text` whose `value` contains one, and the same for a row of a reference data file | [Field types](form-definition.md#field-types), [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `choices-or-reference-data` | error | A `dropdown`, `radiogroup`, `checkbox`, or `tagbox` with both or neither of `choices` and `referenceData`. A `tagbox` with `allowCustomChoices: true` may have neither | [`dropdown`](form-definition.md#dropdown), [`radiogroup`](form-definition.md#radiogroup), [`checkbox`](form-definition.md#checkbox), [`tagbox`](form-definition.md#tagbox) |
| `reserved-choice-value` | error | A choice or a row with the value `other` in a `radiogroup` or a `checkbox` with `allowCustomChoices: true` | [Custom entries](form-definition.md#custom-entries) |
| `missing-reference-data` | error | A `referenceData` that names no file in the `data` directory | [Consistency checks](reference-data.md#consistency-checks) |
| `reference-data-locale` | error | A `referenceData` naming a file whose `defaultLocale` differs from the form's. Not reported while either is not a locale code | [Structure](reference-data.md#structure) |
| `duplicate-choice-value` | error | Two choices of a field with the same `value`, and two rows of a reference data file with the same `value`. Reported at the second | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `duplicate-choice-label` | error | Two choices of a field with the same label in the default locale, and two rows of a reference data file with the same label in its default locale, whichever rows a condition leaves visible | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `choice-label-separator` | error | A choice label or row label in the default locale that contains `, ` | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `choice-label-none` | error | A choice label or row label in the default locale that is `None`, including a choice or row without `text` whose `value` is `None` | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `invalid-name` | error | A field `name` or a fixed value's `name` that contains a character other than ASCII letters, digits, `-`, and `_` | [Field types](form-definition.md#field-types), [Fixed values](form-definition.md#fixed-values) |
| `non-ascii-value` | error | A choice `value`, including a choice written as a string, a fixed value's `value`, or the `value` of a row of a reference data file, that contains a character outside U+0020 to U+007E. The message suggests keeping the text as the choice's `text` and choosing an ASCII `value` | [Choices](form-definition.md#choices), [Fixed values](form-definition.md#fixed-values), [Row](reference-data.md#row) |
| `duplicate-fixed-value` | error | Two fixed values with the same `name` | [Fixed values](form-definition.md#fixed-values) |
| `invalid-issue-metadata` | error | An `issueMetadata` with none of `labels`, `assignees`, and `type`; a label or a type that is empty, starts or ends with white space, or contains a line break; a label that contains a comma; an assignee that is not a GitHub username; a label or an assignee listed twice, compared without regard to letter case. Reported at the second for a duplicate | [Issue metadata](form-definition.md#issue-metadata) |
| `invalid-code-language` | error | A `codeLanguage` that is empty or contains a character other than ASCII letters, digits, `+`, `#`, `.`, `_`, and `-`, or that starts with one of these signs | [Code](form-definition.md#code) |
| `invalid-input-type` | error | An `inputType` other than `date`, `datetime-local`, and `number` | [Dates and numbers](form-definition.md#dates-and-numbers) |
| `invalid-bound` | error | A `min` or `max` on a field without `inputType: date` or `inputType: number`; one that is not a date that exists, or not a number; a `max` that is less than `min` | [Dates and numbers](form-definition.md#dates-and-numbers) |
| `issue-title-line-break` | error | An `issueTitle` that contains LF or CR | [Issue title](form-definition.md#issue-title) |
| `issue-title-brace` | error | A `{` that does not start a reference or a `}` that does not end one, including a `{` without a later `}` | [Issue title](form-definition.md#issue-title) |
| `issue-title-reference` | error | A reference in `issueTitle` to a name that is not a field of the form, or to a `comment` field | [Issue title](form-definition.md#issue-title) |
| `issue-title-empty` | error | An `issueTitle` with nothing but white space outside its references | [Issue title](form-definition.md#issue-title) |
| `issue-title-unbounded` | warning | A reference in `issueTitle` to a `text` field, or to a field with `allowCustomChoices: true`, that has no `regex` validator | [Issue title](form-definition.md#issue-title), Length |
| `reserved-field-label` | error | A field whose label in the default locale is `Form ID` | [Field types](form-definition.md#field-types), [SPEC 6.3](../SPEC.md#63-issue-body-format) Form ID section |
| `issue-form-field-id` | error | In a form with `emitIssueForm: true`, a field `name` that is `form-id`. A character other than ASCII letters, digits, `-`, and `_` is reported as `invalid-name` instead, in every form | [Field types](form-definition.md#field-types) |
| `issue-form-blank-text` | error | In a form with `emitIssueForm: true`, a `title`, `description`, field label, choice label, or row label of the reference data a field refers to, whose text in the default locale is empty or only white space. A row is reported at the field's `referenceData` | [Form](form-definition.md#form), [Field types](form-definition.md#field-types) |
| `issue-form-reserved-option` | error | In a form with `emitIssueForm: true`, a choice label or row label in the default locale, or the form ID, that is `none` in any letter case | [Choices](form-definition.md#choices), [Form](form-definition.md#form) |
| `duplicate-issue-form-name` | error | Two forms with `emitIssueForm: true` whose `title` in the default locale is the same. Reported at the second, in the order of `duplicate-form-id` | [Form](form-definition.md#form) |
| `check-own-field` | error | A name in the `fields` of a `check` validator that is the `name` of the field the validator is on | [The `check` validator](custom-checks.md#the-check-validator) |
| `duplicate-check-field` | error | A name listed twice in the `fields` of one `check` validator. Reported at the second | [The `check` validator](custom-checks.md#the-check-validator) |
| `missing-check` | error | The `check` of a `check` validator that names no file `<check>.mjs` in the `checks` directory | [The `check` validator](custom-checks.md#the-check-validator) |
| `dependent-field-not-hidden` | warning | A field that depends on a field of its page with `isRequired: true`, whose `visibleIf` is absent or is not a condition the linter accepts as waiting for that field. One finding per field, at its `visibleIf` or, without one, at the field; the message names each dependency with the properties that refer to it, and suggests a `visibleIf` | [Dependent fields](form-definition.md#dependent-fields) |
| `dependency-on-later-page` | warning | A field that depends on a field with `isRequired: true` on a later page. One finding per field, at the field; the message names each such dependency | [Dependent fields](form-definition.md#dependent-fields) |
| `missing-schema` | error | A `schema` that names no file `<schema>.json` in the `schemas` directory | [Files](json-schema.md#files) |
| `schema-property-without-field` | error | A property of the form's JSON Schema, or a name in its `required`, that is the `name` of no field and of no fixed value of the form. Reported at `schema` | [How the rules combine](json-schema.md#how-the-rules-combine) |
| `field-not-in-schema` | error | A field that is not a property of a JSON Schema with `additionalProperties: false`. Reported at the field's `name` | [How the rules combine](json-schema.md#how-the-rules-combine) |
| `schema-field-mismatch` | error | A property whose `type`, `items`, or keywords do not fit the field's type: `type` without `string` (`text`, `comment`, `dropdown`, `radiogroup`), `number` (`text` with `inputType: number`), or `array` (`checkbox`, `tagbox`), `items` on a field that is not one of these two, `enum`, `pattern`, `minLength`, or `maxLength` directly on the property of one of these two, `enum` on a `text` or `comment` field, `enum`, `pattern`, `minLength`, or `maxLength` on a field with `inputType` `number` or `datetime-local`. Reported at the field's `type`. Also `enum` for a field with `allowCustomChoices: true`, reported at that property. For a fixed value: a property without `string` in `type`, or with `items`, reported at its `value` | [Supported keywords](json-schema.md#supported-keywords) |
| `schema-loosened` | error | A form rule that loosens a rule of the JSON Schema: `isRequired: false` or `requiredIf` on a field the schema requires; a choice, or a row of the field's reference data, that breaks the property's `enum`, `pattern`, `minLength`, or `maxLength` (through `items` for a `checkbox` or `tagbox`); a fixed value that breaks them. Reported at the property, choice `value`, `referenceData`, or fixed value `value` | [How the rules combine](json-schema.md#how-the-rules-combine) |
| `invalid-record-field` | error | A `recordField` that is not the `name` of a `dropdown` or `radiogroup` of the form with `referenceData` that is required, by `isRequired: true` or by the form's JSON Schema, or that has `allowCustomChoices: true` | [Record forms](form-definition.md#record-forms) |
| `unused-record-field` | error | A `recordField` in a form without a field that has `currentValue` | [Record forms](form-definition.md#record-forms) |
| `misplaced-current-value` | error | A `currentValue` in a form without `recordField`, on the record field, or on a field with `defaultValueExpression`, `codeLanguage`, or `inputType: datetime-local`. On a `checkbox` or `tagbox` it is `unsupported-property` | [Record forms](form-definition.md#record-forms) |
| `invalid-current-value` | error | A `currentValue` whose attribute holds, in at least one record, a value the field cannot hold: not among the choices of a `dropdown` or `radiogroup`, with a line break for a `text` field or a field with `allowCustomChoices: true`, or not a date or a number for a field with that `inputType`. Reported once per field; the message names the first such record and the number of others. Whether a current value satisfies the field's rules is not checked | [Record forms](form-definition.md#record-forms) |
| `issue-form-record-field` | error | A `recordField` in a form with `emitIssueForm: true` | [Record forms](form-definition.md#record-forms), [Restrictions](issue-template-output.md#restrictions) |
| `pattern-text-without-pattern` | error | A `patternText` on a field whose property in the JSON Schema has no `pattern`, or that the schema has no property for | [Messages](json-schema.md#messages) |

A `check` validator without `check` or `text` is `missing-key`; a `fields` that is not a sequence, or an element of it that is not a string, is `invalid-type`.

### Custom check files

Each finding below is reported in the file of the `checks` directory, without a line and column, at `(root)`. A form definition that uses a check with one of these errors is not checked against or published.

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `invalid-check-file` | error | A file in the `checks` directory whose name is not a check name followed by `.mjs`. It is not loaded, and no validator can name it. A directory in the `checks` directory is not read | [Files](custom-checks.md#files) |
| `check-load-failure` | error | A custom check that cannot be loaded: a syntax error, an error thrown by its top-level code, a top-level `await` that never settles, or an import that makes loading fail, which every `import` declaration does, also of a URL. Also a rejection its top-level code leaves unhandled, or an exception thrown later (for example by a timer), observed once nothing is left to run; it is reported in the file it came from, or in the `checks` directory when its source cannot be named. The message is the error's first line | [The module](custom-checks.md#the-module), [What the linter reports](custom-checks.md#what-the-linter-reports) |
| `check-not-a-function` | error | A custom check whose default export is not a function, including one without a default export | [The module](custom-checks.md#the-module) |
| `unused-check` | warning | A custom check that no form definition uses. Not reported while a form definition has an error, since the field that uses the check may not have been checked | [What the linter reports](custom-checks.md#what-the-linter-reports) |

### JSON Schema files

Each finding below is reported in the JSON Schema file, without a line and column, at the path of the value within the JSON document, such as `properties.name.format`. A form definition that names a schema with one of these errors is not checked against or published. `invalid-type` and `invalid-regex` also apply to a JSON Schema file: a keyword whose value has the wrong JSON type, and a `pattern` that is not a valid regular expression in Unicode mode.

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `invalid-json` | error | A file that is not valid JSON, or has the same member name twice in one object. The file is not checked further | [Files](json-schema.md#files) |
| `unsupported-schema-keyword` | error | A keyword outside the supported subset or at a place where it is not supported, a `$schema` that is not a supported dialect, a `type` other than those supported, a value in `enum` that is not a string or `null`, `additionalProperties` that is not `true` or `false`, and a property that is not an object | [Supported keywords](json-schema.md#supported-keywords) |

### Emitted issue forms and metadata templates

Reported by the linter's command only, and only for a form definition without errors. An emitted file is one whose name starts with `rich-issue-forms-` and which has the marker ([issue-template-output.md](issue-template-output.md#which-files-are-emitted)).

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `issue-form-missing` | error | A form with `emitIssueForm: true` whose issue form does not exist, or with `issueMetadata` whose metadata template does not. Reported at that property | [Keeping it in step](issue-template-output.md#keeping-it-in-step) |
| `issue-form-outdated` | error | An emitted file whose content differs from what its form definition emits now. Reported at `emitIssueForm` or `issueMetadata` | [Keeping it in step](issue-template-output.md#keeping-it-in-step) |
| `issue-form-not-emitted` | error | A file at the path of a form's emitted file that does not start with the marker, or a directory there, which the emitter will not overwrite. Reported at `emitIssueForm` or `issueMetadata` | [Which files are emitted](issue-template-output.md#which-files-are-emitted) |
| `issue-form-orphaned` | error | An emitted file that no form emits. Reported in that file. Not reported while a form definition has an error | [Keeping it in step](issue-template-output.md#keeping-it-in-step) |

### Reference data files

The findings above that also apply to a reference data file say so. These apply only to one:

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `invalid-attribute-name` | error | An attribute name that does not match `^[a-z][A-Za-z0-9]*$`, or that is a property or member of the form library's choice object (`checkboxitem`, the choice class with the most of them), checked against the library itself. Reported once per name and file, at its first row | [Row](reference-data.md#row), Attributes |
| `inconsistent-attributes` | error | A row whose attribute names differ from those of the first row of the file that is a mapping. The message names the attributes it lacks and has | [Row](reference-data.md#row), Attributes |
| `unreferenced-reference-data` | warning | A reference data file that no form definition refers to. Not reported while a form definition has an error, since the field that refers to the file may not have been checked | [Consistency checks](reference-data.md#consistency-checks) |

## Not checked

Rules stated in the format references that the linter does not check:

| Rule | Why it is not checked |
| --- | --- |
| A `defaultValueExpression` MUST NOT produce a choice that is disabled under the same values ([`defaultValueExpression`](form-definition.md#defaultvalueexpression)) | Deciding it needs the expression's result for every set of values; the linter parses expressions and does not evaluate them |
| A validator SHOULD NOT depend on leading or trailing white space or on CR ([`validators`](form-definition.md#validators-regex-and-expression)) | It is a property of what a regular expression or an expression accepts, not of how it is written |
| The `regex` validator of a `text` field referenced by `issueTitle` SHOULD bound the length of its value ([Issue title](form-definition.md#issue-title)) | Only the presence of a `regex` validator is checked (`issue-title-unbounded`). Whether a regular expression bounds the length of what it matches is not decided |
| A current value SHOULD satisfy the rules of its field ([Record forms](form-definition.md#record-forms)). A requester who selects a record that breaks one has to correct the value before completing the form | A rule can depend on other fields, and a record that breaks one is a reason to request a change |
| A long list SHOULD be a `dropdown` or a `tagbox` rather than a `radiogroup` or a `checkbox` ([Type-ahead filtering](reference-data.md#type-ahead-filtering)) | The format does not say how long a list is long |
| Reference data MUST NOT hold anything that may not be public ([Visibility](reference-data.md#visibility)) | Whether a value may be public is not a property of the file |
| What a custom check's function returns, whether it is deterministic, whether it throws, and whether it uses `import()` when called ([custom-checks.md](custom-checks.md#what-the-linter-reports)) | The linter loads a check and does not call it |
| An emitted issue form's `name` is distinct from the names of the repository's other issue templates ("Syntax for issue forms") | The linter compares the emitted issue forms with each other (`duplicate-issue-form-name`); it does not read templates the repository wrote itself |
| An emitted field label does not contain a word GitHub forbids in the label of an `input` or `textarea` ("Common validation errors when creating issue forms", such as "password") | GitHub does not publish the list |
| Whether a `visibleIf` that the linter does not accept as waiting for a dependency is in fact false while the dependency is empty ([Dependent fields](form-definition.md#dependent-fields)) | Deciding it needs the condition's result for every value; such a condition is reported as `dependent-field-not-hidden`, and prefixing it with `{<dependency>} notempty and` resolves the finding |
| A repository has exactly one site definition ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions)) | The linter reads one input directory; a definition elsewhere in the repository is not visible to it |

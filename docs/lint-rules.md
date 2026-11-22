# Linter: finding identifiers

The findings the linter ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions), [SPEC 6.6](../SPEC.md#66-agent-skill) Verification (a)) reports, and the documented rules it does not check. Readers: form authors and the skill, who read the linter's output, and whoever implements or changes the linter. The rules themselves are defined in [site-definition.md](site-definition.md), [form-definition.md](form-definition.md), and [reference-data.md](reference-data.md); this document names them.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology).

## Running the linter

```sh
node lint-definitions.js <input-dir>
```

`<input-dir>` holds the site definition as `site.yaml`, the form definitions as `forms/*.yaml`, and the reference data files as `data/*.yaml`, the layout the site generator reads. The `data` directory MAY be absent. The linter reads every file and reports every finding of the run, one per line:

```text
<file>:<line>:<column>: <severity> <identifier>: <message> (at <path>)
```

- `<line>` and `<column>` are 1-based and point at the offending key or value. For a missing key, they point at the mapping that lacks it. A finding that has no place in a file (`missing-site-definition`) has neither.
- `<path>` is where the value is within the document, such as `pages[0].elements[1].type`; `(root)` is the document itself.
- `<severity>` is `error` for a rule stated with MUST and `warning` for a rule stated with SHOULD.

| Exit status | Meaning |
| --- | --- |
| 0 | No finding |
| 1 | At least one finding, error or warning |
| 2 | The linter could not run: wrong arguments, the input directory does not exist, or a file cannot be read |

The linter also compares the emitted issue forms ([issue-template-output.md](issue-template-output.md)) in `.github/ISSUE_TEMPLATE/` of the repository, the parent directory of `<input-dir>`, with the forms that opt in, and reports the findings under [Emitted issue forms](#emitted-issue-forms).

The site generator applies the same checks, except those of [Emitted issue forms](#emitted-issue-forms), and stops on any error; warnings do not stop it. An outdated issue form therefore does not stop the deploy of the form site.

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
| `invalid-identifier` | error | A navigation page identifier, form ID, or reference data name that does not match the pattern or is not a string. For a reference data file, the name is its file name without `.yaml`; the finding is at the file's root, and no field can refer to the file | [Identifiers](site-definition.md#identifiers), [Files](reference-data.md#files) |

### Site definition

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `missing-site-definition` | error | An input directory without `site.yaml` | [SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions) |
| `unknown-key` | error | A key not listed in site-definition.md, and a root key of a reference data file other than `defaultLocale` and `choices`. Keys of a localizable-string mapping are locale codes and are checked by `invalid-locale` instead | [Consistency checks](site-definition.md#consistency-checks) |
| `top-page-id` | error | A top page with `id` | [Navigation page](site-definition.md#navigation-page) |
| `choice-target` | error | A choice with both or neither of `page` and `form` | [Choice](site-definition.md#choice) |
| `duplicate-page-id` | error | Two children of the same page with the same identifier. Reported at the second | [Identifiers](site-definition.md#identifiers) |
| `reserved-page-id` | error | A child of the top page with the identifier `forms` | [Identifiers](site-definition.md#identifiers) |
| `missing-form` | error | A choice whose `form` is not the form ID of any form definition. Not reported while a form definition is not valid YAML or has no valid `formId`, since that form's ID is not known | [SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions) |
| `untargeted-form` | warning | A form ID that no choice targets. Reported in the form definition. Not reported while the site definition is missing or not valid YAML | [SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions) |

### Form definitions

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `duplicate-form-id` | error | A form ID that an earlier form definition, in file name order, already declares | [SPEC section 4](../SPEC.md#4-terminology), Form ID |
| `unsupported-property` | error | A property not listed in form-definition.md at the place it appears, including a listed property at another place (`isExclusive` on a `dropdown` choice, `referenceData` on a `text`). The message says whether the form library has the property. Also a row of a reference data file with `visibleIf`, `enableIf`, or `isExclusive` | [Rule](form-definition.md#rule), [Row](reference-data.md#row) |
| `unsupported-field-type` | error | A field `type` other than `text`, `comment`, `dropdown`, `checkbox`. The field's other properties are not checked | [Field types](form-definition.md#field-types) |
| `unsupported-validator-type` | error | A validator `type` other than `regex` and `expression` | [`validators`](form-definition.md#validators-regex-and-expression) |
| `unsupported-function` | error | A function other than `iif` in a condition or expression | [Expressions](form-definition.md#expressions) |
| `expression-syntax` | error | A condition or expression that the form library's parser cannot parse | [Expressions](form-definition.md#expressions) |
| `unknown-reference` | error | A reference `{name}` in a condition or expression whose name is not the `name` of a field of the form, compared exactly, case included | [Expressions](form-definition.md#expressions) |
| `misplaced-item-reference` | error | `{item}` outside `choicesVisibleIf`; `{$item.<attribute>}` outside the `choicesVisibleIf` of a field with `referenceData` | [Expressions](form-definition.md#expressions), [Dependent choices](reference-data.md#dependent-choices) |
| `unknown-attribute` | error | `{$item.<attribute>}` in the `choicesVisibleIf` of a field with `referenceData`, where no row of that file has the attribute. `value` and `text` are not attributes. Not reported while the file is not valid YAML or its `choices` is not a non-empty sequence | [Dependent choices](reference-data.md#dependent-choices) |
| `invalid-regex` | error | A `regex` validator's `regex` that is not a valid regular expression, compiled as the form library compiles it | [`validators`](form-definition.md#validators-regex-and-expression) |
| `duplicate-page-name` | error | Two pages with the same `name` | [Pages](form-definition.md#pages) |
| `duplicate-field-name` | error | Two fields of the form, on any pages, with the same `name` | [Field types](form-definition.md#field-types) |
| `duplicate-field-label` | error | Two fields of the form with the same label in the default locale | [Field types](form-definition.md#field-types) |
| `label-line-break` | error | A field label or a choice label in the default locale that contains LF or CR, including a choice without `text` whose `value` contains one, and the same for a row of a reference data file | [Field types](form-definition.md#field-types), [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `choices-or-reference-data` | error | A `dropdown` or `checkbox` with both or neither of `choices` and `referenceData` | [`dropdown`](form-definition.md#dropdown), [`checkbox`](form-definition.md#checkbox) |
| `missing-reference-data` | error | A `referenceData` that names no file in the `data` directory | [Consistency checks](reference-data.md#consistency-checks) |
| `reference-data-locale` | error | A `referenceData` naming a file whose `defaultLocale` differs from the form's. Not reported while either is not a locale code | [Structure](reference-data.md#structure) |
| `duplicate-choice-value` | error | Two choices of a field with the same `value`, and two rows of a reference data file with the same `value`. Reported at the second | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `duplicate-choice-label` | error | Two choices of a field with the same label in the default locale, and two rows of a reference data file with the same label in its default locale, whichever rows a condition leaves visible | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `choice-label-separator` | error | A choice label or row label in the default locale that contains `, ` | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `choice-label-none` | error | A choice label or row label in the default locale that is `None`, including a choice or row without `text` whose `value` is `None` | [Choices](form-definition.md#choices), [Row](reference-data.md#row) |
| `duplicate-fixed-value` | error | Two fixed values with the same `name` | [Fixed values](form-definition.md#fixed-values) |
| `issue-title-line-break` | error | An `issueTitle` that contains LF or CR | [Issue title](form-definition.md#issue-title) |
| `issue-title-brace` | error | A `{` that does not start a reference or a `}` that does not end one, including a `{` without a later `}` | [Issue title](form-definition.md#issue-title) |
| `issue-title-reference` | error | A reference in `issueTitle` to a name that is not a field of the form, or to a `comment` field | [Issue title](form-definition.md#issue-title) |
| `issue-title-empty` | error | An `issueTitle` with nothing but white space outside its references | [Issue title](form-definition.md#issue-title) |
| `issue-title-unbounded` | warning | A reference in `issueTitle` to a `text` field that has no `regex` validator | [Issue title](form-definition.md#issue-title), Length |
| `reserved-field-label` | error | A field whose label in the default locale is `Form ID` | [Field types](form-definition.md#field-types), [SPEC 6.3](../SPEC.md#63-issue-body-format) Form ID section |
| `issue-form-field-id` | error | In a form with `emitIssueForm: true`, a field `name` that contains a character other than ASCII letters, digits, `-`, and `_`, or that is `form-id` | [Field types](form-definition.md#field-types) |
| `issue-form-blank-text` | error | In a form with `emitIssueForm: true`, a `title`, `description`, field label, or choice label whose text in the default locale is empty or only white space | [Form](form-definition.md#form), [Field types](form-definition.md#field-types) |
| `issue-form-reserved-option` | error | In a form with `emitIssueForm: true`, a choice label or row label in the default locale, or the form ID, that is `none` in any letter case | [Choices](form-definition.md#choices), [Form](form-definition.md#form) |
| `duplicate-issue-form-name` | error | Two forms with `emitIssueForm: true` whose `title` in the default locale is the same. Reported at the second, in file name order | [Form](form-definition.md#form) |

### Emitted issue forms

Reported by the linter's command only, and only for a form definition without errors. An emitted file is one whose name starts with `rich-issue-forms-` and whose first line is the marker ([issue-template-output.md](issue-template-output.md#which-files-are-emitted)).

| Identifier | Severity | Reported for | Defined in |
| --- | --- | --- | --- |
| `issue-form-missing` | error | A form with `emitIssueForm: true` whose emitted file does not exist. Reported at `emitIssueForm` | [Keeping it in step](issue-template-output.md#keeping-it-in-step) |
| `issue-form-outdated` | error | An emitted file whose content differs from what its form definition emits now. Reported at `emitIssueForm` | [Keeping it in step](issue-template-output.md#keeping-it-in-step) |
| `issue-form-not-emitted` | error | A file at the path of a form's emitted file that does not start with the marker, which the emitter will not overwrite. Reported at `emitIssueForm` | [Which files are emitted](issue-template-output.md#which-files-are-emitted) |
| `issue-form-orphaned` | error | An emitted file for which no form has `emitIssueForm: true`. Reported in that file. Not reported while a form definition has an error | [Keeping it in step](issue-template-output.md#keeping-it-in-step) |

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
| A long list SHOULD be a `dropdown` rather than a `checkbox` ([Type-ahead filtering](reference-data.md#type-ahead-filtering)) | The format does not say how long a list is long |
| Reference data MUST NOT hold anything that may not be public ([Visibility](reference-data.md#visibility)) | Whether a value may be public is not a property of the file |
| Every rule of [custom-checks.md](custom-checks.md): the `check` validator's properties, the files in the `checks` directory, loading each check, and the recommendation to report a check that no form uses | Custom checks are not implemented. A `check` validator is reported as `unsupported-validator-type`, and the `checks` directory is not read |
| An emitted issue form's `name` is distinct from the names of the repository's other issue templates ("Syntax for issue forms") | The linter compares the emitted issue forms with each other (`duplicate-issue-form-name`); it does not read templates the repository wrote itself |
| An emitted field label does not contain a word GitHub forbids in the label of an `input` or `textarea` ("Common validation errors when creating issue forms", such as "password") | GitHub does not publish the list |
| A row label of a reference data file is not empty or only white space, for a form that emits an issue form | A reference data file is checked on its own, without knowing which forms emit an issue form; only the form ID and `none` are checked across them (`issue-form-reserved-option`) |
| A repository has exactly one site definition ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions)) | The linter reads one input directory; a definition elsewhere in the repository is not visible to it |

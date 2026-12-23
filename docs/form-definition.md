# Form definition: supported field types and features

The field types and features of the form library that a form definition ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions)) may use, and for each one: the SPEC requirement it serves, the value it yields and how that value appears in the issue body, how the issue check enforces it, and what the issue template output does with it. Readers: form authors, the skill that writes form definitions, and whoever implements the linter, the body writer, the issue check, and the issue template output. The emitted issue form as a whole, and the complete list of what it drops, are in [issue-template-output.md](issue-template-output.md). The reasons for including and excluding are in [docs/decisions.md](decisions.md), entry 24; for the issue title and fixed values, entry 25; for forms that change a record, entry 46.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology). Field types, properties, and functions are named as the form library ([decision 1](decisions.md#1-form-library-surveyjs-form-library-definition-format-unchanged)) names them, at the version pinned in `package.json` (`survey-core` 3.2.7).

## Rule

A form definition MUST use only the properties listed in this document, at the places listed. Anything else, including a listed property at another place, is unsupported, and the linter MUST report it ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions)). The properties for what is [not covered by this list](#not-covered-by-this-list) are exempt until they are defined.

## Summary

| Entry | Kind | Applied only in the UI |
| --- | --- | --- |
| [`text`](#text) | Field type | Yes: single line |
| [`inputType`, `min`, `max`](#dates-and-numbers) | Field properties (`text`) | Yes: a value in the notation |
| [`comment`](#comment) | Field type | No |
| [`dropdown`](#dropdown) | Field type | Yes: value among the choices |
| [`radiogroup`](#radiogroup) | Field type | Yes: value among the choices |
| [`checkbox`](#checkbox) | Field type | Yes: values among the choices |
| [`tagbox`](#tagbox) | Field type | Yes: values among the choices |
| [`referenceData`](reference-data.md) | Field property (`dropdown`, `radiogroup`, `checkbox`, `tagbox`) | As for `choices`: see the field type |
| [`allowCustomChoices`](#custom-entries) | Field property (`dropdown`, `radiogroup`, `checkbox`, `tagbox`) | Yes: what an entry can be |
| [`title`, `description`](#title-and-description-help-text) | Field properties | No |
| [`isRequired`, `requiredIf`](#isrequired-and-requiredif) | Field properties | No |
| [`validators`: `regex`, `expression`](#validators-regex-and-expression), [`check`](custom-checks.md#the-check-validator) | Field property | No |
| [`visibleIf`](#visibleif-on-a-field-or-a-page) | Field and page property | Yes: no value while hidden |
| [`enableIf`](#enableif-on-a-field) | Field property | Yes: no editing while read-only; no rule applies |
| [`defaultValueExpression`](#defaultvalueexpression) | Field property | No |
| [`recordField`, `currentValue`](#record-forms) | Survey property; field property (`text`, `comment`, `dropdown`, `radiogroup`) | Yes: at least one change |
| [Choice `visibleIf`, `choicesVisibleIf`](#choice-visibleif-and-choicesvisibleif) | Choice and field properties | Yes: hidden choice not selectable |
| [Choice `enableIf`](#choice-enableif) | Choice property | Yes: disabled choice not selectable |
| [Choice `isExclusive`](#choice-isexclusive) | Choice property (`checkbox`, `tagbox`) | Yes: excludes every other choice |
| [`issueMetadata`](#issue-metadata) | Survey property | No |
| [`attachments`](#attachments) | Survey property | No |
| [`pages`](#pages) | Form structure | No |
| [Localizable strings](#localizable-strings) | Text properties | No |
| [Expressions](#expressions) | Language of every condition and expression | No |
| [`schema`, `patternText`](json-schema.md) | Survey property; field property (`text`, `comment`) | As for the rules it adds: see [json-schema.md](json-schema.md) |

"Applied only in the UI" means that the form library, given the values without a browser, does not reject a value that breaks the constraint. Each such entry states how the issue check enforces it ([SPEC 6.4](../SPEC.md#64-issue-check), client-only constraints). The results come from running the library without a browser; [`src/supported-subset.test.ts`](../src/supported-subset.test.ts) keeps them true across library upgrades.

### Coverage of SPEC 6.1

Every item a form MUST support ([SPEC 6.1](../SPEC.md#61-form-site), Forms) and the entries that serve it:

| SPEC 6.1 item | Entries |
| --- | --- |
| Client-side validation on every value change, including cross-field validation | [`isRequired`, `requiredIf`](#isrequired-and-requiredif); [`validators`](#validators-regex-and-expression) (`expression` is the cross-field rule). Evaluation on every value change is set by the form site ([decision 21](decisions.md#21-the-form-site-not-the-definition-sets-when-rules-are-evaluated)) |
| Conditional logic: visibility | [`visibleIf`](#visibleif-on-a-field-or-a-page) on a field or a page; [choice `visibleIf`, `choicesVisibleIf`](#choice-visibleif-and-choicesvisibleif) |
| Conditional logic: enablement (a disabled choice or a read-only field) | [Choice `enableIf`](#choice-enableif); [`enableIf`](#enableif-on-a-field) on a field |
| Conditional logic: requiredness | [`requiredIf`](#isrequired-and-requiredif) |
| Mutually exclusive choices within a multi-select field | [Choice `isExclusive`](#choice-isexclusive) on a [`checkbox`](#checkbox) or a [`tagbox`](#tagbox) |
| Choice lists from reference data, with type-ahead filtering | [`dropdown`](#dropdown), for one value, and [`tagbox`](#tagbox), for several (type-ahead filtering is on by default), with `referenceData` ([reference-data.md](reference-data.md)) |
| Dependent choices | [`choicesVisibleIf`, choice `visibleIf`](#choice-visibleif-and-choicesvisibleif) referring to another field; over reference data, with `{$item.<attribute>}` ([reference-data.md](reference-data.md#dependent-choices)) |
| Computed default values | [`defaultValueExpression`](#defaultvalueexpression) |
| Changing a record | [`recordField`, `currentValue`](#record-forms) |
| Multi-page forms with conditional page visibility | [`pages`](#pages); [`visibleIf`](#visibleif-on-a-field-or-a-page) on a page |
| Localization | [Localizable strings](#localizable-strings); the form's `defaultLocale` ([decision 20](decisions.md#20-a-form-definition-declares-its-form-id-and-default-locale-as-two-added-survey-properties)) |
| Help text per field | [`description`](#title-and-description-help-text) |
| Completion gating | No property: the form site blocks completion while any validation error remains ([decision 21](decisions.md#21-the-form-site-not-the-definition-sets-when-rules-are-evaluated)). The errors come from the validation entries above |

## Form

A form definition is one YAML file in the folder of the navigation page that the form belongs to ([Structure](site-definition.md#structure)). Its name is the form ID followed by `.yaml`; the form ID is not written in the file.

The root of a form definition is the form library's survey object with these properties:

| Property | Required | Value |
| --- | --- | --- |
| `defaultLocale` | Yes | A locale code, written as in the site definition ([Translations](site-definition.md#translations)). The locale of every `default` text in the file ([decision 20](decisions.md#20-a-form-definition-declares-its-form-id-and-default-locale-as-two-added-survey-properties)) |
| `title` | When the form emits an issue form ([SPEC 6.5](../SPEC.md#65-issue-template-output)); SHOULD be present otherwise | [Localizable string](#localizable-strings). The form's title: the page's heading and its name in the browser tab. If it is absent, or blank in the default locale, the form site shows the form ID instead |
| `description` | When the form emits an issue form | [Localizable string](#localizable-strings). Shown under the title. It can have headings, paragraphs, and lists, written as in a navigation page's description ([Descriptions](site-definition.md#descriptions)) |
| `issueTitle` | Yes | The [issue title](#issue-title) ([decision 25](decisions.md#25-a-form-definition-declares-the-issue-title-and-fixed-values-as-two-added-survey-properties)) |
| `fixedValues` | No | A non-empty sequence of [fixed values](#fixed-values) ([decision 25](decisions.md#25-a-form-definition-declares-the-issue-title-and-fixed-values-as-two-added-survey-properties)) |
| `issueMetadata` | No | The [labels, assignees, and type](#issue-metadata) that every issue of the form gets ([decision 52](decisions.md#52-a-form-sets-labels-assignees-and-a-type-through-a-markdown-issue-template-that-the-new-issue-url-names)) |
| `emitIssueForm` | No | `true` or `false`; absent is `false`. Whether the form emits a GitHub issue form ([issue-template-output.md](issue-template-output.md), [decision 35](decisions.md#35-an-emitted-issue-form-is-a-committed-file-written-by-a-command-and-checked-by-the-linter)) |
| `recordField` | No | The `name` of the field that selects the record the form changes ([Record forms](#record-forms)) |
| `attachments` | No | [Localizable string](#localizable-strings). What the requester is asked to attach on GitHub ([Attachments](#attachments)) |
| `schema` | No | A JSON Schema name: the form's fields are also checked against the rules of `schemas/<schema>.json` ([json-schema.md](json-schema.md)) |
| `pages` | Yes | A non-empty sequence of [pages](#pages) |

**Issue template output.** `title` in the default locale becomes the issue form's `name`, and the first paragraph of `description` in the default locale, on one line, its `description`; without a paragraph, the first heading or list item. GitHub requires both ("Syntax for issue forms", read 2026-11-22). For a form with `emitIssueForm: true`, neither may be empty or only white space, and the form ID MUST NOT be `none` in any letter case, because it is the only option of the `Form ID` element and GitHub refuses that option ([issue-template-output.md](issue-template-output.md#restrictions)). `emitIssueForm` itself is not part of the issue form.

### Issue title

`issueTitle` is a string from which the form site produces the title of the issue on completion. It is written in the form's default locale and is not a [localizable string](#localizable-strings): the issue title, like the human-readable part, is the same whatever the display locale.

It MAY contain *references*. A reference is `{`, the `name` of a field of the form, and `}`, and stands for that field's value. A reference ends at the first `}` after its `{`, so a field whose `name` contains `{` or `}` cannot be referenced.

```yaml
issueTitle: "New environment: {environmentName}"
```

**Producing the issue title.** On completion, with the final values:

1. Each reference is replaced by the referenced field's rendered value in the human-readable part ([SPEC 6.3](../SPEC.md#63-issue-body-format)) if the field is a written field and its value is not empty, and by the empty string otherwise. A reference to an unchanged field of a [record form](#record-forms) is therefore replaced by the empty string. The rendered value of a `text` field is the normalized text; of a `dropdown` or a `radiogroup`, the chosen choice's label in the default locale; of a `checkbox`, the chosen choices' labels in the default locale, in the order of the choice list, joined by `, `.
2. The characters that ECMAScript's `String.prototype.trim` removes are removed from the start and end of the result.

With the definition above, `environmentName` = `web-production` gives `New environment: web-production`; an empty `environmentName` gives `New environment:`.

`issueTitle`:

- MUST be a string and MUST NOT contain a line break (LF or CR).
- MUST NOT contain `{` other than at the start of a reference, or `}` other than at the end of one. Braces cannot be written as text.
- MUST refer only to fields of type `text`, `dropdown`, `radiogroup`, `checkbox`, or `tagbox`. A `comment` value can contain line breaks.
- MUST contain a character outside its references that `String.prototype.trim` would not remove, so that the issue title is never empty.

**Length.** The issue title is carried in the `title` query parameter of the new-issue URL and counts toward its limit ([decision 22](decisions.md#22-input-too-long-for-a-prefilled-url-is-handed-over-through-the-clipboard)); when the body is handed over through the clipboard, the issue title stays in the URL. A referenced `text` field, and a referenced field with [`allowCustomChoices`](#custom-entries), SHOULD therefore have a `regex` validator that bounds its length. The maximum length of an issue title on GitHub is **Unverified**.

- **SPEC:** 6.2 (a form definition declares the issue title); 6.1 (the new-issue URL has the `title` query parameter).
- **Issue body:** does not appear.
- **Issue check:** nothing to enforce. The issue title is not part of the body ([SPEC 6.4](../SPEC.md#64-issue-check), Scope), and the requester MAY edit it on the new-issue page.
- **Issue template output:** the issue form's `title`, the default title GitHub prefills ("Syntax for issue forms", read 2026-11-22), produced as above with every referenced field empty.

### Fixed values

`fixedValues` is a sequence of fixed values ([SPEC 4](../SPEC.md#4-terminology)). Each is a mapping with exactly these properties:

| Property | Required | Value |
| --- | --- | --- |
| `name` | Yes | A non-empty string of ASCII letters, digits, `-`, and `_`, unique among the form's fixed values. It MAY be the name of a field: fixed values and fields are separate members of the data block |
| `value` | Yes | A string of printable ASCII characters (U+0020 to U+007E) |

```yaml
fixedValues:
  - name: queue
    value: infrastructure
```

A fixed value's `value` MUST be a string (YAML reads an unquoted `1`, `true`, or `null` as another type). The form site shows no fixed value to the requester.

- **SPEC:** 6.2 (a form definition declares fixed values); 6.3 (the `fixed` member).
- **Issue body:** the data block's `fixed` member: one member per fixed value, in the order of `fixedValues`, with the fixed value's `name` and its `value` as a JSON string, as in `"fixed":{"queue":"infrastructure"}`. Without `fixedValues` there is no `fixed` member. Fixed values do not appear in the human-readable part.
- **Issue check:** **applied only in the UI:** the requester cannot change a fixed value in the form site, but can edit the issue body. In a body with a data block, the issue check MUST reject a `fixed` member that does not consist of exactly the declared names with the declared values: a missing or extra member, a different value (including one that is not a string), a `fixed` member when the form declares no fixed value, and no `fixed` member when it declares one. The order of the members is not compared. Each such violation identifies the fixed value's `name` (for an extra member, the member's name) in place of a field name, and the rule as "fixed value". A `fixed` member without members, in the data block of a form that declares no fixed value, is one violation that names no fixed value. A body without a data block has no fixed values and nothing to check.
- **Issue template output:** dropped; an issue created from an emitted issue form has no data block. SPEC 6.5 does not list fixed values among the dropped features; the skill's notice of the loss MUST include them.

### Issue metadata

`issueMetadata` is a mapping with at least one of these properties:

| Property | Value |
| --- | --- |
| `labels` | A non-empty sequence of label names. A name MUST NOT be empty, start or end with white space, or contain a comma or a line break |
| `assignees` | A non-empty sequence of GitHub usernames, without `@` |
| `type` | The name of an issue type. It MUST NOT be empty, start or end with white space, or contain a line break |

No label or username may be listed twice; letter case is ignored in the comparison.

```yaml
issueMetadata:
  labels:
    - bug
  type: Bug
```

GitHub sets them when the requester creates the issue. They are the same for every issue of the form: they cannot refer to a field. A project or a milestone cannot be set: GitHub requires write permission for the project from the requester, and an issue template has no key for a milestone ("Syntax for issue forms", read 2026-12-23).

The linter does not check that the repository has what the form names. The form author makes sure of it:

- A label MUST exist in the repository: "If a label does not already exist in the repository, it will not be automatically added to the issue" (same page).
- An assignee MUST have at least read access to the repository.
- A type MUST be one of the issue types of the repository's owner.

A form with `issueMetadata` emits a [metadata template](issue-template-output.md#the-metadata-template), a file that is committed with the form definition.

- **SPEC:** 6.2 (a form definition declares issue metadata); 6.5 (metadata template).
- **Issue body:** none.
- **Issue check:** not checked. A requester with permission can change the labels, assignees, and type on the new-issue page, and anyone with permission can change them later.
- **Issue template output:** `labels`, `assignees`, and `type` of the emitted issue form.

### Attachments

A form site has no server that could take a file, so a form has no field for one. GitHub takes files on its new-issue page. `attachments` says what the requester is asked to attach there:

```yaml
attachments:
  default: Screenshots or a screen recording that show the problem.
  ja: 問題が分かるスクリーンショットや画面の録画。
```

- The form site shows the text, and where to attach the files, at the end of the form's last page and again after completion.
- The body ends with the line `<!-- Attach files below this line. -->`. GitHub shows it in the text box of the new-issue page, and not in the created issue.
- **SPEC:** 6.3 (attachments).
- **Issue body:** the comment line, and what GitHub writes for the files. The data block does not name them.
- **Issue check:** accepts attached files after the data block and before the first section. A file attached between the sections, or a text next to a file, is reported as a disagreement. Whether anything is attached is not checked, so the text cannot make a file required; a form that needs to know can ask in a field.
- **Issue created with GitHub CLI:** `gh issue create --attach <file>` writes images and videos to the end of the body, where the issue check accepts them. It needs write access to the repository ("Attaching files with GitHub CLI", read 2026-12-23).
- **Issue template output:** dropped. In an issue form, the requester can attach files to every `comment` field without `codeLanguage`.

Adding `attachments` to a form does not affect its existing issues. Removing it makes the issue check report them, because the comment line is then text after the data block.

## Pages

A page has these properties:

| Property | Required | Value |
| --- | --- | --- |
| `name` | Yes | A non-empty string, unique among the form's pages |
| `title` | No | [Localizable string](#localizable-strings) |
| `visibleIf` | No | A condition ([Expressions](#expressions)). See [`visibleIf`](#visibleif-on-a-field-or-a-page) |
| `elements` | Yes | A non-empty sequence of fields |

- **SPEC 6.1:** multi-page forms.
- **Issue body:** pages themselves do not appear.
- **Issue check:** nothing beyond the fields' own rules and the page's `visibleIf`.
- **Issue template output:** dropped ([SPEC 6.5](../SPEC.md#65-issue-template-output)). The fields of every page are emitted in order, and page titles are not.

## Field types

Every field has these properties, plus those of its type:

| Property | Required | Value |
| --- | --- | --- |
| `type` | Yes | `text`, `comment`, `dropdown`, `radiogroup`, `checkbox`, or `tagbox` |
| `name` | Yes | A non-empty string of ASCII letters, digits, `-`, and `_`: the field's name, unique within the form. It is the field's key in the data block ([SPEC 6.3](../SPEC.md#63-issue-body-format)) and how expressions refer to it (`{name}`) |
| `title` | Yes | [Localizable string](#localizable-strings). The field's label |

and MAY have `description`, `isRequired`, `requiredIf`, `validators`, `visibleIf`, `enableIf`, and `defaultValueExpression`, described under [Features](#features). A `text` or `comment` field MAY also have `patternText`, the message for a rule of the form's JSON Schema ([json-schema.md](json-schema.md#messages)). A `text`, `comment`, `dropdown`, or `radiogroup` field MAY also have `currentValue` ([Record forms](#record-forms)).

The issue body format ([SPEC 6.3](../SPEC.md#63-issue-body-format), "Kinds of value") defines, for each kind of value, how it is normalized, how it is rendered in the human-readable part (empty or not), and how it is written in the data block, where an empty value is `null`. Below, each type states which of those kinds it yields, the JSON type of a non-empty value, and the GitHub issue form element whose layout it shares, citing the captured body in [`fixtures/github-issue-forms/bodies/`](../fixtures/github-issue-forms/bodies/) that shows it. No supported type yields the kind *boolean set*.

A field's `name` MUST consist only of ASCII letters, digits, `-`, and `_`, in every form. These are the characters GitHub allows in an `id` ("Syntax for GitHub's form schema", read 2026-11-22). In a form with `emitIssueForm: true`, a field's `name` is its element's `id` in the emitted issue form, and MUST NOT be `form-id`, the `id` of the `Form ID` element. A field label in the default locale MUST NOT then be empty or only white space.

The labels of a form's fields in the default locale MUST be distinct, so that a heading in the human-readable part identifies one field. A field's label in the default locale MUST NOT contain a line break (LF or CR), which would end its heading line. A field's label in the default locale MUST NOT be `Form ID`, which is the heading of the form ID section ([SPEC 6.3](../SPEC.md#63-issue-body-format), "Form ID section").

### `text`

A single-line text field, or, with `inputType`, a field for a date, a date and time, or a number.

| Property | Required | Value |
| --- | --- | --- |
| `inputType` | No | `date`, `datetime-local`, or `number`: see [Dates and numbers](#dates-and-numbers) |
| `min`, `max` | No | The least and the greatest value allowed, for `date` and `number` |

Without `inputType`:

- **SPEC 6.1:** none on its own; it is the field for a single-line value, which every listed feature applies to.
- **Kind:** text. JSON string.
- **Human-readable part:** the layout of an `input` element: the text, as in `### Input` of [`all-filled.md`](../fixtures/github-issue-forms/bodies/all-filled.md); empty, as in `### Input` of [`all-empty.md`](../fixtures/github-issue-forms/bodies/all-empty.md).
- **Issue check:** **applied only in the UI:** the input element holds one line, but the library accepts a value with a line break. The issue check MUST reject a line break (LF or CR) in the value, and a value that is not a JSON string (the library does not report one).
- **Issue template output:** an `input` element, `id` from `name`, `label` from `title`.

#### Dates and numbers

```yaml
- type: text
  name: startDate
  title: Start date
  inputType: date
  min: "2026-01-01"
- type: text
  name: seats
  title: Number of seats
  inputType: number
  min: 1
  max: 50
  validators:
    - type: expression
      expression: "{seats} empty or {seats} % 1 = 0"
      text: Enter a whole number.
```

The browser shows its own control for the type, such as a calendar.

| `inputType` | Value in both parts of the body | JSON type | `min`, `max` |
| --- | --- | --- | --- |
| `date` | `2026-12-24` | string | A date in the same notation |
| `datetime-local` | `2026-12-24T14:30+09:00`: the time as the requester entered it, and the offset of their time zone from UTC | string | Not supported |
| `number` | `1.5` | number | A number |

- **SPEC 6.1:** none on its own.
- **Kind:** date, date and time, or number.
- **Human-readable part:** the layout of an `input` element, as for a text.
- **Rules:** `min` and `max` are allowed values themselves, and `max` MUST NOT be less than `min`. They are fixed: a bound relative to today is not supported, because the issue check can run on a later day. Without `max`, the latest date is 2999-12-31. A `regex` validator is not supported on these fields; an `expression` validator is. Values of the same type can be compared: `{endDate} empty or {endDate} >= {startDate}`. Expressions and [custom checks](custom-checks.md) read a date and time without its offset, in the form site and in the issue check.
- **Numbers are for quantities.** A number is written without the zeros that do not change it (`1.50` as `1.5`, `007` as `7`), and one of more than 15 digits can lose digits. For an identifier, such as an account or a telephone number, use a `text` field without `inputType`.
- **Issue check:** **applied only in the UI:** the control accepts only a date that exists, or a number, but the library accepts other values. The issue check MUST reject a value of another JSON type, and a date, or a date and time, that does not exist or is in another notation. The library enforces `min` and `max`.
- **Issue template output:** an `input` element. A GitHub issue form has no control for dates or numbers, so the requester types the value; for a date, and a date and time, `placeholder` shows the notation. The issue check then reports a value in another notation.
- **[Record forms](#record-forms):** a `date` or `number` field MAY have `currentValue`; a `datetime-local` field MUST NOT.

### `comment`

A multi-line text field.

| Property | Required | Value |
| --- | --- | --- |
| `codeLanguage` | No | A language identifier: the value is [code](#code) |

- **SPEC 6.1:** none on its own; it is the field for a multi-line value.
- **Kind:** multi-line text, or code with `codeLanguage`. JSON string.
- **Human-readable part:** the layout of a `textarea` element without `render`: the text, line breaks kept, as in `### Textarea` of [`all-filled.md`](../fixtures/github-issue-forms/bodies/all-filled.md); empty, as in `### Textarea` of [`all-empty.md`](../fixtures/github-issue-forms/bodies/all-empty.md).
- **Issue check:** a value that is not a JSON string MUST be rejected (the library does not report one).
- **Issue template output:** a `textarea` element without `render`, `id` from `name`, `label` from `title`.

#### Code

A `comment` with `codeLanguage` is for text that the issue should show as it was entered: a log, an error message, a configuration file. In any other `comment`, GitHub reads the value as Markdown: a line that starts with `#` becomes a heading, and indentation is lost.

```yaml
- type: comment
  name: logs
  title: Logs or error messages
  codeLanguage: text
```

`codeLanguage` is the language identifier of the code block, by which GitHub colors the code: `text` for plain text, or, for example, `json`, `yaml`, or `shell`. It MUST consist of ASCII letters, digits, `+`, `#`, `.`, `_`, and `-`, and start with a letter or a digit. Whether GitHub knows the language is not checked. The form site shows the field in a fixed-width font.

What differs from a `comment` without it:

- **Normalization:** every ` ``` ` in the value is removed, so that a value cannot end its own code block, and then white space at either end, which includes the indentation of the first line. GitHub does the same.
- **Human-readable part:** the layout of a `textarea` element with `render`: the value in a code block, as in `### Textarea with render` of [`all-filled.md`](../fixtures/github-issue-forms/bodies/all-filled.md); empty, as in `### Textarea with render` of [`all-empty.md`](../fixtures/github-issue-forms/bodies/all-empty.md).
- **Issue template output:** the `textarea` element has `render`, with the same identifier.
- **[Record forms](#record-forms):** the field MUST NOT have `currentValue`.

Adding, changing, or removing `codeLanguage` changes how the issue body is written. The issue check then reports the two parts of an earlier issue as different when it checks that issue again.

### `dropdown`

A single-choice field over a list of choices, with type-ahead filtering (the library's `searchEnabled`, on by default; the property itself is not supported).

| Property | Required | Value |
| --- | --- | --- |
| `choices` | Exactly one of `choices` and `referenceData` | A non-empty sequence of [choices](#choices) |
| `referenceData` | Exactly one of `choices` and `referenceData` | A reference data name: the choices are the rows of that reference data file ([reference-data.md](reference-data.md)) |
| `choicesVisibleIf` | No | See [choice `visibleIf`, `choicesVisibleIf`](#choice-visibleif-and-choicesvisibleif) |
| `allowCustomChoices` | No | See [Custom entries](#custom-entries) |

- **SPEC 6.1:** choice lists with type-ahead filtering; choice lists populated from reference data; dependent choices.
- **Kind:** single choice. JSON string: the `value` of the chosen choice.
- **Human-readable part:** the layout of a single-selection `dropdown` element: the chosen choice's label in the default locale, as in `### Dropdown` of [`all-filled.md`](../fixtures/github-issue-forms/bodies/all-filled.md); empty, as in `### Dropdown` of [`all-empty.md`](../fixtures/github-issue-forms/bodies/all-empty.md).
- **Issue check:** **applied only in the UI:** the list offers only its choices, but the library's validation accepts any value. The issue check MUST reject a value that is not the `value` of one of the field's choices, unless the field takes [custom entries](#custom-entries). (The library's `setData` reports it as `invalidChoiceValue`, and an array as `invalidValueType`.) Hidden and disabled choices: see their entries.
- **Issue template output:** a `dropdown` element, `id` from `name`, `label` from `title`, `options` the choices' labels in the default locale, in order.

### `radiogroup`

A single-choice field over a list of choices, shown as radio buttons: every choice is on the page from the start, and one click selects it. In a field without `isRequired: true`, the requester can take the choice back with a button beside the field's title.

A `radiogroup` is a `dropdown` with another control. Everything this document and the documents it refers to state about a `dropdown` applies to it: the properties, the kind of value, the issue body, the issue check, and the issue template output. The exception is type-ahead filtering, which it does not have.

```yaml
- type: radiogroup
  name: reproducible
  title: Can you make it happen again?
  isRequired: true
  choices:
    - value: always
      text: Every time
    - value: sometimes
      text: Sometimes
    - value: once
      text: It happened once
```

- **SPEC 6.1:** what a `dropdown` serves, except type-ahead filtering.

See [Choosing a type for a choice list](#choosing-a-type-for-a-choice-list).

### `checkbox`

A multiple-choice field over a list of choices.

| Property | Required | Value |
| --- | --- | --- |
| `choices` | Exactly one of `choices` and `referenceData` | A non-empty sequence of [choices](#choices); a choice MAY also have `isExclusive` |
| `referenceData` | Exactly one of `choices` and `referenceData` | A reference data name: the choices are the rows of that reference data file ([reference-data.md](reference-data.md)) |
| `choicesVisibleIf` | No | See [choice `visibleIf`, `choicesVisibleIf`](#choice-visibleif-and-choicesvisibleif) |
| `allowCustomChoices` | No | See [Custom entries](#custom-entries) |

- **SPEC 6.1:** mutually exclusive choices within a multi-select field; choice lists populated from reference data; dependent choices.
- **Kind:** multiple choice. JSON array of strings: the `value` of each chosen choice, without repetition, in the order of the choice list.
- **Human-readable part:** the layout of a multiple-selection `dropdown` element: the chosen choices' labels in the default locale, joined by `, `, as in `### Dropdown with multiple` of [`all-filled.md`](../fixtures/github-issue-forms/bodies/all-filled.md) and [`all-chosen.md`](../fixtures/github-issue-forms/bodies/all-chosen.md); empty, as in `### Dropdown with multiple` of [`all-empty.md`](../fixtures/github-issue-forms/bodies/all-empty.md). It is not written as a task list (`### Checkboxes`).
- **Issue check:** **applied only in the UI:** the list offers only its choices, but the library's validation accepts any value, and `setData` accepts a string where an array is expected and a repeated choice. The issue check MUST reject a value that is not a JSON array of strings, an element that is not the `value` of one of the field's choices, and a repeated element. Hidden, disabled, and exclusive choices: see their entries.
- **Issue template output:** a `dropdown` element with `multiple: true`, `id` from `name`, `label` from `title`, `options` the choices' labels in the default locale, in order.

### `tagbox`

A multiple-choice field over a list of choices, with type-ahead filtering: the requester builds a list one entry at a time. The field shows the entries added so far and no other choices. Typing lists the choices whose labels contain the text, in the display locale; selecting one adds it and closes the list. Unless the field takes [custom entries](#custom-entries), text that matches no choice cannot be added: the list says that nothing matches, and the text is cleared when the requester presses Enter or leaves the field.

A `tagbox` is a `checkbox` with another control. Everything this document and the documents it refers to state about a `checkbox` applies to it: the properties, the kind of value, the issue body, the issue check, and the issue template output. The exception is that a `tagbox` with `allowCustomChoices: true` MAY have neither `choices` nor `referenceData`.

- **SPEC 6.1:** choice lists with type-ahead filtering in a field that holds several values, and what a `checkbox` serves.

See [Choosing a type for a choice list](#choosing-a-type-for-a-choice-list). For entries that are not in a prepared list, see [Custom entries](#custom-entries).

### Choosing a type for a choice list

| The requester selects | A few choices, all in view | A long list, filtered while typing |
| --- | --- | --- |
| One | [`radiogroup`](#radiogroup) | [`dropdown`](#dropdown) |
| Several | [`checkbox`](#checkbox) | [`tagbox`](#tagbox) |

Choices in view can be compared without opening a list, and each takes one click. They also make the page longer: up to about five choices are few. A list that is expected to grow SHOULD have a type of the right column from the start. Changing a field between the two types of a row changes neither its issues nor how existing issues are read.

### Custom entries

`allowCustomChoices: true` on a `dropdown`, `radiogroup`, `checkbox`, or `tagbox` lets the requester enter a value that is not among the field's choices. Without it, a field takes only its choices. It MUST be `true` or `false`.

| The requester enters | Only a choice | A choice or an own entry | Only own entries |
| --- | --- | --- | --- |
| One value | [`radiogroup`](#radiogroup), [`dropdown`](#dropdown) | The same with `allowCustomChoices` | [`text`](#text) |
| Several values | [`checkbox`](#checkbox), [`tagbox`](#tagbox) | The same with `allowCustomChoices` | `tagbox` with `allowCustomChoices` and no choices |

```yaml
- type: dropdown
  name: browser
  title: Browser
  allowCustomChoices: true
  choices: [Chrome, Edge, Firefox, Safari]
- type: tagbox
  name: hosts
  title: Host names
  allowCustomChoices: true
  validators:
    - type: regex
      regex: "^[a-z0-9.-]+$"
      text: Write each host name in lowercase, without a port.
```

- **In the form site.** In a `dropdown` or a `tagbox`, the requester types into the field and adds the text with Enter, by selecting it in the list, or by leaving the field. In a `tagbox`, a text with `, ` (comma, space) is added as several entries. A `radiogroup` and a `checkbox` have one more choice, "Other", with a text field. A `checkbox` therefore takes one own entry at most; use a `tagbox` for more.
- **Entries.** An entry is a text of one line, in any script, without white space at its ends. In a `checkbox` or a `tagbox` it cannot contain `, `. A text that is the value or the label of a choice, whatever its letter case, is not an entry but that choice. If the choice is hidden or disabled, the text is not accepted.
- **Value.** The entry itself, where the `value` of a choice would be: a string, or an element of the array, after the choices.
- **Human-readable part.** The entry as it is. The field has the layout of an `input` element, so an empty value is `_No response_` in a `dropdown` or a `radiogroup` too. Adding `allowCustomChoices` to a field with one value therefore changes how its empty value is written.
- **Rules.** The field's validators, and `pattern`, `minLength`, and `maxLength` of the form's JSON Schema, apply to every element of the value: to an entry and to the `value` of a choice.
- **Issue check:** **applied only in the UI:** an entry that is not one as described above is reported as `invalid-custom-choice`. Hidden and disabled choices are rejected as in any other field.
- **Issue template output:** an `input` element. The choices are dropped, because a GitHub issue form has no list that also takes a text; `description` can name them.

A `radiogroup` or a `checkbox` with `allowCustomChoices` MUST NOT have a choice with the value `other`, which the form library uses for the choice "Other". A record field MUST NOT have `allowCustomChoices`. In a [record form](#record-forms), the current value of a field with `allowCustomChoices` MAY be a text that is not among its choices.

### Choices

A choice of a `dropdown`, a `radiogroup`, a `checkbox`, or a `tagbox` is either a string, which is both its value and its label, or a mapping. A field with `referenceData` has the rows of its reference data file as choices instead ([reference-data.md](reference-data.md#row)); the rules below apply to them too.

| Property | Required | Value |
| --- | --- | --- |
| `value` | Yes | A string of printable ASCII characters (U+0020 to U+007E). Unique within the field |
| `text` | No | [Localizable string](#localizable-strings). The choice's label. If absent, the label is `value` |
| `visibleIf` | No | See [choice `visibleIf`](#choice-visibleif-and-choicesvisibleif) |
| `enableIf` | No | See [choice `enableIf`](#choice-enableif) |
| `isExclusive` | No, `checkbox` and `tagbox` only | See [choice `isExclusive`](#choice-isexclusive) |

A choice's label in the default locale:

- MUST be distinct from the labels of the field's other choices, so that a label in the human-readable part identifies one choice;
- MUST NOT contain `, ` (comma, space), which separates the labels of a multiple choice;
- MUST NOT be `None`, which is the human-readable part of an empty single choice.
- MUST NOT contain a line break (LF or CR), which would split the rendered value.

In a form with `emitIssueForm: true`, a choice's label in the default locale, including a row label of reference data, becomes an option of the emitted issue form, and MUST NOT be `none` in any letter case, empty, or only white space. GitHub refuses an issue form with such an option (observed on 2026-11-22: "options must not include the reserved word, 'None'" for `none`, with and without `default`).

A choice `value` MUST be a string (YAML reads an unquoted `1` or `true` as another type). It MUST consist only of printable ASCII characters (U+0020 to U+007E), because it is written into the data block whatever the display locale. A label in another script goes in `text`; a choice written as a string, which is both value and label, is therefore in ASCII too:

```yaml
choices:
  - value: production
    text:
      default: 本番
```

## Features

### `title` and `description` (help text)

`title` is the field's label; `description` is its help text, shown with the field. The help text is plain text: a line break is shown as one, and Markdown and HTML are shown as typed. It does not have the syntax of a form's description. An emitted issue form is different: GitHub shows an element's `description` as Markdown, so there `- ` at the start of a line becomes a list item.

- **SPEC 6.1:** help text per field (`description`).
- **Issue body:** the label in the default locale is the field's heading in the human-readable part ([SPEC 6.3](../SPEC.md#63-issue-body-format)). `description` does not appear.
- **Issue check:** nothing to enforce.
- **Issue template output:** `title` becomes the element's `label`, `description` its `description`, in the default locale. A `description` that is empty or only white space is left out, since GitHub refuses such a string.

### `isRequired` and `requiredIf`

`isRequired: true` makes the field required. `requiredIf` is a condition under which it is required. `isRequired` MUST be `true` or `false`.

- **SPEC 6.1:** client-side validation; conditional requiredness (`requiredIf`).
- **Issue body:** nothing of its own.
- **Issue check:** evaluated by the form library on the given values: an absent value, an empty array, and text of only white space fail. A required `dropdown`, `radiogroup`, `checkbox`, or `tagbox` whose value has no element that is a choice it offers fails too, so a value outside the choices or a hidden choice on such a field is also reported as required (corrected on 2026-11-22; pinned in [`src/supported-subset.test.ts`](../src/supported-subset.test.ts)). Like every rule, it does not apply to a field that is hidden ([`visibleIf`](#visibleif-on-a-field-or-a-page)) or read-only ([`enableIf`](#enableif-on-a-field)) under the values.
- **Issue template output:** `isRequired: true` becomes `validations: required: true`, which GitHub applies only in public repositories ("Syntax for GitHub's form schema", read 2026-11-22), unless the field or its page has `visibleIf`: such a field is not required in the issue form, because the issue form shows it always, and requiring it would make the requester enter a value that the issue check rejects when the form would hide the field. `requiredIf` is dropped ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

### `validators`: `regex` and `expression`

A sequence of validators. Each has `type`, an optional `text` ([localizable string](#localizable-strings), the error message), and:

| `type` | Property | Fails when |
| --- | --- | --- |
| `regex` | `regex`: a regular expression | The value does not match. An empty value passes. In a `checkbox` or a `tagbox`, every value of the list is matched on its own |
| `expression` | `expression`: a condition ([Expressions](#expressions)) | The condition is false. It is evaluated even when the field is empty, so a rule that should leave an empty value to `isRequired` has to say so (`{x} empty or …`) |

- **SPEC 6.1:** client-side validation; cross-field validation (`expression`, which can refer to any field).
- **Issue body:** nothing of its own.
- **Issue check:** evaluated by the form library on the given values, except on a field that is hidden or read-only under them. The given values are those read from the issue, so a text value is the one normalized by [SPEC 6.3](../SPEC.md#63-issue-body-format) (line breaks as LF, leading and trailing white space removed). The form site evaluates the value as typed while the requester edits it, and the normalized value once they leave the field and on completion ([decision 27](decisions.md#27-on-completion-the-form-site-evaluates-rules-on-the-normalized-text-values)). A validator SHOULD NOT depend on leading or trailing white space or on CR, or it can pass in the form site and fail in the issue check.
- **Issue template output:** dropped ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

### `visibleIf` on a field or a page

A condition under which the field, or every field of the page, is shown.

- **SPEC 6.1:** conditional visibility of fields and pages; skip logic (on a page).
- **Issue body:** a field that is hidden under the final values, or on a page that is, is not an included field and appears in neither part ([SPEC 6.3](../SPEC.md#63-issue-body-format), "Included fields").
- **Issue check:** **applied only in the UI:** a hidden field takes no input, and the form site removes its value as soon as it is hidden, but the library's validation accepts a value for a hidden field and does not validate it. The issue check MUST reject a value for a field that is hidden under the given values (a member in the data block, or a section with a value that is not empty), and MUST NOT apply a hidden field's other rules.
- **Issue template output:** dropped; the field is always emitted, and not required ([SPEC 6.5](../SPEC.md#65-issue-template-output); [`isRequired`](#isrequired-and-requiredif)).

A field that depends on another field of its page SHOULD have a `visibleIf` that hides it until that field is answered: see [Dependent fields](#dependent-fields).

### `enableIf` on a field

A condition under which the field can be edited; otherwise it is read-only.

- **SPEC 6.1:** conditional enablement (a read-only field).
- **Issue body:** nothing of its own.
- **Issue check:** **applied only in the UI:** the constraint is that the requester cannot edit the field while it is read-only. The library keeps a value entered before the field became read-only, so the final values cannot show whether the constraint was respected. The library also applies none of a read-only field's rules (`isRequired`, `requiredIf`, `validators`). The issue check MUST do the same, so that a value the form site accepted is not rejected: while a field is read-only under the given values, its `isRequired`, `requiredIf`, and `validators` are not applied. The checks of its type (JSON type, line breaks, the value among the choices, hidden, disabled, and exclusive choices, repetition) still apply; the form site clears hidden and disabled choices whether or not the field is read-only.
- **Issue template output:** dropped; the field is always editable ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

### `defaultValueExpression`

An expression whose result is the field's initial value, recomputed while its inputs change until the requester edits the field.

- **SPEC 6.1:** computed default values.
- **Issue body:** the value, as for any value of the field's type.
- **Issue check:** nothing to enforce: the requester MAY overwrite the value. The issue check MUST evaluate the given values as they are, without filling a missing value from the expression. The first assignment of values to a new model does fill a field that has no value yet from its expression, and assigning the same values again leaves it without one, so the issue check assigns them until the library holds exactly the given values (corrected on 2026-11-22; pinned in [`src/supported-subset.test.ts`](../src/supported-subset.test.ts)).
- **Issue template output:** dropped. SPEC 6.5 does not list it among the dropped features; the skill's notice of the loss MUST include it.
- **Restriction:** the expression MUST NOT produce a choice that is disabled under the same values. Such a choice is not cleared when it becomes disabled, so the issue would fail the check.

### Choice `visibleIf` and `choicesVisibleIf`

A choice's `visibleIf` is a condition under which that choice is offered. A field's `choicesVisibleIf` is a condition evaluated for each choice, with `{item}` standing for the choice's value and, on a field with `referenceData`, `{$item.<attribute>}` for an attribute of the row ([reference-data.md](reference-data.md#dependent-choices)). Referring to another field makes the choices dependent on it.

- **SPEC 6.1:** conditional visibility of choices; dependent choices.
- **Issue body:** nothing of its own.
- **Issue check:** **applied only in the UI:** a hidden choice cannot be selected, and the library clears a selected choice when it becomes hidden, but the library's validation accepts it. The issue check MUST reject a value, or an array element, that is a choice hidden under the given values. The library's `setData` reports such a value as `invalidChoiceValue` only when the choice was already hidden; when the value that hides it is assigned in the same call, it removes the value without reporting it, unless `reportExpressionResultMismatches` is set.
- **Issue template output:** dropped; every choice is emitted ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

### Choice `enableIf`

A condition under which the choice can be selected; otherwise it is shown disabled.

- **SPEC 6.1:** conditional enablement (a disabled choice).
- **Issue body:** nothing of its own.
- **Issue check:** **applied only in the UI:** a disabled choice cannot be selected, but the library's validation and `setData` both accept it. The form site clears a selected choice when it becomes disabled (the library alone keeps it). The issue check MUST reject a value, or an array element, that is a choice disabled under the given values.
- **Issue template output:** dropped; every choice can be selected ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

### Choice `isExclusive`

On a choice of a `checkbox` or a `tagbox`: selecting it clears every other choice, and selecting another choice clears it. `isExclusive` MUST be `true` or `false`.

- **SPEC 6.1:** mutually exclusive choices within a multi-select field.
- **Issue body:** nothing of its own.
- **Issue check:** **applied only in the UI:** the library enforces it when a choice is clicked, but its validation and `setData` accept an array that holds an exclusive choice and another choice. The issue check MUST reject such an array.
- **Issue template output:** the choice is emitted as an ordinary option; the exclusion is dropped. SPEC 6.5 does not list it among the dropped features; the skill's notice of the loss MUST include it.

### Localizable strings

Every `title`, `description`, choice `text`, and validator `text` is a localizable string: a plain string, or a mapping from locale code to text with a `default` key, written as in the site definition ([Translations](site-definition.md#translations)). The `default` text is in the form's `defaultLocale`.

- **SPEC 6.1:** localization.
- **Issue body:** labels and choice labels appear in the default locale, whatever the display locale ([SPEC 6.3](../SPEC.md#63-issue-body-format)). Values do not depend on the display locale.
- **Issue check:** reads labels in the default locale only.
- **Issue template output:** the `default` texts; translations are dropped ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

### Expressions

Conditions (`visibleIf`, `enableIf`, `requiredIf`, `choicesVisibleIf`, the `expression` validator) and `defaultValueExpression` are written in the form library's expression language: field references (`{name}`, and `{item}` in `choicesVisibleIf`), attributes of reference data rows (`{$item.<attribute>}`, only in the `choicesVisibleIf` of a field with `referenceData`, [reference-data.md](reference-data.md#dependent-choices)), literals, and its comparison, logical, arithmetic, and string operators. The only function supported is `iif`.

- Every condition and expression MUST be a string. YAML reads an unquoted `false` or `true` as a boolean, so quote it (`enableIf: "false"`).
- A field reference `{name}` MUST be the `name` of a field of the form, written exactly as declared, case included. The form library itself resolves a reference regardless of case (observed with `survey-core` 3.2.7: `{Project}` reads the field `project`); a reference that differs from the `name` only in case is still not supported.
- A string or number that a `dropdown`, `radiogroup`, `checkbox`, or `tagbox` is compared with SHOULD be the `value` of one of its choices, not a label. With any other one, such as a misspelled value or one that was renamed, the comparison has the same result whatever the requester chooses, and the field or page it controls never appears or always does. The linter reports it (`unknown-choice-value`), except for a field with [`allowCustomChoices`](#custom-entries).
- Other names in braces, such as the library's own variables or paths into a value (`{name.length}`), are not field references and are not supported.

The issue check evaluates them with the form library on the given values, so they mean the same in the form site and in the issue check.

## Dependent fields

A field whose choices, value, requiredness, or rules depend on another field SHOULD NOT be shown before that field is answered, so that the requester does not read or fill in something that is about to change. The linter reports a field that does not follow this rule as a warning ([lint-rules.md](lint-rules.md): `dependent-field-not-hidden`, `dependency-on-later-page`). The reasons are in [decision 41](decisions.md#41-a-field-is-hidden-until-the-fields-it-depends-on-are-answered-a-rule-for-form-authors-checked-by-a-lint-warning).

**Depends on.** A field *depends on* another field of the form, its *dependency*, when one of these refers to that field, by `{name}` in an expression or by name in `fields`, or when the field has a `currentValue` and the other field is the record field:

| Property of the field | Counts | What changes with the dependency |
| --- | --- | --- |
| `choicesVisibleIf`, a choice's `visibleIf`, a choice's `enableIf` | Yes | The choices offered |
| `defaultValueExpression` | Yes | The value |
| `currentValue` | Yes, on the record field | The value |
| `requiredIf` | Yes | Whether a value is required |
| An `expression` validator's `expression` | Yes | Whether the value is accepted |
| A `check` validator's `fields` | Yes | Whether the value is accepted |
| `enableIf` | No | Whether the field can be edited. A read-only field takes no input, so there is nothing to fill in too early |
| `visibleIf` | No | It is how the field waits for its dependencies |

A reference to the field itself, `{item}`, and `{$item.<attribute>}` are not dependencies. Only a field with `isRequired: true` counts as a dependency: a field that is optional, or required only under `requiredIf`, may be left empty, and a field that waits for it would then never be shown.

**Answered.** A field is *answered* when its value is not empty, as the form library's `notempty` decides it: a non-empty string, a chosen choice, or a non-empty array of choices.

**Rule.**

- A field that depends on a field on the **same page** SHOULD have a `visibleIf` that is false whenever that field is not answered.
- A field SHOULD NOT depend on a field on a **later page**, which the requester answers after the field's own page. Hiding it does not help: it would appear on a page the requester has already left. Move the field to its dependency's page or a later one.
- A dependency on an **earlier page** needs nothing: the requester answers it first.

The rule is about direct dependencies. In a chain, where C depends on B and B depends on A, B waits for A and C waits for B.

**Pattern.** Start the field's `visibleIf` with `{<dependency>} notempty` for each dependency on its page, joined by `and`, followed by any condition the field already had, in parentheses:

```yaml
- type: text
  name: environmentName
  isRequired: true
  visibleIf: "{project} notempty and {stage} notempty"
  defaultValueExpression: "iif({project} notempty and {stage} notempty, {project} + '-' + {stage}, '')"
```

`environmentName` appears once `project` and `stage` are answered, filled in from them.

**What the linter accepts.** The linter decides from how the condition is written, without evaluating it. A `visibleIf` is accepted as waiting for a dependency `a` when it is one of these, or an `and` with one of these as an operand, or an `or` of which every operand is accepted:

- `{a} notempty`
- `{a} = x` or `x = {a}`, and `{a} contains x`, where `x` is a number or a quoted string other than `''`
- `{a} anyof [...]` and `{a} allof [...]`, over one or more such literals

Any other condition is reported, including one that happens to be false while `a` is empty, such as `{a} > 0`, `{a} != 'x'`, `!({a} empty)`, a comparison with another field, or `iif`. Prefix it with `{a} notempty and`.

**When the field appears.** When the field becomes visible, its `defaultValueExpression` is applied, and recomputed while its dependencies change, until the requester edits the field. Hidden again, the field is not an included field and holds no value: a condition or an expression that refers to it reads an empty value. When it is shown again, it has the value that the requester entered, except in a [record form](#record-forms) and after a reload of the page. (Verified with `survey-core` 3.2.7 without a browser and in a browser; pinned in [`src/form-to-check.test.ts`](../src/form-to-check.test.ts) and [`src/supported-subset.test.ts`](../src/supported-subset.test.ts).)

**Consequences.** A field that follows the rule has `visibleIf`, so everything stated for [`visibleIf`](#visibleif-on-a-field-or-a-page) applies: it is not an included field while hidden, its rules are not applied while hidden, the issue check rejects a value for it when the given values hide it, and in an emitted issue form it is not required ([issue-template-output.md](issue-template-output.md#what-an-emitted-issue-form-drops)).

## Record forms

A *record form* changes an existing record: the requester selects the record, sees its current values, and edits only what should change. The issue contains only the changes. Record, record field, current value, and unchanged field are defined in [SPEC section 4](../SPEC.md#4-terminology); the reasons for this design are in [decision 46](decisions.md#46-a-form-that-changes-a-record-starts-at-its-current-values-and-writes-only-the-changes).

```yaml
recordField: account
pages:
  - name: target
    elements:
      - type: dropdown
        name: account
        title: Account
        isRequired: true
        referenceData: accounts
  - name: settings
    elements:
      - type: dropdown
        name: group
        title: Group
        currentValue: groupNow
        choices: [ops, dev]
      - type: comment
        name: remarks
        title: Remarks
        currentValue: remarksNow
      - type: text
        name: reason
        title: Reason for the change
```

with the records in `data/accounts.yaml`:

```yaml
defaultLocale: en
choices:
  - value: web-admin
    text: Web administrator
    groupNow: ops
    remarksNow: ""
```

Here `group` starts at `ops` and `remarks` starts empty when the requester selects "Web administrator". `reason` has no current value and behaves as in any other form.

**`recordField`** is a property of the form. It MUST be the `name` of a `dropdown` or `radiogroup` with `referenceData` that is required, by `isRequired: true` or by the form's JSON Schema. The file's rows are the records. At least one field of the form MUST have `currentValue`.

**`currentValue`** is a property of a `text`, `comment`, `dropdown`, or `radiogroup` field. It names the attribute ([reference-data.md](reference-data.md#row)) of the records that holds the field's current value. An empty string means that the field is empty. A `checkbox` or `tagbox` field cannot have a current value ([decision 46](decisions.md#46-a-form-that-changes-a-record-starts-at-its-current-values-and-writes-only-the-changes)).

- The form MUST have a `recordField`, and the field MUST NOT be the record field.
- The field MUST NOT have `defaultValueExpression`, `codeLanguage`, or `inputType: datetime-local`.
- Every record's value MUST be one the field can hold: for a `dropdown` or `radiogroup`, the `value` of one of its choices, from `choices` or `referenceData`, or the empty string; for a `text` field, without a line break; for a field with `inputType`, a date or a number. The record holds a number as a string, such as `"25"`, as every attribute.
- Every record's values SHOULD satisfy the field's rules. The requester has to correct one that does not before completing the form.
- Current values are compared after the normalization of [SPEC 6.3](../SPEC.md#63-issue-body-format), so white space at either end is not a change.

A field with a current value depends on the record field ([Dependent fields](#dependent-fields)). The record field SHOULD be alone on the first page.

**In the form site.**

- Selecting a record gives every shown field with a current value that value. Selecting another record replaces the values and discards the requester's edits to these fields, without asking. Other fields keep their values.
- A hidden field holds no value, so a condition that refers to it reads an empty value. When the field is shown, it starts at its current value again, without an earlier edit.
- If the current value is a choice that is hidden or disabled when the field is shown, the field starts empty and shows a notice with the current value. Left empty, it is an unchanged field, so the requester cannot ask in the form to empty it; a draft can, with `null`. If a change to another field makes the choice available, an empty field is set to its current value.
- While a field is changed, it is marked, and the current value and an undo button are shown below it. This moves no other field.
- When a change to another field with a current value hides or disables a field's choice, the field becomes empty and counts as changed. Undoing the other change does not restore it; its own undo button does.
- The rules apply to every shown field, unchanged fields included. A current value that breaks a rule has to be corrected before the form can be completed.
- The form cannot be completed while no field with a current value has changed, even if other fields have been filled in.

**In the values of an issue.** The members of the data block's `fields`, the values of a draft ([issue-check.md](issue-check.md#draft-mode)), and those of a fixture case ([fixture-tests.md](fixture-tests.md#case)) have the same meaning for a field with a current value:

| Member | Meaning |
| --- | --- |
| Absent | No change is requested. This includes a field that the requested values hide |
| `null` | A request to empty the field |
| A value | A request to set the field to that value |

Every other field is written as in any form, `null` when it is empty.

- **SPEC 6.1:** changing a record.
- **Issue body:** an unchanged field appears in neither part.
- **Issue check:** the form's rules are evaluated on the values the issue states, together with the current values of the shown fields it leaves out. For a field it leaves out, only the violations that the changes to fields with a current value cause are reported, not those that are there without them. **Applied only in the UI:** the requester cannot complete the form without a change; the issue check MUST reject an issue that selects a record and states no field with a current value (`no-change`, [issue-check-rules.md](issue-check-rules.md)). A stated value MAY equal the current value; the form's rules apply to it as to any stated value.
- **Issue template output:** none. A form with `recordField` MUST NOT have `emitIssueForm: true`.

## Set by the form site

These library settings are set by the form site and the browserless evaluation, not by the form definition; the properties that the library reads from a definition are therefore not supported:

| Setting | Value | Where it is recorded |
| --- | --- | --- |
| `checkErrorsMode` | `onValueChanged` | [Decision 21](decisions.md#21-the-form-site-not-the-definition-sets-when-rules-are-evaluated) |
| `textUpdateMode` | `onTyping` | [Decision 21](decisions.md#21-the-form-site-not-the-definition-sets-when-rules-are-evaluated) |
| `clearInvisibleValues` | `onHiddenContainer` in the form site: a field's value is removed when the field or its page is hidden. The browserless evaluation has `onComplete`, the library's default, so that it can report a value given for a hidden field | [Decision 68](decisions.md#68-a-hidden-field-holds-no-value-while-the-form-is-filled-in) |
| `clearDisabledChoices` | `true`: a selected choice is removed when it becomes disabled. It is not a definition property in the library | [Decision 24](decisions.md#24-supported-field-types-and-features) |

## Not supported

Everything not listed above is unsupported. Common ones a form author may reach for, and what to use instead:

| Library feature | Instead |
| --- | --- |
| `boolean` | `radiogroup` or `dropdown` with two choices |
| `rating`, `ranking`, `imagepicker`, `matrix`, `multipletext`, `signaturepad`, `slider` | Not available |
| `text` with another `inputType` (`email`, `url`, `tel`, `time`, …) | `text` with a `regex` validator |
| `maxLength`, `minLength` | `regex` or `expression` validator; `minLength` and `maxLength` in the form's JSON Schema ([json-schema.md](json-schema.md)) |
| `minValueExpression`, `maxValueExpression`, `step` | `expression` validator |
| `panel` | Fields directly on a page |
| `paneldynamic`, `matrixdynamic` | Not available: repeating groups are not part of v1 ([SPEC 11](../SPEC.md#11-scope-by-version)) |
| `file` | [`attachments`](#attachments): the requester attaches files on GitHub. Uploading them from the form is a non-goal ([SPEC 9](../SPEC.md#9-non-goals)) |
| `html`, `image`, `expression` (field type) | `description` for help text; the form's `description`, with headings and lists, for an introduction |
| `showNoneItem`, `showSelectAllItem`, `showOtherItem`, `showCommentArea` | A choice with `isExclusive` for "None"; [`allowCustomChoices`](#custom-entries) for "Other" |
| `defaultValue` | `defaultValueExpression` with a literal (`"'value'"`); `currentValue` for the values of an existing record ([Record forms](#record-forms)) |
| `readOnly` | `enableIf: "false"` |
| `setValueIf`, `setValueExpression`, `resetValueIf`, `triggers`, `calculatedValues` | `defaultValueExpression` |
| `choicesByUrl` | `referenceData` ([reference-data.md](reference-data.md)) |
| `choicesFromQuestion` | `choices` |
| `validators` of type `numeric`, `text`, `email`, `answercount` | `regex` or `expression` |
| Functions other than `iif`, custom functions | Custom checks ([custom-checks.md](custom-checks.md)) for what expressions cannot express |
| `placeholder`, `requiredErrorText`, other presentation properties | Not available |

## Not covered by this list

- **Reference data as an allow list.** [SPEC section 4](../SPEC.md#4-terminology) defines reference data as supplying choice lists and allow lists. Choice lists are defined in [reference-data.md](reference-data.md); checking a value against reference data as an allow list is not defined yet.
- **Custom checks.** The `check` validator, and the files it names, are defined in [custom-checks.md](custom-checks.md).
- **JSON Schema.** `schema`, `patternText`, and the rules a JSON Schema file adds to a form are defined in [json-schema.md](json-schema.md).

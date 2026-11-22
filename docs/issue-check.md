# Issue check: command and output

How to run the issue check ([SPEC 6.4](../SPEC.md#64-issue-check)) as a command, and the result it prints. Readers: maintainers and automation that run it, issue consumers and agents that read its output, and whoever implements or changes it. The rules a violation names are in [issue-check-rules.md](issue-check-rules.md). The reasons for the choices below are in [docs/decisions.md](decisions.md), entry 28.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology).

## Running it

```sh
node check-issue.js <definitions-dir> [<body-file>]
node check-issue.js --draft <form-id> <definitions-dir> [<values-file>]
node check-issue.js --cases <definitions-dir> <cases-path>
```

- `<definitions-dir>` holds the site definition as `site.yaml`, the form definitions as `forms/*.yaml`, and the reference data files as `data/*.yaml`, the layout the site generator and the linter read ([lint-rules.md](lint-rules.md)). A field with `referenceData` is checked against the rows of its file as read from this directory when the command runs ([reference-data.md](reference-data.md#how-the-form-site-and-the-issue-check-obtain-the-data)).
- Without `<body-file>` or `<values-file>`, or with `-`, the input is read from standard input, as UTF-8.
- The command needs no network access and changes nothing: it reads its input and prints its result.

Before checking, the command lints the definitions. If the linter reports any error, the command does not check the input and its result is `could-not-run`; the errors are printed in the summary. Warnings do not stop it.

### Checking an issue body

The input is the issue body as GitHub stores it. The body is data: it is parsed, never evaluated ([SPEC 8](../SPEC.md#8-trust-and-visibility)). The body is read as [SPEC 6.3](../SPEC.md#63-issue-body-format), "Reading a body", defines.

**How the form is identified.** The form is the one whose `formId` equals the data block's `form` member. In a body without a data block (an issue created from an emitted issue form, or written by hand), it is the one whose `formId` equals the value of the form ID section, the `### Form ID` section that ends such a body ([SPEC 6.3](../SPEC.md#63-issue-body-format), "Form ID section").

- A body without a data block and without a form ID section is `unidentified-form` with the reason `no-data-block`, whatever its other sections say.
- A data block whose `form`, or a form ID section whose value, no form definition declares is `unidentified-form` with the reason `unknown-form`; `form` is that `form` member or value.

**Not implemented yet:** the command does not read the form ID section. It reports every body without a data block as `unidentified-form` with the reason `no-data-block`, and does not read its sections.
- A malformed data block is not read, so its `form` member does not identify a form: the result is `fail`, with `form` `null`.

With the form identified, the result lists, in this order: the disagreements between the two parts, the violations of the form's rules, and the violations of its fixed values. The rules are evaluated on the normalized text values; a `text` or `comment` value in the data block that is not normalized is itself a violation (`not-normalized`).

### Draft mode

`--draft <form-id>` checks field values for an issue that does not exist yet and writes its title and body. The input is one JSON object with one member per field name, of the same shape as the data block's `fields` member ([SPEC 6.3](../SPEC.md#63-issue-body-format)): a string for `text`, `comment`, and `dropdown`, an array of strings for `checkbox`, `null` or no member for an empty value.

```json
{"project":"web","stage":"production","services":["database","cache"]}
```

- The string value of each `text` and `comment` field is normalized as SPEC 6.3 defines (line breaks as LF, white space at either end removed), as the form site does on completion. The rules are then evaluated on the values as given: a member for a field that is not an included field under the values is a violation (`not-included`), even when it is `null`, and so is a name the form does not declare (`unknown-field`).
- When the values have no violation, the result is the check of the written body, so a pass in draft mode is the result the issue check gives the issue created with that body.
- The title and body are written as the form site writes them, byte for byte. They are written whenever the values can be written, also for a `fail`; values that cannot be written (for example, a number for a `text` field) give `issue` `null`.
- Input that is not one JSON object, or that names a member twice, is `could-not-run`.

### Fixture test mode

`--cases` runs the fixture tests of [SPEC 6.6](../SPEC.md#66-agent-skill): it checks the values of every case in draft mode and compares the result with the case's expectation. `<cases-path>` is a case file or a directory of case files, in the format of [fixture-tests.md](fixture-tests.md). It is required; the cases are not read from standard input.

The result is `pass` when every case is as expected and no case file is invalid, and `fail` otherwise. It is never `unidentified-form`: a case file naming a form that no definition declares is an invalid case file. A case path that does not exist, or a directory without case files, is `could-not-run`, as are definitions with a lint error.

In this mode the JSON object has these members in place of those of [Result](#result):

| Member | Present | Value |
| --- | --- | --- |
| `result` | Always | `pass`, `fail`, or `could-not-run`, with the exit statuses below |
| `cases` | Except for `could-not-run` | The number of cases run. An invalid case is not run |
| `findings` | Except for `could-not-run` | The findings, as below, in the order of the files and of the cases in each file. Empty for `pass` |
| `message` | `could-not-run` | What prevented the run, for a reader |

| `type` | Members | Meaning |
| --- | --- | --- |
| `difference` | `file`, `case`, `expected`, `actual` | The case named `case` in `file` is not as expected. `expected` and `actual` are each `"pass"` or an array of findings as draft mode reports them ([Findings](#findings)); an expected violation is written as a `violation` finding |
| `invalid-case-file` | `file`, `path`, `reason`, `message` | The file, or a case in it, does not follow the format. `path` is where, as `cases[2].expect[0].rule`, or `(root)`; `reason` is one of [fixture-tests.md](fixture-tests.md#invalid-case-files) |

`file` is the case path, or, for a directory, the directory joined with the file's name.

```json
{"result":"pass","cases":13,"findings":[]}
{"result":"fail","cases":2,"findings":[{"type":"difference","file":"rich-issue-forms/cases/new-environment.yaml","case":"a public endpoint for development","expected":"pass","actual":[{"type":"violation","field":"services","rule":"disabled-choice"}]}]}
{"result":"fail","cases":0,"findings":[{"type":"invalid-case-file","file":"cases/broken.yaml","path":"form","reason":"unknown-form","message":"no form definition declares new-envirnoment"}]}
```

## Output

The command prints its result as one JSON object, on one line, on standard output, and a readable summary on standard error. Automation SHOULD read the JSON object or the exit status, not the summary, whose wording may change.

### Result

| Member | Present | Value |
| --- | --- | --- |
| `result` | Always | One of the result identifiers below |
| `form` | Except for `could-not-run` | The form ID of the form checked against, or the form ID that no definition declares; `null` when no form ID was read |
| `findings` | Except for `could-not-run` | The findings, as below. Empty for `pass` and `unidentified-form`; not empty for `fail` |
| `reason` | `unidentified-form` | `no-data-block` or `unknown-form`, as above |
| `issue` | Draft mode, except for `could-not-run` | `{"title": …, "body": …}`, or `null` |
| `message` | `could-not-run` | What prevented the check, for a reader |

| Result | Exit status | Meaning |
| --- | --- | --- |
| `pass` | 0 | The form is identified and there is no finding. In fixture test mode: every case is as expected |
| `fail` | 1 | At least one finding. In fixture test mode: a difference or an invalid case file |
| `could-not-run` | 2 | No result: wrong arguments, a definitions directory or input file that cannot be read, definitions with a lint error, input that is not a JSON object in draft mode, a case path without case files in fixture test mode, or an error during the check |
| `unidentified-form` | 3 | The form cannot be identified |

Only exit status 0 is a pass.

Examples:

```json
{"result":"pass","form":"new-environment","findings":[]}
{"result":"fail","form":"new-environment","findings":[{"type":"disagreement","reason":"parts-differ"},{"type":"violation","field":"project","rule":"regex"}]}
{"result":"unidentified-form","form":null,"reason":"no-data-block","findings":[]}
{"result":"could-not-run","message":"the definitions in forms have 1 lint error(s)"}
```

### Findings

Each finding is a JSON object whose `type` member says what it is. Its other members depend on the type.

| `type` | Members | Meaning |
| --- | --- | --- |
| `violation` | `field`, `rule` | The field breaks the rule. `field` is the field's name, or, for `unknown-field`, the name as given; `rule` is an identifier of [issue-check-rules.md](issue-check-rules.md) |
| `violation` | `fixedValue`, `rule` | `rule` is `fixed-value`: the data block's `fixed` member is not as declared for this fixed value. `fixedValue` is the fixed value's name, or the member's name for an extra member; `null` for a `fixed` member without members when the form declares no fixed value |
| `disagreement` | `reason`, and `field` for `unrenderable-value` | The two parts of the body disagree; see below |
| `malformed-data-block` | `reason`, and the member below | The data block is malformed (SPEC 6.3); see below |

Disagreement reasons:

| `reason` | Meaning |
| --- | --- |
| `trailing-text` | The body has text after the data block. The LF that ends the `</details>` line is not text after it |
| `parts-differ` | The human-readable part differs from the one written from the data block's values with the form definition |
| `unrenderable-value` | The member of `fields` for `field` has a value that cannot be written, so the parts are not compared. The value itself is also reported as a violation |

Malformed data block reasons:

| `reason` | Other member | Meaning |
| --- | --- | --- |
| `unterminated` | — | The JSON text is not followed by the lines ` ``` `, an empty line, and `</details>` |
| `invalid-json` | — | The JSON text is not valid JSON |
| `duplicate-member` | `name` | An object has the member `name` twice |
| `not-an-object` | — | The JSON text is not an object |
| `missing-member` | `member` | `form` or `fields` is missing |
| `unexpected-member` | `member` | The object has a member other than `form`, `fields`, and `fixed` |
| `wrong-member-type` | `member` | `form` is not a string, or `fields` or `fixed` is not an object |
| `invalid-field-value` | `field` | A member of `fields` is not `null`, a string, a number, or an array of strings and numbers |

An identifier, of a result, a finding type, a reason, or a rule, MUST NOT change meaning. One added later gets a new identifier, and a reader SHOULD treat an identifier it does not know as not a pass.

## Not covered

- **Custom checks** ([custom-checks.md](custom-checks.md)) are not implemented. A form definition that uses one does not lint clean, so the command does not run on it. Once custom checks are implemented, a violation of one has the rule `check` and a `check` member naming it, and a check that throws, does not return a boolean, or leaves an unhandled rejection or exception makes the result `could-not-run` ([custom-checks.md](custom-checks.md#running-in-the-issue-check)).
- **The GitHub Actions workflow** that runs the issue check when an issue is opened or edited is not part of the command.

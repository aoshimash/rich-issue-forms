# Issue check: command and output

How to run the issue check ([SPEC 6.4](../SPEC.md#64-issue-check)) as a command, and the result it prints. Readers: maintainers and automation that run it, issue consumers and agents that read its output, and whoever implements or changes it. The rules a violation names are in [issue-check-rules.md](issue-check-rules.md). The reasons for the choices below are in [docs/decisions.md](decisions.md), entries 28 and 37.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology).

## Running it

```sh
node check-issue.js [--job-summary <file>] <definitions-dir> [<body-file>]
node check-issue.js --draft <form-id> <definitions-dir> [<values-file>]
node check-issue.js --cases <definitions-dir> <cases-path>
node check-issue.js --parity <definitions-dir> <cases-path>
```

- `<definitions-dir>` holds the site definition as `site.yaml`, the form definitions as `forms/*.yaml`, the reference data files as `data/*.yaml`, and the custom checks as `checks/*.mjs`, the layout the site generator and the linter read ([lint-rules.md](lint-rules.md)). A field with `referenceData` is checked against the rows of its file as read from this directory when the command runs ([reference-data.md](reference-data.md#how-the-form-site-and-the-issue-check-obtain-the-data)).
- Without `<body-file>` or `<values-file>`, or with `-`, the input is read from standard input, as UTF-8.
- `--job-summary <file>` also appends the result to `<file>` as Markdown ([Job summary](#job-summary)). It is accepted only when checking an issue body, not with `--draft`, `--cases`, or `--parity`.
- The command needs no network access and changes nothing: it reads its input and prints its result, and with `--job-summary` appends to that one file. The custom checks it loads are repository code and run in its process ([custom-checks.md](custom-checks.md#what-the-format-does-not-guarantee)); this holds only for checks that keep to their format.
- `--parity` reads the emitted issue forms from `.github/ISSUE_TEMPLATE/` in the parent directory of `<definitions-dir>`, which is the repository root ([decision 31](decisions.md#31-layout-of-a-repository-and-how-the-vendored-files-are-packaged-and-released)).

Before checking, the command lints the definitions, which loads every custom check with every import from it refused ([custom-checks.md](custom-checks.md#running-in-the-issue-check)). If the linter reports any error, the command does not check the input and its result is `could-not-run`; the errors are printed in the summary. Warnings do not stop it.

The command prints its result once, when Node.js has nothing left to run. A custom check that throws or returns anything other than `true` or `false`, and an unhandled rejection or uncaught exception while the command runs, such as one from work a check left behind, make the result `could-not-run`; the message names the check and the field when the check itself failed. A check that ends the process with `process.exit` before the result is printed makes the result `could-not-run`, exit status 2, whatever status it passed. What a custom check writes with `console` goes to standard error, so that standard output holds only the result.

### Checking an issue body

The input is the issue body as GitHub stores it. The body is data: it is parsed, never evaluated ([SPEC 8](../SPEC.md#8-trust-and-visibility)). The body is read as [SPEC 6.3](../SPEC.md#63-issue-body-format), "Reading a body", defines.

**How the form is identified.** The form is the one whose `formId` equals the data block's `form` member. In a body without a data block (an issue created from an emitted issue form, or written by hand), it is the one whose `formId` equals the value of the form ID section: the text after the last line that is exactly `### Form ID`, without white space at either end ([SPEC 6.3](../SPEC.md#63-issue-body-format), "Form ID section"). A body with a data block is identified by its data block only, even when it also has a line `### Form ID`.

- A body without a data block and without a line `### Form ID` is `unidentified-form` with the reason `no-data-block`, whatever its other sections say.
- A body without a data block whose form ID section's value is not a form ID (lowercase ASCII letters and digits in groups joined by single hyphens) is `unidentified-form` with the reason `invalid-form-id-section`, and `form` is `null`. This is the case when more text or sections follow the last `### Form ID` line, or when the section is empty.
- A data block whose `form`, or a form ID section whose value, no form definition declares is `unidentified-form` with the reason `unknown-form`; `form` is that `form` member or value.
- A malformed data block is not read, so its `form` member does not identify a form: the result is `fail`, with `form` `null`.

For a body with a data block and the form identified, the result lists, in this order: the disagreements between the two parts, the violations of the form's rules, and the violations of its fixed values. The rules are evaluated on the normalized text values; a `text` or `comment` value in the data block that is not normalized is itself a violation (`not-normalized`).

**A body without a data block.** With the form identified, its sections are read from the part before the form ID section, as SPEC 6.3, "Reading a body", defines: for each field in declaration order, the first line `### <label>` (the label in the form's default locale) after the previous section's heading; a text value without white space at either end; a [code](form-definition.md#code) value without its code block; `_No response_` for an empty text or multiple choice and `None` for an empty single choice; a multiple choice's labels in any order. The result lists, in this order:

- `unread-text`, if there is text other than white space before the first section, which belongs to no field;
- the violations of the form's rules, evaluated on the values read. A section with an empty value is left out before the rules are evaluated, so the empty section of a field that is not an included field is not a violation, and a field without a section is evaluated as having an empty value. A section of a field that is not an included field with a value is a violation (`not-included`). A choice section that names a label the field does not have, or names one twice, is a violation (`unknown-label`, `repeated-label`), and the field is then evaluated as having an empty value. In a [record form](form-definition.md#record-forms), the empty section of a field with a current value is a request to empty the field and is evaluated as `null`, unless the field is not an included field; a field without a section is evaluated on its current value, as [issue-check-rules.md](issue-check-rules.md) states.

Further, for a body without a data block:

- **Custom checks run on the values read.** A field with a `check` validator is checked as it is for a body with a data block: the check receives the values read from the sections, choice labels already turned into choice values, and `null` for a field whose section is empty or missing ([custom-checks.md](custom-checks.md#what-it-receives-and-returns)). A field with `unknown-label` or `repeated-label` is passed to its check, and to the checks that name it in `fields`, as `null`.
- **Fixed values are not checked.** Such a body cannot carry them; a consumer takes them from the form definition.
- **The current form definition is used.** The body does not say which version of the form definition it was created from. After a label or a choice label is renamed, the old heading is not found, so its field is evaluated as empty and the heading is read as part of the section before it, or, for the first field, as text before the first section (`unread-text`); an old choice label is `unknown-label`. A field added since is evaluated as empty. These are reported as violations like any other; nothing in the result says that the definition changed.
- **A line in a value is read as what it looks like.** A value containing the line `### <label>` of a later field, or `### Form ID`, makes that line a heading, if it is the one found first, or the last `### Form ID` line. GitHub writes such a value without escaping it ([SPEC 6.3](../SPEC.md#63-issue-body-format)). The form ID section of an issue created from an emitted issue form is always last, so a `### Form ID` line in a value does not change the form.

### Draft mode

`--draft <form-id>` checks field values for an issue that does not exist yet and writes its title and body. The input is one JSON object with one member per field name, of the same shape as the data block's `fields` member ([SPEC 6.3](../SPEC.md#63-issue-body-format)): a string for `text`, `comment`, `dropdown`, and `radiogroup`, a number for `text` with `inputType: number`, an array of strings for `checkbox` and `tagbox`, `null` or no member for an empty value (for a field with a current value, see below).

```json
{"project":"web","stage":"production","services":["database","cache"]}
```

- The string value of each `text` and `comment` field is normalized as SPEC 6.3 defines (line breaks as LF, white space at either end removed, and, in a [code](form-definition.md#code) field, every ` ``` ` removed), as the form site does on completion. The rules are then evaluated on the values as given: a member for a field that is not an included field under the values is a violation (`not-included`), even when it is `null`, and so is a name the form does not declare (`unknown-field`).
- In a [record form](form-definition.md#record-forms), a missing member means no change, and `null` asks to empty the field. The members that equal the current value are not written into the body, so a draft whose only such members equal the current values is a `fail` with the violation `no-change`.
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
{"result":"pass","cases":16,"findings":[]}
{"result":"fail","cases":2,"findings":[{"type":"difference","file":"rich-issue-forms/cases/new-environment.yaml","case":"a public endpoint for development","expected":"pass","actual":[{"type":"violation","field":"services","rule":"disabled-choice"}]}]}
{"result":"fail","cases":0,"findings":[{"type":"invalid-case-file","file":"cases/broken.yaml","path":"form","reason":"unknown-form","message":"no form definition declares new-envirnoment"}]}
```

### Parity test mode

`--parity` runs the parity test of [SPEC 6.6](../SPEC.md#66-agent-skill): for each form that emits an issue form, it compares the sections the form site writes for the values of each case with the sections GitHub writes for the same values through the committed emitted issue form. [parity-test.md](parity-test.md) says what is compared, what is not reported, and what the test can and cannot show. `<cases-path>` is as in fixture test mode; a case's `expect` is not used.

The result is `pass` when there is no finding, and `fail` otherwise. A case path that does not exist, or a directory without case files, is `could-not-run`, as are definitions with a lint error.

In this mode the JSON object has these members in place of those of [Result](#result):

| Member | Present | Value |
| --- | --- | --- |
| `result` | Always | `pass`, `fail`, or `could-not-run`, with the exit statuses below |
| `forms` | Except for `could-not-run` | The number of forms compared: forms that emit an issue form, have a case, and whose emitted issue form could be read |
| `cases` | Except for `could-not-run` | The number of cases compared |
| `notWritable` | Except for `could-not-run` | The number of cases whose values the form site cannot write, which have no sections to compare |
| `findings` | Except for `could-not-run` | The findings, as below. Empty for `pass` |
| `message` | `could-not-run` | What prevented the run, for a reader |

| `type` | Members | Meaning |
| --- | --- | --- |
| `difference` | `file`, `case`, `field`, `expected`, `actual`, and `message` when `actual` is `null` | For the values of the case named `case` in `file`, the section of `field` differs. `expected` is the form site's section, `actual` GitHub's; `actual` is `null` when the value cannot be entered in the field's element, and `message` says why |
| `element` | `form`, `file`, `reason`, `id` | The emitted issue form `file` of `form` does not match its fields. `reason` is `missing` (`id` is the field without an element), `unexpected` (`id` is the element's `id`, or `null` if it has none), `order` (`id` is `null`), or `not-modeled` (`id` is the element's `id`) |
| `unreadable-issue-form` | `form`, `file`, `message` | The emitted issue form of `form` does not exist or cannot be read as an issue form |
| `no-cases` | `form` | `form` emits an issue form, and the case path has no case for it, or only cases whose values the form site cannot write |
| `invalid-case-file` | `file`, `path`, `reason`, `message` | As in fixture test mode |

Within a form, `element` findings come before `difference` findings, which are in the order of the files, of the cases, and of the fields.

```json
{"result":"pass","forms":1,"cases":13,"notWritable":0,"findings":[]}
{"result":"fail","forms":1,"cases":13,"notWritable":0,"findings":[{"type":"difference","file":"rich-issue-forms/cases/new-environment.yaml","case":"production asks for approval and at least two instances","field":"approver","expected":"### Approver\n\napprover-1","actual":"### Approved by\n\napprover-1"}]}
{"result":"fail","forms":0,"cases":0,"notWritable":0,"findings":[{"type":"no-cases","form":"new-environment"}]}
```

## Output

The command prints its result as one JSON object, on one line, on standard output, and a readable summary on standard error. Automation SHOULD read the JSON object or the exit status, not the summary, whose wording may change.

### Result

| Member | Present | Value |
| --- | --- | --- |
| `result` | Always | One of the result identifiers below |
| `form` | Except for `could-not-run` | The form ID of the form checked against, or the form ID that no definition declares; `null` when no form ID was read |
| `findings` | Except for `could-not-run` | The findings, as below. Empty for `pass` and `unidentified-form`; not empty for `fail` |
| `reason` | `unidentified-form` | `no-data-block`, `invalid-form-id-section`, or `unknown-form`, as above |
| `issue` | Draft mode, except for `could-not-run` | `{"title": …, "body": …}`, or `null` |
| `message` | `could-not-run` | What prevented the check, for a reader |

| Result | Exit status | Meaning |
| --- | --- | --- |
| `pass` | 0 | The form is identified and there is no finding. In fixture test mode: every case is as expected. In parity test mode: no finding |
| `fail` | 1 | At least one finding. In fixture test mode: a difference or an invalid case file. In parity test mode: any finding |
| `could-not-run` | 2 | No result: wrong arguments, a definitions directory or input file that cannot be read, definitions with a lint error, input that is not a JSON object in draft mode, a case path without case files in fixture test mode or parity test mode, or an error during the check |
| `unidentified-form` | 3 | The form cannot be identified |

Only exit status 0 is a pass.

Examples:

```json
{"result":"pass","form":"new-environment","findings":[]}
{"result":"fail","form":"new-environment","findings":[{"type":"disagreement","reason":"parts-differ"},{"type":"violation","field":"project","rule":"regex"}]}
{"result":"fail","form":"new-environment","findings":[{"type":"violation","field":"stage","rule":"unknown-label"},{"type":"violation","field":"stage","rule":"required"}]}
{"result":"unidentified-form","form":null,"reason":"no-data-block","findings":[]}
{"result":"could-not-run","message":"the definitions in forms have 1 lint error(s)"}
```

### Job summary

With `--job-summary <file>`, the command appends a Markdown document to `<file>`, in addition to the JSON object and the summary, for a GitHub Actions job summary (`$GITHUB_STEP_SUMMARY`). It states the result and the form, and for a `fail` lists each finding in a table with its members; for `could-not-run` it gives the message and the lint errors. It is for a reader, and its wording may change. If the file cannot be written, the result is `could-not-run`.

- Every string that can come from the issue body, such as a form ID or a field name, is written as JSON, and every character of it other than an ASCII letter, a digit, or a space is written as a numeric character reference (`&#60;` for `<`). It therefore renders as the text itself and cannot add Markdown or HTML structure to the document. Text that GitHub links automatically, such as `@name`, may still appear as a link.
- At most 1,000 findings are listed, followed by the number of the others. GitHub refuses a body longer than 65,536 characters, and each character of it becomes at most 10 bytes, so the document stays below the job summary limit of 1 MiB per step.

### Findings

Each finding is a JSON object whose `type` member says what it is. Its other members depend on the type.

| `type` | Members | Meaning |
| --- | --- | --- |
| `violation` | `field`, `rule` | The field breaks the rule. `field` is the field's name, or, for `unknown-field`, the name as given; `rule` is an identifier of [issue-check-rules.md](issue-check-rules.md) |
| `violation` | `field`, `rule`, `check` | `rule` is `check`: the field fails a custom check. `check` is the check name ([custom-checks.md](custom-checks.md#violations-and-messages)) |
| `violation` | `fixedValue`, `rule` | `rule` is `fixed-value`: the data block's `fixed` member is not as declared for this fixed value. `fixedValue` is the fixed value's name, or the member's name for an extra member; `null` for a `fixed` member without members when the form declares no fixed value |
| `disagreement` | `reason`, and `field` for `unrenderable-value` | The two parts of the body disagree; see below |
| `unread-text` | — | In a body without a data block: text other than white space before the first section of a field. It belongs to no field |
| `malformed-data-block` | `reason`, and the member below | The data block is malformed (SPEC 6.3); see below |

Disagreement reasons:

| `reason` | Meaning |
| --- | --- |
| `trailing-text` | The body has text after the data block. The LF that ends the `</details>` line is not text after it, and neither are the attachments of a form that asks for them ([Attachments](form-definition.md#attachments)) |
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

- **A custom check that never returns** keeps the command from ending; it gives no result. Whatever runs it, such as the issue check workflow with its time limit, has to stop it ([custom-checks.md](custom-checks.md#when-a-check-does-not-return-a-boolean)).

## The issue check workflow

`.github/workflows/rich-issue-forms-issue-check.yml` is the workflow that runs the command on an issue ([SPEC 6.4](../SPEC.md#64-issue-check)), through the action `check-issue` of the installed version ([decision 51](decisions.md#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files)). A repository has it only if the maintainer chooses it. The reasons are in [decision 34](decisions.md#34-the-issue-check-workflow-runs-on-opened-and-edited-issues-reads-the-body-from-the-event-payload-and-fails-only-for-fail-and-could-not-run).

- **When it runs.** When an issue is opened or edited (the `issues` event's `opened` and `edited` activity types). Not when it is reopened, transferred, labeled, or anything else.
- **What it checks against.** The definitions in `rich-issue-forms/` and the installed version, both as on the default branch: a workflow run started by an `issues` event runs on the last commit of the default branch.
- **What it shows.** The run's job summary holds the [job summary](#job-summary) of the result; the run's log holds the summary and then the JSON object. The run's name is `Issue check of issue <number>`.
- **Whether the run fails.**

  | Result | Exit status | Run |
  | --- | --- | --- |
  | `pass` | 0 | Succeeds |
  | `fail` | 1 | Fails |
  | `could-not-run` | 2 | Fails |
  | `unidentified-form` | 3 | Succeeds. The job summary says that the issue was not checked and is not a pass |

  Exit status 0 or 3 counts only when the last line the command prints on standard output is the result it stands for (`pass`, or `unidentified-form`); otherwise the run fails with exit status 2 and the job summary says it could not run. A custom check runs in the command's process and can end it before it prints its result ([custom-checks.md](custom-checks.md#what-the-format-does-not-guarantee)).

  A run that succeeds is therefore not a pass. Automation that needs the result reads the JSON object in the run's log or runs the command itself, not the run's conclusion or the job summary.
- **It only reports.** It has the `contents: read` permission and no other, uses no secret, and does not comment on, label, close, or change the issue.

**What the issue author controls.** The body, the title, and every other string of the issue. Neither the workflow nor the action puts one of them into a script through an expression or onto a command line:

- The body is read from the event payload file (`$GITHUB_EVENT_PATH`) by a script that writes it, unchanged, to a file, which the command reads. The title is not read.
- The only expression in the workflow is the issue number, in the run's name.
- While the command runs, the action stops the processing of workflow commands (`::stop-commands::` with a random token), so no line it prints, on standard output or standard error, can be taken as a workflow command. The command also prints every string from the body, including the form ID, as a JSON string, so a line break in it never starts a new line.
- The job summary escapes every issue-controlled string, as above.

The issue author cannot change which commit the run checks out, what it executes, its permissions, or the definitions it checks against.

# Parity test

How a repository checks that a form's emitted issue form and its form site write the same sections for the same values, the parity test of [SPEC 6.6](../SPEC.md#66-agent-skill) (Verification c) required by [SPEC 6.5](../SPEC.md#65-issue-template-output). Readers: form authors, the skill that runs it, and whoever changes the emitter, the body writer, or the model of GitHub's output. How to run it and the result it prints are in [issue-check.md](issue-check.md#parity-test-mode). The reasons are in [docs/decisions.md](decisions.md), entry 38.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology).

## Running it

```sh
node check-issue.js --parity rich-issue-forms rich-issue-forms/cases
```

It takes the same case files as the fixture tests ([fixture-tests.md](fixture-tests.md)); a form author writes inputs once. It needs no network access and changes nothing.

## What it compares

For every form with `emitIssueForm: true`, and for the values of every case of that form:

1. **The form site's sections.** The sections of the human-readable part that the form site writes for the values, one per included field, written by the same code as the form site ([SPEC 6.3](../SPEC.md#63-issue-body-format)).
2. **GitHub's sections.** The sections GitHub writes when a requester enters the same values in the emitted issue form that is committed in `.github/ISSUE_TEMPLATE/` ([issue-template-output.md](issue-template-output.md#the-emitted-file)). "The same values" means: the text the form site writes, typed as it is; for a choice field, the options whose labels are the labels of the chosen choices, selected in the order of the choice list; for an empty value, the element cleared (no text, no option selected). A field that is not an included field is left as the form shows it.

Every case is used, including one whose `expect` lists violations, as long as the form site can write its values. Each field's section from step 1 is compared with the section of the element whose `id` is the field's name, byte for byte.

GitHub's sections are not obtained from GitHub. They are computed by a model of what GitHub writes, which reproduces captured issues ([What the model rests on](#what-the-model-rests-on)).

## Not reported

These differences are part of the format ([SPEC 6.3](../SPEC.md#63-issue-body-format), [6.5](../SPEC.md#65-issue-template-output)). The test enters values so that they do not occur, and does not report them:

| Difference | Why it does not show |
| --- | --- |
| GitHub writes a multiple choice in the order of selection | Choices are selected in the order of the choice list, the one order in which both paths write the same text. The issue check reads any order |
| GitHub does not trim text | Text is entered as the form site writes it, already trimmed |
| An issue from the emitted issue form has a section for every field, also for one that is not an included field | Such a field is left empty and its section is not compared. The issue check reads it as absent |
| An issue from the emitted issue form ends with the `Form ID` section | The element with the `id` `form-id` is not compared |

## What is reported

| Finding | Meaning |
| --- | --- |
| `difference` | For a case's values, GitHub's section for the field differs from the form site's, or the value cannot be entered in the field's element at all: an option the `dropdown` lacks, several options for a single selection, a line break in an `input`, or no option for a `dropdown` with `default` or a required single-selection `dropdown`, neither of which the requester can leave empty |
| `element` | The emitted issue form's elements do not match the fields: a field has no element (`missing`), an element that writes a section is not a field (`unexpected`), the elements are not in the order the definition declares the fields (`order`), or an element is of a kind the model does not reproduce (`not-modeled`) |
| `unreadable-issue-form` | The emitted file does not exist or cannot be read as an issue form |
| `no-cases` | The form emits an issue form and the case path has no case for it, or only cases whose values the form site cannot write, so nothing about it was compared |
| `invalid-case-file` | As in the fixture tests |

A case whose values the form site cannot write (for example a number for a `text` field) has no sections; it is counted, not compared, and is not a finding.

## What the model rests on

The model reproduces only what was observed in the captures of [fixtures/github-issue-forms/](../fixtures/github-issue-forms/README.md), and a test of the project compares it with them byte for byte:

| Element, as the emitter writes it | Observed | Captures |
| --- | --- | --- |
| `input`, `textarea` without `render` | The value as typed, without trimming or escaping; `_No response_` when empty | `bodies/*.md`, `form-id/*.md`, `issue-template-output/sample-web-ui.md` |
| `textarea` with `render` | The value in a code block, without any ` ``` ` in it and without white space at either end; an empty code block when empty | `bodies/*.md`, `form-id/*.md` |
| `dropdown` | The selected option's label; `None` when none is selected | the same |
| `dropdown` with `multiple: true` | The selected options' labels, in the order of selection, joined by `, `; `_No response_` when none is selected | `bodies/*.md`, `issue-template-output/sample-web-ui.md` |
| `markdown` | No section | `bodies/*.md`, `form-id/*.md` |
| `value` of an `input` or `textarea` | Written unless the requester changes it; `_No response_` when cleared | `form-id/*.md` |
| `default` of a `dropdown` | Its option is selected and cannot be cleared | `form-id/*.md`, `issue-template-output/sample-web-ui.md` |
| A required single-selection `dropdown` without `default` | Shown with its first option selected. Whether the requester can return it to no option was not captured; the model treats it as not possible | `issue-template-output/sample-web-ui.md` |
| The body | Sections separated by one empty line, `### <label>` and an empty line before each value, no line break at the end | every capture |

`issue-template-output/sample-web-ui.md` is an issue created from this repository's emitted sample form, and the model reproduces it whole. Every field type a form can emit (`text`, `comment`, `dropdown`, `radiogroup`, `checkbox`, `tagbox`) maps to one of these elements. The model does not reproduce `checkboxes` or `upload`, which the emitter never writes; such an element is reported as `not-modeled`.

## What it can and cannot show

It shows:

- that, for the values of the cases, the emitted issue form and the form site write the same sections, **given that GitHub writes what the captures show**;
- a mismatch between the committed emitted issue form and the form definition that changes a section for those values: a label, a choice label, a single selection for a multiple choice, a `default` or `required` that keeps a field from being left empty, a missing, extra, or reordered element; whether it comes from editing the emitted file by hand or from a fault in the emitter or the body writer.

It cannot show:

- **What GitHub writes today.** The test is only as true as the captures. If GitHub changes its layout, the test still passes.
- Values that no case gives. A choice that no case selects is not compared; neither is a value with characters the captures do not contain, such as non-ASCII text.
- A difference that changes no section. An `input` and a `textarea` write the same section, so a `text` field emitted as a `textarea` is not reported, although it lets the requester type line breaks that the issue check then reports.
- What requesters actually enter: selection out of order, untrimmed text, or values for fields the form would hide. The issue check reads those ([issue-check.md](issue-check.md)).
- The `Form ID` section, the issue title, and whether GitHub accepts the emitted issue form at all (the [linter](lint-rules.md#emitted-issue-forms-and-metadata-templates) checks what it can of that).
- Whether the committed emitted file is the one the command writes now; the linter reports that.

## When GitHub changes

GitHub issue forms are in public preview and may change ([SPEC 10](../SPEC.md#10-constraints)). The parity test does not notice a change. A change is noticed by:

- **The issue check on real issues.** An issue created from an emitted issue form is read by its sections ([SPEC 6.3](../SPEC.md#63-issue-body-format)); if GitHub writes a different layout, the issue check, where installed, reports violations or an unidentified form for such issues. How such a body is read is in [issue-check.md](issue-check.md#checking-an-issue-body).
- **A new capture.** Creating an issue from the emitted sample form again, with the method in [fixtures/github-issue-forms/README.md](../fixtures/github-issue-forms/README.md#issue-template-output), and committing the body: the project's test of the model fails if GitHub's output differs from what the model writes for the recorded values.

When either happens, the captures, the model, and the format of SPEC 6.3 are revisited together ([decision 23](decisions.md#23-issue-body-hidden-fields-left-out-empty-values-as-null-compact-json-in-a-fenced-block), "Revisit if").

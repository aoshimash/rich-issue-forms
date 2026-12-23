# Read and check issues

This guide is for whoever reads the issues that forms create: a person who handles the requests, or automation that acts on them. It explains what an issue body contains, how to read it reliably, and how to check whether an issue follows its form's rules.

The issue body format is defined in [SPEC 6.3](../../SPEC.md#63-issue-body-format), and the issue check in [issue-check.md](../issue-check.md). This guide does not repeat them.

## What an issue contains

A requester completes a form, and GitHub's new-issue page opens with the title and body filled in. The requester creates the issue with their own GitHub account. The body has two parts:

- **The human-readable part**: one `### <label>` section per answered field, in the layout GitHub issue forms produce, in the form's default language. Fields the form did not show are left out, and so are, in a form that changes a record, the fields that were not changed.
- **The data block**: the same input as one line of JSON, in a collapsed `<details>` element titled "Form data". It holds the form ID, the value of each field the form showed (in a form that changes a record, of each field that was changed), by the field's stable name, and the form's fixed values.

[every-field-filled.md](../../fixtures/sample-form-bodies/every-field-filled.md) is a complete body created from the new-environment sample form. The other bodies in [fixtures/sample-form-bodies/](../../fixtures/sample-form-bodies) show hidden fields, empty values, and values containing Markdown.

An issue created from a GitHub issue form that a form emits ([Offer a form on GitHub's new-issue page](write-forms.md#offer-a-form-on-githubs-new-issue-page)), or written by hand, has no data block. It ends with a `### Form ID` section instead.

## Read an issue in automation

Read the data block, not the human-readable part. Its field names and choice values are those declared in the form definition and do not change with labels or translations. The form ID, in its `form` member, tells which form the issue came from; issue labels are not used for this, and stay free for your own use.

In an issue from a form that changes a record, `fields` holds only the changes. For a field with a current value ([Record forms](../form-definition.md#record-forms)), a missing member means "leave it as it is", `null` means "empty it", and a value means "set it to this". The issue does not hold the previous values.

The body is written by the requester and can be edited after the issue is created, so treat it as untrusted input:

- Find the data block, and parse its JSON, as [Reading a body](../../SPEC.md#63-issue-body-format) in SPEC 6.3 defines. Parse it as JSON; never evaluate it.
- A body can claim any form and any values. Run the issue check before acting on one, as below.

## Check issues

The issue check tells whether an issue violates the rules of its form, including custom checks. It also finds a data block that disagrees with the human-readable part, which happens when the body was edited by hand. It only reports: it never comments on, labels, closes, or changes an issue.

- **As a workflow.** If the maintainer installed the issue check workflow during setup ([Set up a repository](set-up.md#set-up-a-repository)), every issue is checked when it is opened or edited, and the result is in the run's summary. A run that succeeds is not always a pass: read [The issue check workflow](../issue-check.md#the-issue-check-workflow) before relying on the run's conclusion.
- **As a command**, from the repository root, with the issue body in a file and `PROGRAMS` set as in [Run the commands yourself](write-forms.md#run-the-commands-yourself):

  ```sh
  node "$PROGRAMS/check-issue.js" rich-issue-forms issue-body.md
  ```

  It prints the result as one line of JSON, and exits with status 0 only for a pass ([Output](../issue-check.md#output)). Each violation names the field and the rule ([issue-check-rules.md](../issue-check-rules.md)).

Issues are checked against the current form definitions. After a form changes, issues created before the change can be reported as violating it ([Change a form without breaking issues and links](write-forms.md#change-a-form-without-breaking-issues-and-links)).

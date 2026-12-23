# Fixture tests: case file format

How a repository keeps sample inputs for a form together with the result each is expected to give, for the fixture tests of [SPEC 6.6](../SPEC.md#66-agent-skill). Readers: form authors who write case files by hand, the skill that writes and runs them, and whoever implements the runner. How to run the cases and the result printed are in [issue-check.md](issue-check.md#fixture-test-mode). The reasons for this format are in [docs/decisions.md](decisions.md), entry 32.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology). Rule identifiers are those of [issue-check-rules.md](issue-check-rules.md).

## What a case is

A *case* is a set of field values for one form, with a name and an *expectation*: either that the values pass, or the violations they give. A case's *actual result* is the result of the issue check in draft mode ([issue-check.md](issue-check.md#draft-mode)) on its values: `pass`, or the findings it reports. A case is *as expected* when its actual result equals its expectation.

Case files belong to the repository.

## Files

A *case file* is one YAML file, read with the YAML 1.2 core schema, as the definitions are. It holds the cases of one form. A repository MAY have several case files for the same form.

A repository keeps its case files in the `cases` directory of its definitions directory, next to `site`: `rich-issue-forms/cases/`. Updating rich-issue-forms does not write there.

The runner takes a case file, or a directory: every file directly in the directory whose name ends in `.yaml` is a case file, in name order. A directory MUST contain at least one case file.

Case files are data. The runner parses them and compares values; it never evaluates any part of them. An expression written as a value is a string like any other.

### Structure

The root of a case file is a mapping with exactly these keys:

| Key | Value |
| --- | --- |
| `form` | The form ID of a form that a form definition declares |
| `cases` | A non-empty sequence of [cases](#case) |

### Case

A case is a mapping with exactly these keys:

| Key | Value |
| --- | --- |
| `name` | A string that is not empty or only white space. It MUST be unique within the file. It identifies the case in the result |
| `values` | A mapping: the field values, in the shape draft mode takes ([issue-check.md](issue-check.md#draft-mode)). A string for `text`, `comment`, `dropdown`, and `radiogroup`, or a number for `text` with `inputType: number`; a sequence of strings for `checkbox` and `tagbox`; `null`, or no key, for an empty value. In a [record form](form-definition.md#record-forms), no key for a field with a current value means no change |
| `expect` | `pass`, or a non-empty sequence of [expected violations](#expected-violation) |

`values` is passed to draft mode as written. A YAML scalar that is not quoted can be a number, a boolean, or `null` rather than a string: `instances: 3` is the number 3, which a `text` field reports as `value-type`. Every string value SHOULD be quoted.

### Expected violation

An expected violation is a mapping with exactly these keys, and `check` only for the rule `check`:

| Key | Value |
| --- | --- |
| `field` | The name of a field of the form. For the rule `unknown-field`, the name as given in `values`, which the form does not declare |
| `rule` | One of the rules a draft can report: `unknown-field`, `not-included`, `value-type`, `invalid-date`, `line-break`, `not-a-choice`, `invalid-custom-choice`, `hidden-choice`, `disabled-choice`, `repeated-choice`, `exclusive-choice`, `value-not-held`, `required`, `range`, `regex`, `expression`, `check`, `pattern`, `length`, `no-change` |
| `check` | Required for the rule `check`, and not allowed for any other rule: the check name the violation names ([custom-checks.md](custom-checks.md#violations-and-messages)) |

The same field and rule MUST NOT be listed twice; for the rule `check`, the same field and check name.

## Comparison

- An expectation of `pass` is as expected only when the actual result is `pass`.
- A sequence of expected violations is an **exact set**: the case is as expected only when the actual result is a fail whose findings are exactly the listed violations, no more and no fewer. The order of the list does not matter.
- A case does not state the issue title or body. Only the result is compared.

One input can break more than one rule. The form library reports `required` for a required `dropdown`, `radiogroup`, `checkbox`, or `tagbox` whose value is no choice it offers, so a choice that is hidden or not a choice comes with `required` on a required field ([issue-check-rules.md](issue-check-rules.md#rules)); the expectation lists both.

## Invalid case files

A case file, or a case in it, that does not follow this format is reported as invalid. It is not a pass. A case that is invalid is not run; the other cases of the file, and the other files, still are. A file whose root, `form`, or `cases` is invalid runs no case.

| Reason | Meaning |
| --- | --- |
| `yaml-syntax` | The file is not valid YAML, for example a key given twice |
| `wrong-type` | A value has the wrong type: the root, a case, or an expected violation is not a mapping; `form` is not a string; `cases` is not a sequence; `name` is not a non-empty string; `values` is not a mapping; `expect` is neither `pass` nor a sequence; `field`, `rule`, or `check` is not a string |
| `missing-member` | A mapping lacks a key listed above |
| `unexpected-member` | A mapping has a key not listed above |
| `unknown-form` | No form definition declares `form` |
| `no-cases` | `cases` is empty |
| `duplicate-name` | Two cases of the file have the same `name` |
| `empty-expectation` | `expect` is an empty sequence; a case without violations is written `pass` |
| `unknown-rule` | `rule` is not one of the rules a draft can report |
| `unknown-field` | `field` is not a field of the form and `rule` is not `unknown-field`, or `field` is a field of the form and `rule` is `unknown-field` |
| `duplicate-violation` | The same field and rule are listed twice; for the rule `check`, the same field and check name |

## Example

```yaml
form: new-environment

cases:
  - name: development without a database skips the database size
    values:
      project: "web"
      stage: "development"
      environmentName: "web-development"
      region: "north"
      zone: "zone-1"
      services: ["cache"]
      instances: "1"
    expect: pass

  - name: production with one instance fails the cross-field rule
    values:
      project: "web"
      stage: "production"
      environmentName: "web-production"
      region: "east"
      zone: "zone-4"
      services: ["none"]
      instances: "1"
      approver: "approver-1"
      justification: "Customer traffic."
    expect:
      - field: instances
        rule: expression
```

The sample form's cases are in [rich-issue-forms/cases/new-environment.yaml](../sample/rich-issue-forms/cases/new-environment.yaml).

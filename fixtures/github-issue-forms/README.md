# GitHub issue form captures

Raw issue bodies produced by GitHub, kept byte-for-byte as test fixtures. Every file except this README is GitHub output or the input that produced it. Do not edit or reformat them; `.gitattributes` and `biome.json` exclude them from line-ending conversion and formatting.

Captured on 2026-11-22.

## Element types covered

The element types listed in "Syntax for GitHub's form schema" (https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema), read on 2026-11-22: `markdown`, `textarea`, `input`, `dropdown`, `checkboxes`, `upload`.

[every-element.yml](every-element.yml) has one element of each type, plus a second `textarea` with `render` and a second `dropdown` with `multiple: true`. No element sets `required`, `value`, `placeholder`, or `default`.

## Issue form bodies

Method: `every-element.yml` was committed to `.github/ISSUE_TEMPLATE/` of a private test repository. Each issue was created from it in Chrome through GitHub's web UI (`/issues/new?template=every-element.yml`) and submitted with the form's Create button. The body was then read with `GET /repos/{owner}/{repo}/issues/{number}` and the `body` string of the JSON response was written to the file unchanged (no trailing newline added).

The file for the `upload` element was attached by dispatching a drop event with a `File` object onto the upload area, because the native file picker cannot be driven by the browser automation. The upload then completed in the form as with a manual drop.

| File | Title typed after the form's `Capture: ` prefix | Values entered |
| --- | --- | --- |
| [bodies/all-empty.md](bodies/all-empty.md) | `all empty` | Nothing. Every element left at its initial state |
| [bodies/all-filled.md](bodies/all-filled.md) | `all filled, some chosen` | Input: `Single line value`. Textarea: `First line`, Enter, `Second line`. Textarea with render: `echo one`, Enter, `echo two`. Dropdown: `Beta`. Dropdown with multiple: `Red`, `Blue`. Checkboxes: first and third. Upload: `sample.txt` (16 bytes, `capture fixture` and a newline) |
| [bodies/all-chosen.md](bodies/all-chosen.md) | `multiple all chosen` | Dropdown with multiple: `Red`, `Green`, `Blue`. Checkboxes: all three. Everything else left empty |

Together these cover each element with and without a value, and the multiple-selection `dropdown` and the `checkboxes` with none, some, and all selected.

The `upload` value links to a `github.com/user-attachments/files/...` URL of the private test repository; the file it points to is not part of the fixture.

## `<details>` element containing JSON

Method: an issue was created with `POST /repos/{owner}/{repo}/issues` in the same test repository, with the body in [details/before-edit.md](details/before-edit.md). It holds three `<details>` elements, each with the same JSON object: as a paragraph after a blank line, in a fenced `json` code block, and directly after `<summary>` with no blank line.

1. The body was read back with `GET /repos/{owner}/{repo}/issues/{number}`; it was identical to the body sent.
2. The rendering was read with the same request and `Accept: application/vnd.github.full+json`; `body_html` is in [details/before-edit.html](details/before-edit.html). The issue page in the web UI showed all three elements collapsed, with only their summaries visible.
3. In the web UI, the description was opened with Edit, ` edited` was typed at the end of the `Single line value` line, and Save was clicked.
4. The body and `body_html` were read again: [details/after-edit.md](details/after-edit.md), [details/after-edit.html](details/after-edit.html).

`after-edit.md` differs from `before-edit.md` only by the typed ` edited`. Neither contains a carriage return.

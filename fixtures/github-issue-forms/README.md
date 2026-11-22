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

## Ordering, white space, and syntax in values

Captured on 2026-11-22, from the same issue form ([every-element.yml](every-element.yml)) in the same private test repository and with the same method as the issue form bodies above: created in Chrome through GitHub's web UI, submitted with the Create button, and read back with `GET /repos/{owner}/{repo}/issues/{number}`; the `body` string was written to the file unchanged. Values were typed with keyboard events; the values of the fields were read from the page before submitting and matched the values listed below exactly.

In addition, the request that the Create button sends was recorded in the page by wrapping `window.fetch` before submitting. The web UI composes the issue body in the browser and sends it as the `body` string of a GraphQL request; for every issue below, that string was identical to the body read back through the API. It contained no carriage return, because a `textarea`'s value in the page uses LF only. No CR LF case could therefore be produced through the web UI in Chrome.

In the values below, `·` stands for one space and `⏎` for Enter.

| File | Title after `Capture: ` | Values entered (everything else left empty) |
| --- | --- | --- |
| [bodies/multiple-reverse-order.md](bodies/multiple-reverse-order.md) | `multiple out of order` | Dropdown with multiple: `Blue`, then `Green`, then `Red` |
| [bodies/multiple-mixed-order.md](bodies/multiple-mixed-order.md) | `multiple in mixed order` | Dropdown with multiple: `Blue`, then `Red`, then `Green` |
| [bodies/surrounding-white-space.md](bodies/surrounding-white-space.md) | `surrounding white space` | Input: `··two spaces before and after··`. Textarea: `⏎⏎··indented first line⏎second line··⏎⏎`. Textarea with render: `⏎⏎··echo one⏎echo two··⏎⏎` |
| [bodies/white-space-only.md](bodies/white-space-only.md) | `white space only` | Input: `···`. Textarea: `⏎·⏎`. Textarea with render: `··⏎⏎` |
| [bodies/markdown-and-html.md](bodies/markdown-and-html.md) | `Markdown and HTML syntax` | Input: `**bold** <i>tag</i> &amp; ### Label`. Textarea, one line each: `# Heading`, `- list item`, `*emphasis* and **strong**`, ` ``` `, `fenced line`, ` ``` `, `### Input`, `<b>tag</b> &amp; &lt;entity&gt;`, `<details><summary>Summary</summary>Hidden</details>`. Textarea with render, one line each: `echo '<b>tag</b> &amp;'`, ` ``` `, `# not a heading` |
| [bodies/backticks-in-code.md](bodies/backticks-in-code.md) | `backticks in code` | Textarea with render, one line each: ``before ``` after``, ` ```` ` (four backticks), `~~~`, ``··```··``, `end` |

In the Textarea, the web UI's editor inserted `- ` after Enter on the `- list item` line; it was deleted with two Backspaces before typing the next line, so the value has no such line.

[bodies/markdown-and-html.html](bodies/markdown-and-html.html) is the `body_html` of the `markdown-and-html` issue, read with the same request and `Accept: application/vnd.github.full+json`.

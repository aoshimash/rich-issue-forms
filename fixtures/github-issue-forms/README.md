# GitHub issue form captures

Raw issue bodies produced by GitHub, kept byte-for-byte as test fixtures. Every file except this README is GitHub output or the input that produced it. Do not edit or reformat them; `.gitattributes` and `biome.json` exclude them from line-ending conversion and formatting.

Captured on 2026-11-22.

The parity test's model of GitHub's output ([docs/parity-test.md](../../docs/parity-test.md#what-the-model-rests-on)) is compared with these bodies byte for byte by `src/github-issue-form.test.ts`. A new capture of an issue created from an issue form belongs here, with its date and method, and in that test.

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

## Fixed text that identifies the form

Captured on 2026-11-22 in the same private test repository (owned by a personal account), to find what an issue form can put into the created issue without requester action. GitHub documentation read on the same day: "Syntax for issue forms" (top-level keys `name`, `description`, `body`, `assignees`, `labels`, `title`, `type`, `projects`) and "Syntax for GitHub's form schema" (element attributes). The schema has no hidden or read-only element; `value` (`input`, `textarea`) and `default` (`dropdown`) are the only pre-set values. `projects` requires the person opening the issue to have write permission for the project, so it was not tried.

Method: the issue forms in [form-id/](form-id/) were committed to `.github/ISSUE_TEMPLATE/`. Each issue was created in Chrome through GitHub's web UI (`/issues/new?template=<file>`) and submitted with the Create button, by the repository owner. Before submitting, `window.fetch` was wrapped in the page to record the request the Create button sends; its JSON body is in the `.request.json` file. The issue was then read with `GET /repos/{owner}/{repo}/issues/{number}`: the `body` string is in the `.md` file, unchanged; the title, labels, assignees, and issue type, and the names of all members of the response, are in the `.metadata.json` file. The `.md` file is identical to the `body` of the recorded request.

| Issue form | Files | What the requester did |
| --- | --- | --- |
| [form-id-candidates.yml](form-id/form-id-candidates.yml) | [untouched.md](form-id/untouched.md), [.request.json](form-id/untouched.request.json), [.metadata.json](form-id/untouched.metadata.json), [.timeline.json](form-id/untouched.timeline.json) | Typed `untouched` after the title prefix. Nothing else |
| [form-id-candidates.yml](form-id/form-id-candidates.yml) | [values-removed.md](form-id/values-removed.md), [.request.json](form-id/values-removed.request.json) | Replaced the whole title with `prefix and values removed`; selected all text in the `input`, the `textarea`, and the `textarea` with `render`, and deleted it; opened the `dropdown` and clicked its selected option |
| [issue-type.yml](form-id/issue-type.yml) | [issue-type.md](form-id/issue-type.md), [.request.json](form-id/issue-type.request.json), [.metadata.json](form-id/issue-type.metadata.json) | Typed `issue type` after the title prefix |

`.timeline.json` is `GET /repos/{owner}/{repo}/issues/{number}/timeline`, reduced to each event's `event`, label name, and assignee login.

Observed:

- **`markdown`**: its text is not in the body.
- **Top-level `title`**: pre-filled in the title field; the requester can replace it entirely.
- **`input`, `textarea`, `textarea` with `render`, each with `value`**: pre-filled; the value is in the body unless the requester edits it. Deleted, the section reads `_No response_` (`input`, `textarea`) or an empty fenced block (`textarea` with `render`).
- **`dropdown` with one option and `default: 0`**: shown with the option selected. Its menu lists only that option, and clicking it leaves it selected; the form offers no way to clear it. The option is in the body in both issues.
- **`checkboxes` with one option, not checked**: the body has `- [ ] <label>` whether or not the requester checks it; checking changes only `[ ]` to `[x]`. The option label is in the body in both issues.
- **Top-level `labels` and `assignees`**: applied to the issue (`labeled` and `assigned` events). Shown, with edit buttons, in the new-issue page's sidebar to the repository owner. Whether they are applied for a requester without triage permission was not tried (one account).
- **Top-level `type`**: applied (`type.name` `Bug`). The repository, owned by a personal account, offers the issue types `Task`, `Bug`, and `Feature` (GraphQL `Repository.issueTypes`, read the same day).
- **Which template created the issue**: the recorded request sends the template's `name` as `issueTemplate`. Nothing in the issue read back names the template: not the REST response's members, not its timeline events, and not GraphQL `Issue`, whose field names are in [graphql-issue-and-create-input.json](form-id/graphql-issue-and-create-input.json) (introspection, read the same day; `CreateIssueInput.issueTemplate` is described there as assigning labels and assignees from the template). [graphql-issue-template.json](form-id/graphql-issue-template.json) has the fields of `IssueTemplate` and the template-related field names of `Repository`.

After creation, the author and anyone with write access can edit the body in the web editor (see the `<details>` test above) and change any of these values.

## `template` combined with `title` and `body`

Checked on 2026-11-22 in the same repository, in Chrome, by opening each URL below (`/issues/new` of the test repository) and reading the values of the new-issue page's title field and form fields from the page.

| Query | What the new-issue page showed |
| --- | --- |
| `?template=form-id-candidates.yml&body=Body+from+query` | The issue form, with its pre-filled values. `Body from query` appeared nowhere on the page |
| `?template=form-id-candidates.yml&title=Title+from+query` | The issue form, with `Title from query` in the title field instead of the form's `[sample-form] ` |
| `?template=form-id-candidates.yml&title=Title+from+query&body=Body+from+query` | As the previous row; `Body from query` appeared nowhere |
| `?template=form-id-candidates.yml&form-id-input=other-form&form-id-textarea=other-form&form-id-code=other-form` | The issue form, with `other-form` in the three text fields instead of their `value` |
| `?body=Body+from+query` | The blank issue form ("Blank issue"), with `Body from query` in the description |

### With a Markdown issue template

Captured on 2026-12-23 in the same repository. The templates in [metadata-template/](metadata-template/) were committed to `.github/ISSUE_TEMPLATE/`. The repository owner opened, for each, `/issues/new?template=<file>&title=<title>&body=<body>`, where the body is [every-field-filled.md](../sample-form-bodies/every-field-filled.md), and created the issue without changing anything. The issues were read with `GET /repos/{owner}/{repo}/issues/{number}`.

| Template | Result | What the issue had |
| --- | --- | --- |
| [metadata-with-body.md](metadata-template/metadata-with-body.md) | [.metadata.json](metadata-template/metadata-with-body.metadata.json) | The title and the body of the URL, unchanged. The template's own text was not in it. The labels, assignee, and type of the template |
| [metadata-empty-body.md](metadata-template/metadata-empty-body.md) | [.metadata.json](metadata-template/metadata-empty-body.metadata.json) | The same |

A requester without permission to set labels was not tried.

## Issue template output

Captured on 2026-11-22 in the same private test repository (owned by a personal account), to check that the sample form's emitted issue form (decision 35) is offered and produces the form ID section.

Method: [issue-template-output/sample-issue-form.yml](issue-template-output/sample-issue-form.yml), the output of `npm run issue-forms-sample` at the commit that added it, was committed unchanged to `.github/ISSUE_TEMPLATE/rich-issue-forms-new-environment.yml` with `PUT /repos/{owner}/{repo}/contents/{path}`. The template chooser (`/issues/new/choose`) listed it as "Request a new environment". The issue was created in Chrome through GitHub's web UI (`/issues/new?template=rich-issue-forms-new-environment.yml`) and submitted with the Create button, by the repository owner. It was read with `GET /repos/{owner}/{repo}/issues/{number}` and the `body` string was written to the file unchanged.

| File | What the requester did |
| --- | --- |
| [issue-template-output/sample-web-ui.md](issue-template-output/sample-web-ui.md) | Typed ` web-staging` after the pre-filled title `New environment:`. Project name: `web`. Stage: `Staging` (shown with `Development` selected). Environment name: `web-staging`. Region: left at `North` (shown selected). Zone: `Zone 1`. Services: `Database`, then `Cache`. Database size: `Small`. Number of instances: `2`. Approver and the `textarea` left empty. Form ID: left at `new-environment` (shown selected) |

Observed: the body ends with `### Form ID`, an empty line, and `new-environment`, with no trailing line break and no data block. The two required single-selection `dropdown` elements were shown with their first option selected; the required multiple-selection `dropdown` (Services) and the optional ones were shown with `None`. The created issue has no labels.

With the same method, two issue forms were committed beside it to check GitHub's reserved option: [issue-template-output/probe-none-lowercase.yml](issue-template-output/probe-none-lowercase.yml), a `dropdown` with the options `none` and `x`, and [issue-template-output/probe-none-default.yml](issue-template-output/probe-none-default.yml), a `dropdown` with the single option `none` and `default: 0`. Neither was listed in the template chooser; the file view of each in the web UI showed "There is a problem with this template" and "options must not include the reserved word, 'None'".

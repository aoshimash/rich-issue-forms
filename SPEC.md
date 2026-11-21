# rich-issue-forms — Specification

Status: draft (v1 scope).

This document defines what the project provides, for whom, and where it stops. Technology choices and their reasons are in [docs/decisions.md](docs/decisions.md). Implementation details (file layout, function names, workflow syntax) are not specified.

Statements that depend on GitHub's behavior are marked **Verified** (confirmed against the sources in [References](#12-references)) or **Unverified**. Unverified items are listed in [Open questions](#11-open-questions) with a way to verify each.

## 1. Overview

rich-issue-forms lets a repository offer input forms that are richer than GitHub Issue Forms, and creates GitHub issues from them.

A form is published as a static site on GitHub Pages. It validates the input while the requester fills it in, so the request is already correct before the issue is created. The requester then creates the issue with their own GitHub account.

As a supplement, a form's rules can also be applied to an existing issue (4.4). This is optional, and is meant for issues that did not come through the form.

## 2. Why

GitHub Issue Forms have limited expressive power. When a request becomes complex, the form cannot absorb the complexity, and it falls on the person filling the form in: more to read, more to keep in mind, and more ways to get it wrong.

For example, an Issue Form cannot validate input while the requester is typing, cannot branch ("if A is chosen, do not show C"), and cannot assist input with completion or automatic fill.

rich-issue-forms provides forms expressive enough to keep that load low as requests become complex.

## 3. Users

| Role | Who | What they need |
| --- | --- | --- |
| Requester | Someone with a GitHub account who creates an issue through a form | To create a correct issue on the first try, reading and typing as little as possible |
| Form author | Someone who adds or changes a form, usually working with a coding agent | To change a form by editing one file, and to see the form while editing |
| Maintainer | Someone who sets up rich-issue-forms in a repository and keeps it current | Setup and update without a runtime dependency or a server to operate |
| Issue consumer | A person or automation that reads the created issues | A stable issue format and, if wanted, a check that an issue follows its form's rules |

## 4. What the project provides

### 4.1 Form site

A static site, published with GitHub Pages from the repository, that lists the repository's forms and renders each one.

A form supports:

- Validation while typing, including conditions that span several fields
- Showing, hiding, and disabling fields and choices by condition; mutual exclusion
- Completion from reference data, and drafts derived from other fields
- Multiple pages, with branching between pages
- Multiple display languages, chosen from the browser's language setting, with a manual switch
- Per-field annotations
- No way to finish the form while errors remain

When the requester finishes the form, the site opens GitHub's new-issue page with the title and body prefilled. The requester reviews it and creates the issue with their own account. The site needs no server and handles no tokens.

If the input is too long for a prefilled URL, the requester can still create the issue without losing the input.

### 4.2 Form definition

- Each form is defined by one file. The form site, the checker, and the Issue Template output are all derived from it.
- A definition contains fields, pages, conditions, rules, display languages, annotations, a default language, fixed values, and the issue's title.
- **Fixed values** are set by the form, not entered by the requester, and are written into the issue. The form's identity is a fixed value.
- Two things live outside the definition: code for checks that the definition's expressions cannot express, and reference data.
- **Reference data** (choices, allow lists) is files in the repository. The site does not fetch data from any API while the requester is typing.
- The supported question types and features are an explicit list. A mechanical check warns about anything outside it.
- A definition can be edited by hand, without the skill.

### 4.3 Issue format

The issue body has two parts:

- **Human-readable part.** One heading and one value per field, in the format GitHub Issue Forms produce. Headings and choice labels are written in the form's default language, whatever language the requester saw.
- **Machine-readable part.** The input values and the fixed values as JSON, in a block that is collapsed by default. Its values do not depend on any language.

The form site and the pre-creation command (4.4) write both parts. An issue created from an emitted Issue Template (4.5) or written by hand has only the human-readable part.

The form's identity in the fixed values is what ties an issue to its form. Issue labels are not used for this; they stay free for the repository's own use.

### 4.4 Issue check (optional)

An issue created through the form site already follows the form's rules and needs no further check. The checker is for the other cases: an issue created another way (GitHub's issue screen, the `gh` command, AI agents, the API), an issue edited after creation, or a repository that wants a safeguard. Using it is optional.

- It checks one thing: whether an issue violates the rules written in its form's definition.
- Input: an issue, or a draft before creation.
- Output: pass or fail, and the list of violations, each naming the field and the rule.
- It can be run as a command, for example before creating an issue with `gh`.
- The skill can generate a GitHub Actions workflow that runs it when an issue is created or edited. The maintainer turns this workflow on or off.
- It reads whichever parts of the body exist. If both exist and disagree, that is a violation.
- If it cannot tell which form an issue belongs to, it reports that; it does not pass the issue.
- It enforces constraints that the form site applies only visually, such as disabled choices.
- It reports. Reacting to a result (commenting, labeling, closing) is left to the repository, and the project provides no other CI.

### 4.5 Issue Template output

A form can opt in to emitting a GitHub Issue Template, so that the same request can be made from GitHub's issue screen. The default is not to emit.

- The emitted template is a reduced version of the form. Pages, branching, conditional requirement, display languages, rules, and completion are dropped. The form author is shown this limitation.
- For everything an Issue Template can express, the same input yields the same human-readable part as the form site does.

### 4.6 Agent Skill

rich-issue-forms is distributed as an Agent Skill.

- **Setup.** The skill copies the form site, the checker, and the workflow that publishes the site into the repository as fixed files, unchanged, and records their version. The workflow that checks issues (4.4) is added only if the maintainer wants it. The repository then has no runtime dependency on this project.
- **Update.** Re-running the skill replaces the fixed files and leaves definitions, check code, and reference data untouched. Updating is optional.
- **Authoring.** The skill gathers requirements, writes the definition, runs the mechanical checks, and confirms behavior. While a form is being written, the author can see it locally, and changes to the definition appear without a manual rebuild.
- **Mechanical checks.** The definition stays within the supported list; sample inputs give the expected results; the emitted Issue Template agrees with the form site's output.
- **Warnings.** At setup and whenever reference data is added, the skill warns that a publicly readable Pages site exposes definitions and reference data.

The skill works with more than one agent product. Product-specific abilities, such as driving a browser to confirm behavior, are used when available and never required.

## 5. Flows

### 5.1 Create an issue (requester)

1. Open the repository's form site and choose a form.
2. Fill it in. Irrelevant fields and pages are not shown, invalid choices cannot be selected, and errors appear while typing.
3. Finish the form. GitHub's new-issue page opens, prefilled.
4. Review and create the issue.

### 5.2 Add or change a form (form author)

1. Ask the agent, through the skill, for a new form or a change.
2. Watch the form locally while the definition is written.
3. Let the skill run the mechanical checks.
4. Commit. The repository's workflow publishes the site.

### 5.3 Set up (maintainer)

1. Run the skill in the repository.
2. Confirm the visibility of the Pages site when the skill warns about it.
3. Create the first form (5.2).

### 5.4 Update (maintainer)

1. Re-run the skill.
2. Review what the mechanical checks report for the existing forms.

### 5.5 Check issues (optional)

1. Turn on the checking workflow, or run the checker as a command.
2. Use the result: pass or fail, and the violations.

## 6. Trust and visibility

- **An issue is untrusted input.** It can be written or edited without the form site, so validation on the site can be bypassed. The checker treats the body as data, never as instructions or as something to execute, and anyone consuming issues should do the same.
- **A passing check is about the input, not the author.** It means the values satisfy the form's rules. The checker treats every author alike; in a public repository anyone can create an issue.
- **The form site does not rely on URL parameters that need permissions.** A prefilled new-issue URL that uses a parameter the requester has no permission for (for example `labels`) returns a 404 page (**Verified**).
- **Pages visibility is the maintainer's responsibility.** Definitions and reference data are published with the site. Publishing a Pages site privately requires GitHub Enterprise Cloud (**Verified**); otherwise the site should be assumed publicly readable, even for a private repository (**Unverified**). The project warns about this and guarantees nothing.

## 7. Non-goals

- Anything that happens after the issue exists, other than checking it
- Requesters without a GitHub account
- Fetching reference data from an API at input time
- Generating or refreshing reference data
- File attachments
- Collecting usage data or metrics

## 8. Constraints

- A constraint that only disables a choice has no effect outside the form site. The checker has to enforce it separately (4.4).
- A cross-field rule written as an error can flag a field the requester has not touched yet. Writing it as "disable the choice" or "select it automatically" avoids this, and the skill prefers those forms.
- A new-issue URL longer than GitHub's server limit returns a 414 page. GitHub documents no numeric limit (**Verified**).
- The body carries the input twice (4.3), which lengthens the prefilled URL.
- `markdown` elements in an Issue Template are displayed but not submitted (**Verified**), so an emitted Issue Template cannot add hidden content to the body.
- GitHub does not document how Issue Forms render the body (heading level, empty values, checkbox layout) (**Verified** that it is undocumented). The format has to be captured from real issues and pinned by fixtures.
- Issue Forms are in public preview and may change (**Verified**).
- Reference data is as current as the last commit.

## 9. v1

v1 includes everything in section 4.

Repeating rows (a group of fields the requester can add and remove) are part of v1 if the verification in section 11 holds; otherwise they move to "Later".

v1 is complete when a sample form in this repository passes through every flow in section 5, including Issue Template output.

## 10. Later

- Saving input in progress
- Initial values passed by link
- Editing an existing issue through the form

## 11. Open questions

| Question | How to answer it |
| --- | --- |
| Maximum length of a prefilled new-issue URL, and what the site does beyond it | Open URLs of increasing length against a test repository in the major browsers; record where 414 appears; then choose the fallback |
| How much the machine-readable part adds to the URL | Measure with a sample form |
| Exact body format Issue Forms produce for each element type | Create issues from a template covering every element type and empty values; keep the bodies as fixtures |
| How a field hidden by a condition is represented in the body | Decide once the format above is captured |
| How an issue created from an emitted Issue Template carries the form's identity | Try the available element types in a test template; if none fits, decide how the checker identifies such issues |
| Whether `template` and `body` can be combined in a new-issue URL | Try it against a test repository |
| How GitHub renders a collapsed JSON block, and whether it survives editing in the web editor | Create and edit a test issue containing the block |
| Whether Pages from a private repository is publicly readable without access control, and on which plans it is available | Read GitHub's plan documentation; confirm with a test repository |
| Automatic display-language selection in real browsers | Open a form with different browser language settings |
| Repeating rows: conditions across rows, and a body format with no Issue Form equivalent | Prototype one repeating group with a cross-row rule |
| Live preview without product-specific agent features | Prototype it and use it from two different agents |

## 12. References

Read on 2026-11-22.

- GitHub Docs, "Creating an issue" (section on URL queries): https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue
- GitHub Docs, "Changing the visibility of your GitHub Pages site": https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site
- GitHub Docs, "Syntax for issue forms": https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms
- GitHub Docs, "Syntax for GitHub's form schema": https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema

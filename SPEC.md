# rich-issue-forms — Specification

Status: draft (v1 scope). This document defines what the project does, for whom, and where it stops. It does not define implementation details such as file layout, function names, library APIs, or workflow syntax.

Statements are marked **Verified** (confirmed by prototype or by primary documentation, see [References](#15-references)) or **Unverified**. Unverified statements are not facts; each has a verification method in [section 12](#12-unverified-items).

## 1. Problem

Several repositories accept requests through GitHub Issue Forms (YAML issue templates). The issue is not the goal: a later automated step turns it into a pull request.

Issue Forms fall short in three ways:

- **Weak validation while typing.** Requesters learn about a policy violation only after the issue exists, then re-enter the request. Mistakes are common and rework is costly.
- **No branching.** "If A is chosen, B cannot be chosen" or "if A is chosen, do not show C" cannot be expressed, so forms cannot reduce what the requester has to read and fill in.
- **No input assistance.** Without completion or automatic fill, complex input is impractical.

The preferred order of defenses is:

1. A wrong input cannot be entered at all.
2. The requester is told the moment an input becomes wrong.
3. The requester is told on submit.
4. The requester is told after the issue is created (today's situation).

## 2. Goal

Provide input forms that Issue Forms cannot express, as a static site on GitHub Pages, and let requesters create an issue from them.

Forms must support:

- Validation while typing, including conditions that span several fields
- Showing, hiding, disabling, and mutual exclusion of fields and choices by condition
- Completion and automatic fill (choices from data in the repository, drafts derived from other fields)
- Branching, including multi-page forms
- Multiple display languages, selected from the browser's language setting
- Per-field annotations

## 3. Design principles

- **Do not start greedy.** Rarely used features add complexity for every user.
- **Lean on GitHub.** Use Issues, Pages, Actions, and GitHub permissions as far as they go, to minimize custom code and what users must learn.
- **Adding or editing a form means adding or editing one definition file.**

## 4. Users

| Role | Who | What they want |
| --- | --- | --- |
| Requester | Someone with a GitHub account who files a request | To submit a correct request on the first try, with as little reading and typing as possible |
| Form author | A repository maintainer, usually working with a coding agent | To add or change a form by editing one file, and see the result while editing |
| Downstream author | Whoever builds the automation that consumes the issue | A stable issue body format and a way to check an issue, regardless of how the issue was created |

## 5. Scope

### In scope

- Everything up to the creation of the issue
- Checking an issue (before creation by command, after creation by automation)

### Out of scope

- Turning an issue into a pull request. Each repository implements this freely.
- Policy tests on artifacts generated from the input (Terraform plans, rendered manifests, and so on). Downstream uses a mix of Rego, conftest, scripts, Sentinel, and others; this project depends on no policy engine.
- Deciding what happens when a check fails (comment, label, close, block). The check reports; the adopting repository decides how to react.
- Requesters without a GitHub account.
- Treating issue authors differently by permission level. See [section 10](#10-trust-permissions-and-visibility).
- Guaranteeing that a Pages site is not publicly readable. See [section 10](#10-trust-permissions-and-visibility).
- Fetching reference data at input time from any API, authenticated or not.
- Re-editing an existing issue through the form.
- File attachments.
- Measuring success across adopting repositories. See [section 14](#14-success).

## 6. Decisions

These are agreed. A proposal to overturn one must be raised separately from this document, with reasons.

1. **The issue stays as the intermediate format.** Only people who can create issues can file requests, the author is reliably identified by their GitHub account, and no relay server is needed. This makes it easier to decide how much automation to allow afterward.
2. **Requesters have GitHub accounts.** The requester creates the issue with their own account by opening a prefilled new-issue page. No server and no token management are needed.
3. **Responsibility ends at "the issue exists" plus "the issue can be checked".** See [Scope](#5-scope).
4. **Form rules cover input values and reference data only.** Front-end validation is not the final policy decision; it prevents common mistakes while typing. Downstream policy has the final say. Duplicating rules between form and policy is accepted. What is shared is data (allow lists, naming patterns), not rules.
5. **The Pages form is not the only way to create an issue.** Issues also come from the normal issue screen, AI agents, and the `gh` command. Therefore:
   - The human-readable part of the issue body follows the format GitHub Issue Forms produce (a heading and a value per field, in Markdown), so every issue can be read the same way whatever its entry point. See decision 19 for the machine-readable part.
   - The body is written in the form's default language, regardless of display language.
   - The same rules can check an issue before creation (command) and after creation (automation).
6. **One file per form is the single source of truth.** Layering rules on top of an Issue Template YAML was rejected: with pages, branching, languages, and annotations, nearly every field would be written twice. Only two things live outside the definition: code for checks that expressions cannot express, and reference data.
7. **Issue Template output is chosen per form (emit / do nothing).** The default is "do nothing". The emitted template is a reduced version: pages, branching, conditional requirement, languages, rules, and completion are dropped. This limitation is shown to the form author.
8. **Distribution is an Agent Skill.** Adopting repositories receive plain files, have no runtime dependency on this project, and need not follow updates.
   - The form page, the checker, and the workflows are fixed, tested files bundled with the skill and copied as they are. The agent writes only form definitions, custom check code, and reference data. This prevents per-repository drift in the issue body format and the return of known defects.
   - Updating is optional: a repository re-runs the skill when it wants a newer version.
9. **Helping the form author write the form is the skill's main value.** Writing the definition is the largest cost. The skill covers gathering requirements, generating the definition, mechanical checking, and confirming behavior.
10. **Rendering and rule evaluation use SurveyJS Form Library, and its definition format is used unchanged.** No custom definition format. The official documentation and examples apply directly. SurveyJS Form Library is MIT licensed (**Verified**); the proprietary SurveyJS products (Survey Creator, PDF Generator, Dashboard) are not used.

Decided while preparing this document:

11. **Definitions are written in YAML**, with the same structure as the library's JSON definition. YAML allows comments and readable multi-line text.
12. **The default language is set per form**, inside the definition file.
13. **The guaranteed feature set is an explicit subset.** Body output, browserless checking, and Issue Template output are guaranteed only for a listed set of question types and features. A mechanical check warns about anything outside it.
14. **Reference data is files in the repository, nothing else.** How a file is produced (by hand or generated) is the adopting repository's business.
15. **The skill is not tied to one agent product**, unless live preview turns out to need a product-specific feature. Product-specific abilities (for example, an agent driving a browser to confirm behavior) are used when available and never required.
16. **All three repository situations are supported**: private with restricted Pages, private with public Pages, and public.
17. **This project will be published as open source.** Documents are written in English and contain no organization-specific names. The license is chosen at publication.
18. **A form can carry fixed values.** Besides what the requester enters, a definition can set values that are fixed by the form and written into the issue without being asked. The form's identity is such a value, and it is how an issue is matched to its form. Issue labels are not used for this, because adopting repositories need labels for their own purposes.
19. **The issue body has two parts.** A human-readable part (heading and value per field), and a machine-readable part that holds the same input as JSON, collapsed by default so it does not get in a reader's way.

## 7. Flows

### 7.1 Filing a request (requester)

1. Open the repository's form site and pick a form.
2. Fill in the form in the display language chosen from the browser setting. Irrelevant fields and pages are not shown; invalid choices cannot be selected; errors appear while typing.
3. Submit. Submission is blocked while errors remain.
4. A prefilled new-issue page opens on GitHub. The requester reviews and creates the issue with their own account.

If the input is too long for a prefilled URL, the requester must still be able to create the issue without losing the input. The mechanism is undecided (see [section 12](#12-unverified-items)).

### 7.2 Adding or editing a form (form author)

1. Ask the agent, through the skill, for a new form or a change.
2. The skill gathers requirements and writes or edits the one definition file (plus custom check code and reference data when needed).
3. The author watches the form locally while it is being written; a change to the definition shows up without a manual rebuild.
4. The skill runs the mechanical checks: the definition stays within the guaranteed subset, and sample inputs produce the expected results.
5. The author commits. The site is published by the repository's Pages workflow.

Editing the definition file by hand, without the skill, must remain possible.

### 7.3 Adopting (repository maintainer)

1. Run the skill in the repository.
2. The skill copies the fixed files (form page, checker, workflows) and records which version it copied.
3. The skill warns that a publicly readable Pages site exposes form definitions and reference data, and asks the maintainer to confirm the site's visibility.
4. The maintainer creates the first form through flow 7.2.

### 7.4 Taking an update (repository maintainer)

1. Re-run the skill when a newer version is wanted.
2. The fixed files are replaced. Form definitions, custom check code, and reference data are left as they are.
3. The mechanical checks run against the existing forms to show whether anything changed.

### 7.5 Consuming an issue (downstream author)

1. On issue creation or edit, run the bundled check.
2. Read the result (pass or fail, and the list of violations) and react in whatever way the repository chooses.
3. Parse the body, which has the same format whatever the entry point was.

## 8. Components and boundaries

| Component | Responsibility | Not responsible for |
| --- | --- | --- |
| Form definition (one YAML file per form) | Fields, pages, conditions, rules, languages, annotations, default language, fixed values, issue metadata, Issue Template output choice | Anything expressions cannot express |
| Custom check code | Checks that expressions cannot express | Rendering, issue creation |
| Reference data (files in the repository) | Choices and allow lists used by forms and checks | Being fresh; freshness is the repository's concern |
| Form page (fixed) | Rendering forms, evaluating rules while typing, composing the issue body, opening the prefilled new-issue page | Creating the issue; the requester does that on GitHub |
| Checker (fixed) | Evaluating the same definition against an issue body without a browser; reporting pass or fail and violations | Reacting to the result |
| Workflows (fixed) | Publishing the site; running the checker on issues | Creating pull requests, applying policy to generated artifacts |
| Issue Template output (fixed) | Emitting a reduced Issue Template for forms that opt in | Preserving pages, branching, conditional requirement, languages, rules, completion |
| Agent Skill | Adoption, update, requirement gathering, definition authoring, mechanical checks, live preview, warnings | Runtime behavior; nothing in an adopting repository calls back into this project |

The fixed components are copied unchanged and are the only place where the issue body format is implemented.

## 9. Contracts

### 9.1 Issue body format

- The body has a human-readable part and a machine-readable part.
- **Human-readable part**: Markdown with one heading and one value per field, matching what GitHub Issue Forms produce. Headings and choice values are written in the form's default language, whatever the display language was.
- **Machine-readable part**: the input values and the form's fixed values (including the form's identity) as JSON, inside a block that is collapsed by default. Values in it do not depend on any language.
- The Pages form and the pre-creation command write both parts. An issue created from the emitted Issue Template or typed by hand has only the human-readable part; whether and how such an issue carries fixed values is undecided (see [section 12](#12-unverified-items)).
- The same input values yield the same human-readable part whether the issue came from the Pages form or from the emitted Issue Template, for every feature the Issue Template can express.
- Either part may have been edited after creation. The checker reads whichever parts exist and returns one normalized set of values (9.3). When both exist and disagree, the checker reports it as a violation. (Proposed rule; not yet confirmed.)
- Hidden fields (not shown because of a condition) have a defined representation. Which one is undecided.
- The exact rendering GitHub uses (heading level, empty-value placeholder, checkbox and multi-select layout) is not described in GitHub's documentation (**Verified** that it is not documented). It must be captured from real issues and pinned by fixtures; see [section 12](#12-unverified-items).

### 9.2 Form definition

- The definition file is the only source for a form. The form page, the checker, and the Issue Template output all derive from it.
- Its structure is the SurveyJS definition structure, written as YAML. Project-specific settings (default language, issue metadata, Issue Template output choice) live in the same file; where exactly is an implementation matter.
- Only the guaranteed subset is supported. The subset is listed in the skill's documentation and enforced by the mechanical check.

### 9.3 Check result

- The checker takes an issue (or a draft body) and returns pass or fail, a list of violations that identifies the field and the rule, and the normalized input values.
- It runs in two places: as a command before creation, and in automation after creation or edit.
- The checker finds the issue's form from the fixed value that carries the form's identity (decision 18). An issue whose form cannot be identified is reported as such, not silently passed.
- The checker compensates for constraints that only take effect on screen (see [section 11](#11-known-constraints-and-pitfalls)).

### 9.4 Downstream

- Downstream may rely on the body format (9.1) and the check result (9.3), and on nothing else. Reading the normalized values from the check result is the recommended way, because it works for every entry point.
- A passing check means the input values satisfy the form's rules. It says nothing about the author's trustworthiness or about downstream policy.

## 10. Trust, permissions, and visibility

- **An issue is untrusted input.** It may come from the form, the normal issue screen, an agent, or the API, and it may be edited after creation. Front-end validation can be bypassed. The checker and downstream must treat body content as data, never as instructions or as something to execute.
- **Author permissions are not interpreted.** The checker treats every author the same way. In a public repository anyone can create an issue; deciding what an author may trigger is the downstream author's responsibility. The skill states this when adopting.
- **Query parameters need matching permissions.** A prefilled new-issue URL that uses a parameter the requester lacks permission for (for example, `labels` without permission to add labels) returns a 404 page (**Verified**, GitHub documentation). The form page must therefore not depend on such parameters for requesters who may lack the permission.
- **Pages visibility is the adopter's responsibility.** Publishing a Pages site privately requires the organization to use GitHub Enterprise Cloud (**Verified**, GitHub documentation). Elsewhere the site is assumed to be publicly readable, including for private repositories (**Unverified**). Form definitions and reference data are published with the site, so they must not contain internal information when the site is public. The documentation says so and the skill warns at adoption and when reference data is added. No guarantee is given.

## 11. Known constraints and pitfalls

Found by prototype (**Verified**):

- **"Cannot select" constraints only work on screen.** A disabled choice passes a browserless evaluation untouched. The checker must cover these separately.
- **Cross-field rules written as errors can flag untouched fields.** Writing the rule as "disable the choice" or "select it automatically" matches the intent better. The skill prefers these forms.
- A six-field form produced a 725-character new-issue URL.
- The following worked in one definition: conditional choices, mutual exclusion, conditional fields, filtered selection, drafts derived from other fields, errors while typing, multi-field conditions, blocking submission while errors remain, page-level branching, and translation of labels, annotations, choices, and page titles. Input values do not depend on display language.
- The same definition can be evaluated against sample input in Node, without a browser.
- No established open-source project covers the same combination. The closest ones (Wafir, IssueForms, BugDrop) aim elsewhere or have little adoption.

From documentation (**Verified**):

- A new-issue URL longer than GitHub's server limit returns a 414 page. No numeric limit is documented.
- `markdown` elements in an Issue Form are displayed but not submitted, so an emitted Issue Template cannot carry hidden markers in the body.
- Issue Forms and their schema are in public preview and may change.

By design:

- The emitted Issue Template is a reduced form (decision 7).
- The body carries the input twice (decision 19), which lengthens the prefilled URL and lets the two parts drift apart when someone edits the issue.
- Rules exist in both the form and downstream policy (decision 4).
- Reference data is as fresh as the last commit (decision 14).

## 12. Unverified items

| Item | How to verify |
| --- | --- |
| Maximum length of a prefilled new-issue URL, and the fallback when it is exceeded | Generate URLs of increasing length against a test repository in the major browsers; record where 414 appears. Then choose the fallback |
| Exact body rendering of Issue Forms for each element type | Create issues from a template covering every element type and empty values; store the bodies as fixtures |
| Whether `template` and `body` can be combined in a new-issue URL, and which wins | Try it against a test repository |
| How an issue created from the emitted Issue Template carries fixed values, including the form's identity (`markdown` elements are not submitted) | Try the available element types in a test template; if none fits, decide how the checker identifies such issues |
| How GitHub renders a collapsed JSON block in an issue body, and whether it survives editing in the web editor | Create and edit a test issue containing the block |
| How much the machine-readable part adds to the prefilled URL length | Measure with the prototype form (725 characters without it) |
| Whether Pages from a private repository is publicly readable on plans without access control, and which plans allow Pages on private repositories | Read GitHub's plan documentation; confirm with a test repository |
| Automatic display-language selection in real browsers | Open the form with different browser language settings |
| YAML parsing of `yes` / `no` and similar values in definitions | Run the chosen parser on a definition that contains them; add a mechanical check if they are misread |
| Repeating rows: conditions across rows, and a body format with no Issue Form equivalent | Prototype one repeating group with a cross-row rule |
| Live preview without product-specific agent features | Prototype a local preview that reloads on definition change, and use it from two different agents |
| Evaluating Rego in the browser | Out of v1; not planned |

## 13. Functional requirements

### v1

Requester:

- Pick a form from a list of the repository's forms.
- Validation while typing, including multi-field conditions.
- Conditional display, disabling, and mutual exclusion of fields and choices.
- Completion from reference data; drafts derived from other fields.
- Multi-page forms with page-level branching.
- Display language chosen from the browser setting, with a manual switch.
- Per-field annotations.
- Submission blocked while errors remain.
- A prefilled new-issue page with title and body; the body has the human-readable part and the collapsed machine-readable part.
- No loss of input when the URL would be too long.

Form author:

- One YAML definition per form, in the guaranteed subset.
- Fixed values set by the form, including the form's identity.
- Custom check code for what expressions cannot express.
- Reference data as files.
- Local live preview while authoring.
- Mechanical checks: subset conformance, sample inputs, and parity between the form's body output and the emitted Issue Template.
- Issue Template output per form, default off, with its limitations shown.

Downstream author:

- A checker usable as a command and in automation, returning pass or fail, violations, and normalized values.
- Coverage of on-screen-only constraints in the checker.

Maintainer:

- Adoption and update through the skill, with fixed files copied unchanged and their version recorded.
- Visibility warning at adoption and when reference data is added.

Candidate, pending verification:

- Repeating rows. Requested for v1, but depends on the verification in section 12. If it does not hold, it moves to "later".

v1 is complete when a sample form in this repository runs through every flow in section 7: adopt, author with live preview, file a request, check before and after creation, emit an Issue Template, and take an update.

### Later

- Saving input in progress
- Initial values passed by link
- Re-editing an existing issue through the form
- Bundled generation of reference data (for example, reviewer lists)
- Aggregated metrics

## 14. Success

This project is a skill, not a service tied to particular repositories, so it does not measure outcomes itself.

An adopting repository that wants a number can use the share of issues that fail the post-creation check, split by entry point if it can tell them apart. The current baseline is not measured anywhere.

## 15. References

Read on 2026-11-22.

- GitHub Docs, "Creating an issue" (section on URL queries): https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue
- GitHub Docs, "Changing the visibility of your GitHub Pages site": https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site
- GitHub Docs, "Syntax for issue forms": https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms
- GitHub Docs, "Syntax for GitHub's form schema": https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema
- SurveyJS Form Library license: https://github.com/surveyjs/survey-library/blob/master/LICENSE
- SurveyJS licensing: https://surveyjs.io/licensing

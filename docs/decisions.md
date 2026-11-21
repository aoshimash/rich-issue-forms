# Design decisions

How rich-issue-forms meets [SPEC.md](../SPEC.md), and why. The SPEC says what the project provides; this file records the choices behind it so that they are not re-argued without new information.

Each entry: the decision, the reason, and what would justify revisiting it.

## 1. Form library: SurveyJS Form Library, definition format unchanged

Forms are rendered and their rules evaluated by [SurveyJS Form Library](https://github.com/surveyjs/survey-library). A form definition has the library's own structure; the project defines no format of its own.

**Why.** The library's documentation and examples apply as they are, so form authors and the skill have little project-specific material to learn. A prototype confirmed, in one definition: conditional choices, mutual exclusion, conditional fields, filtered selection, drafts derived from other fields, errors while typing, multi-field conditions, blocking submission while errors remain, page-level branching, and translated labels, annotations, choices, and page titles. Input values did not depend on display language, and the same definition could be evaluated against sample input in Node, without a browser.

**License.** The Form Library is MIT licensed (checked against its LICENSE file on 2026-11-22). The proprietary SurveyJS products (Survey Creator, PDF Generator, Dashboard) are not used.

**Revisit if** the library cannot express a feature the SPEC requires, or its license changes.

## 2. Definitions are written in YAML

Same structure as the library's JSON definition, written as YAML.

**Why.** Comments, and readable multi-line and multi-language text.

**Not yet verified.** How the chosen YAML parser reads values such as `yes` and `no`. Verify by parsing a definition that contains them; add a mechanical check if they are misread.

## 3. One file per form; not layered on an Issue Template

**Why.** With pages, branching, languages, and annotations, a rules file layered on an Issue Template YAML would repeat nearly every field, which is harder to write and easier to break.

## 4. The requester creates the issue through a prefilled new-issue page

**Why.** No relay server and no token handling. Only people who can create issues in the repository can use a form, and the author is identified by their GitHub account.

**Measured.** A six-field prototype form produced a 725-character URL, without the machine-readable part.

## 5. Distribution as an Agent Skill that copies fixed files

**Why.** A repository receives ordinary files, has no runtime dependency on this project, and can ignore updates. The form site, issue check, and workflows are copied unchanged, rather than written by the agent per repository, so that the issue format cannot drift between repositories and known defects do not come back.

## 6. Form identity is a fixed value, not a label

**Why.** Repositories use labels for their own purposes. In addition, a prefilled URL with `labels` returns 404 for requesters without permission to add labels (GitHub documentation, read 2026-11-22).

## 7. Two-part issue body; disagreement is a violation

**Why.** People read the heading-and-value part; machines read the JSON without parsing Markdown. Because an issue can be edited, the two parts can drift apart; the issue check reports that instead of choosing a side.

## 8. Reference data is files only

**Why.** Fetching data at input time, for example a list of teams, would need the requester's token and conflict with decision 4. Files also give the form site and the issue check the same data.

## 9. An explicit supported subset of the library

**Why.** The issue body format, the issue check, and the issue template output have to be defined for each question type and feature. The prototype showed that a "cannot select" constraint is applied only on screen and passes a browserless evaluation, so each feature needs deliberate handling in the issue check.

## 10. Issue Template output is per form and off by default

**Why.** The emitted template drops most of what the form offers. Emitting it should be a choice made knowing that.

## 11. Not tied to one agent product

**Why.** Local live preview is expected to need nothing product-specific (not yet verified; see SPEC, Open questions).

**Revisit if** live preview turns out to need a product-specific feature.

## 12. No rules shared with policy engines

Form rules cover input values and reference data. They are not generated from, or exported to, any policy engine. Evaluating Rego in the browser was considered and left out.

**Why.** Repositories that also enforce policy elsewhere use different tools. What can be shared between a form and such a policy is data (allow lists, naming patterns), not rules.

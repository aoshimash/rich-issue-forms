# rich-issue-forms — Specification

Status: v1, released as 2.0.0.

This document defines what the project provides, for whom, and where it stops. Technology choices and their reasons are in [docs/decisions.md](docs/decisions.md). Implementation details (file layout, function names, workflow syntax) are not specified.

## 1. Conventions

The key words MUST, MUST NOT, SHOULD, SHOULD NOT, and MAY are to be interpreted as described in RFC 2119.

Statements that depend on GitHub's behavior are marked **Verified** (confirmed against the sources in [References](#13-references)) or **Unverified**. Unverified items are listed in [Open questions](#12-open-questions) with a way to verify each.

## 2. Overview

rich-issue-forms lets a repository offer input forms with more expressive power than GitHub issue forms, and creates GitHub issues from them.

Forms are served as a static site on GitHub Pages. The site leads the requester from its top page, through navigation pages, to the right form. A form performs client-side validation on every value change, so the input is valid before the issue is created. The requester then creates the issue with their own GitHub account.

In addition to client-side validation, the same rules can validate issues in CI, through a GitHub Actions workflow ([issue check](#64-issue-check)). Installing this workflow is optional.

rich-issue-forms is distributed as an Agent Skill ([6.6](#66-agent-skill)). A coding agent runs the skill to set up the form site in a repository and to write form definitions.

## 3. Problem

GitHub issue forms have limited expressive power. When a request becomes complex, the form cannot absorb the complexity, and the cognitive load falls on the requester: more to read, more to keep in mind, and more ways to enter something invalid.

For example, a GitHub issue form cannot express cross-field validation, conditional logic ("if A is selected, hide C"), autocomplete, or computed default values.

rich-issue-forms provides forms expressive enough to keep the requester's cognitive load low as requests become complex.

## 4. Terminology

| Term | Definition |
| --- | --- |
| GitHub issue form | An issue template written in GitHub's YAML form schema |
| Repository | A GitHub repository in which rich-issue-forms is set up |
| Form | One input form offered by a repository |
| Form definition | The single file that defines one form. It is the single source of truth for that form |
| Form ID | A string that identifies a form, unique within the repository. It is a segment of the form's URL path, so it consists only of lowercase ASCII letters and digits, in groups joined by single hyphens |
| Field | One input element of a form. It has a stable, locale-independent name and yields one value |
| Fixed value | A name–value pair that the form definition sets and the requester cannot edit. It is written into the issue |
| Issue metadata | The labels, assignees, and issue type that a form definition sets on every issue created from the form. They are the same for every issue of the form and do not depend on the requester's input |
| Metadata template | A Markdown issue template, emitted from a form definition, that carries the form's issue metadata |
| Rule | A validation rule or a piece of conditional logic declared in a form definition |
| Custom check | Code, outside the form definition, for a rule that the definition's expression language cannot express |
| Reference data | Data files in the repository that supply choice lists and allow lists to forms |
| Record field | The field of a form that selects a record. A form that changes a record declares one |
| Record | The row of reference data that the requester selects in the record field |
| Current value | The value that the record holds for a field of the form, as the form definition assigns it. Only the fields for which the form definition declares one have a current value |
| Unchanged field | A field with a current value that holds it, or that is empty because the current value is a choice that cannot be selected, unless only the requested changes prevent the selection |
| Form site | The static site, served by GitHub Pages, that renders the repository's navigation pages and forms. A repository has one form site |
| Navigation page | A page of the form site that presents choices. Each choice leads to another navigation page or to a form |
| Top page | The navigation page at the root of the form site |
| Site definition | The folders and files, one set per repository, that define the navigation pages. Each folder is one navigation page. It is the single source of truth for the form site's navigation |
| Default locale | The locale used when no translation matches the display locale. Each form declares one, in which the issue body's human-readable part is also written. The site definition declares one for the navigation pages |
| Display locale | The locale in which the form site renders a form for a given requester |
| Issue check | Evaluation of a form's rules against an issue or a draft, without a browser |
| Skill | The Agent Skill through which rich-issue-forms is distributed. A coding agent runs it to set up, update, and author forms |
| Prebuilt files | The form site runtime, the site generator, the linter, and the issue check, built from this project's source and committed in it. The same in every repository that uses the same version |
| Actions | The GitHub Actions of this project that run the prebuilt files in a repository's workflows |
| Installed version | The version of this project whose actions a repository's workflows name |
| Requester, form author, maintainer, issue consumer | The roles in [section 5](#5-users) |

## 5. Users

| Role | Who | What they need |
| --- | --- | --- |
| Requester | A person with a GitHub account who creates an issue through a form | To create a valid issue on the first attempt, with low cognitive load |
| Form author | A person who adds or changes a form, usually working with a coding agent | To change a form by editing one file, with a live preview |
| Maintainer | A person who sets up rich-issue-forms in a repository and updates it | Setup and update with no build output to commit and no server to operate, and control over when a new version is used |
| Issue consumer | A person or automation that reads the created issues | A stable issue body format; optionally, the issue check |

## 6. What the project provides

### 6.1 Form site

A static site, served by GitHub Pages from the repository. It MUST render the navigation pages declared in the site definition and every form of the repository.

**Navigation.**

- The navigation pages MUST form a tree rooted at the top page. A navigation page has a title, a description, and an ordered list of choices. The description can be structured with headings, paragraphs, and bulleted lists, as can that of a form. Each choice has a label, an optional description, and exactly one target: a navigation page or a form.
- A form MAY be the target of more than one choice.
- Every navigation page MUST have its own URL, whose path reflects the page's position in the tree. Opening that URL MUST show that navigation page directly, so that a person can be pointed to a point partway through the navigation.
- Every form MUST have one canonical URL, independent of the choices that lead to it.
- These URLs MUST be stable: they are derived from the identifiers of the navigation pages and the form IDs, not from labels or display order, and do not depend on the display locale. Moving a form to another navigation page MUST NOT change the form's URL.
- Every navigation page other than the top page, and every form, MUST show the pages that lead to it, from the top page down, each as a link, followed by the current page, marked as such. For a form, these are the navigation page it belongs to (6.2) and the pages above that one, whichever choices target the form. What is shown MUST NOT depend on how the requester arrived.
- Navigation pages are localized in the same way as forms.
- A choice made on a navigation page only determines the next page. It MUST NOT be written into the issue or passed to the form as a value.

**Base path.** The form site MUST work both at the root of a Pages site and under any sub-path. Combining it with other content on the same Pages site is the maintainer's responsibility.

**Forms.**

A form MUST support:

- **Client-side validation** evaluated on every value change, not only on completion. This includes cross-field validation (a rule over the values of two or more fields).
- **Conditional logic** on fields, choices, and pages: conditional visibility, conditional enablement (a disabled choice or a read-only field), and conditional requiredness.
- **Mutually exclusive choices** within a multi-select field.
- **Choice lists populated from reference data**, with type-ahead filtering, in a field that holds one value and in one that holds several, and **dependent choices** (the choice list of one field filtered by the value of another).
- **Computed default values**: a field's initial value derived from other fields' values. The requester can overwrite it.
- **Changing a record.** A form definition MAY declare a record field and current values (6.2). In such a form:
  - When the requester selects a record, every shown field with a current value MUST start at it, or empty if the current value is a choice that cannot be selected. Selecting another record MUST replace the values of these fields and MUST NOT change the values of the other fields.
  - A hidden field MUST NOT hold a value. When a field with a current value is shown, it starts as above.
  - When the current value of an empty unchanged field becomes selectable, the field MUST start at it.
  - While a field with a current value is not an unchanged field, the form site MUST mark it, show its current value, and offer to undo the change if that alters the value of the field. Undoing MUST set the field to its current value, or empty it if the current value cannot be selected. Marking a field MUST NOT move other fields. It MUST show the current value of an unchanged field that is empty because that value cannot be selected.
  - The rules apply to unchanged fields too.
  - A form in which every field with a current value is unchanged MUST NOT be completable.
- **Multi-page forms** with conditional page visibility (skip logic).
  - The form site MUST show the visible pages of a form in order, which of them is the current page, and that the issue is still to be created on GitHub after the last one.
- **Localization.** The display locale is selected from the browser's preferred languages and can be switched manually. If no translation matches, the default locale is used.
- **Help text** per field.
- **Completion gating.** A form MUST NOT be completable while any validation error remains.
- **Kept input.** When the requester reloads the page of a form, or leaves it and comes back in the same browser tab, the form MUST still hold the values entered, on the page it was left at, unless the requester has been sent to the new-issue URL or the form has changed in the meantime. The form site MUST then say so and offer to clear the form. The values MUST NOT leave the browser before completion.

When the requester completes a form, the site MUST open the repository's new-issue URL with the `title` and `body` query parameters set and, for a form with issue metadata, a `template` query parameter that names the form's metadata template (6.5). The requester reviews the prefilled issue on GitHub and creates it with their own account.

After completion, the site MUST say that its page can be closed once the issue is created. For an issue that is not created yet, the requester MUST be able to open the new-issue URL again, and to return to the form with the values it was completed with and complete it again.

The site MUST NOT require a server-side component, and MUST NOT obtain, store, or transmit any access token.

If the prefilled URL would exceed the usable length, the site MUST still let the requester create the issue without re-entering the input. It then MUST say what the requester has to paste before it opens the new-issue URL, and open it on the requester's next action.

### 6.2 Site definition and form definitions

**Site definition.**

- A repository MUST have exactly one site definition. The form site's navigation MUST be derived from it.
- It declares the navigation pages, an identifier for each that is used in its URL path, their choices, the translations of their text, and the default locale of the navigation pages. It refers to forms by form ID.
- The nesting of its folders MUST be the tree of the navigation pages, and each form definition MUST be in the folder of exactly one navigation page, the page the form *belongs to*. Choices on other navigation pages MAY target the form as well.
- A linter MUST report a choice whose target does not exist, a navigation page that no choice of its parent targets, and a form that choices target but none on the page it belongs to. It SHOULD report a form that no choice targets.
- It MUST be editable by hand, without the skill.

**Form definition.**

- Each form MUST be defined by exactly one form definition. The form site, the issue check, and the issue template output MUST all be derived from it.
- A form definition declares: the form ID, as its name, fields, pages, rules, translations, help text, the default locale, fixed values, the issue title, the issue metadata, whether the form emits a GitHub issue form (6.5), and, for a form that changes a record, the record field and which fields have a current value.
- A record field MUST be a required field with a single choice whose choice list comes from reference data. A current value MUST come from the same reference data. The linter MUST report a current value that the field cannot hold.
- The names and values that a form definition and its reference data write into the data block (6.3) MUST consist only of ASCII characters: field names, the names and values of fixed values, and choice values. The data block then has the same keys and values whatever the default locale. Values the requester enters are written as entered.
- Custom checks, reference data, and the JSON Schema that a form definition MAY name are the only inputs to a form that live outside its form definition. A JSON Schema adds rules for the form's fields: a value MUST satisfy both the form definition's rules and the schema's, and the form site and the issue check MUST apply both. A form definition MUST NOT loosen a rule of its JSON Schema, and the linter MUST report a keyword of the schema that it does not apply. The supported keywords are enumerated in [docs/json-schema.md](docs/json-schema.md).
- Reference data MUST be files in the repository. The form site MUST NOT call any API to obtain reference data at input time.
- The supported field types and features MUST be enumerated. A linter MUST report any use of an unsupported field type or feature in a form definition.
- A form definition MUST be editable by hand, without the skill.

### 6.3 Issue body format

The issue body consists of two parts: the **human-readable part**, followed by the **data block**. The form site and the issue check's draft mode (6.4) MUST write both parts, byte for byte as specified in this section. An issue created from an emitted issue form (6.5), or written by hand, has only the human-readable part.

The form ID in the data block is what associates an issue with its form. In a body without a data block, the form ID section (see "Form ID section") does so instead. Issue labels MUST NOT be used for this association; they remain available for the repository's own use.

Throughout this section, a line ends with LF (U+000A), the body contains no CR (U+000D), and the body does not end with a line break.

**Included fields.** A field is an *included field* if, when the form is completed, its visibility condition is true and the page it is on has a true visibility condition. The conditions are evaluated on the normalized values (see "Kinds of value"). On completion, the value of every field that is not an included field is removed and the conditions are evaluated again, until no further value is removed; a removed value is not restored when its field's condition becomes true again. A field that is not an included field MUST NOT appear in either part. The fields that appear, the *written fields*, are the included fields other than the unchanged fields. In a form without a record field, every included field is a written field. Written fields appear in both parts in the order in which the form definition declares them, across all pages. Fixed values appear only in the data block.

**Fields with a current value.** When a record is selected, both parts state a request for each field with a current value, as follows. This is also how a reader and draft mode (6.4) MUST read them:

| The field | Request |
| --- | --- |
| does not appear | No change. This includes a field that the requested values hide |
| appears with an empty value | To empty the field |
| appears with another value | To set the field to that value |

A draft MAY give an empty value for a field whose current value cannot be selected. Such a field is a written field.

**Kinds of value.** The value of every included field is of one of the kinds below. Which kind each supported field type yields is defined together with the enumeration of supported field types (6.2). A kind is defined here because a GitHub issue form produces it, or can hold it as the text of an `input`, as it does for the kinds of dates and numbers and for the two open choices; no field type is required to yield it.

| Kind | Value |
| --- | --- |
| Text | A string without line breaks |
| Multi-line text | A string |
| Code | A multi-line text with a language identifier declared in the form definition. It is displayed as a fenced code block |
| Date | A calendar date of the years 0000 to 9999 |
| Date and time | A calendar date, a time of day in hours and minutes, and the offset of the requester's local time from UTC at that time |
| Number | A finite number that is a value of ECMAScript's Number type |
| Single choice | At most one choice of a choice list |
| Multiple choice | Zero or more choices of a choice list |
| Open single choice | At most one entry: a choice of a choice list, or a text without line breaks |
| Open multiple choice | Zero or more entries, each a choice of a choice list or a text without line breaks. The choice list may be empty |
| Boolean set | For each option of a fixed list of options, checked or not checked |

Before a text, multi-line text, or code value is written, every CR LF sequence and every remaining CR in it MUST be replaced by LF. Then, from a text or multi-line text value, the characters that ECMAScript's `String.prototype.trim` removes MUST be removed from its start and end. From a code value, every occurrence of ` ``` ` (three consecutive U+0060) MUST first be removed, as ECMAScript's `String.prototype.replaceAll` removes it when called with ` ``` ` and the empty string; then the characters that `String.prototype.trim` removes MUST be removed from its start and end.

A date is written as `YYYY-MM-DD`, and a date and time as `YYYY-MM-DDThh:mm±hh:mm`, such as `2026-12-24T14:30+09:00`. The rules of a form are evaluated on a date and time without its offset, in the form site and in the issue check alike.

A text that is an entry of an open choice is normalized as a text value is. It MUST NOT be empty, name a choice of the choice list (by value or by its label in the default locale, whatever the letter case), or, in an open multiple choice, contain `, ` (comma, space).

A value is *empty* if it is a text, multi-line text, or code value that is the empty string after this normalization, a date, date and time, or number field without a value, a single choice or multiple choice with no choice, an open choice with no entry, or a boolean set with no option checked.

**Human-readable part.** For each written field, one section:

~~~~
### <label>

<rendered value>
~~~~

`<label>` is the field's label in the form's default locale. Sections are separated by one empty line. The rendered value is:

| Kind | Not empty | Empty | Captured element |
| --- | --- | --- | --- |
| Text, multi-line text | The value | `_No response_` | `input`, `textarea` |
| Date, date and time | The value in the notation above | `_No response_` | `input` |
| Number | The string that ECMAScript's `JSON.stringify` returns for it | `_No response_` | `input` |
| Code | ` ``` ` followed by the language identifier, a line break, the value, a line break, and ` ``` ` | ` ``` ` followed by the language identifier, an empty line, and ` ``` ` | `textarea` with `render` |
| Single choice | The choice's label | `None` | `dropdown` |
| Multiple choice | The labels of the chosen choices, in the order of the choice list, joined by `, ` (comma, space) | `_No response_` | `dropdown` with `multiple` |
| Open single choice | The choice's label, or the text | `_No response_` | `input` |
| Open multiple choice | The labels of the chosen choices, in the order of the choice list, then the texts, in the order given, joined by `, ` | `_No response_` | `input` |
| Boolean set | One line per option, in the order of the options: `- [x] ` followed by the option's label if checked, `- [ ] ` followed by the option's label if not | The same, every line beginning `- [ ] ` | `checkboxes` |

Choice labels and option labels are in the form's default locale. Labels and values are written as they are after this normalization, without escaping.

This layout is the one GitHub issue forms produce for the captured element in the last column, with and without a value, and with none, some, and every choice of a multiple-selection `dropdown` and of `checkboxes` (**Verified**, issue form capture in [section 13](#13-references)). GitHub writes a value of an `input` or `textarea` containing Markdown or HTML syntax (a heading, a list item, emphasis, a fenced code block, a line `### <label>`, a tag, an entity, a `<details>` element) as it is, without escaping it (**Verified**, value capture in [section 13](#13-references)).

The value capture also found the following about GitHub's output (**Verified**, value capture in [section 13](#13-references)):

- A multiple-selection `dropdown` writes the chosen choices in the order in which the requester selected them. This format writes them in the order of the choice list, which is GitHub's output when the choices are selected in that order.
- An `input` or `textarea` value is written as entered: leading and trailing spaces and empty lines are kept, and a value of white space only is written as it is, not as `_No response_`. This format writes the normalized value; for a value without leading or trailing white space, GitHub's output and the layout above are identical.
- In the value of a `textarea` with `render`, every occurrence of ` ``` ` is removed, wherever it is in a line (four backticks become one), and leading and trailing spaces and line breaks are removed, including the indentation of its first line. The normalization of a code value above does the same. Whether GitHub removes the backticks before or after the white space, and whether it removes white space other than spaces and LF as `String.prototype.trim` does, are **Unverified**.

**Data block.** The following lines, where `<json>` is the JSON text defined below on a single line:

~~~~
<details>
<summary>Form data</summary>

```json
<json>
```

</details>
~~~~

GitHub displays this element collapsed, displays the JSON text as written, and leaves the element byte-for-byte unchanged when another part of the body is edited in the web editor (**Verified**, `<details>` test in [section 13](#13-references)).

The JSON text is a JSON object with these members, in this order:

1. `form`: the form ID, a string.
2. `fields`: an object with one member per written field, in the order of the written fields. The member name is the field's name. The member value is `null` if the field's value is empty, and otherwise:
   - text, multi-line text, code: the normalized value, a string;
   - date, date and time: the value in the notation above, a string;
   - number: the value, a number;
   - single choice: the choice's value as declared in the form definition;
   - multiple choice: an array of the chosen choices' values, in the order of the choice list;
   - open single choice: the choice's value, or the text;
   - open multiple choice: an array of the chosen choices' values, in the order of the choice list, and then the texts, in the order given;
   - boolean set: an array of the checked options' values, in the order of the options.
3. `fixed`: an object with one member per fixed value, in the order in which the form definition declares them; the member name is the fixed value's name and the member value is the fixed value as declared in the form definition. This member is present only if the form definition declares at least one fixed value.

The object MUST have no other members. The JSON text MUST be written as follows, so that member order is exactly the order above whatever the member names are:

- An object is `{`, its members joined by `,`, and `}`. A member is its name written as a string, `:`, and its value.
- A string, number, boolean, `null`, or array is the string that ECMAScript's `JSON.stringify` returns for it with no replacer and no indentation argument.

The JSON text therefore contains no white space outside strings, escapes only `"`, `\`, and control characters, and writes every other character as itself.

**The body.** If there is at least one written field, the body is the human-readable part, one empty line, and the data block. Otherwise it is the data block alone. If the form definition asks for attachments, one empty line and the line `<!-- Attach files below this line. -->`, with an LF at its end, follow. The separation of the two parts by one empty line is the one GitHub keeps for a `<details>` element after a section (**Verified**, `<details>` test).

**Attachments.** A form definition MAY ask the requester to attach files. The form site takes no file: the requester attaches them on GitHub's new-issue page, and GitHub writes a reference to each into the body. An *attachment* is such a reference, to an address `https://github.com/user-attachments/assets/<UUID>` or `https://github.com/user-attachments/files/<number>/<name>`: an `<img>` element, a Markdown image or link, or the address of a video alone. That GitHub's web UI writes a file as a Markdown link (issue form capture in [section 13](#13-references)), an image as an `<img>` element, and a video as its address alone (public issues read on 2026-12-23), and that GitHub CLI writes a Markdown image at the end of the body ("Attaching files with GitHub CLI"), is **Verified**. Where in a prefilled body the web UI writes a reference is **Unverified**. The form site MUST tell the requester, before and after completion, what to attach and that it is attached on GitHub.

**Form ID section.** An issue created from an emitted issue form (6.5) ends with the *form ID section*, after the sections of the fields:

~~~~
### Form ID

<form ID>
~~~~

It is the section GitHub writes for a single-selection `dropdown` whose label is `Form ID` and whose only option is the form ID (**Verified**, form ID capture in [section 13](#13-references)). The heading text is fixed and does not depend on the default locale. `Form ID` is therefore a reserved label: a form definition MUST NOT declare a field whose label in the default locale is `Form ID`. The form site and the issue check's draft mode MUST NOT write a form ID section; a body they write carries the form ID in the data block only.

**Reading a body.** A body is untrusted input (section 8).

- A reader MUST read CR LF as LF.
- The data block is the last occurrence, in the body, of a line `<details>` followed by the lines `<summary>Form data</summary>`, an empty line, and ` ```json `, whether or not that occurrence is well formed. Its JSON text is the line that follows. The human-readable part is everything before that `<details>` line, without the one empty line before it if there is one. A body without such an occurrence has only a human-readable part.
- The JSON text MUST be followed by the lines ` ``` `, an empty line, and `</details>`, which end the data block. A data block whose JSON text is not followed by these lines is malformed. Any text after the LF that ends the `</details>` line belongs to neither part; the issue check MUST report it as a disagreement between the two parts. That LF itself is not text after the data block.
- If the form definition asks for attachments, a reader MUST ignore attachments before the first section of the human-readable part, and MUST NOT report text after the data block that consists only of the comment line above, at most once and first, and attachments, with white space around each. An attachment at any other place is text like any other. A reader MUST NOT report that attachments or the comment line are missing.
- A reader MUST parse the JSON text as JSON (RFC 8259) and MUST NOT evaluate it. The JSON text need not be byte-equal to what a writer produces. It is malformed if it is not valid JSON, contains a duplicate member name in any object, is not an object whose members are `form` (a string), `fields` (an object), and optionally `fixed` (an object) and no others, or has a member of `fields` whose value is not `null`, a string, a number, or an array of strings and numbers. The issue check MUST NOT report a pass for a malformed data block. A reader MUST NOT read the form ID of a malformed data block, and the issue check MUST report a body with a malformed data block as a fail. A missing, extra, or unknown member of `fields` is not malformed; it is evaluated against the form's rules.
- Because the human-readable part is determined by the data block and the form definition, a reader detects disagreement between the two parts (6.4) by writing the human-readable part from the data block's values, after normalizing them, and comparing it with the one in the body. If a member of `fields` for a field of the form has a value that a writer cannot write (a value that is not of the kind the field yields, a date that does not exist, a choice the field does not have, a choice named twice, or a line break in a text value), the parts are not compared; the issue check MUST report that value and MUST NOT report a pass.
- A text, multi-line text, or code value in the data block that is not its normalized value (see "Kinds of value") is a violation. The form's rules are evaluated on its normalized value.
- In a body without a data block, the form ID section is the part of the body from the last line that is exactly `### Form ID` to the end of the body. Its value is the text after that line, after removing from its start and end the characters that `String.prototype.trim` removes. If that value is a form ID that a form definition declares, it is the body's form ID. A body without a data block that has no such line, or whose form ID section has any other value, has no form ID that a reader can determine. The sections of the fields are read from the human-readable part before the form ID section.
- In a body with a data block, a reader MUST NOT read a form ID section. A line `### Form ID` in its human-readable part is compared with the written human-readable part like any other text.
- In a body without a data block, a reader finds the sections by searching, for each field in the order in which the form definition declares the fields, for its heading line `### <label>` after the previous section's heading. A field whose section is not found has an empty value, or, if it has a current value, does not appear. Text other than white space before the first section that is found belongs to no field; the issue check MUST report it and MUST NOT report a pass for the body.
- In a body without a data block, the rendered value of a section is its text between its heading line and the next section's heading line (or the end of the human-readable part), without the line breaks at its start and end. A reader MUST read the rendered value of a multiple choice as the labels of the chosen choices in any order, and MUST read the rendered value of a text or multi-line text after removing from its start and end the characters that `String.prototype.trim` removes; a value that is then the empty string or the empty rendered value MUST be read as empty. The rendered value of a date, a date and time, or a number is read as that of a text; a value that is then neither empty nor in the notation of its kind is a violation. For a number, the notation is an optional `-`, digits, and optionally a decimal point with digits and an exponent. A reader MUST read the rendered value of a code as the text between its first line, ` ``` ` and the language identifier, and its last line, ` ``` `, or, if it does not have these two lines, as the whole rendered value; the value is normalized as above; a value that is then the empty string or `_No response_` MUST be read as empty. The rendered value of a single choice or multiple choice MUST be the empty rendered value, or name only labels of the field's choices, each at most once; any other rendered value is a violation. A reader MUST read the rendered value of an open choice after removing white space at its ends, as one entry or, in an open multiple choice, as the entries that `, ` separates; an entry that names a choice, whatever the letter case, is that choice. An issue created from an emitted issue form writes chosen choices in the order of selection and does not remove white space (see above).
- In a body without a data block, a section for a field that is not an included field, with the empty rendered value, is read as if it were absent. An issue created from an emitted issue form has such sections, because the emitted form has no conditional visibility. With a value that is not empty, such a section is a violation.

### 6.4 Issue check

An issue created through the form site already satisfies the form's rules, so the issue check is not required. A repository MAY use it as a safeguard for every issue, whatever its origin: the form site, GitHub's web UI, the GitHub CLI (`gh`), AI agents, or the REST or GraphQL API, and whether or not the issue was edited after creation.

- **Scope.** It determines whether an issue violates the rules declared in its form's definition, including custom checks. It checks nothing else. For a body without a data block, it MUST NOT check fixed values: such a body does not carry them, and they are those the form definition declares.
- **Input.** An issue body, or a set of field values for an issue that does not exist yet (draft mode). In draft mode it also outputs the issue body in the format of 6.3. In draft mode, a value for a field that is not an included field under the given values, or for a name that is not a field of the form, is a violation.
- **Output.** A pass or fail result, and a list of violations. Each violation identifies the field name and the rule.
- **Command-line interface.** It MUST be runnable as a command, without a browser.
- **GitHub Actions workflow.** The skill MAY generate a workflow that runs the issue check when an issue is opened or edited. The maintainer chooses whether the workflow is installed.
- **Forms that change a record.** For a field with a current value that does not appear in the issue, it MUST evaluate the rules on the current value if the field is then an included field, and on no value otherwise. If the current value is then a choice that cannot be selected, and could not be selected without the requested changes either, it MUST evaluate the rules on an empty value. For such a field it MUST report a violation only if the same values without the requested changes do not have it. If the issue names a record that does not exist, it MUST NOT report violations of the fields with a current value that do not appear in the issue. It MUST report an issue that selects a record, and in which no field with a current value appears, as a violation of the record field. That a value equals the current value MUST NOT be a violation.
- **Body parts.** It reads whichever parts of the body are present. If both are present and their values differ, that is a violation.
- **Unidentified form.** If the form ID cannot be determined, it MUST report that as a distinct result and MUST NOT report a pass. A form ID that no form definition declares MUST be reported as an unidentified form. A body without a data block is identified by its form ID section (6.3); a body without a data block and without a form ID section, or whose form ID section names no declared form, MUST be reported as an unidentified form.
- **Client-only constraints.** It MUST enforce constraints that the form site applies only in the UI. A disabled choice, for example, MUST be rejected as a value.
- **No side effects.** It only reports. It MUST NOT comment on, label, close, or otherwise modify the issue. The project provides no other CI.

### 6.5 Issue template output

A form MAY opt in to emitting a GitHub issue form, so that the same request can be created from GitHub's web UI. The default is not to emit. A form that changes a record MUST NOT opt in.

- The emitted issue form is a lossy projection of the form definition. Pages, conditional logic, conditional requiredness, translations, validation rules other than `required`, and reference-data features are dropped. The skill MUST tell the form author about this loss when the option is enabled.
- For every field that a GitHub issue form can represent, the same value MUST produce the same section of the human-readable part as the form site does. A field that is not an included field (6.3) has a section only in an issue created from the emitted issue form.
- The emitted issue form is a file in the repository where GitHub reads issue forms. A command among the prebuilt files writes it from the form definition, and the form author commits it. The command MUST NOT write over or remove a file it did not write, such as an issue template of the repository's own. The linter MUST report a form that opts in whose emitted file is missing or differs from what its form definition emits, and an emitted file of a form that does not opt in.
- The emitted issue form of a form with issue metadata MUST set the same labels, assignees, and type as the metadata template. The emitted issue form MUST NOT set any other property of the issue, such as `projects`, which requires the requester to have write permission for the project (section 10).
- The emitted issue form MUST end with a single-selection `dropdown` whose label is `Form ID`, whose only option is the form ID, and whose `default` is `0`, so that the created issue ends with the form ID section (6.3). The web UI offers no way to clear such a `dropdown` (**Verified**, section 10). The requirement above, that both paths produce the same sections, covers the sections of the fields, not the form ID section.

**Metadata template.** A form definition MAY declare issue metadata, whether or not the form emits a GitHub issue form. The form then emits a metadata template, which sets the labels, assignees, and type on an issue that the requester creates from the form site.

- Issue metadata MUST consist only of labels, assignees, and a type. It MUST NOT depend on the values of the fields.
- The metadata template MUST NOT contain text for the issue body.
- The requirements above on how the emitted issue form is written, kept in the repository, and checked by the linter also apply to the metadata template.
- Issue metadata is set by GitHub when the issue is created. It is not part of the issue body, and the issue check MUST NOT check it: anyone with the repository permission can change it on the new-issue page or afterward.

### 6.6 Agent Skill

rich-issue-forms is distributed as an Agent Skill.

- **Setup.** The skill writes the workflows that deploy the form site and that check the definitions in a pull request. They run the actions of one release. The workflow that runs the issue check (6.4) is installed only if the maintainer chooses it. The repository MUST NOT need a copy of the prebuilt files or a package manifest.
- **Dependency.** The workflows depend on this project when they run. A deployed form site MUST NOT: it MUST NOT load anything from this project or another third party, so that it keeps working when this project is unavailable.
- **Version.** Each workflow that the skill writes MUST name the exact version of the actions. A repository MUST NOT change to another version unless its maintainer changes the workflow or merges a change to it.
- **Update.** The skill changes the version that the workflows name, then writes the emitted issue forms and metadata templates (6.5) again with the new version. It MUST NOT change anything else in the workflows, and MUST NOT modify the site definition, form definitions, custom checks, or reference data, except to move definitions to a layout that the new version requires, which the maintainer MUST have agreed to. Updating is optional. In a repository into which an earlier release copied its files, the update MUST replace them with the workflows above.
- **Authoring.** The skill elicits requirements, writes the form definition, adds the form to the site definition, runs the verification below, and confirms the behavior. During authoring, the form author MUST be able to view the form site in a local preview that reloads when the site definition or a form definition changes. The preview MUST keep the form author's input and form page across such a reload where the changed form still takes them, and MUST show which fields changed. It MUST show the navigation pages and the forms as one hierarchy, including each navigation page from which a form can be opened. The form author MUST be able to comment on a field, a form, a navigation page, or a choice in the preview, and the agent MUST be able to read the comment, with the identifiers of what it is about, from a file. A deployed form site MUST NOT contain any of this. The preview MAY show the issue that a form writes instead of handing it over to GitHub.
- **Verification.** (a) Lint: the site definition is consistent (6.2), and each form definition uses only supported field types and features. (b) Fixture tests: given sample inputs, the rules produce the expected results. (c) Parity test: for a form that emits an issue form, both paths produce the same sections for the fields (6.5).
- **Warnings.** At setup, and whenever reference data is added, the skill MUST warn that a publicly accessible Pages site exposes the site definition, form definitions, and reference data. At setup, if the repository already deploys a Pages site, the skill MUST warn that a repository has one Pages site and that the form site has to share it.

The skill SHOULD work with more than one agent product. Product-specific capabilities, such as browser automation to confirm behavior, MAY be used when available and MUST NOT be required.

## 7. Flows

### 7.1 Create an issue (requester)

1. Open the repository's form site and follow the navigation pages to a form, or open a form's URL directly.
2. Fill it in. Fields and pages whose visibility condition is false are not rendered, disabled choices cannot be selected, and validation errors appear on value change.
3. Complete the form. GitHub's new-issue page opens with the title and body prefilled.
4. Review and create the issue.

### 7.2 Add or change a form (form author)

1. Ask the agent, through the skill, for a new form or a change.
2. Watch the local preview while the form definition is written and the form is added to the site definition. Comment on what should change, and tell the agent to read the comments.
3. Let the skill run the verification.
4. Commit. The deploy workflow publishes the form site.

### 7.3 Set up (maintainer)

1. Run the skill in the repository.
2. Confirm the visibility of the Pages site when the skill warns about it.
3. Choose whether to install the issue check workflow.
4. Create the first form (7.2).

### 7.4 Update (maintainer)

1. Re-run the skill.
2. Review the verification results for the existing forms.

### 7.5 Check issues (optional)

1. Install the issue check workflow, or run the issue check as a command.
2. Use the result: pass or fail, and the violations.

## 8. Trust and visibility

- **An issue is untrusted input.** It can be written or edited without the form site, so client-side validation can be bypassed. The issue check MUST treat the issue body as data. It MUST NOT evaluate or execute any part of it. Issue consumers SHOULD do the same.
- **A pass concerns the input, not the author.** It means the values satisfy the form's rules. The issue check does not consider the author's repository permission; in a public repository anyone can create an issue.
- **No permission-gated query parameters.** The form site MUST NOT set new-issue query parameters that require a repository permission, such as `labels`. A URL containing a parameter the requester lacks permission for returns HTTP 404 (**Verified**). Issue metadata is set through a metadata template (6.5) instead.
- **The actions are code of this project.** A workflow that runs them trusts the version it names. In the workflows that the skill writes, the job that runs an action MUST have no permission other than reading the repository's contents, and MUST NOT receive a secret.
- **Pages visibility is the maintainer's responsibility.** The site definition, form definitions, reference data, the custom checks that forms use, and the rules that forms take from a JSON Schema are served by the form site. The project warns about the following and guarantees nothing.
  - A private repository can publish a Pages site only when the account that owns it is not on GitHub Free or GitHub Free for organizations (**Verified**, "Creating a GitHub Pages site").
  - A Pages site is publicly accessible, without signing in, even when the repository is private, unless the site is published privately (**Verified**, "Creating a GitHub Pages site" and the Pages test in [References](#13-references)).
  - Publishing a site privately (access control) requires an organization account on GitHub Enterprise Cloud (**Verified**, "GitHub's plans" and "Changing the visibility of your GitHub Pages site"). For a repository owned by a personal account, the request is refused (**Verified**, Pages test).
  - Unless the form site is published privately, everything it serves MUST be treated as public.

## 9. Non-goals

- Anything that happens after the issue exists, other than the issue check
- Requesters without a GitHub account
- Fetching reference data from an API at input time
- Generating or refreshing reference data
- Uploading files. The requester can attach them on GitHub (6.3)
- Telemetry or usage metrics

## 10. Constraints

- A constraint that only disables a choice has no effect outside the form site. The issue check enforces it separately (6.4).
- A cross-field validation rule can display an error on a field the requester has not interacted with yet. Expressing the same constraint as conditional enablement or as a computed default value avoids this, and the skill SHOULD prefer those.
- A field whose choices, value, requiredness, or rules depend on a required field of the same page SHOULD be hidden until that field is answered, so that the requester does not fill in something that is about to change; the linter warns when it is not ([docs/form-definition.md](docs/form-definition.md#dependent-fields)). Such a field is not required in an emitted issue form (6.5).
- A repository has one Pages site. The form site shares it with any other content the repository publishes (6.1).
- A new-issue URL that exceeds GitHub's server limit returns HTTP 414. GitHub documents no numeric limit (**Verified**).
- On github.com, the longest new-issue URL that opens the prefilled new-issue page is 8,191 bytes, counted as the full URL after percent-encoding, and a URL of 8,192 bytes or more is rejected with the error page "Your request URL is too long." (**Verified** with one repository on 2026-11-22 in Chrome, Safari, and Firefox; the status code, HTTP 414, was read in Chrome). Because the limit counts the full URL, the room for `title` and `body` is expected to depend on the length of the repository's owner and name (**Unverified**). Measurements are in [docs/decisions.md](docs/decisions.md), decision 22.
- The issue body carries the value of every written field twice (6.3), which increases the length of the prefilled URL.
- `markdown` elements in a GitHub issue form are rendered but not submitted (**Verified**), so an emitted issue form cannot add a data block to the body.
- GitHub does not document the Markdown layout that issue forms produce (heading level, placeholder for an empty value, checkbox layout) (**Verified** that it is undocumented). The layout is captured from real issues and pinned by test fixtures.
- The layout that GitHub issue forms produce for every element type in GitHub's form schema (`markdown`, `textarea`, `input`, `dropdown`, `checkboxes`, `upload`), with and without a value, was captured on 2026-11-22 (**Verified**: issues created from an issue form through GitHub's web UI in a test repository, bodies read through the REST API). The issue form, the raw bodies, and the method are kept as test fixtures. GitHub may change the layout while issue forms are in public preview.
- GitHub's web UI composes the body of an issue created from an issue form in the browser and sends it to the server as one string; the body read back through the REST API is identical to that string, and it contains no CR (**Verified** on 2026-11-22 in Chrome, value capture). Ordering, white space, and syntax in values are described in 6.3.
- GitHub renders a `<details>` element containing a JSON object collapsed by default, and saving an edit to another part of the body in the web editor leaves the element byte-for-byte unchanged (**Verified** on 2026-11-22: test issue created through the REST API, rendered HTML read through the REST API and viewed in the web UI, body edited in the web editor and read back). A JSON object written inside `<details>` as a Markdown paragraph is rendered with backslash escapes consumed, so the displayed text differs from the JSON; in a fenced code block, or with no blank line between `<summary>` and the JSON, it is displayed as written. The captured bodies and rendered HTML are kept as test fixtures.
- GitHub's form schema has no hidden or read-only element. Without requester action, an issue form puts fixed text into the created issue's body only through text the issue form defines: the `value` of an `input` or `textarea`, which the requester can delete; the option selected by a `dropdown`'s `default`; and the label of a `checkboxes` option, which is written whether or not it is checked. A `dropdown` with one option and `default: 0` cannot be cleared in the web UI, so its option is in every body created there (**Verified** on 2026-11-22: issues created from a test issue form through GitHub's web UI, bodies read through the REST API). The top-level `title` is a pre-filled title that the requester can replace. The top-level `labels`, `assignees`, and `type` are applied to an issue that the repository owner creates; `type` takes one of the issue types defined for the repository's owner, not a per-form value (**Verified**, same test). `projects` requires write permission for the project (**Verified**, "Syntax for issue forms"). Nothing in an issue read through the REST or GraphQL API names the template it was created from, although the web UI sends the template's name when creating it (**Verified**, same test). The issue forms, bodies, requests, and responses are kept as test fixtures.
- In a new-issue URL whose `template` names an issue form, `body` is ignored, and `title` replaces the form's `title` in the title field. A query parameter named after an element's `id` replaces that element's `value` (**Verified** on 2026-11-22 in Chrome with a test repository). In one whose `template` names a Markdown issue template, `title` and `body` are used, `body` replaces the template's text, and the template's `labels`, `assignees`, and `type` are applied (**Verified** on 2026-12-23 for the repository owner, metadata template test in [section 13](#13-references)). That they are applied for a requester without permission to set them is **Unverified** (section 12).
- GitHub refuses an issue form with a `dropdown` option `none` in lowercase, with or without `default`, with the error "options must not include the reserved word, 'None'", and does not offer it on the new-issue page (**Verified** on 2026-11-22 in a private test repository; the issue form test in [section 13](#13-references)).
- GitHub issue forms are in public preview and may change (**Verified**).
- Reference data is as current as the last commit that changed it. This includes current values: a form that changes a record shows the values as of that commit, and an issue is checked against those of the commit the issue check runs from.

## 11. Scope by version

### v1

Everything in section 6.

v1 is complete when a sample form in this repository passes through every flow in section 7, including issue template output.

### Later

- Repeating groups: a set of fields that the requester can add and remove as rows
- Persisting partial input across browser sessions
- Prefilling a form's fields from URL query parameters or from choices made on navigation pages
- Editing an existing issue through the form

## 12. Open questions

| Question | How to answer it |
| --- | --- |
| Whether GitHub removes ` ``` ` from a code value before or after removing white space, and whether it removes white space other than spaces and LF (6.3). Either can change the bytes a writer must produce for a code value that starts or ends with ` ``` ` or with such white space | Capture issues from the test issue form with such code values |
| Display locale selection from the browser's preferred languages in real browsers | Open a form with different browser language settings |
| Local preview with reload from an agent product other than Claude Code. It is verified with Claude Code ([decision 11](docs/decisions.md#11-not-tied-to-one-agent-product)) | From a second agent product, start the preview, edit a form definition, and confirm that the open page reloads with the change |
| Whether agents handle comments on the local preview as the skill's instructions say ([decision 64](docs/decisions.md#64-the-local-preview-shows-the-menu-as-a-tree-and-takes-comments-that-the-agent-reads-from-a-file)) | With an agent, add a form through the skill, comment on fields and on the menu map, and confirm that the agent changes what the comments ask for |
| Setup, update, and authoring through the skill from an agent product other than Claude Code. They are verified with Claude Code ([decision 36](docs/decisions.md#36-the-skills-setup-and-update-are-one-bundled-nodejs-script-setup-writes-starting-definitions-with-an-example-form), [decision 39](docs/decisions.md#39-the-skill-carries-a-byte-identical-copy-of-the-format-references-and-authoring-runs-the-vendored-commands)) | From a second agent product, run setup in an empty repository and update after a newer release, and confirm the warnings, the question about the issue check workflow, and the files written; then ask for a new form from a one-paragraph request, a change to it, and issue template output, and confirm the notices, the preview, and that the linter, the cases, and the parity test pass |
| Whether GitHub applies the labels, assignees, and type of a metadata template (6.5) for a requester who has only read permission | As such a requester, create an issue from the form site in a repository whose form has issue metadata, and read the issue |

## 13. References

- RFC 2119, "Key words for use in RFCs to Indicate Requirement Levels": https://www.rfc-editor.org/rfc/rfc2119

GitHub documentation, read on 2026-11-22:

- GitHub Docs, "Creating an issue" (section on URL queries): https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue
- GitHub Docs, "Changing the visibility of your GitHub Pages site": https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site
- GitHub Docs, "Syntax for issue forms": https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms
- GitHub Docs, "Syntax for GitHub's form schema": https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema
- GitHub Docs, "Creating a GitHub Pages site": https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- GitHub Docs, "GitHub's plans": https://docs.github.com/en/get-started/learning-about-github/githubs-plans
- GitHub Docs, "About privately published GitHub Pages sites": https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/about-privately-published-github-pages-sites

Tests performed on 2026-11-22:

- Pages test: in a private test repository owned by a personal account whose plan allows Pages for private repositories, enabling Pages through the REST API succeeded (HTTP 201, `"public": true`). A placeholder page published from it returned HTTP 200 with its content to a request without credentials. Setting the site's visibility to private through the REST API returned HTTP 422, "Current plan does not support private GitHub Pages".
- Issue form capture: in a private test repository, issues were created through GitHub's web UI from an issue form with one element of every type in GitHub's form schema, each element once with a value and once empty; the bodies were read through the REST API. The issue form, the bodies, and the method are kept as test fixtures.
- Value capture: in the same repository and from the same issue form, issues were created through GitHub's web UI with the choices of a multiple-selection `dropdown` selected out of option order, with text, multi-line text, and code values that have leading and trailing spaces and empty lines or consist of white space only, with values containing Markdown and HTML syntax, and with a code value containing backticks and tildes. The request sent by the web UI was recorded in the page, and the bodies were read through the REST API. The values, the bodies, and the method are kept as test fixtures.
- Form ID capture: in the same repository, issues were created through GitHub's web UI from test issue forms with a pre-set value in each element type that has one, a `checkboxes` option, and the top-level `title`, `labels`, `assignees`, and `type`, once untouched and once with every editable value deleted. The request sent by the web UI was recorded in the page, and the issues were read through the REST API and the GraphQL API. New-issue URLs combining `template` with `title`, `body`, and element IDs were opened, and the values shown were read from the page. The issue forms, bodies, requests, responses, URLs, and method are kept as test fixtures.
- Issue form test: in the same repository, the emitted issue form of the sample form was committed to `.github/ISSUE_TEMPLATE/`, offered on the new-issue page, and submitted through GitHub's web UI in Chrome; the body read through the REST API ends with the form ID section. Two issue forms with a `dropdown` option `none`, one with `default: 0`, were committed alongside and were refused. The issue form, the body, and the method are kept as test fixtures.
- Metadata template test, performed on 2026-12-23: in the same repository, two Markdown issue templates with `labels`, `assignees`, and `type`, one with text and one without, were committed to `.github/ISSUE_TEMPLATE/`. From each, the repository owner created an issue by opening a new-issue URL with `template`, `title`, and `body`. Read through the REST API, both issues had the title and the body of the URL, and the labels, assignee, and type of the template. The templates and the results are kept as test fixtures.
- `<details>` test: in the same repository, an issue containing `<details>` elements with a JSON object was created through the REST API, its rendered HTML read through the REST API and viewed in the web UI, and its body edited in the web editor and read back. The bodies and rendered HTML before and after the edit are kept as test fixtures.

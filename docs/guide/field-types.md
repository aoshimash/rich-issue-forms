# What each input type looks like

This guide is for the form author who is deciding which type to give a field. It shows a picture of every input type that a form can have. To try them, [run the sample forms on your computer](../../README.md#try-it-in-a-few-minutes) and choose **Every input type**. Its definition, [field-types.yaml](../../sample/rich-issue-forms/site/field-types.yaml), has the YAML of every field below.

Each heading is the `type` that you write in the form definition, and links to its section in the format reference. For the four types with a list of choices, [Choosing a type for a choice list](../form-definition.md#choosing-a-type-for-a-choice-list) says which one fits.

## Written by the requester

### [`text`](../form-definition.md#text)

One line of text, such as a summary, a name, or a version. Add a rule to check the format while the requester types ([`validators`](../form-definition.md#validators-regex-and-expression)).

<img src="../images/field-types/text.png" alt="A field named Summary with one line of text" width="600">

### [`comment`](../form-definition.md#comment)

Text of several lines, such as steps or a reason.

<img src="../images/field-types/comment.png" alt="A field named Steps to reproduce with three lines of text in a taller box" width="600">

### [`comment` with `codeLanguage`](../form-definition.md#code)

A log, an error message, or a configuration file. The field has a fixed-width font, and the issue shows the text in a code block, as it was pasted.

<img src="../images/field-types/code.png" alt="A field named Error log with an error message and two indented lines in a fixed-width font" width="600">

### [`text` with `inputType`](../form-definition.md#dates-and-numbers)

The browser shows its own control for the type, so its look depends on the browser and its language. `min` and `max` set the first and the last value allowed.

`inputType: date`, for a day:

<img src="../images/field-types/date.png" alt="A field named Start date with the date 12/24/2026 and a calendar button" width="600">

`inputType: datetime-local`, for a day and a time. The issue shows the time as entered, with the requester's offset from UTC:

<img src="../images/field-types/datetime.png" alt="A field named When did it happen? with a date, a time, and a calendar button" width="600">

`inputType: number`, for a quantity:

<img src="../images/field-types/number.png" alt="A field named Number of seats with the number 12" width="600">

## One choice from a list

### [`radiogroup`](../form-definition.md#radiogroup)

Every choice is on the page from the start, and one click selects it. Use it for a few choices.

<img src="../images/field-types/radiogroup.png" alt="A field named How often does it happen? with three radio buttons, the second one selected" width="600">

### [`dropdown`](../form-definition.md#dropdown)

The list opens when the requester selects the field, and typing filters it. Use it for a list too long to read.

<img src="../images/field-types/dropdown.png" alt="A field named Team with its list open, showing five teams" width="600">

### `dropdown` or `radiogroup` that also takes an own answer

With [`allowCustomChoices: true`](../form-definition.md#custom-entries), the requester can also give an answer that is not in the list. In a `dropdown`, they type it into the field.

<img src="../images/field-types/dropdown-custom.png" alt="A field named Browser with the typed text Lynx, and a list that offers to add it" width="600">

A `radiogroup` has one more choice, "Other", with a text field. A `checkbox` has it too.

<img src="../images/field-types/radiogroup-custom.png" alt="A field named Where did you see it? with the choice Other selected and Desktop app written below it" width="600">

## Several choices from a list

### [`checkbox`](../form-definition.md#checkbox)

Every choice is on the page from the start. Use it for a few choices. A choice such as "Every platform" can exclude the others ([choice `isExclusive`](../form-definition.md#choice-isexclusive)).

<img src="../images/field-types/checkbox.png" alt="A field named Affected platforms with four checkboxes, two of them checked" width="600">

### [`tagbox`](../form-definition.md#tagbox)

The field shows only what the requester has added. Typing part of a name lists the choices that match. Use it for a list too long to read.

<img src="../images/field-types/tagbox.png" alt="A field named Systems with two entries added, and the typed text search listing the two systems that match" width="600">

With [`allowCustomChoices: true`](../form-definition.md#custom-entries), the requester can also add entries that are not in the list.

## Several entries without a list

### [`tagbox`](../form-definition.md#custom-entries) without choices

With `allowCustomChoices: true` and no choices, the requester types each entry. Use it for values that you cannot list, such as host names. A `regex` validator checks the format of every entry.

<img src="../images/field-types/tagbox-custom.png" alt="A field named Host names with three entries added: web-1, web-2, and db-1" width="600">

## Files

A form has no field for a file: the requester attaches files on GitHub's new-issue page. With [`attachments`](../form-definition.md#attachments), the form's last page and the page after it say what to attach and where.

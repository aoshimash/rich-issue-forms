# Sample form bodies

Full issue bodies ([SPEC 6.3](../../SPEC.md#63-issue-body-format)) for the sample form, [`rich-issue-forms/forms/new-environment.yaml`](../../sample/rich-issue-forms/forms/new-environment.yaml). [`src/issue-body.test.ts`](../../src/issue-body.test.ts) writes a body from each case's values and compares it with the file byte for byte, then reads the file back and compares the result with the values.

Unlike [`fixtures/github-issue-forms/`](../github-issue-forms/), these files are not GitHub output. They state what SPEC 6.3 requires, and were checked against it by reading them. Change one only when SPEC 6.3 or the sample form changes, and check the new bytes the same way. `.gitattributes` and `biome.json` exclude them from line-ending conversion and formatting. None ends with a line break.

The values of each case are in `src/issue-body.test.ts`, under the same name.

| File | What it pins |
| --- | --- |
| [every-field-filled.md](every-field-filled.md) | Every field included and filled, on all three pages. A `checkbox` value given out of order is written in the order of the choice list. A multi-line value |
| [empty-values.md](empty-values.md) | An empty value of each kind: `_No response_` for text and multiple choice, `None` for single choice, `null` in the data block. A value of white space only, with CR LF, is empty after normalization. `environmentName`, hidden while the project and the stage are empty, appears in neither part |
| [hidden-field-and-page.md](hidden-field-and-page.md) | A field whose visibility condition is false (`databaseSize`) and a page whose visibility condition is false (`approval`): given values for them appear in neither part |
| [no-fixed-values.md](no-fixed-values.md) | The sample form without `fixedValues`: no `fixed` member. Every other file has one |
| [non-ascii.md](non-ascii.md) | Non-ASCII text as itself in both parts; `"`, `\`, and a tab escaped only in the JSON text; CR LF and trailing white space normalized |
| [markdown-and-look-alike.md](markdown-and-look-alike.md) | A `comment` value with Markdown and HTML syntax, lines `### Project name` and `### Approver` (labels of other fields), a fenced code block, and a look-alike data block, all written without escaping. The data block read is the last one |

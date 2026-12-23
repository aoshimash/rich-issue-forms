# Reference data format

The structure of reference data files ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions)), how a field in a form definition takes its choices from one, how dependent choices are expressed over it, and how the form site and the issue check obtain the same data. Readers: form authors who edit reference data and form definitions by hand, the skill that writes them, and whoever implements the site generator, the issue check, and the linter. The reasons for this format are in [docs/decisions.md](decisions.md), entry 26.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology). Field types, properties, and expressions are named as in [form-definition.md](form-definition.md), at the form library version pinned there (`survey-core` 3.2.7).

## Visibility

Reference data is served by the form site ([SPEC 8](../SPEC.md#8-trust-and-visibility)). Unless the form site is published privately, every reference data file MUST be treated as public. The page of a form contains every row and every attribute of each reference data file the form refers to, including rows that the requester's values hide: [dependent choices](#dependent-choices) hide rows in the form, they do not withhold them. Reference data MUST NOT hold anything that may not be public.

## Files

Each reference data file is one YAML file in the `data` directory next to the `forms` directory that holds the form definitions. Its name is its *reference data name* followed by `.yaml`.

A reference data name MUST match `^[a-z0-9]+(-[a-z0-9]+)*$`, the pattern of a form ID ([site-definition.md](site-definition.md#identifiers)). Every `.yaml` file in the `data` directory is a reference data file.

### Structure

The root of a reference data file is a mapping with these keys:

| Key | Required | Value |
| --- | --- | --- |
| `defaultLocale` | Yes | The locale code of the `default` text of every `text` in the file. It MUST equal the `defaultLocale` of every form that refers to the file |
| `choices` | Yes | A non-empty sequence of [rows](#row) |

### Row

A row is a mapping. It is a choice in the form library's format, as in a field's `choices` ([form-definition.md](form-definition.md#choices)), with attributes added:

| Key | Required | Value |
| --- | --- | --- |
| `value` | Yes | A string of printable ASCII characters (U+0020 to U+007E), as for a choice ([form-definition.md](form-definition.md#choices)). Unique within the file. It is the choice's value, written into the data block ([SPEC 6.3](../SPEC.md#63-issue-body-format)) |
| `text` | No | [Localizable string](form-definition.md#localizable-strings). The choice's label. If absent, the label is `value` |
| Any other key | No | An *attribute*: a string that [dependent choices](#dependent-choices) can filter on, or the current value of a field ([Record forms](form-definition.md#record-forms)) |

A row MUST NOT have the other choice properties of a form definition (`visibleIf`, `enableIf`, `isExclusive`). Conditions on choices belong to the field ([`choicesVisibleIf`](#dependent-choices)).

**Labels.** The rules for a choice's label in the default locale ([form-definition.md](form-definition.md#choices)) apply to every row of the file, whichever rows a condition leaves visible:

- the `default` text (or the `value`, without `text`) MUST be distinct from that of every other row of the file;
- it MUST NOT contain `, ` (comma, space);
- it MUST NOT be `None`.

**Attributes.**

- An attribute name MUST match `^[a-z][A-Za-z0-9]*$`.
- An attribute name MUST NOT be the name of a property or member that the form library's choice object (`checkboxitem`, the choice class with the most of them) already has. Examples: `id`, `title`, `visible`, `data`, `owner`. The linter checks a name against the form library itself, not against this list.
- Every row of a file MUST have the same attribute names as the first row of the file.
- A `value` and every attribute value MUST be a string. YAML reads an unquoted `1`, `true`, or `null` as another type, so quote such a value.

## A field that takes its choices from reference data

A `dropdown`, a `radiogroup`, a `checkbox`, or a `tagbox` MAY have `referenceData` instead of `choices`:

| Property | Required | Value |
| --- | --- | --- |
| `referenceData` | Exactly one of `choices` and `referenceData` | A reference data name |

The field then has the choices it would have with `choices` set to the file's rows, in the order of the file, with each attribute a property of its choice. Everything [form-definition.md](form-definition.md) states about the field's type and its choices applies to those choices: the kind of value, the human-readable part and the data block, a reference to the field in the [issue title](form-definition.md#issue-title) (the chosen rows' labels in the default locale), the issue check (a value MUST be the `value` of one of the rows, and MUST NOT be a choice hidden under the given values), and the issue template output (every row is an option, in order). In the issue template output, dependent choices and type-ahead filtering are dropped ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

Any number of fields and forms MAY refer to the same reference data file.

## Dependent choices

The choice list of one field is filtered by the value of another with the field's `choicesVisibleIf` ([form-definition.md](form-definition.md#choice-visibleif-and-choicesvisibleif)), comparing the other field's value with an attribute of each row:

```yaml
choicesVisibleIf: "{region} = {$item.region}"
```

`{$item.<attribute>}` is the form library's syntax for a property of the choice being tested ("Element Properties" in its [conditional logic documentation](https://github.com/surveyjs/survey-library/blob/v3.2.7/docs/design-survey-conditional-logic.md#element-properties), tag `v3.2.7`, read 2026-11-22). It reads the attribute of the row being tested, as `{item}` reads its `value`.

- `{$item.<attribute>}` MAY be used only in the `choicesVisibleIf` of a field that has `referenceData`, and only with an attribute of that file.
- `{$item.value}` and `{$item.text}` are not attributes; use `{item}` for the value.
- `{$item.<attribute>}` reads the row being tested, not the row selected in another field. To show an attribute of the selected row in a field, use `currentValue` ([Record forms](form-definition.md#record-forms)).
- The field it compares with MAY itself take its choices from reference data, so dependent choices can form a chain (for example country, region, zone).
- While the other field is empty, the condition is false for every row and the list is empty. A `visibleIf` or `enableIf` on the dependent field, such as `"{region} notempty"`, makes this visible to the requester.
- When a change of the other field hides the selected choice, the form library clears it ([decision 24](decisions.md#24-supported-field-types-and-features)).

## Current values

In a form that changes a record, the record field's `referenceData` names the file of the records, and an attribute can hold the current value of a field ([Record forms](form-definition.md#record-forms)). An attribute that holds one MAY be the empty string, for an empty field. The same file MAY hold attributes for dependent choices.

## Type-ahead filtering

A `dropdown`, for one value, and a `tagbox`, for several, filter their list by the text the requester types, matched against the choices' labels in the display locale. It is on by default ([form-definition.md](form-definition.md#dropdown)), and it filters the choices that `choicesVisibleIf` leaves visible. A `radiogroup` and a `checkbox` have no type-ahead filtering and show every visible row, so a long list SHOULD be a `dropdown` or a `tagbox`.

## Localization

Every `text` is a localizable string, written as in a form definition ([Localizable strings](form-definition.md#localizable-strings)): a plain string in the file's `defaultLocale`, or a mapping with a `default` key in that locale and one key per other locale. The form site shows the translation for the display locale, with the same fallback as for the form's own strings. The issue body writes the `default` text ([SPEC 6.3](../SPEC.md#63-issue-body-format)), so it is the label that the issue check reads. Because a form's `defaultLocale` MUST equal that of each file it refers to, the `default` texts of the form and of its reference data are in the same locale.

## How the form site and the issue check obtain the data

Both read the reference data files from the repository, at the commit they run from, and give a field with `referenceData` its choices by the rule above. The rule is implemented once, in the prebuilt files ([decision 14](decisions.md#14-vendored-files-are-prebuilt-deploying-the-form-site-runs-one-of-them-with-nodejs)).

- **Form site.** The site generator reads the reference data files when the form site is deployed, together with the site definition and the form definitions, and writes the resulting choices into the page of each form that refers to them. The page needs nothing else: the form site makes no request, to an API or for a file, to obtain reference data at input time. A change to reference data reaches requesters when the form site is next deployed.
- **Issue check.** It reads the reference data files from the repository's working tree when it runs, without a browser and without a network request.

The issue check therefore evaluates an issue against the reference data of the commit it runs from, not the one the issue was created with ([SPEC 10](../SPEC.md#10-constraints): reference data is as current as the last commit that changed it). After a row is removed, an issue that chose it fails the check. After a row's `default` text is changed, an issue that chose it shows a disagreement between its two parts ([SPEC 6.4](../SPEC.md#64-issue-check)).

## Consistency checks

The linter MUST report:

- A field with both `choices` and `referenceData`, or a `dropdown`, `radiogroup`, `checkbox`, or `tagbox` with neither.
- `referenceData` on a field type other than `dropdown`, `radiogroup`, `checkbox`, or `tagbox`.
- A `referenceData` that names no file in the `data` directory.
- A form whose `defaultLocale` differs from that of a reference data file it refers to.
- A `{$item.<attribute>}` anywhere other than the `choicesVisibleIf` of a field with `referenceData`, or with an attribute that the file does not have.
- A reference data name that does not match the pattern.
- A file whose root is not a mapping, a missing or unknown root key, or `choices` that is not a non-empty sequence.
- A row that is not a mapping, has no `value`, or has `visibleIf`, `enableIf`, or `isExclusive`.
- A `value` or attribute value that is not a string, and two rows with the same `value`.
- Two rows with the same label in the default locale, and a label in the default locale that contains `, ` or is `None`.
- A `text` written as a mapping without the `default` key.
- An attribute name that does not match the pattern or is a property or member of the form library's choice object, reported once per attribute name and file, and a row whose attribute names differ from those of the first row of the same file that is a mapping.

For a file that holds current values, the linter MUST also report an attribute that `currentValue` names and the file does not have, and a value that the field cannot hold ([Record forms](form-definition.md#record-forms)).

The linter SHOULD report a reference data file that no form refers to.

## Size

The data size for which dependent choices and type-ahead filtering are verified, and what is unverified, are recorded in [decision 26](decisions.md#26-reference-data-is-the-form-librarys-own-choice-format-in-yaml-files-resolved-at-deploy-time). For records with current values, every value of every record is in the page of the form; see [decision 46](decisions.md#46-a-form-that-changes-a-record-starts-at-its-current-values-and-writes-only-the-changes).

## Example

Two reference data files and the fields of a form that refer to them, in English (default) and Japanese. `region` is a choice list with type-ahead filtering; `zone` lists only the zones of the selected region.

`data/regions.yaml`:

```yaml
defaultLocale: en
choices:
  - value: north
    text:
      default: North
      ja: 北
  - value: south
    text:
      default: South
      ja: 南
```

`data/zones.yaml`. Each row has the attribute `region`, the `value` of a row of `regions`:

```yaml
defaultLocale: en
choices:
  - value: north-1
    text:
      default: North 1
      ja: 北 1
    region: north
  - value: north-2
    text:
      default: North 2
      ja: 北 2
    region: north
  - value: south-1
    text:
      default: South 1
      ja: 南 1
    region: south
```

The fields in a form definition whose `defaultLocale` is `en`:

```yaml
- type: dropdown
  name: region
  title:
    default: Region
    ja: リージョン
  isRequired: true
  referenceData: regions

- type: dropdown
  name: zone
  title:
    default: Zone
    ja: ゾーン
  isRequired: true
  visibleIf: "{region} notempty"
  referenceData: zones
  choicesVisibleIf: "{region} = {$item.region}"
```

A requester whose display locale is Japanese sees `北` and `南` under `リージョン`. After choosing `北`, `ゾーン` appears with `北 1` and `北 2`; typing `2` leaves `北 2`. After choosing `北 2`, switching the region to `南` clears the zone and leaves `南 1`.

With `north` and `north-2` chosen, the issue body has these sections in its human-readable part, in the default locale:

```markdown
### Region

North

### Zone

North 2
```

and these members in the `fields` object of its data block: `"region":"north","zone":"north-2"`. The issue check rejects `"region":"north","zone":"south-1"`, because `south-1` is hidden while the region is `north`.

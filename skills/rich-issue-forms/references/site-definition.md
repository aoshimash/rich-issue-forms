# Site definition format

The structure of the site definition ([SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions)) and the rule that derives the form site's URLs from it. Readers: form authors who edit the file by hand, the skill that edits it, and whoever implements the form site and the linter. The reasons for this format are in [docs/decisions.md](decisions.md), entry 13; for the breadcrumb trail, entry 47; for descriptions, entry 48.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology).

## Structure

The site definition is one YAML file. Its root is a mapping with these keys:

| Key | Required | Value |
| --- | --- | --- |
| `defaultLocale` | Yes | The locale code of the text under the `default` key of every localizable string in the file (see [Translations](#translations)). When the display locale is this locale, the form site shows the `default` text; the locale switcher names the `default` text with it. It is the default locale ([SPEC section 4](../SPEC.md#4-terminology)) of the navigation pages; each form declares its own |
| `top` | Yes | The top page, a [navigation page](#navigation-page) without `id` |

### Navigation page

| Key | Required | Value |
| --- | --- | --- |
| `id` | Yes, except on the top page, where it MUST NOT appear | The page's [identifier](#identifiers). It is the page's segment in its URL path |
| `title` | Yes | Localizable string |
| `description` | Yes | Localizable string, with headings, paragraphs, and lists if needed ([Descriptions](#descriptions)) |
| `choices` | Yes | A non-empty sequence of [choices](#choice). The form site shows them in this order |

### Choice

| Key | Required | Value |
| --- | --- | --- |
| `label` | Yes | Localizable string |
| `description` | No | Localizable string, shown as plain text: a line break is shown as a space ([Descriptions](#descriptions)) |
| `page` | Exactly one of `page` and `form` | A navigation page, written inline. It is a child of the page that holds this choice |
| `form` | Exactly one of `page` and `form` | A form ID. The form is declared by its own form definition |

A navigation page is written inside the choice that leads to it, so the nesting of the file is the navigation tree: every navigation page other than the top page has exactly one parent, and no navigation page can be reached in two ways. A form is referred to by form ID, so any number of choices MAY target the same form.

A choice carries nothing but its text and its target. What the requester chooses on a navigation page is not written into the issue and is not passed to the form ([SPEC 6.1](../SPEC.md#61-form-site)).

### Identifiers

A navigation page identifier MUST be a string that matches `^[a-z0-9]+(-[a-z0-9]+)*$`: lowercase ASCII letters and digits, in groups joined by single hyphens.

- The identifiers of the pages that are targets of the same page's choices MUST be distinct.
- The identifier of a child of the top page MUST NOT be `forms`, which is the first segment of every form URL.

A form ID MUST also match this pattern, because it is a segment of the form's URL path. Form IDs are declared in form definitions; they are unique within the repository ([SPEC section 4](../SPEC.md#4-terminology)).

A YAML parser may read some unquoted values that match the pattern as booleans or numbers: `no` and `off` under YAML 1.1, `2024` under any version. Quote such an identifier (`id: "no"`). The same applies to locale codes used as keys, such as `no` (Norwegian).

### Translations

Every `title`, `description`, and `label` is a localizable string, written the way the form library writes one:

- **A plain string.** The text in the `defaultLocale` locale, with no translations.
- **A mapping from locale code to text.** The key `default` holds the text in the `defaultLocale` locale and MUST be present. Every other key is a locale code, and its value is the translation for that locale. A translation MAY be omitted for any string.

A locale code, as a key here and as the value of `defaultLocale`, MUST be a well-formed BCP 47 language tag: one that ECMAScript's `Intl.getCanonicalLocales` accepts, such as `en`, `ja`, or `pt-BR`. `en_US` is not one.

When a string has no translation for the display locale, the form site shows the text for the locale's base language if one is present (`pt` for `pt-BR`), and otherwise the `default` text.

This mirrors the form library's own localizable strings: a plain string or an object keyed by locale code, with the `default` key as the fallback, and the same fallback from a regional locale to its base language. Checked against the library's [localization documentation](https://github.com/surveyjs/survey-library/blob/12123f42f38d113258d785cb42c7da49f0ee8abe/docs/survey-localization.md) and the `pureText` getter in its [`localizablestring.ts`](https://github.com/surveyjs/survey-library/blob/12123f42f38d113258d785cb42c7da49f0ee8abe/packages/survey-core/src/localizablestring.ts) (commit `12123f4`, read 2026-11-22). A form library definition has no property that names the locale of the `default` text; the library's fallback locale is a global setting in code (`surveyLocalization.defaultLocale`, documented in the same file). The site definition names it in the file, with `defaultLocale`.

### Descriptions

The description of a navigation page, and of a form ([form-definition.md](form-definition.md#form)), can be structured with a subset of Markdown:

| Written | Shown as |
| --- | --- |
| Lines of text | A paragraph. A line break inside it is shown as a space |
| An empty line | The end of the paragraph |
| A line that starts with `# ` or `## ` | A heading |
| A line that starts with `### ` | A smaller heading |
| Lines that start with `- ` or `* ` | A bulleted list, one item per line. A line of text right after an item continues it. Lists cannot be nested |

- Both `# ` and `## ` give a heading directly below the page's title, which is the top heading of the page.
- White space at the start and end of a line has no meaning.
- Anything else is shown as typed: HTML, links, emphasis, code, and numbered lists have no syntax.
- To start a line of text with one of these characters followed by a space, write a backslash before it: `\- `, `\* `, `\# `.
- Each translation has its own structure.

Write a description of several lines as a YAML literal block (`|`), which keeps the line breaks. A folded block (`>`) turns them into spaces.

```yaml
description:
  default: |
    Environments for the services of one team.

    ## Before you start

    - Agree on the name with your team.
    - Look for an environment that you can share.
```

The descriptions of a choice and of a field are plain text without this syntax. A choice's description shows a line break as a space; a field's shows it as a line break ([form-definition.md](form-definition.md#title-and-description-help-text)).

## URLs

Every URL below is relative to the form site's base URL, written `<base>/`: the root of the Pages site, or the sub-path the form site is served under ([SPEC 6.1](../SPEC.md#61-form-site)).

| Page | URL path |
| --- | --- |
| Top page | `<base>/` |
| Navigation page | `<base>/<id-1>/<id-2>/…/<id-n>/`, where `<id-1>` is the identifier of the child of the top page that is the page itself or its ancestor, and `<id-n>` is the page's own identifier |
| Form | `<base>/forms/<form-id>/` |

- A navigation page's URL path is the sequence of identifiers from the top page down to that page. It does not depend on labels, choice order, or the display locale.
- A form's URL path depends only on its form ID. It does not depend on which choices target the form, or on where they are in the tree.
- Every URL path ends with `/`. Whether a static host redirects the same path without the trailing `/` is not specified here (**Unverified** for GitHub Pages).
- These paths cannot collide: a form path starts with `forms/`, which no child of the top page may use, and two navigation pages have the same path only if they have the same parent and the same identifier, which is not allowed. No URL path segment produced by this rule starts with `_` or contains `.`, so the form site MAY use such names for its own files.

Changing an identifier or moving a navigation page to another parent changes its URL and breaks every link to it. Changing labels, descriptions, translations, or choice order does not.

## Breadcrumb trail

Above its title, a page shows the pages that lead to it, each as a link, and then its own title. The form site derives the trail from the nesting of the file; no key sets it.

| Page | Shown before the page's own title |
| --- | --- |
| Top page | No trail |
| Navigation page | Every page it is nested in, from the top page down |
| Form that one choice targets | The page that holds the choice and every page that page is nested in, from the top page down |
| Form that several choices target | The top page only |
| Form that no choice targets | No trail |

The texts are the pages' `title`s. A form shows them in its display locale, with the fallback described under [Translations](#translations).

## Consistency checks

A linter can check the following from the site definition and the set of form IDs declared in the repository's form definitions. [SPEC 6.2](../SPEC.md#62-site-definition-and-form-definitions) requires the first and recommends the second; the rest follow from the rules above.

- A choice whose `form` is not the form ID of any form definition (a choice whose target does not exist).
- A form ID that no choice targets.
- A choice with both or neither of `page` and `form`.
- A navigation page without `id`, or a top page with one.
- An identifier or form ID that does not match the pattern, or is not a string.
- Two children of the same page with the same identifier, or a child of the top page with the identifier `forms`.
- A localizable string written as a mapping without the `default` key.
- A `defaultLocale`, or a key of a localizable-string mapping other than `default`, that is not a well-formed locale code.
- A missing required key, or a key not listed in this document. Keys of a localizable-string mapping other than `default` are locale codes and are checked as such instead.

A target that is a navigation page always exists, because it is written inline.

## Example

A site with two locales, English (default) and Japanese. The top page leads to a form and to a navigation page, which leads to a nested navigation page. The form `access-request` is the target of two choices.

```yaml
defaultLocale: en

top:
  title:
    default: Requests
    ja: 依頼
  description:
    default: Choose what you need. Each choice leads to the right form.
    ja: 必要なものを選んでください。選択に応じて適切なフォームに進みます。
  choices:
    - label:
        default: I need access to an existing system
        ja: 既存のシステムへのアクセスが必要
      form: access-request
    - label:
        default: Infrastructure
        ja: インフラ
      description:
        default: Repositories, environments, and access to them
        ja: リポジトリ、環境、およびそれらへのアクセス
      page:
        id: infrastructure
        title:
          default: Infrastructure requests
          ja: インフラの依頼
        description:
          default: Create something new or get access to something that exists.
          ja: 新しく作成するか、既存のものへのアクセスを依頼します。
        choices:
          - label:
              default: A new repository
              ja: 新しいリポジトリ
            form: new-repository
          - label:
              default: An environment
              ja: 環境
            page:
              id: environments
              title:
                default: Environment requests
                ja: 環境の依頼
              description:
                default: Choose what to do with an environment.
                ja: 環境に対して行うことを選んでください。
              choices:
                - label:
                    default: Create a new environment
                    ja: 新しい環境を作成
                  form: new-environment
                - label:
                    default: Access to an existing environment
                    ja: 既存の環境へのアクセス
                  description:
                    default: Uses the same form as other access requests.
                    ja: 他のアクセス依頼と同じフォームを使います。
                  form: access-request
```

The form IDs `access-request`, `new-repository`, and `new-environment` are declared in three form definitions, not shown.

URLs, with the form site served at `https://OWNER.github.io/REPO/`:

| Page | URL |
| --- | --- |
| Top page | `https://OWNER.github.io/REPO/` |
| Navigation page `infrastructure` | `https://OWNER.github.io/REPO/infrastructure/` |
| Navigation page `environments` | `https://OWNER.github.io/REPO/infrastructure/environments/` |
| Form `access-request` | `https://OWNER.github.io/REPO/forms/access-request/` |
| Form `new-repository` | `https://OWNER.github.io/REPO/forms/new-repository/` |
| Form `new-environment` | `https://OWNER.github.io/REPO/forms/new-environment/` |

The form `access-request` has one URL, although it is reached from the top page and from `infrastructure/environments/`. Served at the root of a Pages site instead, the same paths follow the host directly, for example `https://OWNER.github.io/infrastructure/environments/`.

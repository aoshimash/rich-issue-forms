# Custom check format

What a custom check ([SPEC section 4](../SPEC.md#4-terminology)) is, where its file goes, how a form definition refers to one, what it receives and returns, how its violations are reported, and how the form site and the issue check load and run the same file. Readers: form authors who write custom checks and the form definitions that use them, the skill that writes them, and whoever implements the site generator, the form site, the issue check, and the linter. The reasons for this format are in [docs/decisions.md](decisions.md), entry 30.

The key words MUST, MUST NOT, SHOULD, and MAY are to be interpreted as described in RFC 2119. Terms are used as defined in [SPEC section 4](../SPEC.md#4-terminology). Field types, properties, and validators are named as in [form-definition.md](form-definition.md), at the form library version pinned there (`survey-core` 3.2.7).

The linter's identifiers for the findings below are in [lint-rules.md](lint-rules.md#custom-check-files). A case file of the fixture tests expects a `check` violation with its check name ([fixture-tests.md](fixture-tests.md#expected-violation)).

## What it is

A custom check is one rule of one field that the [expressions](form-definition.md#expressions) of a form definition cannot express, written as a JavaScript function. A form definition applies it to a field with a [`check` validator](#the-check-validator). It is the form library's validator mechanism with the rule written in code: it runs where and when the field's `regex` and `expression` validators run, and its failure is shown and blocks completion as theirs does. Unlike them, it is given normalized values while the requester types too ([What it receives and returns](#what-it-receives-and-returns)).

A custom check decides one thing: whether the values it is given satisfy its rule. It cannot change a value, show or hide anything, or change what the issue body contains.

## Files

Each custom check is one file in the `checks` directory of the repository's definitions directory, `rich-issue-forms/` at the root of the repository ([decision 31](decisions.md#31-layout-of-a-repository-and-how-the-vendored-files-are-packaged-and-released)): `rich-issue-forms/checks/`, next to `forms/` and `data/` ([reference-data.md](reference-data.md#files)). Its name is its *check name* followed by `.mjs`.

A check name MUST match `^[a-z0-9]+(-[a-z0-9]+)*$`, the pattern of a form ID ([site-definition.md](site-definition.md#identifiers)). Every regular file in the `checks` directory whose name ends with `.mjs` is a custom check; a directory in it is not read.

Custom checks are the repository's own files, like the form definitions: updating rich-issue-forms does not modify them ([SPEC 6.6](../SPEC.md#66-agent-skill)).

### The module

A custom check file is an ECMAScript module whose default export is a function:

```js
export default function (value, values) {
  // …
  return true;
}
```

- The default export MUST be a function, and the function MUST be synchronous: it returns its result, not a promise.
- The module MUST NOT import anything: no `import` declaration and no `import()` expression, of a relative path, a package, a built-in module, or a URL. Everything the check needs is in the file. In Node.js every import from a check is refused; an `import` declaration, or an `import()` whose failure makes loading fail, then makes the check a load failure ([What the linter reports](#what-the-linter-reports)). Any other `import()`, at the top level with its failure handled or in the function, is refused in Node.js but does not make loading fail, and a browser does not refuse it, like any other request the module could make ([What the format does not guarantee](#what-the-format-does-not-guarantee)).
- The module's top-level code MUST only define the check: it MUST NOT read or change anything outside the module, and the function MUST NOT keep state between calls.
- The function MUST NOT throw for any argument of the types below. In the issue check the arguments come from an issue that anyone may write, so a check that throws for some value lets any author of such an issue make the result `could-not-run`.
- The file MUST be plain JavaScript that both a browser and Node.js run as it is: no TypeScript, no JSX, no syntax that needs a build step.

`.mjs` makes Node.js read the file as a module whatever the nearest `package.json` says; a `.js` file is read as CommonJS under `"type": "commonjs"`, and its `export` is a syntax error (decision 30).

## The `check` validator

A form definition applies a custom check to a field with a validator of type `check` in the field's `validators` ([form-definition.md](form-definition.md#validators-regex-and-expression)):

| Property | Required | Value |
| --- | --- | --- |
| `type` | Yes | `check` |
| `check` | Yes | A check name: the file `rich-issue-forms/checks/<check>.mjs` |
| `fields` | No | A sequence of the `name`s of the other fields whose values the check reads. Each MUST be the `name` of a field of the form, other than the field the validator is on, at most once |
| `text` | Yes | [Localizable string](form-definition.md#localizable-strings). The error message shown when the check fails |

A field MAY have more than one `check` validator, and they MAY name the same check with different `fields` or `text`. One check MAY be used by several fields and several forms.

`text` is required because the form library has no message of its own for a rule it does not know.

- **SPEC 6.1:** client-side validation, including cross-field validation (`fields`).
- **Issue body:** nothing of its own.
- **Issue check:** evaluated on the given values, as the `regex` and `expression` validators are ([Running in the issue check](#running-in-the-issue-check)).
- **Issue template output:** dropped, as every validator other than `isRequired` is ([SPEC 6.5](../SPEC.md#65-issue-template-output)).

## What it receives and returns

The function is called with two arguments:

- `value`: the value of the field the validator is on.
- `values`: an object without a prototype (as `Object.create(null)` makes), with one member for the field the validator is on and one for each name in `fields`, and no other member. Every one of these members is present. Methods such as `values.hasOwnProperty` do not exist on it; `Object.hasOwn(values, name)` works.

Each value is the one the data block's `fields` member would hold for it ([SPEC 6.3](../SPEC.md#63-issue-body-format)):

| Field type | Value |
| --- | --- |
| `text`, `comment` | The normalized text (line breaks as LF, white space at either end removed, and, in a [code](form-definition.md#code) field, every ` ``` ` removed), a string |
| `text` with `inputType` | `date`: a string such as `"2026-12-24"`. `datetime-local`: a string such as `"2026-12-24T14:30"`, without the UTC offset that the data block has. `number`: a number |
| `dropdown`, `radiogroup` | The chosen choice's `value`, a string |
| `checkbox`, `tagbox` | The chosen choices' `value`s, an array of strings in the order of the field's choice list |
| Any, when the value is empty | `null` |
| Any, when the field is not an included field at that moment: hidden, or on a hidden page | `null` |

So a check sees normalized values in the form site too, while the requester types: its result for the same values is the same while typing, on completion, and in the issue check. This differs from the field's `regex` and `expression` validators, which see the value as typed until completion ([decision 27](decisions.md#27-on-completion-the-form-site-evaluates-rules-on-the-normalized-text-values)); while the requester types white space at either end, a `regex` validator and a `check` validator on the same field can disagree, and on completion they agree. A check cannot tell an empty value from a field that is not included.

In the issue check, the values come from the issue, so they can be what the form site never produces. Each is converted from the value the form library holds for the field after the given values are assigned (as for the field's other rules, [issue-check-rules.md](issue-check-rules.md)):

- In a [record form](form-definition.md#record-forms), a field that the issue leaves out is given with its current value, as in the form site.
- A value that breaks `value-type` is not given to the library. The field's own `check` validators are not evaluated, as its `required`, `regex`, and `expression` rules are not; a check on another field that lists it in `fields` receives `null` for it.
- A `text` or `comment` value that breaks `not-normalized` is received normalized.
- A `checkbox` or `tagbox` array is received with the elements that are choices of the field (its declared choices, or the rows of its reference data, hidden and disabled ones included), in the order of the choice list, each once. An element that is not a choice (`not-a-choice`) is left out, and a repeated one (`repeated-choice`) appears once; those rules report them.

`values` and every array in it are frozen; the check MUST NOT try to change them.

The function MUST return `true` when the values satisfy its rule and `false` when they do not. It is called for an empty value too, like an `expression` validator, so a rule that should leave an empty value to `isRequired` returns `true` for `null`.

## Violations and messages

When the function returns `false`, the field has a violation of the rule `check`, and the form site shows the validator's `text` on the field in the display locale, as for any other validator ([Localizable strings](form-definition.md#localizable-strings)).

The issue check reports it as a violation with the field's name, the rule `check`, and the check name in a `check` member:

```json
{"type":"violation","field":"networkRange","rule":"check","check":"network-range"}
```

- A field and a check name are reported at most once, however many of the field's validators name that check and fail. This is an exception to "a field and a rule are reported at most once" ([issue-check-rules.md](issue-check-rules.md#violations)): a field with two different failing checks has two `check` violations.
- In the order of rules of [issue-check-rules.md](issue-check-rules.md), `check` comes after `expression`; two `check` violations of one field come in the order of the first validator that names each check.
- The issue check does not print `text`. A reader that needs the message reads it from the form definition.

## Loading and running

The same file runs in both places. Neither place changes it or wraps it.

### In the form site

- **Deploying.** The site generator copies each custom check that a form uses, byte for byte, to `_assets/checks/<check>.js` in the form site, and writes into that form's page the URL of each one, relative to the page. A check no form uses is not published. The published name ends with `.js`, the extension whose serving by GitHub Pages decision 14 verified.
- **Opening a form.** The form site runtime imports every custom check the form uses, with `import()` of the URL resolved against the page's URL, before it builds the form. A relative specifier given to `import()` resolves against the importing module (the runtime under `_assets/`), not the page, so the URL is resolved first. This works at the root of a Pages site and under any sub-path ([decision 19](decisions.md#19-every-navigation-page-and-form-is-a-generated-file-at-its-own-path)).
- **Load failure.** If any check cannot be imported (the file is missing, has a syntax error, imports something it cannot resolve, or throws at its top level) or its default export is not a function, the form site does not show the form. It shows that the form could not be loaded, with the error, and logs the error. A form is never shown without one of its rules.

### When it runs in the form site

A `check` validator is one of the field's validators, so the form library runs it with the others, with the settings the form site fixes ([decision 21](decisions.md#21-the-form-site-not-the-definition-sets-when-rules-are-evaluated)):

- when the field's value changes;
- when the value of a field in `fields` changes, or that field becomes included or not included (by its own or its page's visibility, which changes its value to `null`), if the field the validator is on has a value or shows an error. The form library does this itself for an `expression` validator that refers to another field; for a `check` validator, whose dependencies the library cannot see, the form site does it;
- on completion, on every visible page, after the text values are normalized ([decision 27](decisions.md#27-on-completion-the-form-site-evaluates-rules-on-the-normalized-text-values)); completion is blocked while it fails.

Like the field's other validators, it does not run while the field is hidden or read-only, nor when the field fails `isRequired` or `requiredIf`. The field's validators run in the order of `validators`.

### Running in the issue check

- **Loading.** The issue check imports every custom check from the `checks` directory of the working tree, by its file URL, before it evaluates anything. It refuses every import from a custom check module. An `import` declaration then makes loading fail, and such a check is a load failure; an `import()` whose failure the module handles does not. It needs no network access and no browser.
- **Running.** It evaluates the given values with the form library, as for every other rule ([form-definition.md](form-definition.md#validators-regex-and-expression)); a `check` validator runs in the same evaluation, with the values defined above. The issue check's draft mode and its check of an issue body run checks alike. What a check writes with `console` goes to standard error, so that standard output holds only the result.
- **Load failure.** A check that cannot be loaded, or whose default export is not a function, makes the result `could-not-run` ([issue-check.md](issue-check.md)). The linter reports it first, so the issue check, which refuses definitions with a lint error, does not reach it.
- **Work left behind.** A check can start work that ends after it returns: a promise, such as an `import()` in the function, that is rejected later, or a timer that throws. The issue check MUST print its result exactly once, when Node.js has nothing left to run (its `beforeExit` event), and MUST make the result `could-not-run` if a rejection was left unhandled or an exception was thrown outside a call to a check, so that the printed result and the exit status always agree. Without this, Node.js ends the process with exit status 1 after the result is printed (observed with the prototype for an unhandled rejection: `pass` printed, exit status 1; not tried for a timer). A timer that keeps being renewed keeps the command from ending, as a check that never returns does.

### When a check does not return a boolean

| What the check does | Form site | Issue check |
| --- | --- | --- |
| Throws | The field shows the form site's own message that it could not be checked, in English or Japanese ([decision 29](decisions.md#29-the-site-generator-receives-the-repository-the-form-opens-the-new-issue-page-in-a-new-tab)); completion is blocked while it shows; the error is logged | `could-not-run`, exit status 2; the message names the check and the field |
| Returns anything other than `true` or `false`, including a promise and `undefined` | As for a throw | As for a throw |
| Never returns | Nothing in the form site stops it; the page stops responding | Nothing in the command stops it, and the command does not end. Whatever runs the command, such as a workflow job with a time limit, has to stop it; it then gives no result |
| Ends the process with `process.exit`, when loaded or called | Not applicable | `could-not-run`, exit status 2, printed as the process ends; the linter ends with exit status 2 and the site generator with 1, whatever status the check passed |

Neither case is a pass. A check that throws for some input is a defect of the check, so the issue check reports that it could not decide rather than a violation.

## What the linter reports

The linter loads every custom check, in Node.js, the way the issue check does; loading runs the module's top-level code. It MUST report:

- A `check` validator without `check` or `text`, a `check` that is not a check name, and a `check` that names no file in the `checks` directory.
- A `fields` that is not a sequence of strings, names a name that is not a field of the form, names the field the validator is on, or names a field twice.
- A file in the `checks` directory whose name is not a check name followed by `.mjs`.
- A custom check that cannot be loaded: a syntax error, an error thrown by its top-level code, a top-level `await` that never settles, or an import that makes loading fail, which includes every `import` declaration, also of a URL, which a browser would load.
- A custom check whose top-level code leaves a rejection unhandled or throws later (for example an `import()` that is neither awaited nor handled), observed once nothing is left to run. It is a load failure, as above, not a crash of the linter; it is reported in the file it came from, or in the `checks` directory when that cannot be named.
- A custom check whose default export is not a function.

The linter SHOULD report a custom check that no form uses.

The linter does not call the function, so it reports nothing about what the function returns, whether it is deterministic, or whether it uses `import()` when called.

## What the format does not guarantee

- **A custom check is repository code that runs with the requester's page.** In the form site it runs in the requester's browser, in the page of the form, with the same access as the form site's own code: it can read and change the page and send requests. The format does not isolate it. Reviewing a change to a custom check is the repository's responsibility, as for any code it publishes.
- **It also runs in Node.js wherever definitions are linted**: in the issue check's process, in the linter, and in the site generator, which lints the definitions it reads. Loading runs the module's top-level code there, and the issue check also calls the function. It runs with whatever that process can reach: the working tree, the environment, and the network if the machine has it. In a workflow it runs with that job's permissions, including the job that runs the site generator for a deploy. Linting definitions from an untrusted source, such as a pull request from a fork, runs that source's code. Such code can also end or deceive the command that runs it: the guards above (a result printed once, `process.exit` ending as `could-not-run`, the issue check workflow refusing an exit status 0 or 3 without the matching result as the last line of standard output) stop a defect from reading as a pass, but code that ends the process without its exit handlers (`process.reallyExit`, a signal), replaces `process.stdout.write` or `process.exitCode`, or prints a forged result line before ending can still make the command, or a workflow that reads it, report what that code chooses. An issue author cannot do this; only the code in the repository can.
- **It is public.** It is served by the form site; unless the form site is published privately, every custom check that a form uses MUST be treated as public ([SPEC 8](../SPEC.md#8-trust-and-visibility)).
- **Determinism is a rule for authors.** The function MUST return the same result for the same arguments, in every browser and in Node.js: it MUST NOT read the clock (`Date`), random numbers (`Math.random`, `crypto`), the network, storage, the page, or anything else outside its arguments, and MUST NOT depend on the time zone or the default locale (`toLocaleString`, `Intl` without an explicit locale, `localeCompare` without one). The only part of this that anything enforces is the absence of `import` declarations, and of an `import()` whose failure makes loading fail: the issue check and the linter refuse such a check. A check that reads the clock or a global, calls `fetch`, or uses an `import()` whose failure it handles, or one in the function, loads and runs, and can give the form site and the issue check different results; in the form site, such an `import()` or `fetch` can request any URL.
- **The values in the issue check are untrusted.** In the issue check, `value` and `values` come from an issue that anyone may have written ([SPEC 8](../SPEC.md#8-trust-and-visibility)). They are strings, arrays of strings, and `null`, and nothing else. A check MUST treat them as data: it MUST NOT evaluate them (`eval`, `Function`, a regular expression built from a value). A regular expression whose matching time grows steeply with the input lets an issue body hold the issue check until whatever runs it stops it; a `regex` validator of a form definition has the same exposure.
- **`fields` limits the arguments, not the code.** `values` holds only the field the validator is on and the fields in `fields`; a member of `values` that `fields` does not name reads `undefined`. The linter checks that `fields` names fields of the form; it cannot see which names the function reads, and in the form site the function can still read the page.

## Example

A rule that the supported expressions cannot express: a network range is a private IPv4 CIDR block (in `10.0.0.0/8`, `172.16.0.0/12`, or `192.168.0.0/16`) with no bit set after the prefix, the prefix is from `/16` to `/28`, and a production environment needs `/22` or larger. The expression language has comparison, logical, arithmetic, and string operators and `iif` (form-definition.md, Expressions); none of them splits a string into numbers, so the address bits cannot be computed. A `regex` validator can check the shape of `10.20.0.0/22` but not that the bits after the prefix are zero.

`rich-issue-forms/checks/network-range.mjs`:

```js
// The network range is a private IPv4 CIDR block (10.0.0.0/8, 172.16.0.0/12,
// 192.168.0.0/16) with no bit set after the prefix, and a prefix from /16 to
// /28; production needs /22 or larger. Each octet is read as a decimal number,
// leading zeros included (010 is 10). An empty value passes: whether one is
// needed is the field's isRequired.
export default function networkRange(value, values) {
  if (value === null) return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(
    value,
  );
  if (match === null) return false;
  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((octet) => octet > 255)) return false;
  if (prefix < 16 || prefix > 28) return false;
  if (values.stage === "production" && prefix > 22) return false;
  const address = octets.reduce((sum, octet) => sum * 256 + octet, 0);
  const size = 2 ** (32 - prefix);
  if (address % size !== 0) return false;
  const within = (base, bits) =>
    Math.floor(address / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits));
  return (
    within(0x0a000000, 8) || within(0xac100000, 12) || within(0xc0a80000, 16)
  );
}
```

The fields in a form definition whose `defaultLocale` is `en`:

```yaml
- type: dropdown
  name: stage
  title:
    default: Stage
    ja: ステージ
  isRequired: true
  choices:
    - value: staging
      text:
        default: Staging
        ja: ステージング
    - value: production
      text:
        default: Production
        ja: 本番

- type: text
  name: networkRange
  title:
    default: Network range
    ja: ネットワーク範囲
  description:
    default: A private IPv4 CIDR block, such as 10.20.0.0/22.
    ja: "プライベート IPv4 の CIDR ブロック（例: 10.20.0.0/22）。"
  isRequired: true
  validators:
    - type: check
      check: network-range
      fields: [stage]
      text:
        default: Enter a private IPv4 CIDR block from /16 to /28 with no bits after the prefix; production needs /22 or larger.
        ja: プレフィックス以降のビットが 0 の、/16〜/28 のプライベート IPv4 CIDR ブロックを入力してください。本番は /22 以上が必要です。
```

The check is called with `value` the network range and `values` such as `{"networkRange":"10.20.0.0/24","stage":"production"}`:

| `stage` | Network range | Result |
| --- | --- | --- |
| `production` | `10.20.0.0/22` | Passes |
| `production` | `10.20.0.1/22` | Fails: a bit after the prefix is set |
| `production` | `10.20.0.0/24` | Fails: production needs `/22` or larger |
| `staging` | `10.20.0.0/24` | Passes |
| `staging` | `8.8.8.0/24` | Fails: not a private range |
| `staging` | `172.32.0.0/16` | Fails: outside `172.16.0.0/12` |
| `production` | `  10.20.0.0/22  ` typed | Passes: the check is given `10.20.0.0/22` |

A requester whose display locale is Japanese who enters `10.20.0.0/24` with the stage `本番` sees the Japanese `text` under `ネットワーク範囲`; switching the stage to `ステージング` removes it. The issue check, given a body whose data block has `"stage":"production","networkRange":"10.20.0.0/24"`, reports `{"type":"violation","field":"networkRange","rule":"check","check":"network-range"}`.

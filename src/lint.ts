// The linter: reads the site definition and the form definitions from an
// input directory and reports every finding, with its file and location
// (SPEC 6.2, 6.6). docs/lint-rules.md lists the findings.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { isMap, isScalar, isSeq, LineCounter, type Node } from "yaml";
import { type CheckFunction, checksOf } from "./custom-check";
import type { FormDefinition } from "./form";
import {
  compareIssueForms,
  EMIT_COMMAND,
  emittedIssueForms,
  type IssueFormDifference,
} from "./issue-form";
import {
  checkFormAgainstSchema,
  checkSchema,
  mergeSchema,
  SCHEMAS_DIR,
  type SchemaInfo,
} from "./json-schema";
import { checkFormDefinition } from "./lint-form";
import {
  checkReferenceDataFile,
  type ReferenceDataInfo,
} from "./lint-reference-data";
import {
  formatPath,
  type Issue,
  type Path,
  type RuleId,
  rules,
  type Severity,
} from "./lint-rules";
import { checkSiteDefinition } from "./lint-site";
import { defaultText, isRecord } from "./lint-values";
import { isUsable, type LoadedChecks, loadChecks, ticks } from "./load-checks";
import {
  DATA_DIR,
  type ReferenceData,
  resolveReferenceData,
} from "./reference-data";
import { IDENTIFIER, type SiteDefinition } from "./site-definition";
import { parseStrictJson } from "./strict-json";
import { parseYamlDocument } from "./yaml";

export const SITE_FILE = "site.yaml";
export const FORMS_DIR = "forms";

export interface Finding {
  // The file's path: the input directory joined with the file's name.
  file: string;
  // 1-based, where the YAML source has the value; absent otherwise.
  line?: number;
  column?: number;
  // Where the value is within the document, as `pages[0].elements[1].type`.
  path: string;
  rule: RuleId;
  severity: Severity;
  message: string;
}

export interface LintResult {
  findings: Finding[];
  // Set when the site definition has no error.
  site?: SiteDefinition;
  // Every form definition without an error, by form ID, in file name order,
  // with its reference data resolved into choices (src/reference-data.ts).
  // A form that refers to a reference data file with an error, or names a
  // custom check that cannot be used, is left out.
  forms: Map<string, FormDefinition>;
  // Every custom check that loaded without an error and whose default export
  // is a function, by check name, with its file.
  checks: Map<string, { file: string; run: CheckFunction }>;
}

export interface LintOptions {
  // Awaited after the custom checks are loaded and before anything is
  // reported, so that errors their top-level code leaves behind are seen.
  // A command that runs to its end waits until Node.js has nothing left to
  // run (untilIdle in src/load-checks.ts); the default lets the current turn
  // finish.
  settle?: () => Promise<void>;
  // Also compare the emitted issue forms in the repository's
  // `.github/ISSUE_TEMPLATE/` with the forms that opt in (decision 35). The
  // linter's command does; the site generator does not, so that an outdated
  // issue form does not hold back the form site.
  issueForms?: boolean;
}

// A parsed YAML file that places issues at their source positions.
class SourceFile {
  readonly findings: Finding[] = [];
  readonly value: unknown;
  readonly parsed: boolean;
  private readonly lineCounter = new LineCounter();
  private readonly contents: Node | null;

  constructor(readonly file: string) {
    const document = parseYamlDocument(
      readFileSync(file, "utf8"),
      this.lineCounter,
    );
    this.contents = document.contents;
    for (const error of document.errors) {
      const position = error.linePos?.[0];
      this.findings.push({
        file,
        ...(position && { line: position.line, column: position.col }),
        path: formatPath([]),
        rule: "yaml-syntax",
        severity: rules["yaml-syntax"],
        // The first line, without the position it already carries.
        message: (error.message.split("\n")[0] ?? error.message).replace(
          / at line \d+, column \d+:?$/,
          "",
        ),
      });
    }
    let value: unknown;
    let parsed = document.errors.length === 0;
    if (parsed) {
      try {
        value = document.toJS();
      } catch (error) {
        // For example, aliases that expand too far.
        parsed = false;
        this.findings.push({
          file,
          path: formatPath([]),
          rule: "yaml-syntax",
          severity: rules["yaml-syntax"],
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    this.parsed = parsed;
    this.value = value;
  }

  get hasErrors(): boolean {
    return this.findings.some((finding) => finding.severity === "error");
  }

  add(issues: readonly Issue[]): void {
    for (const issue of issues) this.addIssue(issue);
  }

  addIssue(issue: Issue): void {
    this.findings.push(this.place(issue));
  }

  // The finding for an issue in this file, placed at its source position.
  place({ rule, path, message, on }: Issue): Finding {
    const offset = this.offsetOf(path, on === "key");
    const position =
      offset === undefined ? undefined : this.lineCounter.linePos(offset);
    return {
      file: this.file,
      ...(position && { line: position.line, column: position.col }),
      path: formatPath(path),
      rule,
      severity: rules[rule],
      message,
    };
  }

  // The source offset of the node at `path`, or of the nearest ancestor that
  // has one (an alias, for example, is not followed).
  private offsetOf(path: Path, onKey: boolean): number | undefined {
    let node: unknown = this.contents;
    let offset = rangeStart(node);
    for (const [index, segment] of path.entries()) {
      const last = index === path.length - 1;
      if (isMap(node)) {
        const pair = node.items.find(
          (item) =>
            isScalar(item.key) && // A null key is read as the property "".
            String(item.key.value ?? "") === String(segment),
        );
        if (pair === undefined) break;
        const keyOffset = rangeStart(pair.key);
        const valueOffset = rangeStart(pair.value);
        if (last && onKey) return keyOffset ?? offset;
        // An empty value has no position of its own; its key stands in.
        offset = valueOffset ?? keyOffset ?? offset;
        node = pair.value;
      } else if (isSeq(node) && typeof segment === "number") {
        node = node.items[segment];
        offset = rangeStart(node) ?? offset;
      } else {
        break;
      }
    }
    return offset;
  }
}

function rangeStart(node: unknown): number | undefined {
  if (typeof node !== "object" || node === null || !("range" in node))
    return undefined;
  const range = (node as { range?: [number, number, number] | null }).range;
  return range?.[0];
}

function finding(file: string, rule: RuleId, message: string): Finding {
  return {
    file,
    path: formatPath([]),
    rule,
    severity: rules[rule],
    message,
  };
}

// The `.yaml` files of a directory, by name, in name order.
function yamlFiles(dir: string): string[] {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter(
          (name) =>
            name.endsWith(".yaml") && statSync(join(dir, name)).isFile(),
        )
        .sort()
    : [];
}

// A JSON Schema file (docs/json-schema.md) that a form definition names. JSON
// has no source positions here: its findings carry the path only.
interface SchemaFile {
  file: string;
  exists: boolean;
  findings: Finding[];
  // Set when the file has no error.
  info?: SchemaInfo;
}

function readSchema(inputDir: string, name: string): SchemaFile {
  const file = join(inputDir, SCHEMAS_DIR, `${name}.json`);
  if (!existsSync(file) || !statSync(file).isFile())
    return { file, exists: false, findings: [] };
  const parsed = parseStrictJson(readFileSync(file, "utf8"));
  if (!parsed.ok) {
    return {
      file,
      exists: true,
      findings: [
        finding(
          file,
          "invalid-json",
          parsed.reason === "duplicate-member"
            ? `the member "${parsed.name}" appears twice in one object`
            : "the file is not valid JSON",
        ),
      ],
    };
  }
  const check = checkSchema(parsed.value);
  return {
    file,
    exists: true,
    findings: check.reporter.issues.map(({ rule, path, message }) => ({
      file,
      path: formatPath(path),
      rule,
      severity: rules[rule],
      message,
    })),
    ...(check.info && { info: check.info }),
  };
}

interface DataFile {
  source: SourceFile;
  info: ReferenceDataInfo;
}

// Reads and checks the reference data files of `data/`, by reference data
// name. A file whose name is not a valid reference data name is reported and
// left out, since no field can name it.
function lintReferenceData(inputDir: string): {
  files: Map<string, DataFile>;
  sources: SourceFile[];
} {
  const dataDir = join(inputDir, DATA_DIR);
  const files = new Map<string, DataFile>();
  const sources: SourceFile[] = [];
  for (const name of yamlFiles(dataDir)) {
    const source = new SourceFile(join(dataDir, name));
    sources.push(source);
    const dataName = basename(name, ".yaml");
    if (!IDENTIFIER.test(dataName)) {
      source.addIssue({
        rule: "invalid-identifier",
        path: [],
        message: `reference data name "${dataName}" (the file name without .yaml) must be lowercase ASCII letters and digits in groups joined by single hyphens`,
      });
      continue;
    }
    const info: ReferenceDataInfo = {};
    if (source.parsed) {
      const check = checkReferenceDataFile(source.value);
      source.add(check.reporter.issues);
      Object.assign(info, check.info);
    }
    files.set(dataName, { source, info });
  }
  return { files, sources };
}

// Lints the definitions in `inputDir`: `site.yaml`, `forms/*.yaml`,
// `data/*.yaml`, and `checks/*.mjs`, the layout the site generator reads.
// Loading the custom checks runs their top-level code (docs/custom-checks.md).
// Throws only when a file cannot be read.
export async function lintDefinitions(
  inputDir: string,
  options: LintOptions = {},
): Promise<LintResult> {
  const loaded = await loadChecks(inputDir);
  await (options.settle ?? ticks)();
  return lintLoaded(inputDir, loaded, options);
}

// Lints the definitions with the custom checks already loaded.
export function lintLoaded(
  inputDir: string,
  loaded: LoadedChecks,
  options: Pick<LintOptions, "issueForms"> = {},
): LintResult {
  const findings: Finding[] = [];
  const result: LintResult = { findings, forms: new Map(), checks: new Map() };

  const data = lintReferenceData(inputDir);
  const lookup = new Map(
    [...data.files].map(([name, file]) => [name, file.info]),
  );
  // Reference data names that some form definition refers to.
  const referenced = new Set<string>();
  // Check names that some form definition's `check` validators name.
  const usedChecks = new Set<string>();

  const formsDir = join(inputDir, FORMS_DIR);
  const formFiles = yamlFiles(formsDir);

  // JSON Schema files by name, each read once however many forms name it.
  const schemas = new Map<string, SchemaFile>();
  const schemaOf = (value: unknown): SchemaFile | undefined => {
    if (!isRecord(value) || typeof value.schema !== "string") return undefined;
    if (!IDENTIFIER.test(value.schema)) return undefined;
    let schema = schemas.get(value.schema);
    if (schema === undefined) {
      schema = readSchema(inputDir, value.schema);
      schemas.set(value.schema, schema);
    }
    return schema;
  };

  // form ID -> the file that declares it first and where.
  const declared = new Map<string, { source: SourceFile; formId: string }>();
  const formSources: SourceFile[] = [];
  // Whether some form definition's form ID is not known, because the file is
  // not valid YAML or its formId is not valid. A choice targeting that form
  // would otherwise be reported as targeting no form.
  let unknownFormId = false;
  // Whether some form definition is not valid YAML, so that what it refers
  // to is not known.
  let unreadableForm = false;
  for (const name of formFiles) {
    const source = new SourceFile(join(formsDir, name));
    formSources.push(source);
    if (!source.parsed) {
      unknownFormId = true;
      unreadableForm = true;
      continue;
    }
    const schema = schemaOf(source.value);
    const check = checkFormDefinition(source.value, lookup, schema?.info);
    source.add(check.reporter.issues);
    if (schema !== undefined && !schema.exists) {
      source.addIssue({
        rule: "missing-schema",
        path: ["schema"],
        message: `no file ${schema.file}`,
      });
    }
    for (const name of check.references) referenced.add(name);
    for (const use of check.checks) {
      usedChecks.add(use.name);
      if (!loaded.checks.has(use.name)) {
        source.addIssue({
          rule: "missing-check",
          path: use.path,
          message: `no file ${use.name}.mjs in ${loaded.dir}`,
        });
      }
    }
    if (check.formId === undefined) {
      unknownFormId = true;
      continue;
    }
    const first = declared.get(check.formId);
    if (first !== undefined) {
      source.addIssue({
        rule: "duplicate-form-id",
        path: ["formId"],
        message: `form ID "${check.formId}" is already declared in ${first.source.file}`,
      });
    } else {
      declared.set(check.formId, { source, formId: check.formId });
    }
  }

  // GitHub requires each issue form's `name` to be unique among the
  // repository's templates ("Syntax for issue forms").
  const issueFormNames = new Map<string, SourceFile>();
  for (const { source } of declared.values()) {
    const definition = source.value as Record<string, unknown>;
    if (definition.emitIssueForm !== true) continue;
    const name = defaultText(definition.title);
    if (name === undefined) continue;
    const first = issueFormNames.get(name);
    if (first !== undefined) {
      source.addIssue({
        rule: "duplicate-issue-form-name",
        path: ["title"],
        message: `${first.file} also emits an issue form named "${name}"; GitHub requires distinct names`,
      });
    } else {
      issueFormNames.set(name, source);
    }
  }

  const sitePath = join(inputDir, SITE_FILE);
  const targeted = new Set<string>();
  // Whether the site definition's choices are known.
  let siteChecked = false;
  if (!existsSync(sitePath)) {
    findings.push(
      finding(
        sitePath,
        "missing-site-definition",
        "the input directory has no site definition",
      ),
    );
  } else {
    const site = new SourceFile(sitePath);
    if (site.parsed) {
      const check = checkSiteDefinition(site.value);
      siteChecked = true;
      site.add(check.reporter.issues);
      for (const target of check.targets) {
        targeted.add(target.formId);
        if (!declared.has(target.formId) && !unknownFormId) {
          site.addIssue({
            rule: "missing-form",
            path: target.path,
            message: `no form definition declares the form ID "${target.formId}"`,
          });
        }
      }
      if (!site.hasErrors) result.site = site.value as SiteDefinition;
    }
    findings.push(...site.findings);
  }

  for (const [formId, { source }] of declared) {
    // Without a readable site definition, every form would be reported; the
    // missing file or its syntax error is reported instead.
    if (siteChecked && !targeted.has(formId)) {
      source.addIssue({
        rule: "untargeted-form",
        path: ["formId"],
        message: `no choice of the site definition targets the form "${formId}"`,
      });
    }
  }
  // A form definition that is not valid YAML, or that has an error, may refer
  // to a file from a part that was not checked.
  const formsChecked =
    !unreadableForm && formSources.every((source) => !source.hasErrors);
  for (const [name, { source }] of data.files) {
    if (formsChecked && !referenced.has(name)) {
      source.addIssue({
        rule: "unreferenced-reference-data",
        path: [],
        message: `no form definition refers to the reference data "${name}"`,
      });
    }
  }

  const checkFindings: Finding[] = [];
  for (const file of loaded.invalidFiles) {
    checkFindings.push(
      finding(
        file,
        "invalid-check-file",
        "every file of the checks directory is a custom check named <check name>.mjs, where the check name is lowercase ASCII letters and digits in groups joined by single hyphens",
      ),
    );
  }
  for (const [name, check] of loaded.checks) {
    for (const failure of check.failures) {
      checkFindings.push(
        finding(check.file, "check-load-failure", `custom check: ${failure}`),
      );
    }
    if (check.notAFunction) {
      checkFindings.push(
        finding(
          check.file,
          "check-not-a-function",
          "the default export of a custom check must be a function",
        ),
      );
    }
    if (formsChecked && !usedChecks.has(name)) {
      checkFindings.push(
        finding(
          check.file,
          "unused-check",
          `no form definition uses the custom check "${name}"`,
        ),
      );
    }
    if (isUsable(check))
      result.checks.set(name, { file: check.file, run: check.run });
  }
  for (const description of loaded.unattributed) {
    checkFindings.push(
      finding(
        loaded.dir,
        "check-load-failure",
        `an error was raised after the custom checks were loaded, from no check that can be named: ${description}`,
      ),
    );
  }

  // Reference data files without an error, for resolution.
  const usable = new Map<string, ReferenceData>();
  for (const [name, { source }] of data.files) {
    if (!source.hasErrors) usable.set(name, source.value as ReferenceData);
  }
  for (const source of formSources) {
    const usableForm =
      !source.hasErrors &&
      declared.get((source.value as FormDefinition).formId)?.source ===
        source &&
      [...referencesOf(source.value as FormDefinition)].every((name) =>
        usable.has(name),
      ) &&
      checksOf(source.value as FormDefinition).every((name) =>
        result.checks.has(name),
      );
    // A form whose JSON Schema has an error is left out, like one whose
    // reference data has.
    const schema = schemaOf(source.value);
    if (usableForm && (schema === undefined || schema.info !== undefined)) {
      const definition = source.value as FormDefinition;
      const resolved = resolveReferenceData(definition, usable);
      if (definition.emitIssueForm === true)
        checkIssueFormOptions(definition, resolved, source);
      if (schema?.info !== undefined)
        source.add(checkFormAgainstSchema(definition, resolved, schema.info));
      if (!source.hasErrors)
        result.forms.set(
          definition.formId,
          mergeSchema(resolved, schema?.info),
        );
    }
    findings.push(...source.findings);
  }
  for (const source of data.sources) findings.push(...source.findings);
  for (const schema of schemas.values()) findings.push(...schema.findings);
  findings.push(...checkFindings);
  if (options.issueForms) {
    const allRead = formsChecked && result.forms.size === declared.size;
    const differences = compareIssueForms(
      inputDir,
      emittedIssueForms(result.forms),
      allRead,
    );
    for (const difference of differences) {
      findings.push(issueFormFinding(difference, declared));
    }
  }
  return result;
}

const DIFFERENCE_RULES = {
  missing: "issue-form-missing",
  outdated: "issue-form-outdated",
  "not-emitted": "issue-form-not-emitted",
  orphaned: "issue-form-orphaned",
} as const satisfies Record<IssueFormDifference["kind"], RuleId>;

// A difference in the emitted issue forms, reported in the form definition at
// `emitIssueForm`, or in the file itself when no form emits it.
function issueFormFinding(
  { kind, file, formId }: IssueFormDifference,
  declared: ReadonlyMap<string, { source: SourceFile }>,
): Finding {
  const rule = DIFFERENCE_RULES[kind];
  const command = `run: ${EMIT_COMMAND}`;
  const messages = {
    missing: `the form emits an issue form, and ${file} does not exist; ${command}`,
    outdated: `${file} is not the issue form this definition emits; ${command}`,
    "not-emitted": `${file} was not written by rich-issue-forms, so the issue form cannot be emitted there; rename or remove it`,
    orphaned: `no form emits this issue form; ${command} to remove it`,
  };
  const declaration = formId === undefined ? undefined : declared.get(formId);
  if (declaration === undefined) return finding(file, rule, messages[kind]);
  return declaration.source.place({
    rule,
    path: ["emitIssueForm"],
    message: messages[kind],
  });
}

// GitHub rejects an issue form with a `dropdown` option that is empty, only
// white space, or "None" in any case (observed on 2026-11-22: "none" was refused, with and without
// `default`), so a choice label or a form ID that is one cannot be emitted.
// Checked on the resolved definition, so that the rows of reference data are
// checked too; a row is reported at the field's `referenceData`.
function checkIssueFormOptions(
  definition: FormDefinition,
  resolved: FormDefinition,
  source: SourceFile,
): void {
  const reserved = (text: unknown) =>
    typeof text === "string" && text.toLowerCase() === "none";
  if (reserved(definition.formId)) {
    source.addIssue({
      rule: "issue-form-reserved-option",
      path: ["formId"],
      message: `the form ID "${definition.formId}" is the only option of the issue form's Form ID element, and GitHub does not accept "None" in any case as an option`,
    });
  }
  const pages = definition.pages as { elements: Record<string, unknown>[] }[];
  const resolvedPages = resolved.pages as {
    elements: Record<string, unknown>[];
  }[];
  pages.forEach((page, p) => {
    page.elements.forEach((field, f) => {
      const path = ["pages", p, "elements", f];
      const choices = resolvedPages[p]?.elements[f]?.choices;
      if (!Array.isArray(choices)) return;
      choices.forEach((choice: unknown, c: number) => {
        const label =
          typeof choice === "string"
            ? choice
            : (defaultText((choice as { text?: unknown }).text) ??
              (choice as { value?: unknown }).value);
        const blank = typeof label === "string" && label.trim() === "";
        // A choice of the form definition is checked by lint-form.ts.
        if (blank && typeof field.referenceData !== "string") return;
        if (!blank && !reserved(label)) return;
        const at =
          typeof field.referenceData === "string"
            ? [...path, "referenceData"]
            : typeof choice === "string" ||
                (choice as { text?: unknown }).text === undefined
              ? [...path, "choices", c]
              : [...path, "choices", c, "text"];
        source.addIssue(
          blank
            ? {
                rule: "issue-form-blank-text",
                path: at,
                message: `a row of the reference data has a label that is empty or only white space in the default locale, which an issue form does not accept as an option`,
              }
            : {
                rule: "issue-form-reserved-option",
                path: at,
                message: `the choice label "${String(label)}" becomes an option of the issue form, and GitHub does not accept "None" in any case as an option`,
              },
        );
      });
    });
  });
}

// The reference data names the fields of a form definition without errors
// refer to.
function referencesOf(definition: FormDefinition): Set<string> {
  const names = new Set<string>();
  for (const page of definition.pages as { elements: unknown[] }[]) {
    for (const field of page.elements as Record<string, unknown>[]) {
      if (typeof field.referenceData === "string")
        names.add(field.referenceData);
    }
  }
  return names;
}

export function formatFinding(finding: Finding): string {
  const position =
    finding.line === undefined ? "" : `:${finding.line}:${finding.column}`;
  return `${finding.file}${position}: ${finding.severity} ${finding.rule}: ${finding.message} (at ${finding.path})`;
}

// The linter: reads the site definition and the form definitions from an
// input directory and reports every finding, with its file and location
// (SPEC 6.2, 6.6). docs/lint-rules.md lists the findings.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { isMap, isScalar, isSeq, LineCounter, type Node } from "yaml";
import { type CheckFunction, checksOf } from "./custom-check";
import type { FormDefinition } from "./form";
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
import { isUsable, type LoadedChecks, loadChecks, ticks } from "./load-checks";
import {
  DATA_DIR,
  type ReferenceData,
  resolveReferenceData,
} from "./reference-data";
import { IDENTIFIER, type SiteDefinition } from "./site-definition";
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

  addIssue({ rule, path, message, on }: Issue): void {
    const offset = this.offsetOf(path, on === "key");
    const position =
      offset === undefined ? undefined : this.lineCounter.linePos(offset);
    this.findings.push({
      file: this.file,
      ...(position && { line: position.line, column: position.col }),
      path: formatPath(path),
      rule,
      severity: rules[rule],
      message,
    });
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
  return lintLoaded(inputDir, loaded);
}

// Lints the definitions with the custom checks already loaded.
export function lintLoaded(inputDir: string, loaded: LoadedChecks): LintResult {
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
    const check = checkFormDefinition(source.value, lookup);
    source.add(check.reporter.issues);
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
    findings.push(...source.findings);
    if (source.hasErrors) continue;
    const definition = source.value as FormDefinition;
    if (declared.get(definition.formId)?.source !== source) continue;
    if (![...referencesOf(definition)].every((name) => usable.has(name)))
      continue;
    if (!checksOf(definition).every((name) => result.checks.has(name)))
      continue;
    result.forms.set(
      definition.formId,
      resolveReferenceData(definition, usable),
    );
  }
  for (const source of data.sources) findings.push(...source.findings);
  findings.push(...checkFindings);
  return result;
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

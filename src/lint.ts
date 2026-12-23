// The linter: reads the site definition and the form definitions from an
// input directory and reports every finding, with its file and location
// (SPEC 6.2, 6.6). docs/lint-rules.md lists the findings.
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { basename, join } from "node:path";
import { isMap, isScalar, isSeq, LineCounter, type Node } from "yaml";
import type { CheckFunction } from "./custom-check";
import { type FormDefinition, fieldElements } from "./definition";
import {
  compareEmittedFiles,
  EMIT_COMMAND,
  type EmittedFileDifference,
  emittedFiles,
} from "./issue-form";
import {
  checkFormAgainstSchema,
  checkSchema,
  mergeSchema,
  SCHEMAS_DIR,
  type SchemaInfo,
} from "./json-schema";
import { checkFormDefinition, type FormCheck } from "./lint-form";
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
import { checkPageFile, type PageCheck } from "./lint-site";
import { isRecord } from "./lint-values";
import { isUsable, type LoadedChecks, loadChecks, ticks } from "./load-checks";
import { defaultText } from "./locale";
import {
  DATA_DIR,
  type ReferenceData,
  resolveReferenceData,
} from "./reference-data";
import {
  IDENTIFIER,
  type NavigationPage,
  type PageFile,
  type SiteDefinition,
} from "./site-definition";
import {
  PAGE_FILE,
  readSiteFolder,
  SITE_DIR,
  type SiteFolder,
} from "./site-folders";
import { parseStrictJson } from "./strict-json";
import { parseYamlDocument } from "./yaml";

// What releases up to 2.0.0 read instead of `site/`.
const OUTDATED_SITE_FILE = "site.yaml";
const OUTDATED_FORMS_DIR = "forms";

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
  // Every form definition without an error, by form ID, in folder order,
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

// What IDENTIFIER accepts, for messages.
const IDENTIFIER_RULE =
  "lowercase ASCII letters and digits in groups joined by single hyphens";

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
        message: `reference data name "${dataName}" (the file name without .yaml) must be ${IDENTIFIER_RULE}`,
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

// A form definition file, checked on its own.
interface FormFile {
  source: SourceFile;
  // The file's name without `.yaml`; absent when it is not a valid form ID.
  formId?: string;
  // The page whose folder holds the file.
  page: SitePage;
  // Absent when the file is not valid YAML.
  check?: FormCheck;
  // The JSON Schema file it names, if it names one with a valid name.
  schema?: SchemaFile;
}

// Reads and checks the form definition files in the folders of `pages`, and the
// JSON Schema files they name, each once however many forms name it.
function lintForms(
  inputDir: string,
  pages: readonly SitePage[],
  data: ReadonlyMap<string, DataFile>,
  loaded: LoadedChecks,
): { forms: FormFile[]; schemas: SchemaFile[] } {
  const lookup = new Map([...data].map(([name, { info }]) => [name, info]));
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
  const lintFile = (page: SitePage, file: string, name: string): FormFile => {
    const source = new SourceFile(file);
    const valid = IDENTIFIER.test(name);
    if (!valid) {
      source.addIssue({
        rule: "invalid-identifier",
        path: [],
        message: `form ID "${name}" (the file name without .yaml) must be ${IDENTIFIER_RULE}`,
      });
    }
    const form: FormFile = { source, page, ...(valid && { formId: name }) };
    if (!source.parsed) return form;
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
    for (const use of check.checks) {
      if (loaded.checks.has(use.name)) continue;
      source.addIssue({
        rule: "missing-check",
        path: use.path,
        message: `no file ${use.name}.mjs in ${loaded.dir}`,
      });
    }
    return { ...form, check, ...(schema && { schema }) };
  };
  const forms = pages.flatMap((page) =>
    page.folder.forms.map(({ path, name }) => lintFile(page, path, name)),
  );
  return { forms, schemas: [...schemas.values()] };
}

// A navigation page: its folder, and its file, checked on its own.
interface SitePage {
  folder: SiteFolder;
  // Absent when the folder has no page file.
  source?: SourceFile;
  // Absent also when the file is not valid YAML.
  check?: PageCheck;
}

interface Site {
  // Findings that belong to no page file.
  findings: Finding[];
  // Whether the directory still has the layout of an earlier release.
  outdated: boolean;
  // The top page first, each page before the pages below it.
  pages: SitePage[];
}

function lintSite(inputDir: string): Site {
  const siteFile = join(inputDir, OUTDATED_SITE_FILE);
  const formsDir = join(inputDir, OUTDATED_FORMS_DIR);
  const outdated = [
    ...(existsSync(siteFile) ? [siteFile] : []),
    ...(yamlFiles(formsDir).length > 0 ? [formsDir] : []),
  ];
  const findings = outdated.map((path) =>
    finding(
      path,
      "outdated-layout",
      `this is the layout of an earlier release, and is not read; move the definitions to ${SITE_DIR}/ as "Moving from an earlier layout" in site-definition.md of rich-issue-forms says`,
    ),
  );
  const site: Site = { findings, outdated: outdated.length > 0, pages: [] };
  const siteDir = join(inputDir, SITE_DIR);
  const isFolder =
    lstatSync(siteDir, { throwIfNoEntry: false })?.isDirectory() === true;
  if (isFolder) {
    lintFolder(readSiteFolder(siteDir, SITE_DIR), 0, site);
  } else if (!site.outdated) {
    findings.push(
      finding(
        siteDir,
        "missing-site-definition",
        "the input directory has no site definition",
      ),
    );
  }
  return site;
}

// Checks a folder of the site definition, and every folder in it, against the
// page files. `depth` is 0 for the top page.
function lintFolder(folder: SiteFolder, depth: number, site: Site): void {
  const { findings } = site;
  for (const path of folder.others) {
    findings.push(
      finding(
        path,
        "invalid-site-file",
        `every file of the site definition is ${PAGE_FILE} or a form definition named <form ID>.yaml`,
      ),
    );
  }
  const page: SitePage = { folder };
  site.pages.push(page);
  if (folder.hasPageFile) {
    page.source = new SourceFile(join(folder.path, PAGE_FILE));
    if (page.source.parsed) {
      page.check = checkPageFile(page.source.value, depth === 0);
      page.source.add(page.check.reporter.issues);
    }
  } else {
    findings.push(
      finding(
        join(folder.path, PAGE_FILE),
        depth === 0 ? "missing-site-definition" : "missing-page-file",
        `the folder has no ${PAGE_FILE}, which holds the page's title, description, and choices`,
      ),
    );
  }
  for (const { id, path } of page.check?.pages ?? []) {
    if (folder.folders.some(({ name }) => name === id)) continue;
    page.source?.addIssue({
      rule: "missing-page",
      path,
      message: `no folder "${id}" next to this file`,
    });
  }
  for (const child of folder.folders) {
    if (!IDENTIFIER.test(child.name)) {
      findings.push(
        finding(
          child.path,
          "invalid-identifier",
          `page identifier "${child.name}" (the folder's name) must be ${IDENTIFIER_RULE}`,
        ),
      );
    } else if (depth === 0 && child.name === "forms") {
      findings.push(
        finding(
          child.path,
          "reserved-page-id",
          'a child of the top page must not have the identifier "forms", the first segment of every form URL',
        ),
      );
    } else if (page.check?.pages.every(({ id }) => id !== child.name)) {
      findings.push(
        finding(
          child.path,
          "unlisted-page",
          `no choice of ${page.source?.file} leads to this page`,
        ),
      );
    }
    lintFolder(child, depth + 1, site);
  }
}

// The tree of navigation pages, from page files and folders without an error.
function siteDefinition(pages: readonly SitePage[]): SiteDefinition {
  const byFolder = new Map(pages.map((page) => [page.folder, page]));
  const fileOf = (folder: SiteFolder) =>
    byFolder.get(folder)?.source?.value as PageFile;
  const build = (folder: SiteFolder): NavigationPage => {
    const { title, description, choices } = fileOf(folder);
    return {
      title,
      description,
      choices: choices.map(({ page, ...choice }) => {
        const child = folder.folders.find(({ name }) => name === page);
        return child === undefined
          ? choice
          : { ...choice, page: { id: child.name, ...build(child) } };
      }),
      forms: folder.forms.map(({ name }) => name),
    };
  };
  const [top] = pages;
  if (top === undefined) throw new Error("unreachable: no top page");
  return {
    defaultLocale: fileOf(top.folder).defaultLocale as string,
    top: build(top.folder),
  };
}

// The form definitions by form ID, in folder order. The first file that
// declares a form ID has it; another one is reported.
function declareForms(forms: readonly FormFile[]): Map<string, FormFile> {
  const declared = new Map<string, FormFile>();
  for (const form of forms) {
    const { formId } = form;
    if (formId === undefined) continue;
    const first = declared.get(formId);
    if (first === undefined) {
      declared.set(formId, form);
      continue;
    }
    form.source.addIssue({
      rule: "duplicate-form-id",
      path: [],
      message: `form ID "${formId}" is already declared by ${first.source.file}`,
    });
  }
  return declared;
}

// GitHub requires each issue form's `name` to be unique among the
// repository's templates ("Syntax for issue forms").
function checkIssueFormNames(declared: ReadonlyMap<string, FormFile>): void {
  const names = new Map<string, SourceFile>();
  for (const { source } of declared.values()) {
    const definition = source.value;
    if (!isRecord(definition) || definition.emitIssueForm !== true) continue;
    const name = defaultText(definition.title);
    if (name === undefined) continue;
    const first = names.get(name);
    if (first !== undefined) {
      source.addIssue({
        rule: "duplicate-issue-form-name",
        path: ["title"],
        message: `${first.file} also emits an issue form named "${name}"; GitHub requires distinct names`,
      });
    } else {
      names.set(name, source);
    }
  }
}

// Checks that each choice targets a form, and that each form is a choice of the
// page whose folder holds it.
function checkTargets(
  { pages }: Site,
  forms: readonly FormFile[],
  declared: ReadonlyMap<string, FormFile>,
): void {
  // A choice may target a form whose file name is not a valid form ID.
  if (forms.every(({ formId }) => formId !== undefined)) {
    for (const { source, check } of pages) {
      for (const { id, path } of check?.forms ?? []) {
        if (declared.has(id)) continue;
        source?.addIssue({
          rule: "missing-form",
          path,
          message: `no form definition has the form ID "${id}"`,
        });
      }
    }
  }
  const targeted = new Set(
    pages.flatMap(({ check }) => check?.forms.map(({ id }) => id) ?? []),
  );
  const allRead = pages.every(({ check }) => check !== undefined);
  for (const [formId, { source, page }] of declared) {
    // Without a readable page file, every form would be reported; the missing
    // file or its syntax error is reported instead.
    if (page.check === undefined) continue;
    if (page.check.forms.some(({ id }) => id === formId)) continue;
    if (targeted.has(formId)) {
      source.addIssue({
        rule: "unlisted-form",
        path: [],
        message: `other pages lead to the form "${formId}", and ${page.source?.file}, the page of its folder, does not; add a choice there, or move the file to the folder of a page that leads to it`,
      });
    } else if (allRead) {
      source.addIssue({
        rule: "untargeted-form",
        path: [],
        message: `no choice of the site definition targets the form "${formId}"`,
      });
    }
  }
}

function checkUnreferencedData(
  data: ReadonlyMap<string, DataFile>,
  forms: readonly FormFile[],
): void {
  for (const [name, { source }] of data) {
    if (forms.some(({ check }) => check?.references.has(name))) continue;
    source.addIssue({
      rule: "unreferenced-reference-data",
      path: [],
      message: `no form definition refers to the reference data "${name}"`,
    });
  }
}

// The findings of the custom check files. `forms` is absent when what the
// form definitions use is not known.
function customCheckFindings(
  loaded: LoadedChecks,
  forms: readonly FormFile[] | undefined,
): Finding[] {
  const findings = loaded.invalidFiles.map((file) =>
    finding(
      file,
      "invalid-check-file",
      "every file of the checks directory is a custom check named <check name>.mjs, where the check name is lowercase ASCII letters and digits in groups joined by single hyphens",
    ),
  );
  const used = new Set(
    forms?.flatMap(({ check }) => check?.checks.map(({ name }) => name) ?? []),
  );
  for (const [name, check] of loaded.checks) {
    for (const failure of check.failures) {
      findings.push(
        finding(check.file, "check-load-failure", `custom check: ${failure}`),
      );
    }
    if (check.notAFunction) {
      findings.push(
        finding(
          check.file,
          "check-not-a-function",
          "the default export of a custom check must be a function",
        ),
      );
    }
    if (forms !== undefined && !used.has(name)) {
      findings.push(
        finding(
          check.file,
          "unused-check",
          `no form definition uses the custom check "${name}"`,
        ),
      );
    }
  }
  for (const description of loaded.unattributed) {
    findings.push(
      finding(
        loaded.dir,
        "check-load-failure",
        `an error was raised after the custom checks were loaded, from no check that can be named: ${description}`,
      ),
    );
  }
  return findings;
}

// The form definitions of `LintResult`: those without an error, resolved.
// Resolving one can find more errors, which are reported in its file.
function resolveForms(
  declared: ReadonlyMap<string, FormFile>,
  data: ReadonlyMap<string, DataFile>,
  checks: LintResult["checks"],
): Map<string, FormDefinition> {
  const usable = new Map<string, ReferenceData>();
  for (const [name, { source }] of data) {
    if (!source.hasErrors) usable.set(name, source.value as ReferenceData);
  }
  const resolvedForms = new Map<string, FormDefinition>();
  for (const [formId, { source, check, schema }] of declared) {
    if (source.hasErrors || check === undefined) continue;
    if (![...check.references].every((name) => usable.has(name))) continue;
    if (!check.checks.every(({ name }) => checks.has(name))) continue;
    // A form whose JSON Schema has an error is left out, like one whose
    // reference data has.
    if (schema !== undefined && schema.info === undefined) continue;
    const definition = {
      formId,
      ...(source.value as Omit<FormDefinition, "formId">),
    } as FormDefinition;
    const resolved = resolveReferenceData(definition, usable);
    if (definition.emitIssueForm === true)
      checkIssueFormOptions(definition, resolved, source);
    if (schema?.info !== undefined)
      source.add(checkFormAgainstSchema(definition, resolved, schema.info));
    if (!source.hasErrors)
      resolvedForms.set(formId, mergeSchema(resolved, schema?.info));
  }
  return resolvedForms;
}

// Lints the definitions in `inputDir`: the folders of `site/`, `data/*.yaml`,
// and `checks/*.mjs`, the layout the site generator reads.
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

// Lints the definitions with the custom checks already loaded: reads and checks
// each file on its own, then checks the files against each other, then resolves
// the form definitions that have no error.
export function lintLoaded(
  inputDir: string,
  loaded: LoadedChecks,
  options: Pick<LintOptions, "issueForms"> = {},
): LintResult {
  const data = lintReferenceData(inputDir);
  const site = lintSite(inputDir);
  const { forms, schemas } = lintForms(
    inputDir,
    site.pages,
    data.files,
    loaded,
  );

  const declared = declareForms(forms);
  checkIssueFormNames(declared);
  checkTargets(site, forms, declared);
  // A form definition that is not valid YAML, or that has an error, may refer
  // to a file from a part that was not checked. One in the layout of an earlier
  // release is not read at all.
  const formsChecked =
    !site.outdated && forms.every(({ source }) => !source.hasErrors);
  if (formsChecked) checkUnreferencedData(data.files, forms);
  const checkFindings = customCheckFindings(
    loaded,
    formsChecked ? forms : undefined,
  );

  const checks: LintResult["checks"] = new Map();
  for (const [name, check] of loaded.checks) {
    if (isUsable(check)) checks.set(name, { file: check.file, run: check.run });
  }
  const resolved = resolveForms(declared, data.files, checks);
  const siteFindings = [
    ...site.findings,
    ...site.pages.flatMap(({ source }) => source?.findings ?? []),
  ];
  const findings = [
    ...siteFindings,
    ...forms.flatMap(({ source }) => source.findings),
    ...data.sources.flatMap((source) => source.findings),
    ...schemas.flatMap((schema) => schema.findings),
    ...checkFindings,
  ];
  if (options.issueForms) {
    const allRead = formsChecked && resolved.size === declared.size;
    const differences = compareEmittedFiles(
      inputDir,
      emittedFiles(resolved),
      allRead,
    );
    for (const difference of differences) {
      findings.push(issueFormFinding(difference, declared));
    }
  }
  return {
    findings,
    ...(!siteFindings.some(({ severity }) => severity === "error") && {
      site: siteDefinition(site.pages),
    }),
    forms: resolved,
    checks,
  };
}

const DIFFERENCE_RULES = {
  missing: "issue-form-missing",
  outdated: "issue-form-outdated",
  "not-emitted": "issue-form-not-emitted",
  orphaned: "issue-form-orphaned",
} as const satisfies Record<EmittedFileDifference["kind"], RuleId>;

// A difference in the emitted files, reported in the form definition at the
// property that makes the form emit the file, or in the file itself when no
// form emits it.
function issueFormFinding(
  { kind, file, emitted }: EmittedFileDifference,
  declared: ReadonlyMap<string, { source: SourceFile }>,
): Finding {
  const rule = DIFFERENCE_RULES[kind];
  const command = `run: ${EMIT_COMMAND}`;
  const what =
    emitted?.property === "issueMetadata"
      ? "a metadata template"
      : "an issue form";
  const messages = {
    missing: `the form emits ${what}, and ${file} does not exist; ${command}`,
    outdated: `${file} is not what this definition emits; ${command}`,
    "not-emitted": `${file} was not written by rich-issue-forms, so the form cannot emit ${what} there; rename or remove it`,
    orphaned: `no form emits this file; ${command} to remove it`,
  };
  const declaration = emitted && declared.get(emitted.formId);
  if (emitted === undefined || declaration === undefined)
    return finding(file, rule, messages[kind]);
  return declaration.source.place({
    rule,
    path: [emitted.property],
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
  const reserved = (text: string) => text.toLowerCase() === "none";
  if (reserved(definition.formId)) {
    source.addIssue({
      rule: "issue-form-reserved-option",
      path: [],
      message: `the form ID "${definition.formId}" is the only option of the issue form's Form ID element, and GitHub does not accept "None" in any case as an option`,
    });
  }
  const resolvedFields = fieldElements(resolved);
  fieldElements(definition).forEach(({ field, path }, index) => {
    const fromData = field.referenceData !== undefined;
    resolvedFields[index]?.field.choices?.forEach((choice, c) => {
      const label =
        typeof choice === "string"
          ? choice
          : (defaultText(choice.text) ?? choice.value);
      const blank = label.trim() === "";
      // A choice of the form definition is checked by lint-form.ts.
      if (blank && !fromData) return;
      if (!blank && !reserved(label)) return;
      const at = fromData
        ? [...path, "referenceData"]
        : typeof choice === "string" || choice.text === undefined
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
              message: `the choice label "${label}" becomes an option of the issue form, and GitHub does not accept "None" in any case as an option`,
            },
      );
    });
  });
}

export function formatFinding(finding: Finding): string {
  const position =
    finding.line === undefined ? "" : `:${finding.line}:${finding.column}`;
  return `${finding.file}${position}: ${finding.severity} ${finding.rule}: ${finding.message} (at ${finding.path})`;
}

// The linter: reads the site definition and the form definitions from an
// input directory and reports every finding, with its file and location
// (SPEC 6.2, 6.6). docs/lint-rules.md lists the findings.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { isMap, isScalar, isSeq, LineCounter, type Node } from "yaml";
import type { FormDefinition } from "./form";
import { checkFormDefinition } from "./lint-form";
import {
  formatPath,
  type Issue,
  type Path,
  type RuleId,
  rules,
  type Severity,
} from "./lint-rules";
import { checkSiteDefinition } from "./lint-site";
import type { SiteDefinition } from "./site-definition";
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
  // Every form definition without an error, by form ID, in file name order.
  forms: Map<string, FormDefinition>;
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

// Lints the definitions in `inputDir`: `site.yaml` and `forms/*.yaml`, the
// layout the site generator reads. Throws only when a file cannot be read.
export function lintDefinitions(inputDir: string): LintResult {
  const findings: Finding[] = [];
  const result: LintResult = { findings, forms: new Map() };

  const formsDir = join(inputDir, FORMS_DIR);
  const formFiles = existsSync(formsDir)
    ? readdirSync(formsDir)
        .filter(
          (name) =>
            name.endsWith(".yaml") && statSync(join(formsDir, name)).isFile(),
        )
        .sort()
    : [];

  // form ID -> the file that declares it first and where.
  const declared = new Map<string, { source: SourceFile; formId: string }>();
  const formSources: SourceFile[] = [];
  // Whether some form definition's form ID is not known, because the file is
  // not valid YAML or its formId is not valid. A choice targeting that form
  // would otherwise be reported as targeting no form.
  let unknownFormId = false;
  for (const name of formFiles) {
    const source = new SourceFile(join(formsDir, name));
    formSources.push(source);
    if (!source.parsed) {
      unknownFormId = true;
      continue;
    }
    const check = checkFormDefinition(source.value);
    source.add(check.reporter.issues);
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
  for (const source of formSources) {
    findings.push(...source.findings);
    if (source.hasErrors) continue;
    const definition = source.value as FormDefinition;
    if (declared.get(definition.formId)?.source === source)
      result.forms.set(definition.formId, definition);
  }
  return result;
}

export function formatFinding(finding: Finding): string {
  const position =
    finding.line === undefined ? "" : `:${finding.line}:${finding.column}`;
  return `${finding.file}${position}: ${finding.severity} ${finding.rule}: ${finding.message} (at ${finding.path})`;
}

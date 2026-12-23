import { $ as areCustomEntries, A as currentValuesIn, B as SchemaValidator, C as fieldsOf, D as writeIssue, E as readSections, F as isDate, G as IDENTIFIER, I as isDateTime, J as formatPath, L as localPart, M as trackedFields, N as withCurrentValues, O as writeSections, P as withoutChanges, Q as isIncluded, R as createForm, S as compareParts, T as readFormIdSection, U as isRecord, Y as CheckValidator, Z as registerCheck, a as parseYamlDocument, at as isChoiceType, b as UnwritableValueError, d as observedErrors, et as normalizeFieldText, i as lintDefinitions, j as fieldNames, k as parseStrictJson, l as installGuard, m as untilIdle, ot as isMultipleChoice, p as ticks, r as formatFinding, rt as fieldElements, u as isLoading, ut as require_dist, v as issueFormDir, w as readBody, x as codeBlock, y as issueFormFileName, z as namedChoices } from "./shared.js";
import { parseArgs } from "node:util";
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Console } from "node:console";
// src/evaluate.ts
var import_dist = require_dist();
var rules = [
	"unknown-field",
	"not-included",
	"value-type",
	"invalid-date",
	"line-break",
	"not-a-choice",
	"invalid-custom-choice",
	"hidden-choice",
	"disabled-choice",
	"repeated-choice",
	"exclusive-choice",
	"value-not-held",
	"required",
	"range",
	"regex",
	"expression",
	"check",
	"pattern",
	"length",
	"no-change"
];
function evaluate(definition, values) {
	const current = currentValuesIn(definition, values);
	if (current === void 0) {
		const violations = evaluateValues(definition, values);
		const { recordField } = definition;
		if (recordField === void 0 || typeof values[recordField] !== "string") return violations;
		const tracked = trackedFields(definition);
		return violations.filter(({ field }) => !tracked.has(field) || Object.hasOwn(values, field));
	}
	const found = evaluateValues(definition, withCurrentValues(definition, values));
	const unstated = ({ field }) => current.has(field) && !Object.hasOwn(values, field);
	let reported = found;
	if (found.some(unstated)) {
		const before = new Set(evaluateValues(definition, withoutChanges(definition, values)).map(violationKey));
		reported = found.filter((violation) => !unstated(violation) || !before.has(violationKey(violation)));
	}
	if ([...current.keys()].some((name) => Object.hasOwn(values, name))) return reported;
	return withNoChange(definition, reported);
}
function withNoChange(definition, violations) {
	const field = definition.recordField;
	const names = fieldNames(definition);
	const upToField = new Set(names.slice(0, names.indexOf(field) + 1));
	const before = violations.filter((violation) => upToField.has(violation.field));
	const after = violations.filter((violation) => !upToField.has(violation.field));
	return [
		...before,
		{
			field,
			rule: "no-change"
		},
		...after
	];
}
function violationKey({ field, rule, check }) {
	return JSON.stringify([
		field,
		rule,
		check
	]);
}
function evaluateValues(definition, values) {
	const form = createForm(definition);
	const questions = form.getAllQuestions();
	const byName = new Map(questions.map((question) => [question.name, question]));
	const found = new Violations();
	const assigned = /* @__PURE__ */ new Map();
	for (const question of questions) {
		if (!Object.hasOwn(values, question.name)) continue;
		const value = values[question.name];
		if (value === null) continue;
		if (!hasValueType(question, value) || !isValidDate(question, value)) continue;
		assigned.set(question.name, inputTypeOf(question) === "datetime-local" ? localPart(value) : value);
	}
	for (const name of Object.keys(values)) if (!byName.has(name)) found.add(name, "unknown-field");
	const notHeld = assign(form, questions.map((question) => question.name), assigned);
	for (const question of questions) {
		const name = question.name;
		if (notHeld.has(name)) found.add(name, "value-not-held");
		if (!Object.hasOwn(values, name)) {
			if (isIncluded(question)) checkRules(question, found);
			continue;
		}
		if (!isIncluded(question)) {
			found.add(name, "not-included");
			continue;
		}
		const value = values[name];
		if (value !== null && !assigned.has(name)) {
			found.add(name, hasValueType(question, value) ? "invalid-date" : "value-type");
			continue;
		}
		if (typeof value === "string" && question.getType() === "text") {
			if (/[\n\r]/.test(value)) found.add(name, "line-break");
		}
		if (isChoiceField(question) && value !== null) checkChoices(question, value, found);
		checkRules(question, found);
	}
	return found.list(questions);
}
var Violations = class {
	byField = /* @__PURE__ */ new Map();
	checksByField = /* @__PURE__ */ new Map();
	add(field, rule) {
		let set = this.byField.get(field);
		if (set === void 0) {
			set = /* @__PURE__ */ new Set();
			this.byField.set(field, set);
		}
		set.add(rule);
	}
	addChecks(field, names) {
		if (names.length === 0) return;
		this.add(field, "check");
		this.checksByField.set(field, names);
	}
	list(questions) {
		const declared = [...new Set(questions.map((question) => question.name))];
		const unknown = [...this.byField.keys()].filter((name) => !declared.includes(name));
		return [...declared, ...unknown].flatMap((field) => {
			const set = this.byField.get(field);
			if (set === void 0) return [];
			return rules.filter((rule) => set.has(rule)).flatMap((rule) => rule === "check" ? (this.checksByField.get(field) ?? []).map((check) => ({
				field,
				rule,
				check
			})) : [{
				field,
				rule
			}]);
		});
	}
};
function inputTypeOf(question) {
	return question.getType() === "text" ? question.inputType : void 0;
}
function isValidDate(question, value) {
	switch (inputTypeOf(question)) {
		case "date": return isDate(value);
		case "datetime-local": return isDateTime(value);
		default: return true;
	}
}
function hasValueType(question, value) {
	if (inputTypeOf(question) === "number") return Number.isFinite(value);
	if (isMultipleChoice(question.getType())) return Array.isArray(value) && value.every((item) => typeof item === "string");
	return typeof value === "string";
}
function isChoiceField(question) {
	return isChoiceType(question.getType());
}
function assign(form, names, values) {
	const data = Object.create(null);
	for (const [name, value] of values) data[name] = value;
	const differing = () => new Set(names.filter((name) => !same(form.getValue(name), values.get(name))));
	const limit = names.length + 1 + (names.length + 1) % 2;
	let previous = /* @__PURE__ */ new Set();
	let left = new Set(names);
	for (let round = 0; round < limit && left.size > 0; round++) {
		previous = left;
		form.data = data;
		left = differing();
	}
	return left.size === 0 ? left : /* @__PURE__ */ new Set([...previous, ...left]);
}
function same(held, given) {
	if (given === void 0) return held === void 0;
	if (!Array.isArray(given)) return held === given;
	return Array.isArray(held) && held.length === given.length && held.every((item, index) => item === given[index]);
}
function checkChoices(question, value, found) {
	const name = question.name;
	const elements = typeof value === "string" ? [value] : value;
	const visible = question.visibleChoices;
	const custom = question.allowCustomChoices === true;
	for (const element of elements) {
		const declared = question.choices.find((item) => item.value === element);
		if (declared === void 0) {
			if (!custom) found.add(name, "not-a-choice");
		} else if (!visible.includes(declared)) found.add(name, "hidden-choice");
		else if (!declared.isEnabled) found.add(name, "disabled-choice");
	}
	if (custom && !areCustomEntries(elements, question.getType(), namedChoices(question))) found.add(name, "invalid-custom-choice");
	if (new Set(elements).size !== elements.length) found.add(name, "repeated-choice");
	if (elements.some((element) => visible.find((item) => item.value === element)?.isExclusive === true) && new Set(elements).size > 1) found.add(name, "exclusive-choice");
}
function checkRules(question, found) {
	question.validate(true);
	const errors = question.errors.filter((error) => error.getErrorType() !== "otherempty");
	if (errors.length === 0) return;
	if (errors.some((error) => error.getErrorType() === "required")) {
		found.add(question.name, "required");
		return;
	}
	const failing = question.getValidators().filter((validator) => fails(question, validator));
	const outOfRange = question.isValueLessMin || question.isValueGreaterMax;
	if (outOfRange) found.add(question.name, "range");
	if (failing.length + (outOfRange ? 1 : 0) !== errors.length) throw new Error(`field "${question.name}": the library reported ${errors.length} error(s) that its validators do not account for`);
	const validators = question.getValidators();
	const checks = /* @__PURE__ */ new Set();
	for (const validator of failing) {
		const rule = ruleOf(validator);
		if (rule === "check") checks.add(validator.check);
		else found.add(question.name, rule);
	}
	const first = (name) => validators.findIndex((validator) => validator instanceof CheckValidator && validator.check === name);
	found.addChecks(question.name, [...checks].sort((a, b) => first(a) - first(b)));
}
function fails(question, validator) {
	return validator.validateOnCallback(question.validatedValue, () => {}, question.getValidatorTitle(), question.getDataFilteredProperties())?.error != null;
}
function ruleOf(validator) {
	const type = validator.getType();
	if (type === "regexvalidator") return "regex";
	if (type === "expressionvalidator") return "expression";
	if (type === "checkvalidator") return "check";
	if (type === "customentryvalidator") return "invalid-custom-choice";
	if (validator instanceof SchemaValidator) return validator.rule;
	throw new Error(`unsupported validator "${type}"`);
}
// src/issue-check.ts
function checkBody(forms, body) {
	const read = readBody(body);
	if (read.kind === "no-data-block") return checkSections(forms, read.humanReadablePart);
	if (read.kind === "malformed-data-block") {
		const findings = [{
			type: "malformed-data-block",
			...read.malformation
		}];
		if (read.trailingText !== null) findings.push({
			type: "disagreement",
			reason: "trailing-text"
		});
		return {
			result: "fail",
			form: null,
			findings
		};
	}
	const form = read.data.form;
	const definition = forms.get(form);
	if (definition === void 0) return unidentified(form, "unknown-form");
	return outcome(form, [
		...compareParts(definition, read).map(disagreement),
		...evaluate(definition, normalizedValues(definition, read.data.fields)).map((violation) => ({
			type: "violation",
			...violation
		})),
		...notNormalized(definition, read.data.fields),
		...checkFixed(definition, read.data.fixed)
	]);
}
function evaluateSections(definition, values) {
	const violations = evaluate(definition, values);
	const absent = new Set(violations.filter(({ field, rule }) => rule === "not-included" && values[field] === null).map(({ field }) => field));
	if (absent.size === 0) return violations;
	const present = Object.create(null);
	for (const name of Object.keys(values)) if (!absent.has(name)) present[name] = values[name];
	return evaluate(definition, present);
}
function checkSections(forms, humanReadablePart) {
	const section = readFormIdSection(humanReadablePart);
	if (section === null) return unidentified(null, "no-data-block");
	const form = section.value;
	if (!IDENTIFIER.test(form)) return unidentified(null, "invalid-form-id-section");
	const definition = forms.get(form);
	if (definition === void 0) return unidentified(form, "unknown-form");
	const read = readSections(definition, section.sectionsPart);
	const violations = [...read.sections.flatMap((found) => "problem" in found ? [{
		type: "violation",
		field: found.name,
		rule: found.problem
	}] : []), ...evaluateSections(definition, read.values).map((violation) => ({
		type: "violation",
		...violation
	}))];
	const order = new Map(fieldsOf(definition).map((field, index) => [field.name, index]));
	const position = (finding) => "field" in finding ? order.get(finding.field) ?? -1 : -1;
	violations.sort((a, b) => position(a) - position(b));
	return outcome(form, [...read.leadingText === null ? [] : [{ type: "unread-text" }], ...violations]);
}
function checkDraft(forms, form, values) {
	const definition = forms.get(form);
	if (definition === void 0) return {
		...unidentified(form, "unknown-form"),
		issue: null
	};
	const normalized = normalizedValues(definition, values);
	const violations = evaluate(definition, normalized);
	let issue = null;
	try {
		issue = writeIssue(definition, normalized);
	} catch (error) {
		if (!(error instanceof UnwritableValueError)) throw error;
	}
	if (violations.length > 0) return {
		result: "fail",
		form,
		findings: violations.map((violation) => ({
			type: "violation",
			...violation
		})),
		issue
	};
	if (issue === null) throw new Error("values without a violation could not be written");
	return {
		...checkBody(forms, issue.body),
		issue
	};
}
function unnormalizedTexts(definition, values) {
	const found = /* @__PURE__ */ new Map();
	for (const { field } of fieldElements(definition)) {
		const { name, type } = field;
		if (type !== "text" && type !== "comment") continue;
		if (!Object.hasOwn(values, name)) continue;
		const value = values[name];
		if (typeof value !== "string") continue;
		const normalized = normalizeFieldText(value, field.codeLanguage);
		if (normalized !== value) found.set(name, normalized);
	}
	return found;
}
function normalizedValues(definition, values) {
	const copy = Object.create(null);
	for (const name of Object.keys(values)) copy[name] = values[name];
	for (const [name, text] of unnormalizedTexts(definition, values)) copy[name] = text;
	return copy;
}
function notNormalized(definition, fields) {
	return [...unnormalizedTexts(definition, fields).keys()].map((field) => ({
		type: "violation",
		field,
		rule: "not-normalized"
	}));
}
function checkFixed(definition, fixed) {
	const declared = definition.fixedValues ?? [];
	const found = [];
	const add = (fixedValue) => found.push({
		type: "violation",
		fixedValue,
		rule: "fixed-value"
	});
	for (const { name, value } of declared) if (fixed === void 0 || !Object.hasOwn(fixed, name) || fixed[name] !== value) add(name);
	if (fixed !== void 0) {
		const names = Object.keys(fixed);
		for (const name of names) if (!declared.some((item) => item.name === name)) add(name);
		if (declared.length === 0 && names.length === 0) add(null);
	}
	return found;
}
function disagreement(found) {
	return found.reason === "unrenderable-value" ? {
		type: "disagreement",
		reason: found.reason,
		field: found.field
	} : {
		type: "disagreement",
		reason: found.reason
	};
}
function outcome(form, findings) {
	return findings.length === 0 ? {
		result: "pass",
		form,
		findings: []
	} : {
		result: "fail",
		form,
		findings
	};
}
function unidentified(form, reason) {
	return {
		result: "unidentified-form",
		form,
		reason,
		findings: []
	};
}
// src/fixture-tests.ts
var expectableRules = new Set(rules);
var FILE_MEMBERS = ["form", "cases"];
var CASE_MEMBERS = [
	"name",
	"values",
	"expect"
];
var VIOLATION_MEMBERS = ["field", "rule"];
var CHECK_VIOLATION_MEMBERS = [
	"field",
	"rule",
	"check"
];
function caseFiles(path) {
	if (!statSync(path).isDirectory()) return [path];
	const files = readdirSync(path).filter((name) => name.endsWith(".yaml") && statSync(join(path, name)).isFile()).sort().map((name) => join(path, name));
	if (files.length === 0) throw new Error(`${path} has no case files`);
	return files;
}
function runFixtureTests(forms, files) {
	const findings = [];
	let count = 0;
	for (const file of files) {
		const read = readCaseFile(forms, file, readFileSync(file, "utf8"));
		findings.push(...read.invalid);
		if (read.form === void 0) continue;
		for (const item of read.cases) {
			count++;
			const draft = checkDraft(forms, read.form, item.values);
			if (draft.result === "unidentified-form") throw new Error(`the issue written for case ${item.name} names no form`);
			const actual = draft.result === "pass" ? "pass" : draft.findings;
			if (!sameOutcome(item.expected, actual)) findings.push({
				type: "difference",
				file,
				case: item.name,
				expected: item.expected,
				actual
			});
		}
	}
	return findings.length === 0 ? {
		result: "pass",
		cases: count,
		findings: []
	} : {
		result: "fail",
		cases: count,
		findings
	};
}
function readCaseFile(forms, file, source) {
	const invalid = [];
	const report = (path, reason, message) => invalid.push({
		type: "invalid-case-file",
		file,
		path: formatPath(path),
		reason,
		message
	});
	const none = () => ({
		cases: [],
		invalid
	});
	const document = parseYamlDocument(source, new import_dist.LineCounter());
	if (document.errors.length > 0) {
		const error = document.errors[0];
		report([], "yaml-syntax", error?.message.split("\n")[0] ?? "invalid YAML");
		return none();
	}
	let root;
	try {
		root = document.toJS();
	} catch (error) {
		report([], "yaml-syntax", error instanceof Error ? error.message : String(error));
		return none();
	}
	if (!isRecord(root)) {
		report([], "wrong-type", "a case file is a mapping");
		return none();
	}
	if (!members(root, [], FILE_MEMBERS, report)) return none();
	const formId = root.form;
	if (typeof formId !== "string") {
		report(["form"], "wrong-type", "`form` is a form ID");
		return none();
	}
	const definition = forms.get(formId);
	if (definition === void 0) {
		report(["form"], "unknown-form", `no form definition declares ${formId}`);
		return none();
	}
	const list = root.cases;
	if (!Array.isArray(list)) {
		report(["cases"], "wrong-type", "`cases` is a sequence");
		return none();
	}
	if (list.length === 0) {
		report(["cases"], "no-cases", "`cases` has no case");
		return none();
	}
	const declared = new Set(fieldNames(definition));
	const names = /* @__PURE__ */ new Set();
	const cases = [];
	for (const [index, item] of list.entries()) {
		const at = ["cases", index];
		const before = invalid.length;
		if (!isRecord(item)) {
			report(at, "wrong-type", "a case is a mapping");
			continue;
		}
		if (!members(item, at, CASE_MEMBERS, report)) continue;
		const { name, values, expect } = item;
		if (typeof name !== "string" || name.trim() === "") report([...at, "name"], "wrong-type", "`name` is a non-empty string");
		else if (names.has(name)) report([...at, "name"], "duplicate-name", `two cases are named ${name}`);
		else names.add(name);
		if (!isRecord(values)) report([...at, "values"], "wrong-type", "`values` is a mapping");
		const expected = readExpectation(expect, [...at, "expect"], declared, report);
		if (invalid.length > before || expected === void 0) continue;
		cases.push({
			name,
			values: copy(values),
			expected
		});
	}
	return {
		form: formId,
		cases,
		invalid
	};
}
function readExpectation(expect, at, fieldNames, report) {
	if (expect === "pass") return "pass";
	if (!Array.isArray(expect)) {
		report(at, "wrong-type", "`expect` is `pass` or a sequence of violations");
		return;
	}
	if (expect.length === 0) {
		report(at, "empty-expectation", "an empty `expect` is written `pass`");
		return;
	}
	const found = [];
	const seen = /* @__PURE__ */ new Set();
	let valid = true;
	for (const [index, item] of expect.entries()) {
		const path = [...at, index];
		if (!isRecord(item)) {
			report(path, "wrong-type", "a violation is a mapping");
			valid = false;
			continue;
		}
		if (!members(item, path, item.rule === "check" ? CHECK_VIOLATION_MEMBERS : VIOLATION_MEMBERS, report)) {
			valid = false;
			continue;
		}
		const { field, rule, check } = item;
		if (typeof field !== "string") {
			report([...path, "field"], "wrong-type", "`field` is a field name");
			valid = false;
			continue;
		}
		if (typeof rule !== "string") {
			report([...path, "rule"], "wrong-type", "`rule` is a rule identifier");
			valid = false;
			continue;
		}
		if (!expectableRules.has(rule)) {
			report([...path, "rule"], "unknown-rule", `a draft reports no rule ${rule}`);
			valid = false;
			continue;
		}
		if (rule !== "unknown-field" && !fieldNames.has(field)) {
			report([...path, "field"], "unknown-field", `the form has no field ${field}`);
			valid = false;
			continue;
		}
		if (rule === "unknown-field" && fieldNames.has(field)) {
			report([...path, "field"], "unknown-field", `${field} is a field of the form, which unknown-field never names`);
			valid = false;
			continue;
		}
		if (rule === "check" && typeof check !== "string") {
			report([...path, "check"], "wrong-type", "`check` is a check name");
			valid = false;
			continue;
		}
		const key = JSON.stringify([
			field,
			rule,
			check
		]);
		if (seen.has(key)) {
			report(path, "duplicate-violation", rule === "check" ? `${field}, ${rule}, and ${check} are listed twice` : `${field} and ${rule} are listed twice`);
			valid = false;
			continue;
		}
		seen.add(key);
		found.push(rule === "check" ? {
			type: "violation",
			field,
			rule,
			check
		} : {
			type: "violation",
			field,
			rule
		});
	}
	return valid ? found : void 0;
}
function members(value, at, allowed, report) {
	let ok = true;
	for (const name of allowed) if (!Object.hasOwn(value, name)) {
		report(at, "missing-member", `\`${name}\` is missing`);
		ok = false;
	}
	for (const name of Object.keys(value)) if (!allowed.includes(name)) {
		report([...at, name], "unexpected-member", `\`${name}\` is not a member`);
		ok = false;
	}
	return ok;
}
function sameOutcome(expected, actual) {
	if (expected === "pass" || actual === "pass") return expected === actual;
	if (expected.length !== actual.length) return false;
	const sorted = (findings) => findings.map(findingKey).sort();
	const [a, b] = [sorted(expected), sorted(actual)];
	return a.every((key, index) => key === b[index]);
}
function findingKey(finding) {
	return JSON.stringify(Object.entries(finding).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}
function copy(values) {
	const result = Object.create(null);
	for (const name of Object.keys(values)) result[name] = values[name];
	return result;
}
// src/job-summary.ts
var MAX_LISTED_FINDINGS = 1e3;
function escapeText(text) {
	let escaped = "";
	for (const char of text) escaped += /[A-Za-z0-9 ]/.test(char) ? char : `&#${char.codePointAt(0)};`;
	return escaped;
}
function quoted(value) {
	return escapeText(JSON.stringify(value) ?? "null");
}
function describeFinding$1(finding) {
	if (finding.type === "unread-text") return "Text before the first section, which belongs to no field";
	const { type: _, ...rest } = finding;
	return Object.entries(rest).map(([key, value]) => `${escapeText(key)} ${quoted(value)}`).join(", ");
}
function formatJobSummary(output, lintErrors = []) {
	const lines = ["## Issue check", ""];
	const form = output.result === "could-not-run" || output.form === null ? "" : ` Form: ${quoted(output.form)}.`;
	switch (output.result) {
		case "pass":
			lines.push(`**Pass.**${form} The issue satisfies its form's rules.`);
			break;
		case "unidentified-form":
			lines.push({
				"no-data-block": "**Unidentified form** (`no-data-block`). The body has neither a data block nor a `### Form ID` section, so no form is identified. It was not checked, and it is not a pass.",
				"invalid-form-id-section": "**Unidentified form** (`invalid-form-id-section`). The body has no data block, and the text after its last `### Form ID` line is not a form ID, so no form is identified. It was not checked, and it is not a pass.",
				"unknown-form": `**Unidentified form** (\`unknown-form\`).${form} No form definition declares this form ID. The issue was not checked, and it is not a pass.`
			}[output.reason]);
			break;
		case "fail": {
			lines.push(`**Fail.**${form} ${output.findings.length} finding(s).`, "", "| Finding | Details |", "| --- | --- |");
			for (const finding of output.findings.slice(0, MAX_LISTED_FINDINGS)) lines.push(`| ${escapeText(finding.type)} | ${describeFinding$1(finding)} |`);
			const unlisted = output.findings.length - MAX_LISTED_FINDINGS;
			if (unlisted > 0) lines.push("", `${unlisted} more finding(s) are not listed here; the run's log has every one.`);
			break;
		}
		case "could-not-run": lines.push(`**Could not run.** ${escapeText(output.message)}`, ...lintErrors.length > 0 ? ["", ...lintErrors.map((line) => `- ${escapeText(line)}`)] : []);
	}
	lines.push("");
	return lines.join("\n");
}
// src/github-issue-form.ts
var InvalidIssueFormError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "InvalidIssueFormError";
	}
};
function readIssueForm(text) {
	let root;
	try {
		root = (0, import_dist.parse)(text, { version: "1.1" });
	} catch (error) {
		throw new InvalidIssueFormError(`not valid YAML: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
	}
	const body = root?.body;
	if (!Array.isArray(body)) throw new InvalidIssueFormError("`body` is not a sequence");
	return body.map((item, index) => {
		const where = `body[${index}]`;
		if (typeof item !== "object" || item === null) throw new InvalidIssueFormError(`${where} is not a mapping`);
		const { type, id, attributes, validations } = item;
		if (typeof type !== "string") throw new InvalidIssueFormError(`${where}.type is not a string`);
		if (id !== void 0 && typeof id !== "string") throw new InvalidIssueFormError(`${where}.id is not a string`);
		const attrs = attributes ?? {};
		const { label, options, multiple, render, value } = attrs;
		if (type !== "markdown" && typeof label !== "string") throw new InvalidIssueFormError(`${where}.attributes.label is not a string`);
		if (options !== void 0 && type === "dropdown" && !(Array.isArray(options) && options.every((option) => typeof option === "string"))) throw new InvalidIssueFormError(`${where}.attributes.options is not a sequence of strings`);
		const element = {
			type,
			options: type === "dropdown" ? options ?? [] : [],
			multiple: multiple === true,
			required: validations?.required === true
		};
		if (id !== void 0) element.id = id;
		if (typeof label === "string") element.label = label;
		if (render !== void 0) element.render = String(render);
		if (value !== void 0 && (type === "input" || type === "textarea")) {
			if (typeof value !== "string") throw new InvalidIssueFormError(`${where}.attributes.value is not a string`);
			element.value = value;
		}
		if (attrs.default !== void 0 && type === "dropdown") {
			const option = element.options[attrs.default];
			if (!Number.isInteger(attrs.default) || option === void 0) throw new InvalidIssueFormError(`${where}.attributes.default is not the index of an option`);
			element.defaultOption = option;
		}
		return element;
	});
}
var NotModeledError = class extends Error {
	reason;
	constructor(reason, message) {
		super(message);
		this.reason = reason;
		this.name = "NotModeledError";
	}
};
function modeledKind(element) {
	switch (element.type) {
		case "markdown": return null;
		case "input": return "text";
		case "textarea": return "text";
		case "dropdown": return element.multiple ? "multiple" : "single";
	}
	throw new NotModeledError("element-not-modeled", `a ${element.type} element is not modeled`);
}
function githubSection(element, input) {
	const kind = modeledKind(element);
	if (kind === null) return null;
	return `### ${element.label}\n\n${githubValue(element, kind, input)}`;
}
function githubValue(element, kind, input) {
	if (kind === "text") {
		if (Array.isArray(input)) throw new NotModeledError("cannot-enter", "options for a text element");
		const text = input ?? element.value ?? "";
		if (element.type === "input" && /[\n\r]/.test(text)) throw new NotModeledError("cannot-enter", "a line break in an input");
		if (element.type === "textarea" && element.render !== void 0) return codeBlock(element.render, normalizeFieldText(text, element.render));
		return text === "" ? NO_RESPONSE : text;
	}
	const selected = input ?? initialSelection(element, kind);
	if (!Array.isArray(selected)) throw new NotModeledError("cannot-enter", "text for a dropdown");
	for (const option of selected) if (!element.options.includes(option)) throw new NotModeledError("cannot-enter", `the dropdown has no option ${JSON.stringify(option)}`);
	if (new Set(selected).size !== selected.length) throw new NotModeledError("cannot-enter", "an option selected twice");
	if (kind === "single") {
		if (selected.length === 0 && element.defaultOption !== void 0) throw new NotModeledError("cannot-enter", "no option for a dropdown with a default, which cannot be cleared");
		if (selected.length === 0 && element.required) throw new NotModeledError("cannot-enter", "no option for a required dropdown, which is shown with its first option selected");
		if (selected.length > 1) throw new NotModeledError("cannot-enter", "more than one option for a single-selection dropdown");
		return selected[0] ?? NONE;
	}
	return selected.length === 0 ? NO_RESPONSE : selected.join(", ");
}
function initialSelection(element, kind) {
	if (element.defaultOption !== void 0) return [element.defaultOption];
	const first = element.options[0];
	if (kind === "single" && element.required && first !== void 0) return [first];
	return [];
}
var NO_RESPONSE = "_No response_";
var NONE = "None";
// src/parity.ts
function runParityTest(definitionsDir, forms, files) {
	const findings = [];
	const caseLists = /* @__PURE__ */ new Map();
	for (const file of files) {
		const read = readCaseFile(forms, file, readFileSync(file, "utf8"));
		for (const finding of read.invalid) if (finding.type === "invalid-case-file") findings.push(finding);
		if (read.form === void 0) continue;
		const lists = caseLists.get(read.form) ?? [];
		lists.push({
			file,
			cases: read.cases
		});
		caseLists.set(read.form, lists);
	}
	const result = {
		result: "pass",
		forms: 0,
		cases: 0,
		notWritable: 0,
		findings
	};
	for (const [formId, definition] of forms) {
		if (definition.emitIssueForm !== true) continue;
		const lists = caseLists.get(formId) ?? [];
		if (lists.every((list) => list.cases.length === 0)) {
			findings.push({
				type: "no-cases",
				form: formId
			});
			continue;
		}
		const file = join(issueFormDir(definitionsDir), issueFormFileName(formId));
		let elements;
		try {
			if (!existsSync(file) || !statSync(file).isFile()) throw new InvalidIssueFormError("the file does not exist");
			elements = readIssueForm(readFileSync(file, "utf8"));
		} catch (error) {
			if (!(error instanceof InvalidIssueFormError)) throw error;
			findings.push({
				type: "unreadable-issue-form",
				form: formId,
				file,
				message: error.message
			});
			continue;
		}
		result.forms++;
		const compared = result.cases;
		const byField = compareElements(definition, elements, formId, file, findings);
		for (const list of lists) for (const item of list.cases) {
			let sections;
			try {
				sections = writeSections(definition, item.values);
			} catch (error) {
				if (!(error instanceof UnwritableValueError)) throw error;
				result.notWritable++;
				continue;
			}
			result.cases++;
			findings.push(...compareSections(sections, byField, list.file, item.name));
		}
		if (result.cases === compared) findings.push({
			type: "no-cases",
			form: formId
		});
	}
	if (findings.length > 0) result.result = "fail";
	return result;
}
function compareElements(definition, elements, form, file, findings) {
	const report = (reason, id) => findings.push({
		type: "element",
		form,
		file,
		reason,
		id
	});
	const names = fieldsOf(definition).map((field) => field.name);
	const byField = /* @__PURE__ */ new Map();
	const order = [];
	for (const element of elements) {
		if (element.type === "markdown") continue;
		if (element.id === "form-id") continue;
		const id = element.id ?? null;
		if (id === null || !names.includes(id) || byField.has(id)) {
			report("unexpected", id);
			continue;
		}
		order.push(id);
		try {
			modeledKind(element);
			byField.set(id, element);
		} catch (error) {
			if (!(error instanceof NotModeledError)) throw error;
			report("not-modeled", id);
		}
	}
	for (const name of names) if (!order.includes(name)) report("missing", name);
	if (names.filter((name) => order.includes(name)).some((name, index) => order[index] !== name)) report("order", null);
	return byField;
}
function compareSections(sections, byField, file, name) {
	const found = [];
	for (const { field, value, text } of sections) {
		const element = byField.get(field.name);
		if (element === void 0) continue;
		const difference = {
			type: "difference",
			file,
			case: name,
			field: field.name,
			expected: text
		};
		let actual;
		try {
			actual = githubSection(element, input(field, value));
		} catch (error) {
			if (!(error instanceof NotModeledError)) throw error;
			found.push({
				...difference,
				actual: null,
				message: error.message
			});
			continue;
		}
		if (actual !== text) found.push({
			...difference,
			actual
		});
	}
	return found;
}
function input(field, value) {
	if (field.type === "text" || field.type === "comment") return value === null ? "" : String(value);
	if (value === null) return [];
	const chosen = Array.isArray(value) ? value : [value];
	return field.choices.filter((choice) => chosen.includes(choice.value)).map((choice) => choice.label);
}
// src/issue-check-command.ts
var exitStatus = {
	pass: 0,
	fail: 1,
	"could-not-run": 2,
	"unidentified-form": 3
};
var usage = [
	"usage: check-issue [--job-summary <file>] <definitions-dir> [<body-file>]",
	"       check-issue --draft <form-id> <definitions-dir> [<values-file>]",
	"       check-issue --cases <definitions-dir> <cases-path>",
	"       check-issue --parity <definitions-dir> <cases-path>"
].join("\n");
async function runIssueCheck(args, readInput = defaultReadInput, appendOutput = appendFileSync, options = {}) {
	const lintErrors = [];
	const jobSummary = { path: void 0 };
	const before = observedErrors().length;
	const settle = options.settle ?? ticks;
	let result = await run(args, readInput, lintErrors, jobSummary, settle);
	await settle();
	const raised = observedErrors().slice(before);
	if (raised.length > 0) {
		const message = `an unhandled rejection or uncaught exception was raised while the issue check ran, for example by work a custom check left behind: ${raised[0]}${raised.length > 1 ? ` (and ${raised.length - 1} more)` : ""}`;
		result = {
			status: exitStatus["could-not-run"],
			output: {
				result: "could-not-run",
				message
			},
			summary: [...lintErrors, `could-not-run: ${message}`]
		};
	}
	if (jobSummary.path === void 0) return result;
	try {
		appendOutput(jobSummary.path, formatJobSummary(result.output, lintErrors));
		return result;
	} catch (error) {
		const message = `the job summary cannot be written: ${error instanceof Error ? error.message : String(error)}`;
		return {
			status: exitStatus["could-not-run"],
			output: {
				result: "could-not-run",
				message
			},
			summary: [...lintErrors, `could-not-run: ${message}`]
		};
	}
}
async function run(args, readInput, summary, jobSummary, settle) {
	try {
		const { values: options, positionals, tokens } = parseArgs({
			args,
			options: {
				draft: { type: "string" },
				cases: { type: "boolean" },
				parity: { type: "boolean" },
				"job-summary": { type: "string" }
			},
			allowPositionals: true,
			strict: true,
			tokens: true
		});
		const [definitionsDir, inputPath = "-"] = positionals;
		const optionNames = tokens.flatMap((token) => token.kind === "option" ? [token.name] : []);
		const modes = optionNames.filter((name) => name !== "job-summary").length;
		const jobSummaries = optionNames.length - modes;
		jobSummary.path = jobSummaries === 1 && modes === 0 ? options["job-summary"] : void 0;
		if (definitionsDir === void 0 || positionals.length > 2 || modes > 1 || jobSummaries > 1 || jobSummaries === 1 && modes === 1 || (options.cases === true || options.parity === true) && positionals.length !== 2) throw new Error(usage);
		const forms = await loadDefinitions(definitionsDir, summary, settle);
		if (options.cases === true) {
			const output = runFixtureTests(forms, caseFiles(inputPath));
			return {
				status: exitStatus[output.result],
				output,
				summary: [...summary, ...describeFixtures(output)]
			};
		}
		if (options.parity === true) {
			const output = runParityTest(definitionsDir, forms, caseFiles(inputPath));
			return {
				status: exitStatus[output.result],
				output,
				summary: [...summary, ...describeParity(output)]
			};
		}
		const input = readInput(inputPath);
		const output = options.draft === void 0 ? checkBody(forms, input) : checkDraft(forms, options.draft, parseValues(input));
		return {
			status: exitStatus[output.result],
			output,
			summary: [...summary, ...describe(output)]
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			status: exitStatus["could-not-run"],
			output: {
				result: "could-not-run",
				message
			},
			summary: [...summary, `could-not-run: ${message}`]
		};
	}
}
function jobSummaryPathOf(args) {
	try {
		const { values, tokens } = parseArgs({
			args,
			options: {
				draft: { type: "string" },
				cases: { type: "boolean" },
				parity: { type: "boolean" },
				"job-summary": { type: "string" }
			},
			allowPositionals: true,
			strict: true,
			tokens: true
		});
		const names = tokens.flatMap((token) => token.kind === "option" ? [token.name] : []);
		return names.length === 1 && names[0] === "job-summary" ? values["job-summary"] : void 0;
	} catch {
		return;
	}
}
function defaultReadInput(path) {
	return readFileSync(path === "-" ? 0 : path, "utf8");
}
async function loadDefinitions(dir, summary, settle) {
	if (!statSync(dir).isDirectory()) throw new Error(`${dir} is not a directory`);
	const { findings, forms, checks } = await lintDefinitions(dir, { settle });
	const errors = findings.filter((finding) => finding.severity === "error");
	if (errors.length > 0) {
		summary.push(...errors.map(formatFinding));
		throw new Error(`the definitions in ${dir} have ${errors.length} lint error(s)`);
	}
	for (const [name, { run }] of checks) registerCheck(name, run);
	return forms;
}
function parseValues(text) {
	const parsed = parseStrictJson(text.trim());
	if (!parsed.ok) throw new Error(parsed.reason === "duplicate-member" ? `the values name ${JSON.stringify(parsed.name)} twice` : "the values are not valid JSON");
	const value = parsed.value;
	if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("the values are not a JSON object");
	return value;
}
function describe(output) {
	const form = output.form === null ? "" : ` (form ${JSON.stringify(output.form)})`;
	if (output.result === "unidentified-form") return [`unidentified-form: ${output.reason}${form}`];
	return [`${output.result}${form}`, ...output.findings.map((finding) => `  ${describeFinding(finding)}`)];
}
function describeFixtures(output) {
	const lines = output.findings.flatMap(describeFixtureFinding);
	const differences = output.findings.filter((finding) => finding.type === "difference").length;
	const invalid = output.findings.length - differences;
	lines.push(`${output.result}: ${output.cases} case(s) run, ${differences} difference(s), ${invalid} invalid case file finding(s)`);
	return lines;
}
function describeParity(output) {
	const lines = output.findings.flatMap(describeParityFinding);
	lines.push(`${output.result}: ${output.forms} form(s) and ${output.cases} case(s) compared, ${output.notWritable} case(s) with values the form site cannot write, ${output.findings.length} finding(s)`);
	return lines;
}
function describeParityFinding(finding) {
	switch (finding.type) {
		case "invalid-case-file": return [`${finding.file}: ${finding.path}: ${finding.reason}: ${finding.message}`];
		case "no-cases": return [`form ${JSON.stringify(finding.form)} emits an issue form but has no case to compare`];
		case "unreadable-issue-form": return [`${finding.file}: cannot be read: ${finding.message}`];
		case "element": return [`${finding.file}: element ${finding.reason}${finding.id === null ? "" : ` ${JSON.stringify(finding.id)}`}`];
		case "difference": return [
			`${finding.file}: case ${JSON.stringify(finding.case)}: field ${JSON.stringify(finding.field)} differs`,
			`  form site: ${JSON.stringify(finding.expected)}`,
			finding.actual === null ? `  GitHub: cannot be entered: ${finding.message}` : `  GitHub:    ${JSON.stringify(finding.actual)}`
		];
	}
}
function describeFixtureFinding(finding) {
	if (finding.type === "invalid-case-file") return [`${finding.file}: ${finding.path}: ${finding.reason}: ${finding.message}`];
	const { expected, actual } = finding;
	const lines = (label, value) => value === "pass" ? [`  ${label}: pass`] : [`  ${label}:`, ...value.map((item) => `    ${describeFinding(item)}`)];
	return [
		`${finding.file}: case ${JSON.stringify(finding.case)} differs`,
		...lines("expected", expected),
		...lines("actual", actual)
	];
}
function describeFinding(finding) {
	const { type, ...rest } = finding;
	if (Object.keys(rest).length === 0) return type;
	return `${type}: ${Object.entries(rest).map(([key, value]) => `${key} ${JSON.stringify(value)}`).join(", ")}`;
}
// src/check-issue.ts
globalThis.console = new Console({
	stdout: process.stderr,
	stderr: process.stderr
});
installGuard();
var printed = false;
var settling = false;
function print(status, output, summary) {
	printed = true;
	process.stdout.write(`${JSON.stringify(output)}\n`);
	for (const line of summary) process.stderr.write(`${line}\n`);
	process.exitCode = status;
}
process.on("beforeExit", () => {
	if (printed || settling || isLoading()) return;
	const message = "the issue check ended before it reached a result";
	print(2, {
		result: "could-not-run",
		message
	}, [`could-not-run: ${message}`]);
});
process.on("exit", (code) => {
	if (printed) return;
	const message = `the process was ended with exit status ${code} before the issue check printed its result; a custom check may have called process.exit`;
	const output = {
		result: "could-not-run",
		message
	};
	const path = jobSummaryPathOf(process.argv.slice(2));
	if (path !== void 0) try {
		appendFileSync(path, formatJobSummary(output));
	} catch {}
	print(exitStatus["could-not-run"], output, [`could-not-run: ${message}`]);
});
var { status, output, summary } = await runIssueCheck(process.argv.slice(2), void 0, void 0, { settle: () => {
	settling = true;
	return untilIdle();
} });
print(status, output, summary);
export {};

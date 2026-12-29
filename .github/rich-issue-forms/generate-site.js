import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, watch, writeFileSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { B as DefinitionError, H as pagesLeadingToForm, K as checksOf, L as message, U as placePages, _ as issueFormDir, c as installGuard, ct as localize, d as onObservedError, et as descriptionHtml, g as emittedFiles, h as compareEmittedFiles, n as lintDefinitions, ot as defaultText, p as untilIdle, rt as formTitle, s as guardExit, st as localesOf, t as formatFinding, tt as escapeHtml } from "./shared.js";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
// src/emit-issue-forms.ts
async function emitIssueForms(inputDir, options = {}) {
	const { findings, forms } = await lintDefinitions(inputDir, options);
	const errors = findings.filter((finding) => finding.severity === "error");
	if (errors.length > 0) throw new DefinitionError(errors.map(formatFinding).join("\n"));
	const emitted = emittedFiles(forms);
	const differences = compareEmittedFiles(inputDir, emitted, true);
	const blocked = differences.filter((d) => d.kind === "not-emitted");
	if (blocked.length > 0) throw new DefinitionError(blocked.map((d) => `${d.file}: not written by rich-issue-forms; rename or remove it to write the file that "${d.emitted?.formId}" emits there`).join("\n"));
	const result = {
		written: [],
		removed: [],
		unchanged: []
	};
	const dir = issueFormDir(inputDir);
	for (const { name, text } of emitted) {
		const file = join(dir, name);
		if (differences.some((d) => d.file === file)) {
			mkdirSync(dir, { recursive: true });
			writeFileSync(file, text);
			result.written.push(file);
		} else result.unchanged.push(file);
	}
	for (const { kind, file } of differences) {
		if (kind !== "orphaned") continue;
		unlinkSync(file);
		result.removed.push(file);
	}
	return result;
}
// src/new-issue.ts
var OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
var NAME = /^[A-Za-z0-9._-]{1,100}$/;
var RepositoryError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "RepositoryError";
	}
};
function parseRepository(text) {
	const parts = text.split("/");
	const [owner, name] = parts;
	if (parts.length !== 2 || owner === void 0 || name === void 0 || !OWNER.test(owner) || !NAME.test(name) || name === "." || name === "..") throw new RepositoryError(`"${text}" is not a repository in the form <owner>/<name>`);
	return {
		owner,
		name
	};
}
function repositoryFromRemote(url) {
	const match = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url.trim());
	if (match?.[1] === void 0) throw new RepositoryError("the remote is not a github.com repository");
	return parseRepository(match[1]);
}
// src/menu-map.ts
function menuMap(site, forms) {
	const { defaultLocale } = site;
	const placed = placePages(site);
	const locales = /* @__PURE__ */ new Set([defaultLocale]);
	const text = (value) => {
		for (const locale of localesOf(value, defaultLocale)) locales.add(locale);
		return value;
	};
	const labels = new Map([[site.top, site.top.title], ...placed.flatMap(({ page }) => page.choices.flatMap((choice) => choice.page === void 0 ? [] : [[choice.page, choice.label]]))]);
	const labelOf = (page) => text(labels.get(page) ?? page.title);
	const parents = new Map([...forms.keys()].map((formId) => [formId, placed.map(({ page }) => page).filter((page) => page.choices.some(({ form }) => form === formId))]));
	const formHref = (formId) => `/forms/${formId}/`;
	const pageNode = ({ path, page }) => ({
		kind: "page",
		href: `/${path.map((segment) => `${segment}/`).join("")}`,
		label: labelOf(page),
		choices: page.choices.flatMap((choice) => {
			if (choice.form !== void 0) {
				const others = parents.get(choice.form) ?? [];
				return {
					kind: "form",
					formId: choice.form,
					href: formHref(choice.form),
					label: text(choice.label),
					alsoIn: others.filter((other) => other !== page).map(labelOf)
				};
			}
			const target = placed.find((place) => place.page === choice.page);
			return target === void 0 ? [] : pageNode(target);
		})
	});
	const [top] = placed;
	if (top === void 0) throw new Error("unreachable: no top page");
	return {
		defaultLocale,
		top: pageNode(top),
		unlisted: [...forms.values()].filter(({ formId }) => parents.get(formId)?.length === 0).map((definition) => ({
			kind: "form",
			formId: definition.formId,
			href: formHref(definition.formId),
			label: formTitle(definition) === definition.formId ? definition.formId : text(definition.title ?? definition.formId),
			alsoIn: []
		})),
		locales: [...locales]
	};
}
// src/preview-comments.ts
var KEYS = [
	"path",
	"part",
	"label",
	"form",
	"formPage",
	"field",
	"menuPage",
	"comment"
];
var REQUIRED = [
	"path",
	"part",
	"label",
	"comment"
];
function parseComment(text) {
	let value;
	try {
		value = JSON.parse(text);
	} catch {
		return;
	}
	if (typeof value !== "object" || value === null) return void 0;
	const comment = {};
	for (const key of KEYS) {
		const part = value[key];
		if (typeof part === "string" && part.trim() !== "") comment[key] = part;
		else if (part !== void 0 || REQUIRED.includes(key)) return void 0;
	}
	return comment;
}
function commentFile(path) {
	appendFileSync(path, "");
	let id = readFileSync(path, "utf8").split("\n").length - 1;
	return (comment) => {
		const line = JSON.stringify({
			id: id + 1,
			...comment
		});
		appendFileSync(path, `${line}\n`);
		id += 1;
		return line;
	};
}
var MENU_MAP_PATH = "/_preview/menu";
var PREVIEW_NOTICE_ID = "rich-issue-forms-preview";
var MENU_MAP_DATA_ID = "rich-issue-forms-menu-map";
// src/page-header.ts
function trailHtml(trail, current, locale) {
	if (trail === void 0) return "";
	const links = trail.pages.map(({ title, href }) => {
		const text = localize(title, locale, trail.defaultLocale);
		return `<li><a href="${escapeHtml(href)}">${escapeHtml(text)}</a></li>`;
	});
	return `<nav class="rif-trail" aria-label="${escapeHtml(message("trail", locale))}"><ol>${links.join("")}<li><span aria-current="page">${escapeHtml(current)}</span></li></ol></nav>`;
}
// src/site-generator.ts
var ASSETS_DIR = "_assets";
var RUNTIME_SCRIPT = "form-site.js";
var RUNTIME_STYLES = "form-site.css";
var RUNTIME_LICENSES = "licenses.txt";
var CHECKS_ASSETS_DIR = "checks";
function pageHtml(root, lang, title, description, data) {
	const json = JSON.stringify(data).replaceAll("<", "\\u003c");
	const intro = description === void 0 ? "" : `\n${descriptionHtml(description)}`;
	const trail = trailHtml(data.trail, title, lang);
	const formArea = data.kind === "form" ? `\n<div class="rif-form rif-loading" aria-busy="true"></div>` : "";
	return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${root}${ASSETS_DIR}/${RUNTIME_STYLES}">
<script type="module" src="${root}${ASSETS_DIR}/${RUNTIME_SCRIPT}"><\/script>
</head>
<body>
<main id="form-site">
<div class="rif-guide">${trail === "" ? "" : `\n${trail}`}
<header class="rif-header"><h1 class="rif-title">${escapeHtml(title)}</h1></header>${intro}
</div>
<div class="rif-work">${formArea}
</div>
</main>
<script type="application/json" id="form-site-data">${json}<\/script>
</body>
</html>
`;
}
function nonBlank(text) {
	return text === void 0 || text.trim() === "" ? void 0 : text;
}
function collectStrings(page, into) {
	into.push(page.title, page.description);
	for (const choice of page.choices) {
		into.push(choice.label);
		if (choice.description !== void 0) into.push(choice.description);
		if (choice.page !== void 0) collectStrings(choice.page, into);
	}
}
async function generateSite({ inputDir, outDir, runtimeDir, repository: target, settle }) {
	const repository = typeof target === "string" ? parseRepository(target) : target;
	const { findings, site, forms, checks } = await lintDefinitions(inputDir, { settle });
	const errors = findings.filter((finding) => finding.severity === "error");
	if (errors.length > 0 || site === void 0) throw new DefinitionError(errors.map(formatFinding).join("\n"));
	const pages = [];
	const strings = [];
	collectStrings(site.top, strings);
	const others = new Set(strings.flatMap((text) => localesOf(text, site.defaultLocale)));
	others.delete(site.defaultLocale);
	const locales = [site.defaultLocale, ...[...others].sort()];
	const trailOf = (root, leading) => leading.length === 0 ? void 0 : {
		defaultLocale: site.defaultLocale,
		pages: leading.map(({ path, page }) => ({
			title: page.title,
			href: `${root}${path.map((segment) => `${segment}/`).join("")}`
		}))
	};
	const placed = placePages(site);
	for (const { path, page, ancestors } of placed) {
		const root = "../".repeat(path.length);
		const data = {
			kind: "navigation",
			trail: trailOf(root, ancestors),
			defaultLocale: site.defaultLocale,
			locales,
			title: page.title,
			description: page.description,
			choices: page.choices.map((choice) => {
				let href;
				if (choice.page?.id !== void 0) href = `${choice.page.id}/`;
				else if (choice.form !== void 0 && forms.has(choice.form)) href = `${root}forms/${choice.form}/`;
				else throw new Error(`unreachable: choice targets "${choice.form}"`);
				return {
					label: choice.label,
					description: choice.description,
					href
				};
			})
		};
		const title = localize(page.title, site.defaultLocale, site.defaultLocale);
		const description = localize(page.description, site.defaultLocale, site.defaultLocale);
		pages.push({
			path,
			html: pageHtml(root, site.defaultLocale, title, description, data)
		});
	}
	const published = /* @__PURE__ */ new Map();
	for (const [formId, definition] of forms) {
		const used = checksOf(definition).map((name) => {
			const check = checks.get(name);
			if (check === void 0) throw new Error(`unreachable: check "${name}"`);
			published.set(name, check.file);
			return {
				name,
				url: `../../${ASSETS_DIR}/${CHECKS_ASSETS_DIR}/${name}.js`
			};
		});
		const html = pageHtml("../../", definition.defaultLocale, formTitle(definition), nonBlank(defaultText(definition.description)), {
			kind: "form",
			trail: trailOf("../../", pagesLeadingToForm(placed, formId)),
			definition,
			repository,
			checks: used
		});
		pages.push({
			path: ["forms", formId],
			html
		});
	}
	mkdirSync(outDir, { recursive: true });
	if (readdirSync(outDir).length > 0) throw new Error(`${outDir} is not empty`);
	for (const { path, html } of pages) {
		const dir = join(outDir, ...path);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "index.html"), html);
	}
	for (const file of [
		RUNTIME_SCRIPT,
		RUNTIME_STYLES,
		RUNTIME_LICENSES
	]) cpSync(join(runtimeDir, file), join(outDir, ASSETS_DIR, file));
	if (published.size > 0) {
		const dir = join(outDir, ASSETS_DIR, CHECKS_ASSETS_DIR);
		mkdirSync(dir, { recursive: true });
		for (const [name, file] of published) copyFileSync(file, join(dir, `${name}.js`));
	}
	return {
		site,
		forms
	};
}
// src/preview.ts
var PAGE_FILES = {
	"/_preview/page.js": "preview-page.js",
	"/_preview/page.css": "preview-page.css"
};
var MAX_COMMENT_LENGTH = 2e4;
var SETTLE_MS = 100;
var CONTENT_TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json"
};
function isDefinitionChange(relativePath) {
	if (relativePath === null) return true;
	const path = relativePath.split(sep).join("/");
	return path === "site" || path.startsWith(`site/`) || path === "data" || path.startsWith(`data/`) || path === "checks" || path.startsWith(`checks/`) || path === "schemas" || path.startsWith(`schemas/`);
}
function previewAdditions(repository, build, takesComments = false) {
	return `<p id="${PREVIEW_NOTICE_ID}" data-build="${build}"${takesComments ? " data-takes-comments" : ""}>Local preview. ${completionNotice(repository)}</p>
<link rel="stylesheet" href="/_preview/page.css">
<script type="module" src="/_preview/page.js"><\/script>
`;
}
function completionNotice(repository) {
	if (repository === void 0) return "Completing a form shows the issue it writes. Nothing is sent to GitHub.";
	const { owner, name } = parseRepository(repository);
	const issues = `https://github.com/${owner}/${name}/issues`;
	return `Completing a form opens the real new-issue page of <a href="${escapeHtml(issues)}">${escapeHtml(`${owner}/${name}`)}</a> on GitHub; the issue is created only if you submit it there.`;
}
function addToPage(html, additions) {
	const at = html.indexOf("<body>");
	if (at < 0) return additions + html;
	const end = at + 6;
	return `${html.slice(0, end)}\n${additions}${html.slice(end)}`;
}
var SITE_STYLES = `/${ASSETS_DIR}/${RUNTIME_STYLES}`;
function errorPage(error) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Definition errors</title>
<link rel="stylesheet" href="${SITE_STYLES}">
</head>
<body>
<main id="form-site">
<div class="rif-guide">
<header class="rif-header"><h1 class="rif-title">The form site cannot be generated</h1></header>
<p class="rif-description">Fix these definition errors; this page reloads when the definitions change.</p>
</div>
<div class="rif-work">
<section class="rif-outcome rif-outcome-failed" role="alert"><pre class="rif-outcome-detail">${escapeHtml(error)}</pre></section>
</div>
</main>
</body>
</html>
`;
}
function menuMapPage(menu) {
	const json = JSON.stringify(menu).replaceAll("<", "\\u003c");
	return `<!doctype html>
<html lang="${escapeHtml(menu.defaultLocale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Menu map</title>
<link rel="stylesheet" href="${SITE_STYLES}">
</head>
<body>
<main class="rifp-menu-map"></main>
<script type="application/json" id="${MENU_MAP_DATA_ID}">${json}<\/script>
</body>
</html>
`;
}
var NEW_ISSUE_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>New issue</title>
<link rel="stylesheet" href="${SITE_STYLES}">
</head>
<body>
<main class="rifp-new-issue"></main>
</body>
</html>
`;
async function startPreview(options) {
	const { inputDir, runtimeDir, repository, port, comments, log } = options;
	if (repository !== void 0) parseRepository(repository);
	const addComment = comments === void 0 ? void 0 : commentFile(comments);
	const workDir = mkdtempSync(join(tmpdir(), "rich-issue-forms-preview-"));
	let build = 0;
	let siteDir;
	let menu;
	let error;
	const clients = /* @__PURE__ */ new Set();
	onObservedError((description) => log(`A custom check raised an error after it was loaded: ${description}`));
	let queue = Promise.resolve();
	function regenerate() {
		queue = queue.then(regenerateNow);
		return queue;
	}
	async function regenerateNow() {
		build += 1;
		const outDir = join(workDir, String(build));
		const previous = siteDir;
		try {
			const { site, forms } = await generateSite({
				inputDir,
				outDir,
				runtimeDir,
				repository: repository ?? { newIssuePage: "/_preview/new-issue" }
			});
			menu = menuMap(site, forms);
			siteDir = outDir;
			error = void 0;
			log(`Regenerated the form site (build ${build}).`);
		} catch (caught) {
			rmSync(outDir, {
				recursive: true,
				force: true
			});
			siteDir = void 0;
			error = caught instanceof Error ? caught.message : String(caught);
			log(`The form site cannot be generated (build ${build}):\n${error}`);
		}
		if (previous !== void 0) rmSync(previous, {
			recursive: true,
			force: true
		});
		for (const client of clients) client.write(`data: ${build}\n\n`);
	}
	let watcher;
	let timer;
	try {
		await regenerate();
		watcher = watch(inputDir, { recursive: true }, (_event, filename) => {
			if (!isDefinitionChange(filename)) return;
			clearTimeout(timer);
			timer = setTimeout(() => void regenerate(), SETTLE_MS);
		});
		watcher.on("error", (watchError) => {
			log(`Watching ${inputDir} failed: ${watchError.message}`);
		});
	} catch (caught) {
		rmSync(workDir, {
			recursive: true,
			force: true
		});
		throw caught;
	}
	const server = createServer((request, response) => {
		try {
			handle(request, response);
		} catch (caught) {
			log(`Could not answer ${request.url}: ${caught instanceof Error ? caught.message : caught}`);
			if (response.headersSent) response.destroy();
			else response.writeHead(500).end();
		}
	});
	let hosts = /* @__PURE__ */ new Set();
	function receiveComment(request, response) {
		if (request.headers.origin !== `http://${request.headers.host}`) {
			response.writeHead(403).end();
			return;
		}
		let text = "";
		request.setEncoding("utf8");
		request.on("data", (part) => {
			text += part;
			if (text.length > MAX_COMMENT_LENGTH) request.destroy();
		});
		request.on("end", () => {
			const comment = parseComment(text);
			if (comment === void 0 || addComment === void 0) {
				response.writeHead(400).end();
				return;
			}
			try {
				log(`Comment: ${addComment(comment)}`);
				response.writeHead(204).end();
			} catch (caught) {
				log(`Could not write to ${comments}: ${caught instanceof Error ? caught.message : caught}`);
				response.writeHead(500).end();
			}
		});
	}
	function handle(request, response) {
		response.setHeader("Cache-Control", "no-store");
		if (!hosts.has(request.headers.host ?? "")) {
			response.writeHead(403).end();
			return;
		}
		if (request.url === "/_preview/comments" && request.method === "POST") {
			receiveComment(request, response);
			return;
		}
		if (request.method !== "GET" && request.method !== "HEAD") {
			response.writeHead(405, { Allow: "GET, HEAD" }).end();
			return;
		}
		const url = new URL(request.url ?? "/", "http://preview");
		let pathname;
		try {
			pathname = decodeURIComponent(url.pathname);
		} catch {
			response.writeHead(400).end();
			return;
		}
		if (pathname === "/_preview/events") {
			response.writeHead(200, { "Content-Type": "text/event-stream" });
			response.write(`data: ${build}\n\n`);
			clients.add(response);
			request.on("close", () => clients.delete(response));
			return;
		}
		const pageFile = PAGE_FILES[pathname];
		if (pageFile !== void 0) {
			const type = CONTENT_TYPES[extname(pageFile)];
			const contents = readFileSync(join(runtimeDir, pageFile));
			response.writeHead(200, { "Content-Type": type }).end(contents);
			return;
		}
		const additions = previewAdditions(repository, build, addComment !== void 0);
		if (siteDir === void 0 && pathname === SITE_STYLES) {
			let styles;
			try {
				styles = readFileSync(join(runtimeDir, RUNTIME_STYLES));
			} catch {
				response.writeHead(404).end();
				return;
			}
			response.writeHead(200, { "Content-Type": CONTENT_TYPES[".css"] }).end(styles);
			return;
		}
		if (siteDir === void 0) {
			response.writeHead(500, { "Content-Type": CONTENT_TYPES[".html"] }).end(addToPage(errorPage(error ?? ""), additions));
			return;
		}
		if (pathname === "/_preview/menu" && menu !== void 0) {
			response.writeHead(200, { "Content-Type": CONTENT_TYPES[".html"] }).end(addToPage(menuMapPage(menu), additions));
			return;
		}
		if (pathname === "/_preview/new-issue" && repository === void 0) {
			response.writeHead(200, { "Content-Type": CONTENT_TYPES[".html"] }).end(addToPage(NEW_ISSUE_PAGE, additions));
			return;
		}
		const file = resolve(siteDir, `.${pathname}`);
		if (pathname.includes("//") || file !== siteDir && !file.startsWith(siteDir + sep)) {
			response.writeHead(404).end();
			return;
		}
		let target = file;
		let stats = statSync(file, { throwIfNoEntry: false });
		if (stats?.isDirectory()) {
			if (!pathname.endsWith("/")) {
				response.writeHead(301, { Location: `${url.pathname}/${url.search}` }).end();
				return;
			}
			target = join(file, "index.html");
			stats = statSync(target, { throwIfNoEntry: false });
		}
		if (!stats?.isFile()) {
			response.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
			return;
		}
		const type = CONTENT_TYPES[extname(target)] ?? "application/octet-stream";
		const contents = readFileSync(target);
		response.writeHead(200, { "Content-Type": type }).end(extname(target) === ".html" ? addToPage(contents.toString("utf8"), additions) : contents);
	}
	try {
		await new Promise((resolveListen, rejectListen) => {
			server.once("error", rejectListen);
			server.listen(port, "127.0.0.1", () => {
				server.off("error", rejectListen);
				resolveListen();
			});
		});
	} catch (caught) {
		watcher?.close();
		clearTimeout(timer);
		rmSync(workDir, {
			recursive: true,
			force: true
		});
		throw caught;
	}
	const bound = server.address().port;
	hosts = /* @__PURE__ */ new Set([`127.0.0.1:${bound}`, `localhost:${bound}`]);
	if (bound === 80) {
		hosts.add("127.0.0.1");
		hosts.add("localhost");
	}
	return {
		url: `http://127.0.0.1:${bound}/`,
		get build() {
			return build;
		},
		get error() {
			return error;
		},
		regenerate,
		async close() {
			clearTimeout(timer);
			onObservedError(void 0);
			watcher?.close();
			for (const client of clients) client.end();
			clients.clear();
			server.closeAllConnections();
			await new Promise((done) => server.close(() => done()));
			rmSync(workDir, {
				recursive: true,
				force: true
			});
		}
	};
}
// src/generate-site.ts
var USAGE = `usage: generate-site <input-dir> <output-dir> [<owner>/<name>]
       generate-site --preview [--port <port>] [--comments <file>] <input-dir> [<owner>/<name>]
       generate-site --preview --show-issue [--port <port>] [--comments <file>] <input-dir>
       generate-site --issue-forms <input-dir>`;
function usage() {
	console.error(USAGE);
	process.exit(2);
}
var parsed;
function parse() {
	return parseArgs({
		options: {
			preview: {
				type: "boolean",
				default: false
			},
			"issue-forms": {
				type: "boolean",
				default: false
			},
			port: { type: "string" },
			comments: { type: "string" },
			"show-issue": {
				type: "boolean",
				default: false
			}
		},
		allowPositionals: true
	});
}
try {
	parsed = parse();
} catch {
	usage();
}
var { values, positionals } = parsed;
function originRepository(dir) {
	let remote;
	try {
		remote = execFileSync("git", [
			"-C",
			dir,
			"remote",
			"get-url",
			"origin"
		], {
			encoding: "utf8",
			stdio: [
				"ignore",
				"pipe",
				"pipe"
			]
		});
	} catch {
		throw new Error("no repository given, and the git remote origin cannot be read; pass <owner>/<name>");
	}
	const { owner, name } = repositoryFromRemote(remote);
	return `${owner}/${name}`;
}
var runtimeDir = fileURLToPath(new URL("./form-site/", import.meta.url));
var finished = () => {};
function guard() {
	installGuard();
	finished = guardExit(1, "the site generator", "finished");
}
function fail(error) {
	finished();
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
if (values["show-issue"] && !values.preview) usage();
if (values["issue-forms"]) {
	const [inputDir] = positionals;
	if (inputDir === void 0 || positionals.length !== 1 || values.preview || values.port !== void 0 || values.comments !== void 0) usage();
	guard();
	try {
		const { written, removed, unchanged } = await emitIssueForms(inputDir, { settle: untilIdle });
		for (const file of written) console.log(`wrote ${file}`);
		for (const file of removed) console.log(`removed ${file}`);
		for (const file of unchanged) console.log(`unchanged ${file}`);
		if (written.length + removed.length + unchanged.length === 0) console.log("no form emits an issue form or a metadata template");
		finished();
	} catch (error) {
		fail(error);
	}
} else if (!values.preview) {
	const [inputDir, outDir, repositoryArg] = positionals;
	if (inputDir === void 0 || outDir === void 0 || positionals.length > 3 || values.port !== void 0 || values.comments !== void 0) usage();
	guard();
	try {
		await generateSite({
			inputDir,
			outDir,
			runtimeDir,
			repository: repositoryArg ?? originRepository(inputDir),
			settle: untilIdle
		});
		finished();
	} catch (error) {
		fail(error);
	}
} else {
	const [inputDir, repositoryArg] = positionals;
	const port = values.port === void 0 ? 0 : Number(values.port);
	if (inputDir === void 0 || positionals.length > (values["show-issue"] ? 1 : 2) || !Number.isInteger(port) || port < 0 || port > 65535) usage();
	guard();
	try {
		const repository = values["show-issue"] ? void 0 : repositoryArg ?? originRepository(inputDir);
		const preview = await startPreview({
			inputDir,
			runtimeDir,
			repository,
			port,
			comments: values.comments,
			log: (message) => console.log(message)
		});
		console.log(`Previewing ${inputDir} at ${preview.url}`);
		console.log(`The menu map is at ${preview.url}${MENU_MAP_PATH.slice(1)}`);
		if (values.comments !== void 0) console.log(`Comments made on a page are added to ${values.comments}`);
		console.log(repository === void 0 ? "Completing a form shows the issue it writes. Nothing is sent to GitHub." : `Completing a form opens the real new-issue page of ${repository} on GitHub; the issue is created only if you submit it there.`);
		console.log("Press Ctrl+C to stop.");
		let stopping = false;
		const stop = () => {
			if (stopping) return;
			stopping = true;
			finished();
			preview.close().then(() => process.exit(0), fail);
		};
		for (const signal of [
			"SIGINT",
			"SIGTERM",
			"SIGHUP"
		]) process.on(signal, stop);
	} catch (error) {
		fail(error);
	}
}
export {};

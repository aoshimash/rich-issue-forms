// The local preview (SPEC 6.6): serves the form site generated from an input
// directory on localhost, regenerates it when a definition changes, and makes
// open pages reload. It also serves the menu map (src/menu-map.ts) and takes the
// form author's comments on a page (src/preview-comments.ts). What it adds to a
// page (the notice about the repository, and the script and styles of
// src/preview-page.ts) is added while serving, never written into the generated
// site, so a deployed form site never contains it.
import {
  type FSWatcher,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  watch,
} from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { escapeHtml } from "./html";
import { SCHEMAS_DIR } from "./json-schema";
import { CHECKS_DIR, onObservedError } from "./load-checks";
import { type MenuMap, menuMap } from "./menu-map";
import { parseRepository } from "./new-issue";
import { commentFile, parseComment } from "./preview-comments";
import {
  COMMENTS_PATH,
  EVENTS_PATH,
  MENU_MAP_DATA_ID,
  MENU_MAP_PATH,
  NEW_ISSUE_PATH,
  PREVIEW_NOTICE_ID,
} from "./preview-notice";
import { DATA_DIR } from "./reference-data";
import { SITE_DIR } from "./site-folders";
import { ASSETS_DIR, generateSite, RUNTIME_STYLES } from "./site-generator";

// The script and the styles of the additions, next to the form site runtime,
// and where the preview serves them.
export const PAGE_FILES: Record<string, string> = {
  "/_preview/page.js": "preview-page.js",
  "/_preview/page.css": "preview-page.css",
};

const MAX_COMMENT_LENGTH = 20_000;

// Editors write a file in several steps; one regeneration covers them.
const SETTLE_MS = 100;

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
};

export interface PreviewOptions {
  // Holds the site definition, the form definitions, and the reference data.
  inputDir: string;
  // The built form site runtime, as for the site generator.
  runtimeDir: string;
  // `<owner>/<name>`, as for the site generator. Without it, completing a form
  // opens a page of the preview that shows the issue (decision 66).
  repository?: string;
  // 0 lets the operating system pick an unused port.
  port: number;
  // The file that takes the form author's comments. Without it, a page has no
  // way to comment, because nobody would read the comment.
  comments?: string;
  // Where progress and definition errors are reported.
  log: (message: string) => void;
}

export interface Preview {
  // `http://127.0.0.1:<port>/`
  readonly url: string;
  // Increases with every regeneration; open pages reload when it changes.
  readonly build: number;
  // The definition errors of the latest regeneration, if it failed.
  readonly error: string | undefined;
  // Regenerates now, as a change to a definition does; resolves when this
  // regeneration and any before it have finished.
  regenerate(): Promise<void>;
  // Stops serving and watching, and removes the generated sites.
  close(): Promise<void>;
}

// Whether a change at this path, relative to the input directory, can change
// the form site. Without a path (fs.watch does not always give one), assume
// it can.
export function isDefinitionChange(relativePath: string | null): boolean {
  if (relativePath === null) return true;
  const path = relativePath.split(sep).join("/");
  return (
    path === SITE_DIR ||
    path.startsWith(`${SITE_DIR}/`) ||
    path === DATA_DIR ||
    path.startsWith(`${DATA_DIR}/`) ||
    path === CHECKS_DIR ||
    path.startsWith(`${CHECKS_DIR}/`) ||
    path === SCHEMAS_DIR ||
    path.startsWith(`${SCHEMAS_DIR}/`)
  );
}

// What the preview adds to every page it serves: a notice of what completing a
// form does, and the script that reloads the page when
// a regeneration has a different build number than the page, and draws the rest.
export function previewAdditions(
  repository: string | undefined,
  build: number,
  takesComments = false,
): string {
  return `<p id="${PREVIEW_NOTICE_ID}" data-build="${build}"${takesComments ? " data-takes-comments" : ""}>Local preview. ${completionNotice(repository)}</p>
<link rel="stylesheet" href="/_preview/page.css">
<script type="module" src="/_preview/page.js"></script>
`;
}

function completionNotice(repository: string | undefined): string {
  if (repository === undefined)
    return "Completing a form shows the issue it writes. Nothing is sent to GitHub.";
  const { owner, name } = parseRepository(repository);
  const issues = `https://github.com/${owner}/${name}/issues`;
  return `Completing a form opens the real new-issue page of <a href="${escapeHtml(issues)}">${escapeHtml(`${owner}/${name}`)}</a> on GitHub; the issue is created only if you submit it there.`;
}

function addToPage(html: string, additions: string): string {
  const at = html.indexOf("<body>");
  if (at < 0) return additions + html;
  const end = at + "<body>".length;
  return `${html.slice(0, end)}\n${additions}${html.slice(end)}`;
}

// Where the preview's own pages take the form site's styles from. For the error
// page, which is served at any path, it is the runtime's own file, since no site
// was generated.
const SITE_STYLES = `/${ASSETS_DIR}/${RUNTIME_STYLES}`;

function errorPage(error: string): string {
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

function menuMapPage(menu: MenuMap): string {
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
<script type="application/json" id="${MENU_MAP_DATA_ID}">${json}</script>
</body>
</html>
`;
}

// The script of the additions fills it in from the query, in the display locale.
const NEW_ISSUE_PAGE = `<!doctype html>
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

export async function startPreview(options: PreviewOptions): Promise<Preview> {
  const { inputDir, runtimeDir, repository, port, comments, log } = options;
  if (repository !== undefined) parseRepository(repository);
  const addComment = comments === undefined ? undefined : commentFile(comments);
  const workDir = mkdtempSync(join(tmpdir(), "rich-issue-forms-preview-"));
  // The latest regeneration: the directory that holds its site, or its error.
  let build = 0;
  let siteDir: string | undefined;
  let menu: MenuMap | undefined;
  let error: string | undefined;
  const clients = new Set<ServerResponse>();
  // Custom checks run in this process when the definitions are linted; an
  // error one leaves behind is logged instead of stopping the preview.
  onObservedError((description) =>
    log(`A custom check raised an error after it was loaded: ${description}`),
  );

  // Regenerations run one at a time, in order: linting loads the custom
  // checks, which is asynchronous.
  let queue: Promise<void> = Promise.resolve();
  function regenerate(): Promise<void> {
    queue = queue.then(regenerateNow);
    return queue;
  }

  async function regenerateNow(): Promise<void> {
    build += 1;
    // The site generator never writes into a directory that is not empty, so
    // every regeneration gets a new one.
    const outDir = join(workDir, String(build));
    const previous = siteDir;
    try {
      const { site, forms } = await generateSite({
        inputDir,
        outDir,
        runtimeDir,
        repository: repository ?? { newIssuePage: NEW_ISSUE_PATH },
      });
      menu = menuMap(site, forms);
      siteDir = outDir;
      error = undefined;
      log(`Regenerated the form site (build ${build}).`);
    } catch (caught) {
      rmSync(outDir, { recursive: true, force: true });
      siteDir = undefined;
      error = caught instanceof Error ? caught.message : String(caught);
      log(`The form site cannot be generated (build ${build}):\n${error}`);
    }
    if (previous !== undefined) {
      rmSync(previous, { recursive: true, force: true });
    }
    for (const client of clients) client.write(`data: ${build}\n\n`);
  }

  let watcher: FSWatcher | undefined;
  let timer: NodeJS.Timeout | undefined;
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
    rmSync(workDir, { recursive: true, force: true });
    throw caught;
  }

  const server = createServer((request, response) => {
    // A request the file system refuses, such as a path with a NUL character
    // or a segment too long for a file name, must not stop the preview.
    try {
      handle(request, response);
    } catch (caught) {
      log(
        `Could not answer ${request.url}: ${caught instanceof Error ? caught.message : caught}`,
      );
      if (response.headersSent) response.destroy();
      else response.writeHead(500).end();
    }
  });

  // Only requests addressed to the preview itself are answered, so a page
  // from another site cannot read it through a name that resolves to
  // 127.0.0.1.
  let hosts: Set<string> = new Set();

  // An agent acts on a comment, so only the preview's own pages may leave one: a
  // browser names the page's origin in every such request.
  function receiveComment(
    request: IncomingMessage,
    response: ServerResponse,
  ): void {
    if (request.headers.origin !== `http://${request.headers.host}`) {
      response.writeHead(403).end();
      return;
    }
    let text = "";
    request.setEncoding("utf8");
    request.on("data", (part: string) => {
      text += part;
      if (text.length > MAX_COMMENT_LENGTH) request.destroy();
    });
    request.on("end", () => {
      const comment = parseComment(text);
      if (comment === undefined || addComment === undefined) {
        response.writeHead(400).end();
        return;
      }
      try {
        log(`Comment: ${addComment(comment)}`);
        response.writeHead(204).end();
      } catch (caught) {
        log(
          `Could not write to ${comments}: ${caught instanceof Error ? caught.message : caught}`,
        );
        response.writeHead(500).end();
      }
    });
  }

  function handle(request: IncomingMessage, response: ServerResponse): void {
    response.setHeader("Cache-Control", "no-store");
    if (!hosts.has(request.headers.host ?? "")) {
      response.writeHead(403).end();
      return;
    }
    if (request.url === COMMENTS_PATH && request.method === "POST") {
      receiveComment(request, response);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const url = new URL(request.url ?? "/", "http://preview");
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (pathname === EVENTS_PATH) {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write(`data: ${build}\n\n`);
      clients.add(response);
      request.on("close", () => clients.delete(response));
      return;
    }
    const pageFile = PAGE_FILES[pathname];
    if (pageFile !== undefined) {
      const type = CONTENT_TYPES[extname(pageFile)];
      const contents = readFileSync(join(runtimeDir, pageFile));
      response.writeHead(200, { "Content-Type": type }).end(contents);
      return;
    }
    const additions = previewAdditions(
      repository,
      build,
      addComment !== undefined,
    );
    if (siteDir === undefined && pathname === SITE_STYLES) {
      let styles: Buffer;
      try {
        styles = readFileSync(join(runtimeDir, RUNTIME_STYLES));
      } catch {
        response.writeHead(404).end();
        return;
      }
      response
        .writeHead(200, { "Content-Type": CONTENT_TYPES[".css"] })
        .end(styles);
      return;
    }
    if (siteDir === undefined) {
      response
        .writeHead(500, { "Content-Type": CONTENT_TYPES[".html"] })
        .end(addToPage(errorPage(error ?? ""), additions));
      return;
    }
    if (pathname === MENU_MAP_PATH && menu !== undefined) {
      response
        .writeHead(200, { "Content-Type": CONTENT_TYPES[".html"] })
        .end(addToPage(menuMapPage(menu), additions));
      return;
    }
    if (pathname === NEW_ISSUE_PATH && repository === undefined) {
      response
        .writeHead(200, { "Content-Type": CONTENT_TYPES[".html"] })
        .end(addToPage(NEW_ISSUE_PAGE, additions));
      return;
    }
    const file = resolve(siteDir, `.${pathname}`);
    // An empty segment is never a page, and `//host/` in a redirect would
    // leave the preview.
    if (
      pathname.includes("//") ||
      (file !== siteDir && !file.startsWith(siteDir + sep))
    ) {
      response.writeHead(404).end();
      return;
    }
    let target = file;
    let stats = statSync(file, { throwIfNoEntry: false });
    if (stats?.isDirectory()) {
      // As GitHub Pages does (decision 19).
      if (!pathname.endsWith("/")) {
        response
          .writeHead(301, { Location: `${url.pathname}/${url.search}` })
          .end();
        return;
      }
      target = join(file, "index.html");
      stats = statSync(target, { throwIfNoEntry: false });
    }
    if (!stats?.isFile()) {
      response
        .writeHead(404, { "Content-Type": "text/plain" })
        .end("Not found");
      return;
    }
    const type = CONTENT_TYPES[extname(target)] ?? "application/octet-stream";
    const contents = readFileSync(target);
    response
      .writeHead(200, { "Content-Type": type })
      .end(
        extname(target) === ".html"
          ? addToPage(contents.toString("utf8"), additions)
          : contents,
      );
  }

  try {
    await new Promise<void>((resolveListen, rejectListen) => {
      server.once("error", rejectListen);
      // The loopback address only: the preview is not reachable from other
      // machines.
      server.listen(port, "127.0.0.1", () => {
        server.off("error", rejectListen);
        resolveListen();
      });
    });
  } catch (caught) {
    watcher?.close();
    clearTimeout(timer);
    rmSync(workDir, { recursive: true, force: true });
    throw caught;
  }
  const bound = (server.address() as AddressInfo).port;
  hosts = new Set([`127.0.0.1:${bound}`, `localhost:${bound}`]);
  // A browser leaves the default port out of `Host`.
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
      onObservedError(undefined);
      watcher?.close();
      for (const client of clients) client.end();
      clients.clear();
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
      rmSync(workDir, { recursive: true, force: true });
    },
  };
}

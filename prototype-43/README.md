# Prototype for issue #43 (custom checks)

Not product code; this branch is not to be merged. It ran one custom check,
`sample/checks/network-range.mjs`, in a form page built by the site generator
(Chromium 156, served under `/some/base-path/` and at the root) and in the
issue check (Node.js 25.8.1 and 26.13.1), with the same result. The evidence is
in the pull request that references #43.

- `npm run build`, then `node dist/generate-site.js sample <out> owner/name`.
- `node prototype-43/node-run.mjs` runs the cases through `check-issue.js --draft`.
- `prototype-43/browser-run.js` runs the same cases in the form page's console.
- `prototype-43/browser-body.md` is the body the form page wrote on completion
  for `"  10.20.0.0/22  "`; `node dist/check-issue.js sample prototype-43/browser-body.md` passes.

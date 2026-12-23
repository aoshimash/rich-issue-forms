// src/changed-fields.ts
function e({ pages: e }) {
	return Object.fromEntries(e.flatMap(({ elements: e }) => e.map((e) => [e.name, JSON.stringify(e)])));
}
function t(e, t) {
	return Object.entries(t).filter(([t, n]) => e[t] !== n).map(([t]) => ({
		name: t,
		change: Object.hasOwn(e, t) ? "changed" : "added"
	}));
}
// src/locale.ts
function n(e) {
	let t = e.indexOf("-");
	return t > 0 ? e.slice(0, t) : e;
}
function r(e, t, r) {
	return typeof e == "string" || t === r ? typeof e == "string" ? e : e.default : e[t] ?? e[n(t)] ?? e.default;
}
function i(e, t, r) {
	let i = new Map(t.map((e) => [e.toLowerCase(), e]));
	for (let t of e) {
		let e = i.get(t.toLowerCase()) ?? i.get(n(t).toLowerCase());
		if (e !== void 0) return e;
	}
	return r;
}
function a() {
	try {
		return localStorage.getItem("rich-issue-forms:locale");
	} catch {
		return null;
	}
}
function o(e, t) {
	let n = a();
	return n !== null && e.includes(n) ? n : i(navigator.languages, e, t);
}
// src/html.ts
function s(e) {
	return e.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}
// src/preview-messages.ts
var c = {
	menuMap: {
		default: "Menu map",
		ja: "メニューの全体図"
	},
	menuMapIntro: {
		default: "Every page and form of the form site. Select one to open it.",
		ja: "フォームサイトのすべてのページとフォームです。選ぶと開きます。"
	},
	alsoIn: {
		default: "Also in:",
		ja: "ここからも開けます:"
	},
	unlisted: {
		default: "Forms that are not in the menu",
		ja: "メニューにないフォーム"
	},
	startCommenting: {
		default: "Comment",
		ja: "コメントする"
	},
	stopCommenting: {
		default: "Stop commenting",
		ja: "コメントを終える"
	},
	howToComment: {
		default: "Select the part you want to change.",
		ja: "直したいところを選んでください。"
	},
	comment: {
		default: "What should change?",
		ja: "どう直しますか？"
	},
	send: {
		default: "Send",
		ja: "送る"
	},
	cancel: {
		default: "Cancel",
		ja: "やめる"
	},
	sent: {
		default: "Sent. Tell your agent to read the comments.",
		ja: "送りました。エージェントに、コメントを読むよう伝えてください。"
	},
	notSent: {
		default: "Not sent. Is the preview still running?",
		ja: "送れませんでした。プレビューが動いているか確認してください。"
	},
	newIssue: {
		default: "The issue this form writes",
		ja: "このフォームが作る Issue"
	},
	newIssueIntro: {
		default: "On a real form site, GitHub's new-issue page opens here with this title and text, and the requester creates the issue there. Nothing has been sent.",
		ja: "実際のフォームサイトでは、ここで GitHub の Issue 作成ページが、このタイトルと本文が入った状態で開き、依頼者がそこで Issue を作成します。どこにも送信されていません。"
	},
	issueTitle: {
		default: "Title",
		ja: "タイトル"
	},
	issueBody: {
		default: "Text",
		ja: "本文"
	},
	pasteBody: {
		default: "The issue is too long for a URL. Paste the text here.",
		ja: "Issue が長く URL に入りません。ここに本文を貼り付けてください。"
	},
	changed: {
		default: "Changed",
		ja: "変更"
	},
	added: {
		default: "New",
		ja: "追加"
	}
};
function l(e, t) {
	return r(c[e], t, "en");
}
// src/menu-map.ts
function u({ defaultLocale: e, top: t, unlisted: n }, i, a) {
	let o = (t) => s(r(t, i, e)), c = (e) => s(l(e, i)), u = (e, t) => {
		let n = e.href === a ? " aria-current=\"page\"" : "", r = (t, r) => `<a class="rifp-node rifp-node-${e.kind}" href="${s(e.href)}"${n} ${t}><span class="rifp-node-label">${o(e.label)}</span>${r}</a>`;
		if (e.kind === "page") {
			let t = e.choices.map((t) => `<li>${u(t, e)}</li>`).join("");
			return r(`data-part="page" data-menu-page="${s(e.href)}"`, `<span class="rifp-node-detail">${s(e.href)}</span>`) + (t === "" ? "" : `<ul>${t}</ul>`);
		}
		let i = e.alsoIn.length === 0 ? "" : `<span class="rifp-node-also">${c("alsoIn")} ${e.alsoIn.map(o).join(", ")}</span>`;
		return r(`${t === void 0 ? "data-part=\"page\"" : `data-part="choice" data-menu-page="${s(t.href)}"`} data-form="${s(e.formId)}"`, `<span class="rifp-node-detail">${s(e.formId)}</span>${i}`);
	}, d = n.length === 0 ? "" : `<h2>${c("unlisted")}</h2><ul class="rifp-unlisted">${n.map((e) => `<li>${u(e)}</li>`).join("")}</ul>`;
	return `<h1>${c("menuMap")}</h1><p>${c("menuMapIntro")}</p><ul class="rifp-tree"><li>${u(t)}</li></ul>${d}`;
}
// src/preview-notice.ts
var d = "/_preview/events", f = "/_preview/comments", p = "/_preview/menu", m = "rich-issue-forms-preview", h = "rich-issue-forms-menu-map", g = document.getElementById(m), _ = g?.dataset.build, v = g?.dataset.takesComments !== void 0, y = (e) => l(e, document.documentElement.lang);
function b(e) {
	let t = document.getElementById(e)?.textContent;
	return t ? JSON.parse(t) : void 0;
}
function x(e, t) {
	let n = document.createElement("button");
	return n.type = "button", n.className = e, n.addEventListener("click", t), n;
}
var S = _, C;
function w() {
	S !== _ && C === void 0 && location.reload();
}
new EventSource(d).onmessage = (e) => {
	S = e.data, w();
};
var T = b(h);
if (T !== void 0) {
	let e = o(T.locales, T.defaultLocale);
	document.documentElement.lang = e, document.title = l("menuMap", e);
	let t = new URLSearchParams(location.search).get("from"), n = document.querySelector(".rifp-menu-map");
	n !== null && (n.innerHTML = u(T, e, t));
}
function E(e, t, n) {
	e.value = n;
	let r = document.createElement("label");
	return r.append(y(t), e), r;
}
if (location.pathname === "/_preview/new-issue") {
	document.documentElement.lang = o(["en", "ja"], "en"), document.title = y("newIssue");
	let e = new URLSearchParams(location.search), t = document.createElement("h1");
	t.className = "rif-title", t.textContent = y("newIssue");
	let n = document.createElement("p");
	n.textContent = y("newIssueIntro");
	let r = document.createElement("textarea");
	r.rows = 24, r.placeholder = y("pasteBody"), document.querySelector(".rifp-new-issue")?.append(t, n, E(document.createElement("input"), "issueTitle", e.get("title") ?? ""), E(r, "issueBody", e.get("body") ?? ""));
}
var D = b("form-site-data"), O = D?.kind === "form" ? D.definition : void 0;
function k(n) {
	let r = `rich-issue-forms:preview-fields:${location.pathname}`, i = sessionStorage.getItem(r), a = e(n);
	if (sessionStorage.setItem(r, JSON.stringify(a)), i === null) return;
	let o = t(JSON.parse(i), a);
	if (o.length === 0) return;
	let s = (e) => `[data-name=${CSS.escape(e)}]`, c = document.createElement("style");
	document.head.append(c);
	let l = () => {
		c.textContent = o.map(({ name: e, change: t }) => `${s(e)} {
  position: relative;
  border-radius: var(--rif-radius);
  box-shadow: 0 0 0 4px var(--rifp-changed-tint);
}
${s(e)}::after {
  position: absolute;
  top: -0.75rem;
  inset-inline-end: 0.5rem;
  padding: 0 0.5rem;
  font: 600 var(--rif-text-sm) / 1.5rem var(--rif-font);
  color: var(--rif-on-accent);
  border-radius: 0.75rem;
  background: var(--rifp-changed);
  content: ${JSON.stringify(y(t))};
}`).join("\n");
	};
	l(), A(l);
	let u = o.map(({ name: e }) => s(e)).join(", "), d = () => {
		let [e] = document.querySelectorAll(u);
		return e?.scrollIntoView({ block: "center" }), document.querySelector("[data-name]") !== null;
	};
	if (d()) return;
	let f = new MutationObserver(() => {
		d() && f.disconnect();
	});
	f.observe(document.body, {
		childList: !0,
		subtree: !0
	});
}
function A(e) {
	new MutationObserver(e).observe(document.documentElement, { attributeFilter: ["lang"] });
}
O !== void 0 && k(O);
var j = "rifp-commenting", M = "rich-issue-forms:preview-commenting", N = ".rif-title, .rif-choice, [data-name], .rifp-node";
function P(e) {
	return e?.textContent.trim() ?? "";
}
function F(e) {
	let t = document.querySelector("[data-name]"), n = e.pages.find(({ elements: e }) => e.some(({ name: e }) => e === t?.dataset.name));
	return typeof n?.name == "string" ? n.name : void 0;
}
function I(e) {
	let t = location.pathname, { name: n, part: r, form: i, menuPage: a } = e.dataset;
	if (e.matches(".rifp-node")) {
		let n = P(e.querySelector(".rifp-node-label"));
		return {
			path: t,
			part: r === "choice" ? r : "page",
			label: n,
			form: i,
			menuPage: a
		};
	}
	if (e.matches(".rif-choice")) return {
		path: t,
		part: "choice",
		label: P(e.querySelector(".rif-choice-label")),
		form: /\/forms\/([^/]+)\/$/.exec(new URL(e.href).pathname)?.[1],
		menuPage: t
	};
	if (O === void 0) return {
		path: t,
		part: "page",
		label: P(e),
		menuPage: t
	};
	let o = F(O), s = {
		path: t,
		form: O.formId,
		formPage: o
	};
	if (n === void 0) return {
		...s,
		part: "page",
		label: P(e)
	};
	let c = e.querySelector(".sv-string-viewer");
	return {
		...s,
		part: "field",
		field: n,
		label: P(c) || n
	};
}
var L = document.createElement("div");
L.className = "rifp-bar";
var R = document.createElement("span");
R.className = "rifp-status", R.setAttribute("role", "status");
var z, B = document.createElement("a");
B.className = "rifp-button", B.href = `${p}?from=${encodeURIComponent(location.pathname)}`;
var V = v && sessionStorage.getItem(M) === "on", H = x("rifp-button", () => {
	V = !V, sessionStorage.setItem(M, V ? "on" : "off"), z = void 0, W(), U();
});
function U() {
	document.documentElement.classList.toggle(j, V);
	let e = z ?? (V ? "howToComment" : void 0);
	R.textContent = e === void 0 ? "" : y(e), B.textContent = y("menuMap"), H.textContent = y(V ? "stopCommenting" : "startCommenting");
}
function W() {
	C?.remove(), C = void 0, document.querySelector(".rifp-target")?.classList.remove("rifp-target"), w();
}
async function G(e) {
	try {
		let { ok: t } = await fetch(f, {
			method: "POST",
			body: JSON.stringify(e)
		});
		return t;
	} catch {
		return !1;
	}
}
function K(e) {
	C?.remove(), document.querySelector(".rifp-target")?.classList.remove("rifp-target"), e.classList.add("rifp-target");
	let t = I(e), n = document.createElement("form");
	n.className = "rifp-box";
	let r = document.createElement("label"), i = document.createElement("strong");
	i.textContent = t.label;
	let a = document.createElement("textarea");
	a.required = !0, a.rows = 3, a.maxLength = 4e3, a.placeholder = y("comment"), r.append(i, a);
	let o = document.createElement("button");
	o.className = "rifp-button rifp-button-primary", o.textContent = y("send");
	let s = x("rifp-button", W);
	s.textContent = y("cancel"), n.append(r, o, s), n.addEventListener("keydown", ({ key: e }) => {
		e === "Escape" && W();
	}), n.addEventListener("submit", async (e) => {
		if (e.preventDefault(), a.value.trim() === "") return;
		o.disabled = !0;
		let n = await G({
			...t,
			comment: a.value.trim()
		});
		o.disabled = !1, z = n ? "sent" : "notSent", U(), n && W();
	});
	let c = e.getBoundingClientRect();
	document.body.append(n);
	let l = Math.min(c.left, innerWidth - n.offsetWidth - 16);
	n.style.left = `${Math.max(l, 0) + scrollX}px`, n.style.top = `${c.bottom + scrollY + 8}px`, C = n, n.scrollIntoView({ block: "nearest" }), a.focus({ preventScroll: !0 });
}
function q(e) {
	if (!V || !(e.target instanceof Element) || e.target.closest(".rifp-bar, .rifp-box") !== null) return;
	let t = e.target.closest(N);
	t !== null && (e.preventDefault(), e.stopPropagation(), e.type === "click" && K(t));
}
if (D !== void 0 || T !== void 0) {
	L.append(R), T === void 0 && L.append(B), v && L.append(H), document.body.append(L), U(), A(U);
	for (let e of [
		"pointerdown",
		"mousedown",
		"click"
	]) document.addEventListener(e, q, !0);
}

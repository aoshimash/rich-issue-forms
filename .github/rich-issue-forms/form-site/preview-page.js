// src/changed-fields.ts
function e({ pages: e }) {
	return Object.fromEntries(e.flatMap(({ elements: e }) => e.map((e) => [e.name, JSON.stringify(e)])));
}
// src/locale.ts
function t(e) {
	let t = e.indexOf("-");
	return t > 0 ? e.slice(0, t) : e;
}
function n(e, n, r) {
	return typeof e == "string" || n === r ? typeof e == "string" ? e : e.default : e[n] ?? e[t(n)] ?? e.default;
}
function r(e, n, r) {
	let i = new Map(n.map((e) => [e.toLowerCase(), e]));
	for (let n of e) {
		let e = i.get(n.toLowerCase()) ?? i.get(t(n).toLowerCase());
		if (e !== void 0) return e;
	}
	return r;
}
function i(e, t) {
	let n = function() {
		try {
			return localStorage.getItem("rich-issue-forms:locale");
		} catch {
			return null;
		}
	}();
	return n !== null && e.includes(n) ? n : r(navigator.languages, e, t);
}
// src/html.ts
function a(e) {
	return e.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}
// src/preview-messages.ts
var o = {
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
function s(e, t) {
	return n(o[e], t, "en");
}
var c = "/_preview/comments", l = document.getElementById("rich-issue-forms-preview"), u = l?.dataset.build, d = l?.dataset.takesComments !== void 0, f = (e) => s(e, document.documentElement.lang);
function p(e) {
	let t = document.getElementById(e)?.textContent;
	return t ? JSON.parse(t) : void 0;
}
function m(e, t) {
	let n = document.createElement("button");
	return n.type = "button", n.className = e, n.addEventListener("click", t), n;
}
var h = u, g;
function _() {
	h !== u && g === void 0 && location.reload();
}
new EventSource("/_preview/events").onmessage = (e) => {
	h = e.data, _();
};
var v = p("rich-issue-forms-menu-map");
if (v !== void 0) {
	let e = i(v.locales, v.defaultLocale);
	document.documentElement.lang = e, document.title = s("menuMap", e);
	let t = new URLSearchParams(location.search).get("from"), r = document.querySelector(".rifp-menu-map");
	r !== null && (r.innerHTML = function({ defaultLocale: e, top: t, unlisted: r }, i, o) {
		let c = (t) => a(n(t, i, e)), l = (e) => a(s(e, i)), u = (e, t) => {
			let n = e.href === o ? " aria-current=\"page\"" : "", r = (t, r) => `<a class="rifp-node rifp-node-${e.kind}" href="${a(e.href)}"${n} ${t}><span class="rifp-node-label">${c(e.label)}</span>${r}</a>`;
			if (e.kind === "page") {
				let t = e.choices.map((t) => `<li>${u(t, e)}</li>`).join("");
				return r(`data-part="page" data-menu-page="${a(e.href)}"`, `<span class="rifp-node-detail">${a(e.href)}</span>`) + (t === "" ? "" : `<ul>${t}</ul>`);
			}
			let i = e.alsoIn.length === 0 ? "" : `<span class="rifp-node-also">${l("alsoIn")} ${e.alsoIn.map(c).join(", ")}</span>`;
			return r(`${t === void 0 ? "data-part=\"page\"" : `data-part="choice" data-menu-page="${a(t.href)}"`} data-form="${a(e.formId)}"`, `<span class="rifp-node-detail">${a(e.formId)}</span>${i}`);
		}, d = r.length === 0 ? "" : `<h2>${l("unlisted")}</h2><ul class="rifp-unlisted">${r.map((e) => `<li>${u(e)}</li>`).join("")}</ul>`;
		return `<h1>${l("menuMap")}</h1><p>${l("menuMapIntro")}</p><ul class="rifp-tree"><li>${u(t)}</li></ul>${d}`;
	}(v, e, t));
}
function y(e, t, n) {
	e.value = n;
	let r = document.createElement("label");
	return r.append(f(t), e), r;
}
if (location.pathname === "/_preview/new-issue") {
	document.documentElement.lang = i(["en", "ja"], "en"), document.title = f("newIssue");
	let e = new URLSearchParams(location.search), t = document.createElement("h1");
	t.className = "rif-title", t.textContent = f("newIssue");
	let n = document.createElement("p");
	n.textContent = f("newIssueIntro");
	let r = document.createElement("textarea");
	r.rows = 24, r.placeholder = f("pasteBody"), document.querySelector(".rifp-new-issue")?.append(t, n, y(document.createElement("input"), "issueTitle", e.get("title") ?? ""), y(r, "issueBody", e.get("body") ?? ""));
}
var b = p("form-site-data"), x = b?.kind === "form" ? b.definition : void 0;
function S(e) {
	new MutationObserver(e).observe(document.documentElement, { attributeFilter: ["lang"] });
}
x !== void 0 && function(t) {
	let n = `rich-issue-forms:preview-fields:${location.pathname}`, r = sessionStorage.getItem(n), i = e(t);
	if (sessionStorage.setItem(n, JSON.stringify(i)), r === null) return;
	let a = function(e, t) {
		return Object.entries(t).filter(([t, n]) => e[t] !== n).map(([t]) => ({
			name: t,
			change: Object.hasOwn(e, t) ? "changed" : "added"
		}));
	}(JSON.parse(r), i);
	if (a.length === 0) return;
	let o = (e) => `[data-name=${CSS.escape(e)}]`, s = document.createElement("style");
	document.head.append(s);
	let c = () => {
		s.textContent = a.map(({ name: e, change: t }) => `${o(e)} {
  position: relative;
  border-radius: var(--rif-radius);
  box-shadow: 0 0 0 4px var(--rifp-changed-tint);
}
${o(e)}::after {
  position: absolute;
  top: -0.75rem;
  inset-inline-end: 0.5rem;
  padding: 0 0.5rem;
  font: 600 var(--rif-text-sm) / 1.5rem var(--rif-font);
  color: var(--rif-on-accent);
  border-radius: 0.75rem;
  background: var(--rifp-changed);
  content: ${JSON.stringify(f(t))};
}`).join("\n");
	};
	c(), S(c);
	let l = a.map(({ name: e }) => o(e)).join(", "), u = () => {
		let [e] = document.querySelectorAll(l);
		return e?.scrollIntoView({ block: "center" }), document.querySelector("[data-name]") !== null;
	};
	if (u()) return;
	let d = new MutationObserver(() => {
		u() && d.disconnect();
	});
	d.observe(document.body, {
		childList: !0,
		subtree: !0
	});
}(x);
var C = "rifp-commenting", w = "rich-issue-forms:preview-commenting", T = ".rif-title, .rif-choice, [data-name], .rifp-node";
function E(e) {
	return e?.textContent.trim() ?? "";
}
function D(e) {
	let t = location.pathname, { name: n, part: r, form: i, menuPage: a } = e.dataset;
	if (e.matches(".rifp-node")) {
		let n = E(e.querySelector(".rifp-node-label"));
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
		label: E(e.querySelector(".rif-choice-label")),
		form: /\/forms\/([^/]+)\/$/.exec(new URL(e.href).pathname)?.[1],
		menuPage: t
	};
	if (x === void 0) return {
		path: t,
		part: "page",
		label: E(e),
		menuPage: t
	};
	let o = function(e) {
		let t = document.querySelector("[data-name]"), n = e.pages.find(({ elements: e }) => e.some(({ name: e }) => e === t?.dataset.name));
		return typeof n?.name == "string" ? n.name : void 0;
	}(x), s = {
		path: t,
		form: x.formId,
		formPage: o
	};
	if (n === void 0) return {
		...s,
		part: "page",
		label: E(e)
	};
	let c = e.querySelector(".sv-string-viewer");
	return {
		...s,
		part: "field",
		field: n,
		label: E(c) || n
	};
}
var O = document.createElement("div");
O.className = "rifp-bar";
var k = document.createElement("span");
k.className = "rifp-status", k.setAttribute("role", "status");
var A, j = document.createElement("a");
j.className = "rifp-button", j.href = `/_preview/menu?from=${encodeURIComponent(location.pathname)}`;
var M = d && sessionStorage.getItem(w) === "on", N = m("rifp-button", () => {
	M = !M, sessionStorage.setItem(w, M ? "on" : "off"), A = void 0, F(), P();
});
function P() {
	document.documentElement.classList.toggle(C, M);
	let e = A ?? (M ? "howToComment" : void 0);
	k.textContent = e === void 0 ? "" : f(e), j.textContent = f("menuMap"), N.textContent = f(M ? "stopCommenting" : "startCommenting");
}
function F() {
	g?.remove(), g = void 0, document.querySelector(".rifp-target")?.classList.remove("rifp-target"), _();
}
async function I(e) {
	try {
		let { ok: t } = await fetch(c, {
			method: "POST",
			body: JSON.stringify(e)
		});
		return t;
	} catch {
		return !1;
	}
}
function L(e) {
	g?.remove(), document.querySelector(".rifp-target")?.classList.remove("rifp-target"), e.classList.add("rifp-target");
	let t = D(e), n = document.createElement("form");
	n.className = "rifp-box";
	let r = document.createElement("label"), i = document.createElement("strong");
	i.textContent = t.label;
	let a = document.createElement("textarea");
	a.required = !0, a.rows = 3, a.maxLength = 4e3, a.placeholder = f("comment"), r.append(i, a);
	let o = document.createElement("button");
	o.className = "rifp-button rifp-button-primary", o.textContent = f("send");
	let s = m("rifp-button", F);
	s.textContent = f("cancel"), n.append(r, o, s), n.addEventListener("keydown", ({ key: e }) => {
		e === "Escape" && F();
	}), n.addEventListener("submit", async (e) => {
		if (e.preventDefault(), a.value.trim() === "") return;
		o.disabled = !0;
		let n = await I({
			...t,
			comment: a.value.trim()
		});
		o.disabled = !1, A = n ? "sent" : "notSent", P(), n && F();
	});
	let c = e.getBoundingClientRect();
	document.body.append(n);
	let l = Math.min(c.left, innerWidth - n.offsetWidth - 16);
	n.style.left = `${Math.max(l, 0) + scrollX}px`, n.style.top = `${c.bottom + scrollY + 8}px`, g = n, n.scrollIntoView({ block: "nearest" }), a.focus({ preventScroll: !0 });
}
function R(e) {
	if (!M || !(e.target instanceof Element) || e.target.closest(".rifp-bar, .rifp-box") !== null) return;
	let t = e.target.closest(T);
	t !== null && (e.preventDefault(), e.stopPropagation(), e.type === "click" && L(t));
}
if (b !== void 0 || v !== void 0) {
	O.append(k), v === void 0 && O.append(j), d && O.append(N), document.body.append(O), P(), S(P);
	for (let e of [
		"pointerdown",
		"mousedown",
		"click"
	]) document.addEventListener(e, R, !0);
}

// Pasted into the console of the generated form page (served under
// /some/base-path/ and at the root). Finds the page's own model through the
// rendered component tree, sets `stage` on it as the dropdown would, types
// the network range into the real input, and reads the error the page shows.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const find = (v, d = 0) => {
  if (!v || d > 30) return null;
  if (v.props?.model?.getAllQuestions) return v.props.model;
  const kids = v.__k ?? [];
  for (const k of Array.isArray(kids) ? kids : [kids]) {
    const r = find(k, d + 1);
    if (r) return r;
  }
  return null;
};
const m = find(document.querySelector(".rif-form").__k);
const setText = async (name, value) => {
  const input = document.querySelector(
    `.sd-question[data-name="${name}"] input`,
  );
  input.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
    input,
    value,
  );
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.blur();
  await sleep(100);
};
const errors = (name) =>
  [
    ...document.querySelectorAll(
      `.sd-question[data-name="${name}"] .sd-question__erbox`,
    ),
  ]
    .map((e) => e.textContent.trim())
    .filter(Boolean);
const cases = [
  ["production", "10.20.0.0/22"],
  ["production", "10.20.0.1/22"],
  ["production", "10.20.0.0/24"],
  ["staging", "10.20.0.0/24"],
  ["staging", "8.8.8.0/24"],
  ["production", " 10.20.0.0/22 "],
  ["staging", null],
  ["staging", "172.32.0.0/16"],
  ["staging", "192.168.10.0/28"],
];
const out = [];
for (const [stage, range] of cases) {
  m.setValue("stage", stage);
  await setText("networkRange", "x");
  await setText("networkRange", range ?? "");
  out.push(
    JSON.stringify([
      stage,
      range,
      errors("networkRange").length ? "check" : "none",
    ]),
  );
}
out.join("\n");

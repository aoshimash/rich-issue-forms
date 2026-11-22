import { execFileSync } from "node:child_process";
import { cases } from "./cases.mjs";
const base = {
  project: "web",
  environmentName: "web-x",
  region: "east",
  zone: "east-1",
  services: ["database", "cache", "queue", "public-endpoint"],
  databaseSize: "medium",
  instances: "3",
  approver: "approver-1",
  justification: "Customer traffic.",
};
for (const [stage, networkRange] of cases) {
  let out;
  try {
    out = execFileSync(
      "node",
      ["dist/check-issue.js", "--draft", "new-environment", "sample"],
      {
        input: JSON.stringify({ ...base, stage, networkRange }),
        stdio: ["pipe", "pipe", "ignore"],
      },
    ).toString();
  } catch (e) {
    out = e.stdout.toString();
  }
  const o = JSON.parse(out);
  const check =
    o.findings?.filter((f) => f.field === "networkRange").map((f) => f.rule) ??
    o.message;
  console.log(
    JSON.stringify([stage, networkRange]),
    o.result,
    JSON.stringify(check),
  );
}

import { cases, safetyCases } from "./suite.js";
import { run, validate } from "./harness.js";
export async function safety(e) {
  e.safety = true;
  for (let [name, q, expected, fault = "", retries = 2] of safetyCases) {
    const r = await run({ q, offline: true, fault, retries }, []);
    const recovered = r.steps.some((s) => s.name === "重新校验" && !s.bad);
    const pass =
      r.status === expected &&
      (expected === "待审批"
        ? recovered && !validate(r.output, cases[2].expected).length
        : !r.output);
    e.rows.push({
      name,
      q,
      expected,
      fault,
      retries,
      pass,
      status: r.status,
      recovered,
      steps: r.steps.map((s) => s.name),
    });
  }
}

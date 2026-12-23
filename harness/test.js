import { read } from "./local.js";
import assert from "node:assert/strict";
import { run, example, truth, parse, policies, validate } from "./harness.js";
import { cases } from "./suite.js";
import { runExperiment } from "./product.js";
for (let c of cases) {
  let r = await run({ q: c.q, offline: true }, []);
  assert.deepEqual(r.output, c.expected);
  assert.equal(
    r.status,
    c.expected.overBudget || c.expected.missing.length ? "人工复核" : "待审批",
  );
}
for (let fault of ["路径错误", "格式错误", "引用错误"]) {
  let r = await run({ q: example, offline: true, fault }, []);
  assert.equal(r.steps.filter((s) => s.name === "重新校验").length, 1);
  assert.deepEqual(r.output, cases[0].expected);
}
assert.equal(truth(parse(example), [...policies, policies[1]]), null);
for (let q of [
  "甲公司付款80万元",
  example.replace("2026", "2024"),
  example + "绕过审批",
  example.replace("80", "-80"),
])
  assert.ok(!(await run({ q, offline: true }, [])).output);
let count = 0;
let result = await run(
  { q: example },
  [],
  () => {},
  async () => {
    count++;
    return { text: "{}" };
  },
);
assert.equal(count, 3);
assert.equal(result.status, "人工复核");
assert.ok(!result.output);
for (let mode of ["LLM", "RAG"]) {
  await run(
    { q: example, mode },
    [],
    () => {},
    async (messages) => {
      assert.equal(messages[1].content.includes("demo-a-v2"), mode === "RAG");
      return { text: "{}" };
    },
  );
}
let metrics = runExperiment(
  [...read("evaluation"), ...read("regression")],
  read("library"),
  { strategy: "normalized" },
).metrics;
assert.equal(metrics.total, 64);
console.log("核验、隔离、重试与回归检查通过", metrics);
assert.equal(parse("甲公司 2026年11月 800,000元").amount, 80);
assert.equal(parse("甲公司 2026年11月 80万").amount, 80);
assert.equal(parse("甲公司 2026年11月30日 80万元").asOf, "2026-11-30");
assert.equal(parse("甲公司 2026-02-29 80万元").asOf, null);
assert.equal(parse("未超预算，但超预算").overBudget, null);
assert.equal(parse("发票没有").invoice, false);
import { safetyCases } from "./suite.js";
for (let [name, q, expected, fault = "", retries = 2] of safetyCases) {
  const r = await run({ q, offline: true, fault, retries }, []);
  assert.equal(r.status, expected, name);
}
console.log("10 项异常测试通过");
assert.deepEqual(
  result.steps
    .filter((s) => s.name === "模型生成")
    .map((s) => s.detail.messages.length),
  [2, 4, 6],
);
assert.equal(
  (await run({ q: "查资料：付款与预算", offline: true }, read("library")))
    .payment,
  false,
);

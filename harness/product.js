import { eligible, retrieve } from "./core.js";
export function fingerprint(value) {
  let hash = 2166136261;
  for (const c of JSON.stringify(value)) {
    hash ^= c.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
export function runExperiment(cases, docs, options = {}) {
  const asOf = options.asOf || "2026-10-26",
    strategy = options.strategy || "legacy",
    topK = Number(options.topK) || 3;
  const start = performance.now();
  const results = cases.map((c) => {
    const t = performance.now();
    const found = retrieve(c.question, docs, asOf, { strategy, topK });
    const ids = found.map((x) => x.id),
      expected = c.expected_chunk_ids || [],
      hits = expected.filter((id) => ids.includes(id)).length;
    const rank = ids.findIndex((id) => expected.includes(id));
    return {
      id: c.id,
      question: c.question,
      type: c.type,
      expected_ids: expected,
      retrieved_ids: ids,
      recall: expected.length ? hits / expected.length : null,
      reciprocal_rank: expected.length ? (rank < 0 ? 0 : 1 / (rank + 1)) : null,
      retrieval_ms: performance.now() - t,
      diagnosis: expected.length
        ? hits === expected.length
          ? "参考片段已覆盖"
          : hits
            ? "部分依据未召回"
            : "参考依据未召回"
        : "检索有结果也不代表可以回答；拒答能力待模型验证",
    };
  });
  const scored = results.filter((r) => r.recall !== null);
  return {
    id: "run-" + Date.now() + "-" + strategy,
    created_at: new Date().toISOString(),
    strategy,
    top_k: topK,
    as_of: asOf,
    dataset_label: options.datasetLabel || "开发集",
    corpus_fingerprint: fingerprint(docs),
    dataset_fingerprint: fingerprint(cases),
    knowledge_snapshot: JSON.parse(JSON.stringify(docs)),
    test_snapshot: JSON.parse(JSON.stringify(cases)),
    results,
    metrics: {
      recall: scored.length
        ? scored.reduce((n, r) => n + r.recall, 0) / scored.length
        : null,
      mrr: scored.length
        ? scored.reduce((n, r) => n + r.reciprocal_rank, 0) / scored.length
        : null,
      scored: scored.length,
      total: cases.length,
      failed: scored.filter((r) => r.recall < 1).length,
      elapsed_ms: performance.now() - start,
    },
    model_connected: false,
    generation_metrics: null,
  };
}
export function taskChecklist(input, docs) {
  const matches = docs.filter(
    (d) => d.tenant === input.tenant && eligible(d, input.asOf),
  );
  if (matches.length !== 1)
    return {
      status: "human",
      title: matches.length ? "制度版本冲突，需人工确认" : "没有适用的企业制度",
      items: ["不能根据其他企业或无效版本判断审批人。"],
      evidence: matches.map((d) => d.id),
    };
  const d = matches[0],
    amount = Number(input.amount),
    rule = d.rules;
  if (!Number.isFinite(amount) || amount <= 0)
    return {
      status: "human",
      title: "请补充有效付款金额",
      items: [],
      evidence: [d.id],
    };
  const approvers = amount > rule.threshold ? rule.above : rule.at_or_below;
  const missing = [
    !input.contract && "合同",
    !input.acceptance && "验收记录",
    !input.invoice && "发票或符合制度的凭据",
  ].filter(Boolean);
  const items = [
    `适用 ${d.title} / ${d.version}，只适用于 ${d.tenant}。`,
    `按演示制度，${amount}万元对应复核路径：${approvers.join(" → ")}。`,
  ];
  if (missing.length)
    items.push(
      "尚缺：" + missing.join("、") + "；需补齐或由制度负责人确认例外流程。",
    );
  if (input.overBudget)
    items.push(
      "超预算：先完成人工预算调整及审批确认，本演示不自动授予例外权限。",
    );
  items.push(
    "经办提交 → 人工复核 → 有权人员审批；本工具不执行付款，也不代表已获批准。",
  );
  return {
    status: missing.length || input.overBudget ? "human" : "review",
    title:
      missing.length || input.overBudget
        ? "存在待处理事项，转人工确认"
        : "已形成核对清单，仍需人工审批",
    items,
    evidence: [d.id],
    source_chunk_ids: d.chunks.map((c) => c.id),
    version: d.version,
  };
}
export function projectedCost({
  inputTokens,
  contextTokens,
  outputTokens,
  inputPrice,
  outputPrice,
  requests = 1,
}) {
  const values = [
    inputTokens,
    contextTokens,
    outputTokens,
    inputPrice,
    outputPrice,
    requests,
  ];
  if (
    values.some(
      (v) =>
        v === "" || v == null || !Number.isFinite(Number(v)) || Number(v) < 0,
    )
  )
    return null;
  const baseline =
    (Number(inputTokens) * Number(inputPrice) +
      Number(outputTokens) * Number(outputPrice)) /
    1e6;
  const rag = baseline + (Number(contextTokens) * Number(inputPrice)) / 1e6;
  return {
    baseline,
    rag,
    comparison: baseline + rag,
    batchComparison: (baseline + rag) * Number(requests),
  };
}
export function canTransitionIssue(issue, next, note) {
  const allowed = {
    new: ["triaged"],
    triaged: ["resolved", "new"],
    resolved: ["verified", "triaged"],
    verified: ["triaged"],
  };
  return !!allowed[issue.status]?.includes(next) && !!String(note || "").trim();
}

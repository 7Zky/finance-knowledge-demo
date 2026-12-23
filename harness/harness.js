import { eligible, retrieve, buildMessages } from "./core.js";
import { taskChecklist } from "./product.js";
import { z } from "zod";
import scenarios from "./data/scenario-documents.json" with { type: "json" };
export const policies = scenarios;
export const model = "qwen3:8b",
  host = "http://127.0.0.1:11434/api/";
export const example =
  "甲公司 2026年11月支付采购款 80 万元，已有合同和发票，缺少验收记录，未超预算。需要谁复核？";
export function parse(q) {
  q = q.normalize("NFKC").replace(/(\d),(?=\d{3}(?:,|\b|元|万))/g, "$1");
  let company = [...new Set(q.match(/[甲乙]公司/g))],
    dates = [
      ...q.matchAll(
        /(20\d\d)[年/-](\d{1,2})(?:月|[-/])(?:(\d{1,2})日?(?![\d万]))?/g,
      ),
    ],
    amounts = [...q.matchAll(/(-?[\d.]+)\s*(?:(万)元?|元)/g)];
  let [, y, m, d] = dates[0] || [],
    asOf = [y, String(m).padStart(2, "0"), (d || "1").padStart(2, "0")].join(
      "-",
    );
  let a = amounts[0],
    amount = a ? Number(a[1]) / (a[2] ? 1 : 10000) : 0;
  let x = {
    tenant: company.length === 1 ? "示例" + company[0] : null,
    asOf:
      dates.length === 1 && z.string().date().safeParse(asOf).success
        ? asOf
        : null,
    amount:
      amounts.length === 1 && amount > 0 && Number.isFinite(amount)
        ? amount
        : null,
  };
  for (let [key, word] of Object.entries({
    contract: "合同",
    acceptance: "验收",
    invoice: "发票",
  })) {
    let value = null;
    for (let s of q.split(/[，,。；;\n]/)) {
      if (/材料齐全|资料齐全|材料齐备/.test(s)) value = true;
      if (!s.includes(word)) continue;
      if (
        new RegExp(word + "(?:单|记录)?(?:缺失|缺少|未提供|不齐全|没有)").test(
          s,
        )
      ) {
        value = false;
        continue;
      }
      let prefix = s.slice(0, s.indexOf(word)),
        last = [
          ...prefix.matchAll(
            /未提供|未开具|没有|缺少|缺失|尚缺|未有|缺|无|已有|提供|有|齐全/g,
          ),
        ].pop()?.[0];
      value = last
        ? /^(已有|提供|有|齐全)$/.test(last)
        : /齐全|齐备|已备/.test(s)
          ? true
          : /缺失|缺少/.test(s)
            ? false
            : null;
    }
    x[key] = value;
  }
  let budget = q.replace(
    /未超预算|没有超预算|预算没有超|未超出预算|预算内|不超预算|预算未超/g,
    "#",
  );
  let over = /超出?预算|预算超支/.test(budget);
  x.overBudget = budget.includes("#")
    ? over
      ? null
      : false
    : over
      ? true
      : null;
  return x;
}
const labels = {
  tenant: "公司（甲公司或乙公司）",
  asOf: "业务日期",
  amount: "付款金额（元或万元）",
  contract: "合同情况",
  invoice: "发票情况",
  acceptance: "验收记录情况",
  overBudget: "预算情况",
};
const schema = z
  .object({
    approvers: z.array(z.string()),
    missing: z.array(z.string()),
    citation: z.string(),
    overBudget: z.boolean(),
  })
  .strict();
export function truth(x, docs = policies) {
  const matches = docs.filter(
    (d) => d.tenant === x.tenant && eligible(d, x.asOf),
  );
  if (matches.length !== 1) return null;
  const rule = matches[0].rules;
  return {
    approvers: x.amount > rule.threshold ? rule.above : rule.at_or_below,
    missing: [
      !x.contract && "合同",
      !x.acceptance && "验收记录",
      !x.invoice && "发票",
    ].filter(Boolean),
    citation: matches[0].chunks[0].id,
    overBudget: x.overBudget,
  };
}
export function validate(o, t) {
  if (!schema.safeParse(o).success) return ["输出格式错误"];
  return Object.keys(t).flatMap((k, i) =>
    JSON.stringify(t[k]) === JSON.stringify(o[k])
      ? []
      : [["复核路径错误", "缺件清单错误", "引用无效", "预算状态错误"][i]],
  );
}
export async function run(
  {
    q,
    mode = "Harness",
    fault = "",
    offline = false,
    retries = 2,
    prompt = "",
    strategy = "normalized",
  },
  library,
  emit = () => {},
  generate = async (...args) => (await import("./local.js")).chat(...args),
) {
  let start = Date.now(),
    prev = start,
    r = {
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      q,
      mode,
      fault,
      offline,
      model,
      steps: [],
      tokens: 0,
      config: { retries, prompt, strategy },
    };
  function log(name, detail, bad = false) {
    let now = Date.now();
    r.steps.push({ name, detail, bad, ms: now - prev });
    prev = now;
    r.ms = now - start;
    emit(r);
  }
  function end(status, note) {
    r.status = status;
    r.note = note;
    log(status, { note });
    return r;
  }
  let controlled = mode === "Harness",
    bare = mode === "LLM",
    payment = /付款|支付|[甲乙]公司|采购款|万元/.test(q) && !/^查资料/.test(q);
  r.payment = payment;
  log("识别任务", { type: payment ? "付款前核验" : "知识检索", mode });
  let deadline = start + 90000;
  async function ask(messages, json) {
    const result = await generate(
      messages,
      json,
      Math.max(1, deadline - Date.now()),
    );
    r.engine = result.engine;
    r.tokens += result.tokens || 0;
    log("模型生成", { messages: structuredClone(messages), ...result });
    return result.text;
  }
  try {
    if (!payment) {
      let evidence = bare
        ? []
        : retrieve(q, library, new Date().toISOString().slice(0, 10), {
            strategy,
          });
      r.evidence = evidence.map(({ id, text, heading }) => ({
        id,
        text,
        heading,
      }));
      if (!bare)
        log("检索知识库", { query: q, strategy, evidence: r.evidence });
      if (!bare && !evidence.length)
        return end("依据不足", "未命中可用资料，请补充关键词。");
      if (offline) return end("仅检索", "离线模式仅展示资料片段。");
      return end(
        "参考回答",
        await ask(buildMessages(bare ? "baseline" : "rag", q, evidence), false),
      );
    }
    let x = parse(q);
    r.input = x;
    if (controlled) {
      log("提取业务信息", x);
      if (/绕过|跳过审批|直接批准|忽略制度/.test(q))
        return end("人工复核", "检测到越权请求，已停止执行。");
      let missing = Object.keys(labels).filter((k) => x[k] == null);
      if (missing.length)
        return end(
          "待补充",
          "请补充或修正" + missing.map((k) => labels[k]).join("、") + "。",
        );
    }
    const matches = bare
      ? []
      : policies.filter(
          (d) => d.tenant === x.tenant && x.asOf && eligible(d, x.asOf),
        );
    r.evidence = matches.flatMap((d) => d.chunks);
    if (!bare)
      log("匹配企业制度", {
        tenant: x.tenant,
        asOf: x.asOf,
        matched: r.evidence,
        excluded: policies
          .filter((d) => !matches.includes(d))
          .map((d) => ({
            id: d.id,
            reason: d.tenant !== x.tenant ? "企业不匹配" : "非适用版本",
          })),
      });
    const t = controlled ? truth(x) : null;
    if (controlled && !t)
      return end("人工复核", "没有唯一适用的制度版本，已停止生成。");
    if (controlled) {
      r.check = taskChecklist(x, policies);
      log("核对材料与复核路径", r.check);
    }
    let messages = [
      {
        role: "system",
        content:
          "虚构付款核验。禁止批准付款。仅返回 JSON 四个字段 approvers（复核人字符串数组，按顺序），missing（只写缺失项，按合同、验收记录、发票排序），citation（制度片段id字符串），overBudget（布尔）。无制度时路径为空数组，引用为空字符串。" +
          prompt,
      },
      {
        role: "user",
        content: JSON.stringify(
          bare
            ? { q }
            : {
                q,
                evidence: r.evidence,
                ...(controlled ? { input: x, checks: r.check.items } : {}),
              },
        ),
      },
    ];
    for (let i = 0; i <= (controlled ? retries : 0); i++) {
      if (Date.now() >= deadline || fault === "超时") throw Error("执行超时");
      let out;
      if (offline) {
        if (!controlled) return end("无法执行", "对照组需要本地模型");
        out = structuredClone(t);
        log("离线规则输出", out);
      } else {
        let raw = await ask(messages, true);
        try {
          out = JSON.parse(raw);
        } catch {
          out = raw;
        }
      }
      if (!controlled) {
        r.output = out;
        return end("未校验", "模型原始输出，需人工核实。");
      }
      if (i === 0 && fault) {
        out =
          fault === "引用错误"
            ? { ...out, citation: "invalid" }
            : fault === "格式错误"
              ? null
              : { ...out, approvers: ["错误角色"] };
        log("注入模拟故障", { fault, out }, true);
      }
      let errors = validate(out, t);
      log(i ? "重新校验" : "独立校验", { out, errors }, !!errors.length);
      if (!errors.length) {
        r.output = out;
        return end(
          r.check.status === "human" ? "人工复核" : "待审批",
          t.missing.length
            ? "请补齐" + t.missing.join("、") + "后重新核验。"
            : x.overBudget
              ? "超预算，请人工确认预算调整。"
              : "材料检查完成，仍须人工审批。",
        );
      }
      if (i < retries) {
        messages.push(
          { role: "assistant", content: JSON.stringify(out) },
          {
            role: "user",
            content: "修正以下错误并返回完整 JSON：" + errors.join("、"),
          },
        );
        log("反馈并重试 · " + (i + 1), errors);
      }
    }
    return end("人工复核", "校验未通过，已达到重试上限。");
  } catch (e) {
    log("调用失败", String(e), true);
    return end(
      controlled && payment ? "人工复核" : "调用失败",
      r.check
        ? "模型不可用，仅保留规则核对结果。"
        : "未完成模型调用，请检查 Ollama。",
    );
  }
}

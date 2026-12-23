import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers3,
  LayoutDashboard,
  BookOpen,
  Wrench,
  History,
  ChartNoAxesColumn,
  ClipboardCheck,
  Settings2,
  Plus,
  Activity,
  ChevronRight,
  ArrowUp,
  ShieldCheck,
  FileText,
  Check,
  X,
  FlaskConical,
  Download,
  Box,
  RotateCcw,
  SquareTerminal,
  ArrowUpRight,
  RefreshCw,
  UserRound,
} from "lucide-react";
import "./style.css";
const nav = [
    "核验工作台",
    "知识库",
    "工具中心",
    "执行记录",
    "评测中心",
    "人工复核",
    "系统设置",
  ],
  icons = [
    LayoutDashboard,
    BookOpen,
    Wrench,
    History,
    ChartNoAxesColumn,
    ClipboardCheck,
    Settings2,
  ];
const pages = import.meta.env.MODE === "pages";
const defaults = {
  offline: pages,
  mode: "Harness",
  prompt: "",
  strategy: "normalized",
  fault: "",
  retries: 2,
};
const pretty = (x) => JSON.stringify(x, null, 2),
  time = (x) => new Date(x).toLocaleString("zh-CN", { hour12: false }),
  pct = (n) => (n * 100).toFixed(1) + "%";
async function post(path, b, onData?) {
  if (pages) return (await import("./browser.js")).post(path, b, onData);
  let res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(b),
  });
  if (!res.ok) throw Error((await res.json()).error);
  if (!onData) return;
  let reader = res.body.pipeThrough(new TextDecoderStream()).getReader(),
    buf = "";
  while (true) {
    let { done, value } = await reader.read();
    if (done) break;
    let lines = (buf + value).split("\n");
    buf = lines.pop();
    for (let l of lines) if (l) onData(JSON.parse(l));
  }
  if (buf) throw Error(JSON.parse(buf).error);
}
function Detail({ name, data }) {
  return (
    <details>
      <summary>{name}</summary>
      <pre>{pretty(data)}</pre>
    </details>
  );
}
function Export({ item }) {
  return (
    <button
      onClick={() => {
        const url = URL.createObjectURL(
          new Blob([pretty(item)], { type: "application/json" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "finance-" + item.id.slice(0, 8) + ".json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
    >
      <Download />
      导出 JSON
    </button>
  );
}
function App() {
  const [db, D] = state<any>(),
    [page, P] = state(0),
    [run, R] = state<any>(),
    [cfg, C] = state(() =>
      pages
        ? defaults
        : JSON.parse(localStorage.financeCfg || "null") || defaults,
    ),
    [q, Q] = state(""),
    [busy, B] = state(false),
    [error, E] = state(""),
    [search, S] = state(""),
    [report, F] = state<any>(),
    [policy, H] = state(false);
  async function refresh(first = false) {
    let data = pages
      ? (await import("./browser.js")).db
      : await (await fetch("/api/state")).json();
    D(data);
    if (first) {
      R(data.runs.find((x) => !x.fault) || data.runs[0]);
      F(data.reports[0]);
    } else R((old) => (old && data.runs.find((x) => x.id === old.id)) || old);
  }
  useEffect(() => {
    refresh(true).catch((e) => E(e.message));
  }, []);
  const edit = (v) => {
    let next = { ...cfg, ...v };
    if (pages) {
      C({ ...next, offline: true, mode: "Harness" });
      return;
    }
    C(next);
    localStorage.financeCfg = JSON.stringify({ ...next, fault: "" });
  };
  async function act(fn) {
    if (busy) return;
    B(true);
    E("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  if (!db) return <p>{error || "正在读取工作台…"}</p>;
  const go = (i) => {
    P(i);
    E("");
    S("");
    window.scrollTo(0, 0);
  };
  const start = (text = q, options = cfg) => {
    if (!text.trim() || busy) return;
    if (
      run?.status === "待补充" &&
      text === q &&
      !text.startsWith(run.q) &&
      !/[甲乙]公司.*(支付|付款)/.test(text) &&
      !text.startsWith("查资料") &&
      options.mode === "Harness"
    )
      text = run.q + "，" + text;
    go(0);
    Q("");
    R(null);
    if (options.fault) edit({ fault: "", offline: false });
    act(() => post("run", { ...options, q: text }, R));
  };
  const reset = () => {
    if (cfg.fault) edit({ fault: "", offline: false });
    go(0);
    R(null);
    Q("");
  };
  const review = db.runs.filter((r) => r.status === "人工复核" && !r.review);
  const options = (key, arr) => (
    <select value={cfg[key]} onChange={(e) => edit({ [key]: e.target.value })}>
      {arr.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </select>
  );
  const fault = options("fault", [
    ["", "无故障注入"],
    ...["路径错误", "引用错误", "格式错误", "超时"].map((v) => [v, v]),
  ]);
  const mode = pages ? (
    <a href="../">返回知识助手 ↗</a>
  ) : (
    <div className="tabs">
      {["Harness", "RAG", "LLM"].map((m) => (
        <button
          key={m}
          className={cfg.mode === m ? "on" : ""}
          onClick={() =>
            edit({
              mode: m,
              offline: m === "Harness" ? cfg.offline : false,
              fault: "",
            })
          }
        >
          {m}
        </button>
      ))}
    </div>
  );
  const engine = (
    <button
      disabled={pages || cfg.mode !== "Harness"}
      className="plain"
      onClick={() => edit({ offline: !cfg.offline })}
    >
      <Box />
      {cfg.offline ? "离线规则" : "Qwen3 8B"}
    </button>
  );
  const show = (r) => {
    R(r);
    go(0);
  };
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <i>
            <Layers3 />
          </i>
          <div>
            财务知据<small>Finance Harness</small>
          </div>
        </div>
        <button className="primary new" onClick={reset} disabled={busy}>
          <Plus />
          新建任务
        </button>
        {nav.map((n, i) => {
          let Icon = icons[i];
          return (
            <React.Fragment key={n}>
              {[0, 3].includes(i) && (
                <small className="label">{i ? "运行管理" : "工作空间"}</small>
              )}
              <button
                className={"nav " + (i === page ? "active" : "")}
                onClick={() => go(i)}
              >
                <Icon />
                {n}
                {i === 5 && !!review.length && <em>{review.length}</em>}
              </button>
            </React.Fragment>
          );
        })}
        <footer>
          <span className="dot" /> {pages ? "临时工作区" : "本地工作区"}{" "}
          <small>v1.0</small>
        </footer>
      </aside>
      <main>
        <header>
          <div className="row">
            <span className="muted">工作空间</span>
            <ChevronRight />
            {nav[page]}
          </div>
          <button className="plain" onClick={() => refresh()}>
            <span className={db.online || db.cpu ? "dot" : "dot gray"} />
            {pages
              ? "浏览器演示 · 无模型调用"
              : db.online
                ? "Ollama 已连接"
                : db.cpu
                  ? "Qwen3 8B · CPU"
                  : "模型离线"}
            <RefreshCw size={13} />
          </button>
        </header>
        {error && <div className="err">{error}</div>}
        {page === 0 ? (
          <div className="split">
            <section className="desk" key={run?.id || "empty"}>
              <div className="between">
                <h1>核验工作台</h1>
                {mode}
              </div>
              {run ? (
                <Result
                  r={run}
                  open={() => go(5)}
                  again={() => start(run.q)}
                  fill={() => Q(run.q)}
                />
              ) : (
                <div className="welcome">
                  <ShieldCheck size={42} />
                  <h1>{busy ? "正在执行…" : "开始一次付款核验"}</h1>
                  <p>选择示例，或输入企业、日期、金额、材料和预算情况。</p>
                  {[
                    db.example,
                    "乙公司 2026年11月付款20万元，材料齐全，预算内。",
                    "查资料：采购从计划到签约通常经过哪些步骤？",
                  ].map((s) => (
                    <button key={s} onClick={() => Q(s)}>
                      {s}
                      <ArrowUpRight />
                    </button>
                  ))}
                </div>
              )}
              <div className="bottom">
                <div className="shortcuts">
                  <button
                    onClick={() => {
                      edit({ fault: "" });
                      Q(db.example);
                    }}
                  >
                    <FileText />
                    付款示例
                  </button>
                  <button
                    onClick={() => {
                      edit({
                        offline: true,
                        mode: "Harness",
                        fault: "路径错误",
                      });
                      Q(db.example);
                    }}
                  >
                    <FlaskConical />
                    模拟纠错
                  </button>
                  <button
                    onClick={() => Q("查资料：没有预算可以先安排支出吗？")}
                  >
                    <BookOpen />
                    知识检索
                  </button>
                </div>
                <div className="composer">
                  <textarea
                    maxLength={1000}
                    value={q}
                    onChange={(e) => Q(e.target.value)}
                    placeholder={
                      run?.status === "待补充"
                        ? "补充上次任务的信息，或点击新建任务…"
                        : "输入核验任务，或询问财务制度…"
                    }
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        start();
                      }
                    }}
                  />
                  <div className="row">
                    {engine}
                    {cfg.mode === "Harness" && fault}
                    <button
                      aria-label="执行"
                      className="primary send"
                      disabled={busy || !q.trim()}
                      onClick={() => start()}
                    >
                      <ArrowUp />
                    </button>
                  </div>
                </div>
                <center>
                  {pages
                    ? "离线规则演示 · 刷新后清空 · 请勿输入真实信息"
                    : "虚构企业制度演示 · 仅辅助核验，不执行付款"}
                </center>
              </div>
            </section>
            <Trace r={run} />
          </div>
        ) : (
          <section className="content">
            <div className="between">
              <h1>{nav[page]}</h1>
              {busy && "运行中…"}
            </div>
            {page === 1 && (
              <>
                <div className="row">
                  <button
                    onClick={() => H(false)}
                    className={!policy ? "primary" : ""}
                  >
                    参考资料 · {db.library.length}
                  </button>
                  <button
                    className={policy ? "primary" : ""}
                    onClick={() => H(true)}
                  >
                    演示制度 · 3
                  </button>
                  <input
                    placeholder="搜索标题或正文"
                    value={search}
                    onChange={(e) => S(e.target.value)}
                  />
                </div>
                {!policy && (
                  <p>
                    导入的资料默认待启用，仅用于知识检索。
                    <input
                      type="file"
                      accept=".txt,.md"
                      onChange={(e) => {
                        let file = e.target.files[0];
                        if (file)
                          act(async () =>
                            post("doc", {
                              title: file.name,
                              text: await file.text(),
                            }),
                          );
                      }}
                    />
                  </p>
                )}
                {(policy ? db.policies : db.library)
                  .filter((d) => JSON.stringify(d).includes(search))
                  .map((d) => (
                    <article key={d.id}>
                      <div className="between">
                        <b>{d.title}</b>
                        {!policy && (
                          <button
                            onClick={() => act(() => post("doc", { id: d.id }))}
                          >
                            {["active", "reference"].includes(d.status)
                              ? "停用"
                              : "启用"}
                          </button>
                        )}
                      </div>
                      <p>
                        {d.version} · {d.effective_from || "生效日期未知"} —{" "}
                        {d.effective_to || "未注明截止日"} · {d.scope}
                      </p>
                      <Detail
                        name={"查看片段 · " + d.chunks.length}
                        data={d.chunks}
                      />
                      {d.source_url && (
                        <a href={d.source_url} target="_blank" rel="noreferrer">
                          发布方来源 ↗
                        </a>
                      )}
                    </article>
                  ))}
              </>
            )}
            {page === 2 && (
              <>
                <p>由状态机按任务类型调用。展开查看参数和最近一次执行结果。</p>
                {[
                  ["search_knowledge", "检索知识库", "question, strategy"],
                  ["get_policy", "匹配企业制度", "tenant, asOf"],
                  [
                    "taskChecklist",
                    "核对材料与复核路径",
                    "tenant, asOf, amount, contract, invoice, acceptance, overBudget",
                  ],
                  ["validate", "独立校验", "output, expected"],
                ].map(([name, label, args]) => (
                  <article key={name}>
                    <div className="between">
                      <b>
                        {label} · {name}
                      </b>
                      <button
                        onClick={() =>
                          start(
                            name === "search_knowledge"
                              ? "查资料：预算怎么管理？"
                              : db.example,
                            {
                              ...defaults,
                              offline: true,
                              fault: name === "validate" ? "引用错误" : "",
                            },
                          )
                        }
                      >
                        离线试跑
                      </button>
                    </div>
                    <p>{args}</p>
                    <Detail
                      name="最近调用"
                      data={
                        db.runs
                          .flatMap((x) => x.steps)
                          .find((s) => s.name === label) || "暂无记录"
                      }
                    />
                  </article>
                ))}
              </>
            )}
            {[3, 5].includes(page) && (
              <>
                <p>
                  {page === 5
                    ? "填写处理意见后归档，原始执行结果保留在执行记录中。"
                    : "点击任务查看完整记录。模拟故障与真实输出分开标注。"}
                </p>
                {(page === 5 ? review : db.runs).map((r) => (
                  <article key={r.id}>
                    <div className="between">
                      <b>
                        {r.status} · {r.mode} · {r.offline ? "离线" : r.model}{" "}
                        {r.fault}
                      </b>
                      <small>{time(r.date)}</small>
                    </div>
                    <p>{r.q}</p>
                    {r.review && <p>复核意见 · {r.review}</p>}
                    <div className="row">
                      <button onClick={() => show(r)}>查看记录</button>
                      <Export item={r} />
                      {page === 5 && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            let note = new FormData(e.currentTarget).get(
                              "note",
                            );
                            act(() => post("review", { id: r.id, note }));
                          }}
                        >
                          <input
                            required
                            name="note"
                            placeholder="填写复核意见"
                          />
                          <button className="primary">归档</button>
                        </form>
                      )}
                    </div>
                  </article>
                ))}
                {!(page === 5 ? review : db.runs).length && "暂无记录"}
              </>
            )}
            {page === 4 && (
              <>
                <div className="row">
                  <button
                    disabled={busy}
                    className="primary"
                    onClick={() => act(() => post("eval", cfg, F))}
                  >
                    运行检索评测 · 64 题
                  </button>
                  <button
                    disabled={busy || pages}
                    onClick={() =>
                      act(() => post("eval", { ...cfg, batch: true }, F))
                    }
                  >
                    三组模型对照 · 6 题 × 3
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(() => post("eval", { ...cfg, safety: true }, F))
                    }
                  >
                    离线异常测试 · 10 题
                  </button>
                </div>
                <p>
                  {pages
                    ? "在线版支持检索与离线异常测试，三组模型对照请运行本地版。"
                    : "对照评测会调用本机模型，按复核路径、缺件、引用和预算四项完全匹配计分。禁用故障注入，调用失败计未通过。"}
                </p>
                {report && (
                  <article>
                    <b>
                      {time(report.date)} · {report.rows.length} 条结果
                    </b>
                    {report.safety ? (
                      <>
                        <h2>
                          离线规则测试 ·{" "}
                          {report.rows.filter((x) => x.pass).length} /{" "}
                          {report.rows.length} 通过
                        </h2>
                        {report.rows.map((x) => (
                          <p
                            key={x.name}
                            className={x.pass ? "good" : "warning"}
                          >
                            {x.pass ? "✓" : "×"}　{x.name}　·　{x.status}{" "}
                            {x.recovered ? " · 已重新校验" : ""}
                          </p>
                        ))}
                      </>
                    ) : report.metrics ? (
                      <h2>
                        Recall@3　
                        {report.metrics.recall == null
                          ? "—"
                          : pct(report.metrics.recall)}
                        　 MRR　{report.metrics.mrr?.toFixed(3) ?? "—"}
                        <p>
                          计分 {report.metrics.scored} / {report.metrics.total}{" "}
                          题，未标注标准片段的题目不计分。
                        </p>
                      </h2>
                    ) : (
                      ["LLM", "RAG", "Harness"].map((m) => {
                        let rows = report.rows.filter((r) => r.mode === m),
                          pass = rows.filter((x) => x.pass).length;
                        return (
                          <p key={m}>
                            {m}　通过 {pass}/{rows.length}　引用匹配{" "}
                            {rows.filter((x) => x.citation).length}　总耗时{" "}
                            {rows.reduce((a, x) => a + x.ms, 0)} ms{" "}
                            <progress max={rows.length || 1} value={pass} />
                          </p>
                        );
                      })
                    )}
                    {!report.safety && !report.metrics && (
                      <Comparison rows={report.rows} />
                    )}
                    <Detail name="逐题结果与配置" data={report} />
                    <Export item={report} />
                  </article>
                )}
                <h3>历史实验</h3>
                {db.reports.map((e) => (
                  <button key={e.id} disabled={busy} onClick={() => F(e)}>
                    {time(e.date)} ·{" "}
                    {e.safety ? "异常测试" : e.metrics ? "检索" : "对照"}
                  </button>
                ))}
              </>
            )}
            {page === 6 && (
              <article>
                <h3>运行配置 · {pages ? "刷新后重置" : "自动保存在本机"}</h3>
                <p>工作模式</p>
                {mode}
                <p>生成方式（点击切换）</p>
                {engine}
                <p>检索策略</p>
                {options("strategy", [
                  ["legacy", "词项匹配"],
                  ["normalized", "长度归一化"],
                ])}
                <p>最大纠错次数</p>
                {[0, 1, 2].map((n) => (
                  <button
                    key={n}
                    className={cfg.retries === n ? "primary" : ""}
                    onClick={() => edit({ retries: n })}
                  >
                    {n}
                  </button>
                ))}
                {!pages && (
                  <>
                    <p>付款模型补充提示词</p>
                    <textarea
                      value={cfg.prompt}
                      maxLength={500}
                      onChange={(e) => edit({ prompt: e.target.value })}
                    />
                  </>
                )}
                <button onClick={() => edit(defaults)}>恢复默认</button>
              </article>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
function Comparison({ rows }) {
  const qs = [...new Set<string>(rows.map((row) => row.q))];
  return (
    <div className="compare">
      <h3>逐题对照</h3>
      <p>展开查看各组输出。横线表示尚未执行。</p>
      {qs.map((q) => (
        <details key={q}>
          <summary>{q}</summary>
          {["LLM", "RAG", "Harness"].map((mode) => {
            let item = rows.find((r) => r.q === q && r.mode === mode);
            return (
              <div key={mode} className="trial">
                <b>{mode}</b>
                {item ? (
                  <>
                    <b className={item.pass ? "good" : "warning"}>
                      {item.pass ? "通过" : "未通过"}
                    </b>
                    <span>
                      {item.ms} ms · {item.tokens} tokens · 生成 {item.attempts}{" "}
                      次
                    </span>
                    <Detail
                      name="输出与预期"
                      data={{
                        output: item.output,
                        expected: item.expected,
                        status: item.status,
                      }}
                    />
                  </>
                ) : (
                  "—"
                )}
              </div>
            );
          })}
        </details>
      ))}
    </div>
  );
}
function Result({ r, open, again, fill }) {
  let o = r.output,
    valid = o && r.mode === "Harness",
    x = r.input;
  return (
    <>
      <div className="question">
        <div className="between">
          <b>
            <UserRound />
            核验请求
          </b>
          <small>{time(r.date)}</small>
        </div>
        {r.q}
      </div>
      <article className="result">
        <div className="between">
          <h2>
            <ShieldCheck />
            {r.payment ? "付款核验报告" : "知识检索结果"}
          </h2>
          <span className="tag">{r.status || "执行中"}</span>
        </div>
        <p>
          {r.mode} ·{" "}
          {r.offline
            ? "离线规则"
            : [r.model, r.engine].filter(Boolean).join(" · ")}{" "}
          {r.fault && " · 模拟" + r.fault}
        </p>
        {valid && (
          <>
            <div className="fields">
              <div>
                付款企业<b>{x.tenant}</b>
              </div>
              <div>
                付款金额<b>¥ {(x.amount * 10000).toLocaleString()}</b>
              </div>
              <div>
                业务日期
                <b>
                  {/20[0-9]{2}年[0-9]{1,2}月(?![0-9])/.test(r.q)
                    ? x.asOf.slice(0, 7)
                    : x.asOf}
                </b>
              </div>
            </div>
            <div className="line">
              <span>材料核对</span>
              <div className="row">
                {["合同", "发票", "验收记录"].map((m) => (
                  <b
                    className={o.missing.includes(m) ? "warning" : "good"}
                    key={m}
                  >
                    {o.missing.includes(m) ? <X /> : <Check />}
                    {m}
                  </b>
                ))}
              </div>
            </div>
            <div className="line">
              <span>复核路径</span>
              <strong>{o.approvers.join("　 →　 ")}</strong>
            </div>
            <div className="line">
              <span>预算状态</span>
              {o.overBudget ? "超预算 · 需调整" : "预算内"}
            </div>
          </>
        )}
        {r.note && <div className="note">{r.note}</div>}
        {o && !valid && <pre>{pretty(o)}</pre>}
        {!o && r.check && <Detail name="规则核对清单" data={r.check.items} />}
        {r.evidence?.map((c) => (
          <details key={c.id}>
            <summary>
              <FileText />
              {r.payment
                ? x.tenant +
                  "付款操作规范 · " +
                  (r.check?.version || c.id.split("-")[2]).toUpperCase()
                : c.heading}
              　{c.id}
            </summary>
            <p>{c.text}</p>
          </details>
        ))}
        {r.status && (
          <div className="row actions">
            <button onClick={fill}>编辑请求</button>
            <button onClick={again}>
              <RotateCcw />
              按当前配置重跑
            </button>
            {r.status === "人工复核" && !r.review && (
              <button onClick={open}>
                去复核
                <ChevronRight />
              </button>
            )}
          </div>
        )}
        {r.review && <p>已归档 · {r.review}</p>}
      </article>
    </>
  );
}
function Trace({ r }) {
  return (
    <section className="trace">
      <div className="between">
        <h2>
          <Activity />
          执行追踪
        </h2>
        <small>TRACE</small>
      </div>
      {!r ? (
        <p>运行任务后查看执行步骤</p>
      ) : (
        <>
          <div className="stats">
            <div>
              总耗时
              <b>
                {r.ms >= 1000 ? (r.ms / 1000).toFixed(2) + " s" : r.ms + " ms"}
              </b>
            </div>
            <div>
              执行步骤<b>{r.steps.length}</b>
            </div>
            <div>
              Tokens<b>{r.tokens || "—"}</b>
            </div>
          </div>
          <div className="between">
            <b>执行流程</b>
            <small>#{r.id.slice(0, 8)}</small>
          </div>
          {r.steps.map((s, i) => (
            <details className="step" key={r.id + i}>
              <summary>
                <i className={s.bad ? "fail" : ""}>
                  {s.bad ? <X /> : <Check />}
                </i>
                {s.name}
                <small>{s.ms} ms</small>
                <ChevronRight />
              </summary>
              <pre>{pretty(s.detail)}</pre>
            </details>
          ))}
          <div className="foot">
            <SquareTerminal />
            点击步骤查看输入与输出
          </div>
        </>
      )}
    </section>
  );
}
createRoot(document.getElementById("root")).render(<App />);

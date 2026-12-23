import { safety } from "./safety.js";
import { read } from "./local.js";
import http from "node:http";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { run, policies, example, model, host, validate } from "./harness.js";
import { runExperiment } from "./product.js";
import { parseImport } from "./core.js";
import { z } from "zod";
import { cases, safetyCases } from "./suite.js";
fs.mkdirSync("runtime", { recursive: true });
const db = new DatabaseSync("runtime/local.db");
db.exec(
  "CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,kind TEXT,body TEXT)",
);
const save = (kind, obj) =>
  db
    .prepare("INSERT OR REPLACE INTO records VALUES(?,?,?)")
    .run(obj.id, kind, JSON.stringify(obj));
const list = (kind) =>
  db
    .prepare("SELECT body FROM records WHERE kind=? ORDER BY rowid DESC")
    .all(kind)
    .map((x) => JSON.parse(x.body));
const library = () => list("doc");
if (!library().length)
  read("library")
    .reverse()
    .forEach((d) => save("doc", d));
const port = Number(process.env.PORT || 4328);
const config = z.object({
  mode: z.enum(["Harness", "RAG", "LLM"]).default("Harness"),
  offline: z.boolean().default(false),
  fault: z.enum(["", "路径错误", "引用错误", "格式错误", "超时"]).default(""),
  retries: z.number().int().min(0).max(2).default(2),
  strategy: z.enum(["legacy", "normalized"]).default("normalized"),
  prompt: z.string().max(500).default(""),
});
async function online() {
  try {
    return (
      await (
        await fetch(host + "tags", { signal: AbortSignal.timeout(1500) })
      ).json()
    ).models.some((x) => x.name === model);
  } catch {
    return false;
  }
}
http
  .createServer(async (req, res) => {
    const send = (x) => res.end(JSON.stringify(x));
    try {
      if (
        !["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host)
      )
        throw Error("仅限本机");
      const path = req.url.split("?")[0];
      if (!path.startsWith("/api/")) {
        const file = path === "/" ? "index.html" : path.slice(1);
        if (
          !/^(index\.html|assets\/[\w.-]+\.(js|css))$/.test(file) ||
          !fs.existsSync("dist/" + file)
        ) {
          res.writeHead(404);
          return res.end();
        }
        res.setHeader(
          "Content-Type",
          { html: "text/html", css: "text/css", js: "text/javascript" }[
            file.split(".").pop()
          ] + "; charset=utf-8",
        );
        return fs.createReadStream("dist/" + file).pipe(res);
      }
      res.setHeader("Content-Type", "application/json");
      if (path === "/api/state")
        return send({
          online: await online(),
          cpu: fs.existsSync((await import("./cpu.js")).weights),
          runs: list("run"),
          reports: list("eval"),
          library: library(),
          policies,
          example,
        });
      if (
        req.method !== "POST" ||
        req.headers.origin !== "http://" + req.headers.host ||
        req.headers["content-type"] !== "application/json"
      )
        throw Error("只接受本地请求");
      let str = "";
      req.setEncoding("utf8");
      for await (const c of req) {
        str += c;
        if (str.length > 120000) throw Error("输入过长");
      }
      const b = JSON.parse(str),
        cfg = config.parse(b);
      if (path === "/api/review") {
        let item = list("run").find(
          (x) => x.id === b.id && x.status === "人工复核",
        );
        if (!item) throw Error("未找到记录");
        item.review = z.string().trim().min(1).max(500).parse(b.note);
        save("run", item);
        return send(true);
      }
      if (path === "/api/doc") {
        let doc = b.id
          ? library().find((d) => d.id === b.id)
          : parseImport(
              b.text,
              b.title,
              { today: new Date().toISOString().slice(0, 10) },
              crypto.randomUUID(),
            );
        if (b.id)
          doc.status = ["active", "reference"].includes(doc.status)
            ? "disabled"
            : doc.kind === "user_document"
              ? "active"
              : "reference";
        save("doc", doc);
        return send(true);
      }
      res.setHeader("Content-Type", "application/x-ndjson");
      const stream = (x) => res.write(JSON.stringify(x) + "\n");
      if (path === "/api/run") {
        const result = await run(
          { ...cfg, q: z.string().trim().min(1).max(1000).parse(b.q) },
          library(),
          stream,
        );
        save("run", result);
        return res.end();
      }
      if (path === "/api/eval") {
        const e = {
          id: crypto.randomUUID(),
          date: new Date().toISOString(),
          cfg,
          rows: [],
        };
        if (b.safety) {
          await safety(e);
        } else if (b.batch) {
          if (
            !(await online()) &&
            !fs.existsSync((await import("./cpu.js")).weights)
          )
            throw Error("请先启动 Ollama");
          for (let c of cases)
            for (let mode of ["LLM", "RAG", "Harness"]) {
              if (res.destroyed) return;
              let r = await run(
                { ...cfg, offline: false, fault: "", q: c.q, mode },
                library(),
              );
              e.rows.push({
                engine: r.engine,
                mode,
                q: c.q,
                expected: c.expected,
                pass: !validate(r.output, c.expected).length,
                citation: r.output?.citation === c.expected.citation,
                ms: r.ms,
                tokens: r.tokens,
                status: r.status,
                output: r.output,
                attempts: r.steps.filter((s) => s.name === "模型生成").length,
              });
              stream(e);
            }
        } else {
          let result = runExperiment(
            [...read("evaluation"), ...read("regression")],
            library(),
            cfg,
          );
          e.metrics = result.metrics;
          e.rows = result.results;
          e.fingerprint = result.corpus_fingerprint;
        }
        save("eval", e);
        stream(e);
        return res.end();
      }
      throw Error("无此接口");
    } catch (err) {
      if (!res.headersSent) res.statusCode = 400;
      send({ error: err.message });
    }
  })
  .listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));

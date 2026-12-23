import { run, policies, example } from "./harness.js";
import { parseImport } from "./core.js";
import { runExperiment } from "./product.js";
import { safety } from "./safety.js";
import library from "./data/library.json" with { type: "json" };
import evaluation from "./data/evaluation.json" with { type: "json" };
import regression from "./data/regression.json" with { type: "json" };
export const db = { library, policies, example, runs: [], reports: [] };
const offline = (args) =>
  run({ ...args, offline: true, mode: "Harness" }, library, undefined, () => {
    throw Error("在线演示禁用模型");
  });
db.runs.push(await offline({ q: example }));
export async function post(path, b, emit) {
  const date = new Date().toISOString(),
    id = crypto.randomUUID();
  if (path === "run") {
    const r = await offline(b);
    db.runs.unshift(r);
    emit(r);
  } else if (path === "eval") {
    const e = { id, date, cfg: b, rows: [] };
    if (b.batch) throw Error("请运行本地版");
    if (b.safety) await safety(e);
    else {
      let result = runExperiment([...evaluation, ...regression], library, b);
      e.metrics = result.metrics;
      e.rows = result.results;
    }
    db.reports.unshift(e);
    emit(e);
  } else if (path === "review") {
    if (!b.note.trim()) throw Error("请填写复核意见");
    db.runs.find((r) => r.id === b.id).review = b.note;
  } else if (path === "doc") {
    if (!b.id)
      library.unshift(
        parseImport(b.text, b.title, { today: date.slice(0, 10) }, id),
      );
    else {
      const d = library.find((x) => x.id === b.id);
      d.status = ["active", "reference"].includes(d.status)
        ? "disabled"
        : d.kind === "user_document"
          ? "active"
          : "reference";
    }
  }
}

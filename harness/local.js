import fs from "node:fs";
export const read = (name) =>
  JSON.parse(fs.readFileSync("data/" + name + ".json"));
import { model, host } from "./harness.js";
let fallback = false;
export async function chat(messages, json, timeout) {
  const start = Date.now();
  if (!fallback)
    try {
      let response = await fetch(host + "chat", {
        method: "POST",
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          think: false,
          format: json ? "json" : undefined,
          options: { num_ctx: 4096, temperature: 0, num_predict: 400 },
        }),
        signal: AbortSignal.timeout(timeout),
      });
      let data = await response.json();
      if (!data.message?.content) throw Error(data.error || "模型无响应");
      return {
        text: data.message.content,
        tokens: data.eval_count + data.prompt_eval_count,
        engine: "Ollama",
      };
    } catch (e) {
      fallback = true;
    }
  return (await import("./cpu.js")).cpu(
    messages,
    json,
    timeout - (Date.now() - start),
  );
}

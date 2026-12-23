import { getLlama, LlamaChatSession } from "node-llama-cpp";
import fs from "node:fs";
let model,
  locked = false;
export const weights = process.env.FINANCE_GGUF || "";
export async function cpu(messages, json, timeout) {
  if (!weights || !fs.existsSync(weights))
    throw Error("请启动 Ollama 或设置 FINANCE_GGUF");
  if (locked) throw Error("CPU 模型正在执行其他任务");
  locked = true;
  let context;
  try {
    let signal = AbortSignal.timeout(Math.max(1, timeout));
    if (!model) {
      const llama = await getLlama({ gpu: "metal", build: "never" });
      model = await llama.loadModel({ modelPath: weights, gpuLayers: 0 });
    }
    context = await model.createContext({ contextSize: 4096 });
    let seq = context.getSequence();
    let session = new LlamaChatSession({
      contextSequence: seq,
      systemPrompt: messages[0].content,
    });
    const text = await session.prompt(
      messages
        .slice(1)
        .map((m) => m.content)
        .join("\n") + " /no_think",
      { signal, temperature: 0, maxTokens: 400 },
    );
    const usage = seq.tokenMeter.getState();
    return {
      text: text.trim().replace(/^\x60\x60\x60(json)?\s*|\x60\x60\x60$/g, ""),
      tokens: usage.usedInputTokens + usage.usedOutputTokens,
      engine: "llama.cpp CPU",
    };
  } finally {
    locked = false;
    await context?.dispose();
  }
}

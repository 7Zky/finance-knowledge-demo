export default {
  build: { target: "es2022" },
  plugins: [
    {
      name: "local-only", enforce:"pre",
      resolveId(id) {
        if (id === "./local.js") return "\0local-only";
      },
      load(id) {
        if (id === "\0local-only")
          return 'export function chat(){throw Error("仅本地版支持模型")}';
      },
    },
  ],
};

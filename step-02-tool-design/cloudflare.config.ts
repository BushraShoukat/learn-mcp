import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-02",
    compatibilityDate: "2026-12-14",
    entrypoint,
    env: {
      NOTES: bindings.kv({ id: "410406ad35e14716b1c1458235bd2994" }),
    },
  },
});

import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-03",
    compatibilityDate: "2026-12-14",
    entrypoint,
    env: {
      NOTES: bindings.kv({ id: "b8171e627e8c44b7b7a8bddabb89ae08" }),
    },
  },
});

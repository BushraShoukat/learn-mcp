import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-04",
    compatibilityDate: "2026-12-14",
    entrypoint,
    env: {
      BETTER_AUTH_SECRET: bindings.secret(),
      AUTH_DB: bindings.d1({ id: "1e2773a5-b378-466a-b18a-712e777a71de" }),
      NOTES: bindings.kv({ id: "bd69d75599ad422e9c83942564b9086f" }),
    },
  },
});

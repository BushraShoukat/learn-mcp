import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [cloudflareTest({ config: true, miniflare: { bindings: { DATABASE_URL: process.env.STOCKROOM_LOCAL_TEST ?? "" } } })],
});

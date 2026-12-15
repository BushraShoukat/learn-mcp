import { AsyncLocalStorage } from "node:async_hooks";
import { requireMcpAuth } from "@better-auth/mcp";
import { makeAuth, origin, resource } from "./auth";
import { page } from "./pages";

type Tenant = { orgId: string; userId: string; role: "admin" | "member" };
const context = new AsyncLocalStorage<Tenant>();
export function tenant() {
  const value = context.getStore();
  if (!value) throw new Error("Sign in again.");
  return value;
}

export function protect(handler: ExportedHandlerFetchHandler<Env>): ExportedHandler<Env> {
  return {
    async fetch(request, env, ctx) {
      const path = new URL(request.url).pathname;
      const browser = request.headers.get("origin");
      if (browser && browser !== origin) return new Response("Forbidden", { status: 403 });
      if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32)
        return new Response("Authentication unavailable", { status: 503 });
      const auth = makeAuth(env.AUTH_DB, env.BETTER_AUTH_SECRET);
      if (path === "/mcp") {
        return requireMcpAuth(auth, async (req, claims) => {
          const { sub: userId, orgId } = claims;
          if (!userId || typeof orgId !== "string" || !orgId || !claims.exp)
            return new Response("Reconnect and select a company.", { status: 403 });
          const role = await env.AUTH_DB.prepare(
            "SELECT role FROM member WHERE organizationId=? AND userId=?"
          ).bind(orgId, userId).first<string>("role");
          if (role !== "admin" && role !== "member")
            return new Response("Company membership required.", { status: 403 });
          if (req.headers.get("Mcp-Method") === "subscriptions/listen")
            return new Response("Refresh manually for private data.", { status: 403 });
          return context.run({ orgId, userId, role }, async () => {
            const response = await handler(request, env, ctx);
            const headers = new Headers(response.headers);
            headers.set("Cache-Control", "private, no-store");
            return new Response(response.body, { status: response.status, headers });
          });
        }, { resource, requiredScopes: ["mcp"] })(request);
      }
      if (["/login", "/company", "/consent"].includes(path)) return page(path);
      if (["/.well-known/oauth-authorization-server/api/auth", "/.well-known/oauth-authorization-server"].includes(path))
        return auth.handler(new Request(origin + "/api/auth/.well-known/oauth-authorization-server", request));
      if (path.startsWith("/api/auth/") || path.startsWith("/.well-known/"))
        return auth.handler(request);
      return new Response("Not found", { status: 404 });
    },
  };
}

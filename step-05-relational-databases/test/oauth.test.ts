import { exports, env } from "cloudflare:workers";
import { it, expect } from "vitest";
import { origin, resource } from "../src/auth";
import sql from "../migrations/0001_auth.sql?raw";

it("completes DCR, PKCE, company choice and consent with a real access token", async () => {
  const db = env.AUTH_DB;
  await db.batch(sql.split(";").map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
  const cookies = new Map<string,string>();
  async function call(path: string, data?: object, form = false) {
    const r = await exports.default.fetch(origin+"/api/auth/"+path, {
      method: data ? "POST" : "GET", redirect:"manual",
      headers: { Origin:origin, Accept:"application/json", Cookie:[...cookies.values()].join("; "),
        "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" },
      body: data ? form ? new URLSearchParams(data as Record<string,string>).toString() : JSON.stringify(data) : undefined,
    });
    for(const c of r.headers.getSetCookie()) cookies.set(c.split("=")[0],c.split(";")[0]);
    const out = r.headers.has("Location") ? {url:r.headers.get("Location")} : await r.json<Record<string,string>>();
    if(r.status>=400) throw Error(path.split("?")[0]+" "+r.status+" "+("error" in out ? out.error : "failed"));
    return out as Record<string,string>;
  }
  const redirect_uri = "https://example.com/callback";
  const scope = "mcp openid profile offline_access";
  const client = await call("oauth2/register", {redirect_uris:[redirect_uri],client_name:"Stockroom test",
    token_endpoint_auth_method:"none",grant_types:["authorization_code","refresh_token"],response_types:["code"],scope});
  const verifier = crypto.randomUUID().replaceAll("-","").repeat(2);
  const challenge = Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))).toString("base64url");
  const args = new URLSearchParams({client_id:client.client_id,redirect_uri,resource,response_type:"code",
    code_challenge:challenge,code_challenge_method:"S256",state:crypto.randomUUID(),scope});
  const invalid = new URLSearchParams(args);
  invalid.set("redirect_uri", "https://other.example.com/callback");
  const denied = await exports.default.fetch(origin + "/api/auth/oauth2/authorize?" + invalid, {redirect:"manual"});
  expect(denied.headers.get("location") ?? "").not.toMatch(/^https:\/\/other[.]example/);
  expect(denied.status).toBeGreaterThanOrEqual(300);
  const login = await call("oauth2/authorize?"+args);
  const query = (data: Record<string,string>, path: string) => {
    const url = new URL(data.url || data.redirect_uri,origin);
    expect(url.pathname).toBe(path);
    return url.search.slice(1);
  };
  const signup = await call("sign-up/email",{name:"Demo",email:"fiction@example.com",password:crypto.randomUUID(),
    oauth_query:query(login,"/login")});
  const companies = await call("organization/list") as unknown as {id:string}[];
  await call("organization/set-active",{organizationId:companies[0].id});
  const consent = await call("oauth2/continue",{postLogin:true,oauth_query:query(signup,"/company")});
  const done = await call("oauth2/consent",{accept:true,oauth_query:query(consent,"/consent")});
  const callback = new URLSearchParams(query(done,"/callback"));
  expect(callback.get("iss")).toBe(origin+"/api/auth");
  expect(callback.get("state")).toBe(args.get("state"));
  const code = callback.get("code");
  const token = await call("oauth2/token",{grant_type:"authorization_code",client_id:client.client_id,
    code,code_verifier:verifier,redirect_uri,resource},true);
  const r = await exports.default.fetch(resource,{method:"POST",headers:{
    Host:new URL(origin).host, Authorization:"Bearer "+token.access_token,
    "Content-Type":"application/json", Accept:"application/json, text/event-stream",
    "Mcp-Method":"tools/list", "Mcp-Protocol-Version":"2026-07-28",
  },body:JSON.stringify({jsonrpc:"2.0",method:"tools/list",id:1,params:{_meta:{
    "io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}
  }}})});
  expect(r.status).toBe(200);
  expect(await r.json()).toHaveProperty("result.tools");
},20000);

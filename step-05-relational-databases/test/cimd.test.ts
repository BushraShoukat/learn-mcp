import { env, exports } from "cloudflare:workers";
import { it, expect, vi, afterEach } from "vitest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { makeAuth, origin, resource } from "../src/auth";
import sql from "../migrations/0001_auth.sql?raw";

afterEach(() => vi.unstubAllGlobals());

it("handles the ChatGPT CIMD scopes, issuer, PKCE and signed client authentication", async () => {
  const db = env.AUTH_DB;
  await db.batch(sql.split(";").map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
  const client_id = "https://chatgpt.com/oauth/client.json";
  const redirect_uri = "https://chatgpt.com/connector_platform_oauth_redirect";
  const jwks_uri = "https://chatgpt.com/oauth/jwks.json";
  const issuer = origin + "/api/auth";
  const scope = "openid profile offline_access mcp";
  // Only this test uses a synthetic signing key and mocked public documents.
  const pair = await generateKeyPair("RS256");
  const key = { ...await exportJWK(pair.publicKey), kid: "fixture", alg: "RS256", use: "sig" };
  const fetched = new Set<string>();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe("manual");
    fetched.add(url);
    if (url === jwks_uri) return Response.json({keys:[key]});
    if (url !== client_id) throw Error("Unexpected destination");
    return Response.json({
      client_id, client_uri:"https://chatgpt.com/", redirect_uris:[redirect_uri],
      client_name:"ChatGPT", logo_uri:"https://persistent.oaistatic.com/sonic/misc/openai-logo.png",
      token_endpoint_auth_method:"private_key_jwt",
      token_endpoint_auth_methods_supported:["none","private_key_jwt"],
      grant_types:["authorization_code","refresh_token","urn:ietf:params:oauth:grant-type:jwt-bearer"],
      response_types:["code"],token_endpoint_auth_signing_alg:"RS256",jwks_uri,
    });
  });
  let auth = makeAuth(db,env.BETTER_AUTH_SECRET);
  const cookies = new Map<string,string>();
  async function call(path: string, data?: object, form = false) {
    const r = await auth.handler(new Request(issuer+"/"+path, {
      method: data ? "POST" : "GET", redirect:"manual",
      headers: { Origin:origin, Accept:"application/json", Cookie:[...cookies.values()].join("; "),
        "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" },
      body: data ? form ? new URLSearchParams(data as Record<string,string>).toString() : JSON.stringify(data) : undefined,
    }));
    for(const c of r.headers.getSetCookie()) cookies.set(c.split("=")[0],c.split(";")[0]);
    const out = r.headers.has("Location") ? {url:r.headers.get("Location")} : await r.json<Record<string,string>>();
    if(r.status>=400) throw Error(path.split("?")[0]+" "+r.status+" "+("error" in out ? out.error : "failed"));
    return out as Record<string,string>;
  }
  const verifier = crypto.randomUUID().replaceAll("-","").repeat(2);
  const challenge = Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))).toString("base64url");
  const args = new URLSearchParams({client_id,redirect_uri,resource,response_type:"code",
    code_challenge:challenge,code_challenge_method:"S256",state:crypto.randomUUID(),scope});
  // Simulate a client cached before the scope fix, then a new Worker request.
  const first = new URLSearchParams(args);
  first.set("scope","mcp");
  await call("oauth2/authorize?"+first);
  await db.prepare("UPDATE oauthClient SET scopes=? WHERE clientId=?")
    .bind(JSON.stringify(["mcp"]),client_id).run();
  auth = makeAuth(db,env.BETTER_AUTH_SECRET);
  const login = await call("oauth2/authorize?"+args);
  const query = (data: Record<string,string>, path: string) => {
    const url = new URL(data.url || data.redirect_uri,origin);
    expect(url.searchParams.get("error")).toBeNull();
    expect(url.origin).toBe(origin);
    expect(url.pathname).toBe(path);
    return url.search.slice(1);
  };
  const signup = await call("sign-up/email",{name:"Demo",email:"fiction@example.com",password:crypto.randomUUID(),
    oauth_query:query(login,"/login")});
  const companies = await call("organization/list") as unknown as {id:string}[];
  await call("organization/set-active",{organizationId:companies[0].id});
  const consent = await call("oauth2/continue",{postLogin:true,oauth_query:query(signup,"/company")});
  const done = await call("oauth2/consent",{accept:true,oauth_query:query(consent,"/consent")});
  const back = new URL(done.url || done.redirect_uri);
  expect(back.origin+back.pathname).toBe(redirect_uri);
  expect(back.searchParams.get("state")).toBe(args.get("state"));
  expect(back.searchParams.get("iss")).toBe(issuer);
  const code = back.searchParams.get("code");
  const assertion = await new SignJWT({}).setProtectedHeader({alg:"RS256",kid:key.kid})
    .setIssuer(client_id).setSubject(client_id).setAudience(issuer)
    .setJti(crypto.randomUUID()).setIssuedAt().setExpirationTime("2m").sign(pair.privateKey);
  const token = await call("oauth2/token",{grant_type:"authorization_code",client_id,
    client_assertion:assertion,client_assertion_type:"urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
    code,code_verifier:verifier,redirect_uri,resource},true);
  expect(fetched.has(jwks_uri)).toBe(true);
  expect(Boolean(token.id_token && token.refresh_token)).toBe(true);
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

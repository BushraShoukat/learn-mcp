import { questions } from "../src/sales";
import { SignJWT, generateKeyPair, exportJWK } from "jose";
let signing: CryptoKey;
import { beforeAll, vi, afterEach } from "vitest";
import { env } from "cloudflare:workers";
import { makeAuth, origin, resource, metadata } from "../src/auth";
import sql from "../migrations/0001_auth.sql?raw";

let bearer = "";
let other = "";
let secondCompany = "";
const company = "company1";
async function mint(sub = "alice", orgId = company, aud = resource, delta = 600, scope = "mcp") {
  return new SignJWT({ sub, orgId, scope, aud, iss: origin + "/api/auth",
    client_id: "test", azp: "test", jti: crypto.randomUUID(),
    exp: Math.floor(Date.now()/1000) + delta,
  }).setIssuedAt().setProtectedHeader({alg:"EdDSA",typ:"at+jwt",kid:"test"}).sign(signing);
}
beforeAll(async () => {
  const db = env.AUTH_DB;
  await db.batch(sql.split(";").map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
  for (const id of ["alice","bob"]) {
    await db.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,0,1,1)")
      .bind(id,id,id+"@example.test").run();
  }
  for (const id of [company, "company2"]) {
    await db.prepare("INSERT INTO organization(id,name,slug,createdAt) VALUES (?,?,?,1)").bind(id,id,id).run();
  }
  for (const [user,org,role] of [["alice",company,"admin"],["bob",company,"member"],["alice","company2","member"]]) {
    await db.prepare("INSERT INTO member(id,userId,organizationId,role,createdAt) VALUES (?,?,?,?,1)")
      .bind(user+org,user,org,role).run();
  }
  const pair = await generateKeyPair("EdDSA");
  signing = pair.privateKey;
  await db.prepare("INSERT INTO jwks(id, publicKey, privateKey, createdAt, alg) VALUES (?,?,?,?,?)")
    .bind("test", JSON.stringify(await exportJWK(pair.publicKey)), "unused", Date.now(), "EdDSA").run();
  bearer = await mint();
  other = await mint("bob");
  secondCompany = await mint("alice","company2");
});
afterEach(() => vi.unstubAllGlobals());
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

async function request(name?: string, args = {}, id = 1, op?: string, token = bearer) {
  const method = op ?? (name ? "tools/call" : "tools/list");
  const version = "2026-07-28";
  const response = await exports.default.fetch(resource, {
    method: "POST",
    headers: {
      Host: new URL(origin).host, Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "Mcp-Protocol-Version": version,
      "Mcp-Method": method,
      ...(name && { "Mcp-Name": name }),
    },
    body: JSON.stringify({
      jsonrpc: "2.0", id, method,
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": version,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
        ...(op === "resources/read" ? args : name && { name, arguments: args }),
      },
    }),
  });
  const body = await response.text();
  expect(response.status, body).toBe(200);
  const reply: unknown = JSON.parse(body);
  expect(reply).toMatchObject({ id, jsonrpc: "2.0" });
  return reply;
}


it("lists three read-only sales tools", async () => {
  const tools = ["describe_schema","answer_business_question","compare_designs"].map(name=>({name,annotations:{readOnlyHint:true}}));
  expect(await request()).toMatchObject({result:{tools}});
});
it.each([
  ["describe_schema",{orgId:"another"}],
  ["compare_designs",{sql:"select 1"}],
  ["answer_business_question",{question:"custom"}],
  ["answer_business_question",{question:"monthly_revenue",orgId:"another"}],
] as const)("rejects extraneous or invalid %s input",async(name,args)=>{
  expect(await request(name,args)).toMatchObject({result:{isError:true}});
});
it("protects discovery and requires valid audience and expiry", async () => {
  for (const token of ["", "invalid", await mint("alice",company,origin+"/wrong"), await mint("alice",company,resource,-500)]) {
    const response = await exports.default.fetch(resource, {method:"POST",headers: token ? {Authorization:"Bearer "+token}:{}});
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain("resource_metadata");
  }
  for (const suffix of ["oauth-protected-resource/mcp","oauth-authorization-server/api/auth"]) {
    const res = await exports.default.fetch(origin+"/.well-known/"+suffix);
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc).toMatchObject(suffix.includes("protected") ? {resource} : {issuer:origin+"/api/auth"});
  }
});
it("denies a valid identity token without the mcp permission", async () => {
  const token = await mint("alice",company,resource,600,"openid profile offline_access");
  const res = await exports.default.fetch(resource,{method:"POST",headers:{Authorization:"Bearer "+token}});
  expect(res.status).toBe(403);
  expect(res.headers.get("WWW-Authenticate")).toContain("insufficient_scope");
});
it("creates a personal company at registration", async () => {
  const res = await exports.default.fetch(origin+"/api/auth/sign-up/email", {
    method:"POST", headers:{"Content-Type":"application/json", Origin:origin},
    body:JSON.stringify({name:"Demo",email:"demo@example.com",password:crypto.randomUUID()})
  });
  expect(res.status).toBe(200);
  const {user} = await res.json<{user:{id:string}}>();
  expect(await env.AUTH_DB.prepare("SELECT role FROM member WHERE userId=?").bind(user.id).first("role")).toBe("admin");
});
it.each([301,302,303,307,308,304])("CIMD status %i", async status => {
  vi.stubGlobal("fetch", async () => new Response(null,{status}));
  const result = metadata("https://chatgpt.com/oauth/client.json");
  if (status === 304) expect((await result).status).toBe(304);
  else await expect(result).rejects.toThrow("Redirect refused");
});
it("blocks unrelated origins and metadata destinations", async () => {
  await expect(metadata("https://example.org/client.json")).rejects.toThrow("Unsupported");
  await expect(metadata("https://chatgpt.com/oauth/jwks.json?other=1")).rejects.toThrow("Unsupported");
  await expect(metadata("https://chatgpt.com.example.org/oauth/jwks.json")).rejects.toThrow("Unsupported");
  const res = await exports.default.fetch(resource, { headers: { Origin:"https://example.org" } });
  expect(res.status).toBe(403);
});
it.runIf(env.DATABASE_URL?.startsWith("postgres://postgres:") && env.DATABASE_URL.includes("@127.0.0.1:"))("runs all reports through authenticated MCP and isolates companies",async()=>{
  const schema = await request("describe_schema");
  expect(schema).toHaveProperty("result.structuredContent.tables.length",5);
  const report = await request("compare_designs");
  expect(report).toHaveProperty("result.structuredContent.conflicts.length",1);
  for(const question of Object.keys(questions)) {
    const result = await request("answer_business_question",{question});
    expect(result).toHaveProperty("result.structuredContent.rows.0");
  }
  const args={question:"order_count"};
  expect(await request("answer_business_question",args,1,undefined,other)).toHaveProperty("result.structuredContent.rows.0.orders","365");
  expect(await request("answer_business_question",args,1,undefined,secondCompany)).toHaveProperty("result.structuredContent.rows.0.orders","0");
},30000);
it("checks the caller's current membership", async () => {
  await env.AUTH_DB.prepare("UPDATE member SET role='member' WHERE userId='alice'").run();
  expect(await request()).toHaveProperty("result.tools");
  await env.AUTH_DB.prepare("DELETE FROM member WHERE userId='alice'").run();
  const res = await exports.default.fetch(resource,{method:"POST",headers:{Authorization:"Bearer "+bearer}});
  expect(res.status).toBe(403);
});

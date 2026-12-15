import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";

export const origin = "https://learn-mcp-step-05.bushrashoukatwork.workers.dev";
export const resource = origin + "/mcp";

const clientDocuments = new Set([
  "https://chatgpt.com/oauth/client.json",
  "https://claude.ai/oauth/client.json",
]);
const chatGptKeys = "https://chatgpt.com/oauth/jwks.json";

export async function metadata(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(input instanceof Request ? input.url : String(input));
  // Better Auth uses the same transport to verify signed client assertions.
  if (!clientDocuments.has(url.href) && url.href !== chatGptKeys) {
    throw new Error("Unsupported metadata URL");
  }
  const headers = new Headers({ Accept: "application/json" });
  const etag = new Headers(init?.headers).get("if-none-match");
  if (etag) headers.set("if-none-match", etag);
  const response = await fetch(url.href, { headers, redirect: "manual", signal: init?.signal });
  if ([301,302,303,307,308].includes(response.status)) throw new Error("Redirect refused");
  return response;
}

export function makeAuth(db: D1Database, secret: string) {
  return betterAuth({
    database: db,
    baseURL: origin,
    secret,
    trustedOrigins: [origin],
    emailAndPassword: { enabled: true, minPasswordLength: 12 },
    databaseHooks: {
      user: { create: { after: async user => {
        const company = crypto.randomUUID();
        await db.batch([
          db.prepare("INSERT INTO organization (id,name,slug,createdAt) VALUES (?,?,?,?)")
            .bind(company, "Personal company", "personal-" + company, Date.now()),
          db.prepare("INSERT INTO member (id,organizationId,userId,role,createdAt) VALUES (?,?,?,?,?)")
            .bind(crypto.randomUUID(), company, user.id, "admin", Date.now()),
        ]);
      } } },
    },
    plugins: [
      organization({ creatorRole: "admin" }),
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource, loginPage: "/login", consentPage: "/consent",
        scopes: ["openid", "profile", "offline_access", "mcp"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        clientRegistrationDefaultScopes: ["mcp"],
        // Registration capabilities only. The user still consents to requested scopes.
        clientRegistrationAllowedScopes: ["openid", "profile", "offline_access"],
        postLogin: {
          page: "/company",
          shouldRedirect: ({ isContinuation }) => !isContinuation,
          consentReferenceId: ({ session }) => {
            if (typeof session.activeOrganizationId !== "string") throw new Error("Select a company");
            return session.activeOrganizationId;
          },
        },
        customAccessTokenClaims: ({ referenceId }) => ({ orgId: referenceId }),
      }),
      cimd({
        isMetadataDocumentUrlAllowed: url => clientDocuments.has(url),
        fetchClientMetadataResource: metadata,
        metadataProfile: "mcp-2026-07-28",
      }),
    ],
  });
}

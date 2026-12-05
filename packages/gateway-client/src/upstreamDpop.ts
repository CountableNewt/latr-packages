import type { OAuthSession } from "@atproto/oauth-client-browser";
import { LATR_XRPC, latrXrpcPath } from "./xrpc";

export type LatrBookmarkUpstreamProofPlan = Readonly<{
  transport: "header" | "body";
  specs: readonly UpstreamProofSpec[];
}>;

function normalizedGatewayPath(gatewayPath: string): string {
  const path = gatewayPath.startsWith("/") ? gatewayPath : `/${gatewayPath}`;
  return stripQueryAndFragment(path);
}

/**
 * Exact PDS calls made by each bookmark XRPC route. Consumers must mint one
 * proof per call, in this order. Migration carries its larger pool in the JSON
 * body to avoid reverse-proxy header limits.
 */
export function bookmarkUpstreamProofPlanForGatewayRequest(
  gatewayMethod: string,
  gatewayPath: string,
  storageMode: "space" | "public" = "space",
): LatrBookmarkUpstreamProofPlan | null {
  const method = gatewayMethod.toUpperCase();
  const path = normalizedGatewayPath(gatewayPath);
  const spec = (xr: string, verb: "GET" | "POST", count = 1): UpstreamProofSpec => ({ xrpcMethod: xr, httpMethod: verb, count });
  const ensure = spec("com.atproto.space.createSpace", "POST");
  const list = (count: number) => spec("com.atproto.space.listRecords", "GET", count);
  const get = (count: number) => spec("com.atproto.space.getRecord", "GET", count);
  const write = (count = 1) => spec("com.atproto.space.applyWrites", "POST", count);
  const normal = (specs: UpstreamProofSpec[], publicFallback = true): LatrBookmarkUpstreamProofPlan => {
    if (storageMode === "public" && publicFallback) {
      return { transport: "header", specs: [list(1), get(1), ...specs.map((entry) => ({ ...entry, xrpcMethod: entry.xrpcMethod.replace("com.atproto.space.", "com.atproto.repo.") }))] };
    }
    return { transport: "header", specs: [ensure, ...specs] };
  };
  const is = (name: keyof typeof LATR_XRPC) => path === latrXrpcPath(LATR_XRPC[name]);
  if (method === "GET") {
    if (is("listBookmarks")) return normal([list(9)]);
    if (is("listTags")) return normal([list(1)]);
    if (is("getBookmark")) return normal([list(8), get(1)]);
    if (is("getPreferences")) return normal([get(1)], false);
    if (is("authProbe")) return normal([spec("com.atproto.server.getSession", "GET"), list(2)]);
  }
  if (method === "PATCH" && is("setBookmarkState")) return normal([get(2), write()]);
  if (method === "POST") {
    if (is("saveBookmark")) return normal([list(8), get(2), write()]);
    if (is("setBookmarkTags")) return normal([get(3), write()]);
    if (is("renameBookmarkTag") || is("deleteBookmarkTag")) return normal([list(1), write()]);
    if (is("syncBookmarkMetadata")) return normal([list(9), write()]);
    if (is("setBookmarkState") || is("deleteBookmark")) return normal([get(2), write()]);
    if (is("setPreferences")) return normal([get(1), write()], false);
    if (is("migrateBookmarks")) return {
      transport: "body",
      specs: [ensure, spec("com.atproto.repo.listRecords", "GET", 40), list(200), get(76), write(25), spec("com.atproto.repo.applyWrites", "POST", 25)],
    };
    if (is("migratePublic")) return {
      transport: "body",
      specs: [ensure, spec("com.atproto.repo.listRecords", "GET", 1), spec("com.atproto.repo.getRecord", "GET", 25), get(101), write(25), spec("com.atproto.repo.applyWrites", "POST", 25)],
    };
  }
  return null;
}

/** PDS XRPC method the gateway write-through path uses for a gateway route. */
export function pdsXrpcMethodForGatewayRequest(
  gatewayMethod: string,
  gatewayPath: string
): { xrpcMethod: string; httpMethod: "GET" | "POST" } | null {
  const method = gatewayMethod.toUpperCase();
  const path = normalizedGatewayPath(gatewayPath);

  const bookmarkPlan = bookmarkUpstreamProofPlanForGatewayRequest(method, path);
  if (bookmarkPlan) {
    const primary = bookmarkPlan.specs.at(-1);
    return primary
      ? { xrpcMethod: primary.xrpcMethod, httpMethod: primary.httpMethod }
      : null;
  }

  if (method === "GET" && path === "/v1/latr/saves") {
    return { xrpcMethod: "com.atproto.repo.listRecords", httpMethod: "GET" };
  }
  if (method === "GET" && path.startsWith("/v1/latr/saves/subject")) {
    return { xrpcMethod: "com.atproto.repo.getRecord", httpMethod: "GET" };
  }
  if (method === "POST" && path === "/v1/latr/saves") {
    return { xrpcMethod: "com.atproto.repo.createRecord", httpMethod: "POST" };
  }
  if (method === "PATCH" && path.includes("/v1/latr/saves/") && path.endsWith("/state")) {
    return { xrpcMethod: "com.atproto.repo.putRecord", httpMethod: "POST" };
  }
  if (method === "DELETE" && path.startsWith("/v1/latr/saves/")) {
    return { xrpcMethod: "com.atproto.repo.deleteRecord", httpMethod: "POST" };
  }
  return null;
}

function stripQueryAndFragment(url: string): string {
  const fragmentIndex = url.indexOf("#");
  const queryIndex = url.indexOf("?");
  if (fragmentIndex === -1 && queryIndex === -1) return url;
  if (fragmentIndex === -1) return url.slice(0, queryIndex);
  if (queryIndex === -1) return url.slice(0, fragmentIndex);
  return url.slice(0, Math.min(fragmentIndex, queryIndex));
}

async function sha256Base64Url(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  let binary = "";
  for (const byte of view) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type TokenSet = {
  access_token: string;
};

type SessionWithTokenSet = OAuthSession & {
  getTokenSet(refresh: boolean | "auto"): Promise<TokenSet>;
};

export type UpstreamDpopProofOptions = {
  /** Use the same access token the gateway `Authorization` header will carry. */
  accessToken?: string;
  /** Pre-resolved PDS DPoP nonce (skips refresh probe when set). */
  pdsDpopNonce?: string;
};

async function resolveAccessToken(
  oauthSession: OAuthSession,
  accessToken?: string
): Promise<string> {
  if (accessToken) return accessToken;
  const tokenSet = await (oauthSession as SessionWithTokenSet).getTokenSet("auto");
  return tokenSet.access_token;
}

function pdsOrigin(pdsBase: string): string {
  return new URL(`${pdsBase.replace(/\/$/, "")}/`).origin;
}

async function readCachedNonce(
  oauthSession: OAuthSession,
  origin: string
): Promise<string | undefined> {
  try {
    const cached = await oauthSession.server.dpopNonces.get(origin);
    return cached || undefined;
  } catch {
    return undefined;
  }
}

async function writeCachedNonce(
  oauthSession: OAuthSession,
  origin: string,
  nonce: string
): Promise<void> {
  try {
    await oauthSession.server.dpopNonces.set(origin, nonce);
  } catch {
    // Ignore cache write failures; caller may still use the nonce directly.
  }
}

function nonceFromResponse(response: Response): string | undefined {
  return response.headers.get("DPoP-Nonce") ?? response.headers.get("dpop-nonce") ?? undefined;
}

async function captureNonceFromResponse(
  oauthSession: OAuthSession,
  origin: string,
  response: Response
): Promise<string | undefined> {
  const headerNonce = nonceFromResponse(response);
  if (headerNonce) {
    await writeCachedNonce(oauthSession, origin, headerNonce);
    return headerNonce;
  }
  return readCachedNonce(oauthSession, origin);
}

/** Capture an explicitly returned nonce before considering the SDK cache. */
async function captureNonceHeaderOnly(
  oauthSession: OAuthSession,
  origin: string,
  response: Response
): Promise<string | undefined> {
  const headerNonce = nonceFromResponse(response);
  if (!headerNonce) return undefined;
  await writeCachedNonce(oauthSession, origin, headerNonce);
  return headerNonce;
}

import { COLLECTION_BOOKMARK } from "./collections";

const LATR_SAVED_ITEM_COLLECTION = COLLECTION_BOOKMARK;

/** Advance the PDS DPoP nonce chain via an authenticated read (never a fake write). */
async function advancePdsDpopNonceViaListRecords(
  oauthSession: OAuthSession,
  pdsBase: string,
  origin: string
): Promise<string | undefined> {
  const params = new URLSearchParams({
    repo: oauthSession.did,
    collection: LATR_SAVED_ITEM_COLLECTION,
    limit: "1",
  });
  const response = await oauthSession.fetchHandler(
    `${pdsBase}/xrpc/com.atproto.repo.listRecords?${params}`,
    { method: "GET" }
  );
  const headerNonce = await captureNonceHeaderOnly(oauthSession, origin, response);
  if (headerNonce) return headerNonce;
  // fetchHandler may have handled a nonce challenge internally and cached the
  // accepted nonce even when its final successful response omits the header.
  return response.ok ? readCachedNonce(oauthSession, origin) : undefined;
}

/** Fallback when reads omit DPoP-Nonce; invalid POST bodies still rotate the chain. */
async function advancePdsDpopNonceViaWriteProbe(
  oauthSession: OAuthSession,
  pdsBase: string,
  origin: string,
  xrpcMethod: string
): Promise<string | undefined> {
  const response = await oauthSession.fetchHandler(`${pdsBase}/xrpc/${xrpcMethod}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  return captureNonceFromResponse(oauthSession, origin, response);
}

async function advancePdsDpopNonce(
  oauthSession: OAuthSession,
  pdsBase: string,
  origin: string,
  xrpcMethod: string,
  httpMethod: "GET" | "POST"
): Promise<string | undefined> {
  const fromList = await advancePdsDpopNonceViaListRecords(oauthSession, pdsBase, origin);
  if (fromList) return fromList;

  const fallbackMethod =
    httpMethod === "GET" ? "com.atproto.repo.createRecord" : xrpcMethod;
  return advancePdsDpopNonceViaWriteProbe(
    oauthSession,
    pdsBase,
    origin,
    fallbackMethod
  );
}

/**
 * Authenticate a PDS read and return its accepted nonce for upstream proofs.
 * The SDK may refresh the nonce internally; each proof still needs a unique jti.
 *
 * Uses GET listRecords so DevTools does not show spurious createRecord/putRecord
 * 400s during gateway save prep. Record writes still happen only on the gateway.
 */
export async function refreshPdsDpopNonce(
  oauthSession: OAuthSession,
  xrpcMethod = "com.atproto.repo.createRecord",
  httpMethod: "GET" | "POST" = "POST"
): Promise<string | undefined> {
  const tokenInfo = await oauthSession.getTokenInfo();
  const pdsBase = tokenInfo.aud.replace(/\/$/, "");
  const origin = pdsOrigin(pdsBase);
  return advancePdsDpopNonce(oauthSession, pdsBase, origin, xrpcMethod, httpMethod);
}

/**
 * Best-effort nonce discovery when the cache is empty (e.g. first app load).
 * Prefer {@link refreshPdsDpopNonce} before minting upstream write proofs.
 */
export async function primePdsDpopNonce(
  oauthSession: OAuthSession
): Promise<string | undefined> {
  const tokenInfo = await oauthSession.getTokenInfo();
  const pdsBase = tokenInfo.aud.replace(/\/$/, "");
  const origin = pdsOrigin(pdsBase);

  const existing = await readCachedNonce(oauthSession, origin);
  if (existing) return existing;

  return advancePdsDpopNonce(
    oauthSession,
    pdsBase,
    origin,
    "com.atproto.repo.createRecord",
    "POST"
  );
}

/** Mint a PDS-bound DPoP proof for gateway write-through (`X-ATProto-Upstream-DPoP`). */
export async function createUpstreamDpopProof(
  oauthSession: OAuthSession,
  xrpcMethod: string,
  httpMethod: "GET" | "POST",
  options: UpstreamDpopProofOptions = {}
): Promise<string> {
  const tokenInfo = await oauthSession.getTokenInfo();
  const pdsBase = tokenInfo.aud.replace(/\/$/, "");
  const htu = stripQueryAndFragment(`${pdsBase}/xrpc/${xrpcMethod}`);

  const accessToken = await resolveAccessToken(oauthSession, options.accessToken);
  const ath = await sha256Base64Url(accessToken);
  const nonce =
    options.pdsDpopNonce ??
    (await refreshPdsDpopNonce(oauthSession, xrpcMethod, httpMethod));

  if (!nonce) {
    throw new Error("PDS DPoP nonce unavailable after priming; retry the request");
  }

  const key = oauthSession.server.dpopKey;
  const jwk = key.bareJwk;
  if (!jwk) {
    throw new Error("OAuth session DPoP key is unavailable");
  }

  const supported =
    oauthSession.server.serverMetadata.dpop_signing_alg_values_supported;
  const alg =
    supported?.find((candidate) => key.algorithms.includes(candidate)) ??
    key.algorithms[0];
  if (!alg) {
    throw new Error("OAuth session DPoP key has no supported algorithm");
  }

  const now = Math.floor(Date.now() / 1000);
  const claims: Record<string, string | number> = {
    iat: now,
    jti: Math.random().toString(36).slice(2),
    htm: httpMethod,
    htu,
    ath,
    nonce,
  };

  return key.createJwt({ alg, typ: "dpop+jwt", jwk }, claims);
}

export type UpstreamProofSpec = {
  xrpcMethod: string;
  httpMethod: "GET" | "POST";
  count?: number;
};

export type LatrBookmarkMigrationInput = {
  limit?: number;
  cursor?: string;
  [key: string]: unknown;
};

/** Comma-separated upstream proofs for multi-write gateway routes (one proof per PDS call). */
export async function createUpstreamDpopProofPool(
  oauthSession: OAuthSession,
  specs: UpstreamProofSpec[],
  options: UpstreamDpopProofOptions = {}
): Promise<string> {
  const accessToken = await resolveAccessToken(oauthSession, options.accessToken);

  const proofs: string[] = [];
  let suppliedNonce = options.pdsDpopNonce;
  for (const spec of specs) {
    const count = spec.count ?? 1;
    for (let index = 0; index < count; index += 1) {
      const pdsDpopNonce = suppliedNonce ??
        (await refreshPdsDpopNonce(oauthSession, spec.xrpcMethod, spec.httpMethod));
      suppliedNonce = undefined;

      if (!pdsDpopNonce) {
        throw new Error("PDS DPoP nonce unavailable after priming; retry the request");
      }

      proofs.push(
        await createUpstreamDpopProof(oauthSession, spec.xrpcMethod, spec.httpMethod, {
          accessToken,
          pdsDpopNonce,
        })
      );
    }
  }
  return proofs.join(",");
}

/** Mint the complete ordered proof pool required by a bookmark XRPC request. */
export async function createBookmarkUpstreamDpopProofPool(
  oauthSession: OAuthSession,
  gatewayMethod: string,
  gatewayPath: string,
  options: UpstreamDpopProofOptions = {}
): Promise<string> {
  const plan = bookmarkUpstreamProofPlanForGatewayRequest(gatewayMethod, gatewayPath);
  if (!plan) {
    throw new Error(`Unsupported L@tr bookmark XRPC route: ${gatewayMethod.toUpperCase()} ${normalizedGatewayPath(gatewayPath)}`);
  }
  return createUpstreamDpopProofPool(oauthSession, [...plan.specs], options);
}

/** Add the migration proof pool to the request body while preserving its input. */
export async function createBookmarkMigrationRequestInput(
  oauthSession: OAuthSession,
  input: LatrBookmarkMigrationInput = {},
  options: UpstreamDpopProofOptions = {}
): Promise<LatrBookmarkMigrationInput & { upstreamDpopProof: string }> {
  return {
    ...input,
    upstreamDpopProof: await createBookmarkUpstreamDpopProofPool(
      oauthSession,
      "POST",
      latrXrpcPath(LATR_XRPC.migrateBookmarks),
      options
    ),
  };
}

/** Serialize a migration request with its body-carried upstream proof pool. */
export async function createBookmarkMigrationRequestBody(
  oauthSession: OAuthSession,
  input: LatrBookmarkMigrationInput = {},
  options: UpstreamDpopProofOptions = {}
): Promise<string> {
  return JSON.stringify(await createBookmarkMigrationRequestInput(oauthSession, input, options));
}

/** Upstream proofs for POST /v1/latr/saves (url + subject saves may create or update multiple records). */
export async function createSaveUpstreamDpopProofPool(
  oauthSession: OAuthSession,
  options: UpstreamDpopProofOptions = {}
): Promise<string> {
  return createUpstreamDpopProofPool(
    oauthSession,
    [
      { xrpcMethod: "com.atproto.repo.listRecords", httpMethod: "GET", count: 2 },
      { xrpcMethod: "com.atproto.repo.applyWrites", httpMethod: "POST", count: 2 },
    ],
    options
  );
}

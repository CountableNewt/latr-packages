/** An unsupported endpoint is the only safe reason to select public storage. */
export function isUnsupportedSpacesResponse(status: number, failure: unknown): boolean {
  const body = failure && typeof failure === "object" ? failure as { error?: unknown; message?: unknown } : { error: failure };
  if (status === 404 && body.error === "InvalidRequest" && body.message === "Unknown handler") return true;
  return (status === 400 || status === 404 || status === 501) && typeof body.error === "string" &&
    ["MethodNotImplemented", "MethodNotFound", "UnknownMethod", "NotImplemented", "XRPCNotSupported", "XrpcNotSupported"].includes(body.error);
}

/** Probe before OAuth: old servers may reject the space scope itself.
 * Auth errors demonstrate that the endpoint exists; connectivity, rate limits,
 * generic 404s, and server failures must never select public storage.
 */
export async function probePdsSpacesSupport(
  pdsEndpoint: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<"supported" | "unsupported" | "unknown"> {
  const base = new URL(pdsEndpoint);
  if (base.username || base.password || !["https:", "http:"].includes(base.protocol)) {
    throw new Error("Invalid PDS endpoint");
  }
  const url = `${pdsEndpoint.replace(/\/$/, "")}/xrpc/com.atproto.space.listSpaces`;
  let response: Response;
  try {
    response = await fetcher(url, { method: "GET", headers: { Accept: "application/json" }, signal: signal ?? AbortSignal.timeout(8000) });
  } catch { return "unknown"; }
  if (response.ok || response.status === 401 || response.status === 403) return "supported";
  const failure = await response.json().catch(() => ({})) as { error?: unknown };
  if (isUnsupportedSpacesResponse(response.status, failure)) return "unsupported";
  return "unknown";
}

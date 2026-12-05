import { expect, test } from "bun:test";
import { isUnsupportedSpacesResponse, probePdsSpacesSupport } from "./spacesCapability";
const response = (status: number, error: string) => (async () => new Response(JSON.stringify({ error }), { status })) as typeof fetch;
test("only explicit unsupported endpoints select public fallback", async () => {
  expect(await probePdsSpacesSupport("https://pds.example", response(404, "XRPCNotSupported"))).toBe("unsupported");
  expect(await probePdsSpacesSupport("https://pds.example", response(401, "AuthRequired"))).toBe("supported");
  expect(await probePdsSpacesSupport("https://pds.example", response(403, "Forbidden"))).toBe("supported");
  for (const [status, error] of [[404, "NotFound"], [429, "RateLimitExceeded"], [503, "Unavailable"]] as const) {
    expect(await probePdsSpacesSupport("https://pds.example", response(status, error))).toBe("unknown");
  }
});
test("network failures do not select public storage", async () => {
  expect(await probePdsSpacesSupport("https://pds.example", (async () => { throw new Error("offline"); }) as typeof fetch)).toBe("unknown");
});


test("capability and gateway dispatch use the same strict unsupported responses", () => {
  for (const error of ["MethodNotImplemented", "MethodNotFound", "UnknownMethod", "NotImplemented", "XRPCNotSupported", "XrpcNotSupported"]) {
    for (const status of [400, 404, 501]) expect(isUnsupportedSpacesResponse(status, error)).toBe(true);
    for (const status of [401, 403, 429, 500, 503]) expect(isUnsupportedSpacesResponse(status, error)).toBe(false);
  }
  expect(isUnsupportedSpacesResponse(404, { error: "InvalidRequest", message: "Unknown handler" })).toBe(true);
  expect(isUnsupportedSpacesResponse(400, { error: "InvalidRequest", message: "Unknown handler" })).toBe(false);
  expect(isUnsupportedSpacesResponse(404, { error: "InvalidRequest", message: "Unknown handler for a record" })).toBe(false);
});

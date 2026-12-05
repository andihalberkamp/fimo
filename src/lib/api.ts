import { NextResponse } from "next/server";
import { authenticateToken, bearerToken, type ApiDevice } from "./apiAuth";

// Shared plumbing for /api/v1, the stable JSON API of the native apps.
// Every route authenticates with a device token (Authorization: Bearer fimo_...), never with the web session,
// so the middleware lets /api/v1 through and each handler checks the token itself.
// Conventions: JSON bodies, camelCase keys, money in integer cents, dates as YYYY-MM-DD, errors as { error }.

export const API_VERSION = 1;

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "ApiError"; }
}

type Handler<P> = (req: Request, ctx: { device: ApiDevice; params: P }) => Promise<Response | unknown>;

export function apiRoute<P = Record<string, never>>(name: string, handler: Handler<P>) {
  return async (req: Request, ctx: { params: Promise<P> }): Promise<Response> => {
    try {
      const token = bearerToken(req);
      const device = token ? await authenticateToken(token) : null;
      if (!device) return json({ error: "Not signed in." }, 401);
      const result = await handler(req, { device, params: await ctx.params });
      return result instanceof Response ? result : json(result ?? { ok: true });
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message }, e.status);
      // User-facing validation messages from the shared parsers start with these words.
      if (e instanceof Error && /^(Enter|The |Choose|Upload|No file)/.test(e.message)) return json({ error: e.message }, 400);
      console.error("API request failed", { route: name, error_type: (e as Error).name });
      return json({ error: "The request failed." }, 500);
    }
  };
}

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch { /* fall through */ }
  throw new ApiError(400, "Expected a JSON object.");
}

export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export function requireUuid(v: unknown): string {
  if (!isUuid(v)) throw new ApiError(404, "Not found.");
  return v;
}

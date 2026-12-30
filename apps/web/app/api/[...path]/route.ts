import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_API_BASE =
  "https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech";

function getUpstreamBase(): string {
  return (process.env.API_BASE_URL || DEFAULT_API_BASE).replace(/\/$/, "");
}

/**
 * First-party server-side proxy: forwards `/api/*` requests from the browser
 * to the deployed Neon Function (`apps/api`) backed by Lakebase Postgres.
 * Keeps `alumnx_session` httpOnly cookies first-party and avoids exposing
 * internal secrets or cross-origin CORS complexity.
 */
async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  const search = req.nextUrl.search;
  const targetUrl = `${getUpstreamBase()}/api/${path.join("/")}${search}`;

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  const cookie = req.headers.get("cookie");
  const accept = req.headers.get("accept");
  if (contentType) headers.set("content-type", contentType);
  if (cookie) headers.set("cookie", cookie);
  if (accept) headers.set("accept", accept);

  const hasBody = !["GET", "HEAD"].includes(req.method);
  const body = hasBody ? await req.arrayBuffer() : undefined;

  const started = Date.now();
  const displayPath = `/api/${path.join("/")}`;
  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
    });
  } catch (err) {
    const ms = Date.now() - started;
    console.error(
      `[proxy] FAIL  ${req.method.padEnd(6)} ${displayPath} -> 502  ms=${ms}ms  err=${err instanceof Error ? err.message : "Network error"}`,
    );
    return Response.json(
      {
        error: "Could not reach backend API.",
        detail: err instanceof Error ? err.message : "Network error",
      },
      { status: 502 },
    );
  }

  const ms = Date.now() - started;
  const reqId = upstreamRes.headers.get("x-request-id") ?? "-";
  if (upstreamRes.status >= 500) {
    console.error(
      `[proxy] FAIL  ${req.method.padEnd(6)} ${displayPath} -> ${upstreamRes.status}  ms=${ms}ms  req=${reqId}`,
    );
  } else if (upstreamRes.status >= 400) {
    console.warn(
      `[proxy] WARN  ${req.method.padEnd(6)} ${displayPath} -> ${upstreamRes.status}  ms=${ms}ms  req=${reqId}`,
    );
  } else {
    console.log(
      `[proxy] OK    ${req.method.padEnd(6)} ${displayPath} -> ${upstreamRes.status}  ms=${ms}ms  req=${reqId}`,
    );
  }

  const resHeaders = new Headers();
  const upContentType = upstreamRes.headers.get("content-type");
  if (upContentType) resHeaders.set("content-type", upContentType);
  if (reqId !== "-") resHeaders.set("x-request-id", reqId);

  // Forward Set-Cookie headers cleanly (adjust SameSite/Secure for localhost HTTP)
  const isLocalHttp = req.nextUrl.protocol === "http:";
  const setCookies =
    typeof upstreamRes.headers.getSetCookie === "function"
      ? upstreamRes.headers.getSetCookie()
      : [];
  for (const rawCookie of setCookies) {
    const adjusted = isLocalHttp
      ? rawCookie
          .replace(/;\s*Secure/gi, "")
          .replace(/;\s*SameSite=None/gi, "; SameSite=Lax")
      : rawCookie;
    resHeaders.append("set-cookie", adjusted);
  }

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: resHeaders,
  });
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;

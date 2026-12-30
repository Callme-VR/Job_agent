import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { getSessionSecret } from "./env.js";

export const SESSION_COOKIE_NAME = "alumnx_session";

function sign(sessionId: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(sessionId)
    .digest("base64url");
}

function verifyToken(token: string): string | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const sessionId = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!sessionId || !signature) return null;

  const expected = sign(sessionId);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}

/**
 * Resolves the caller's session ID from a signed `httpOnly` cookie.
 * Creates and sets a new cookie transparently if none is present or invalid.
 * Enables zero-friction live evaluation without forcing account signup.
 */
export function resolveSessionId(c: Context): string {
  const raw = getCookie(c, SESSION_COOKIE_NAME);
  if (raw) {
    const verified = verifyToken(raw);
    if (verified) return verified;
  }

  const newId = randomUUID();
  const signed = `${newId}.${sign(newId)}`;
  const isProd = process.env.NODE_ENV === "production";

  setCookie(c, SESSION_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: isProd ? "None" : "Lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });

  return newId;
}

/**
 * The bot check behind paid or spammable endpoints: Ask PayAI's model calls,
 * support reports and sign-in emails.
 *
 * A browser proves itself once at POST /api/captcha and gets a signed pass, so
 * Google is asked once per visit rather than once per message. With no keys
 * set the whole check is off.
 *
 * Server-only.
 */
import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hostnameOf, MARKETING_HOST } from "@/lib/hosts";
import { CAPTCHA_ACTION, CAPTCHA_SITE_KEY } from "./shared";

export const PASS_COOKIE = "payai_human";
export const PASS_SECONDS = 12 * 60 * 60;
/** When Google can't be reached, people aren't locked out: a short pass, with
 *  the ordinary rate limits still applying. */
export const OUTAGE_PASS_SECONDS = 10 * 60;
const MIN_SCORE = 0.5;

const signingSecret = () => process.env.AUTH_SESSION_SECRET?.trim() || (process.env.NODE_ENV !== "production" ? "dev-only-insecure-session-secret" : "");

export function captchaEnabled(): boolean {
  return !!CAPTCHA_SITE_KEY && !!process.env.RECAPTCHA_SECRET_KEY?.trim() && !!signingSecret();
}

const sign = (payload: string) => createHmac("sha256", signingSecret()).update(`captcha-pass.${payload}`).digest("base64url");

export function encodePass(expiresAt: number, id = randomBytes(12).toString("base64url")): string {
  const payload = `${id}~${expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

/** The pass's id, or null when it is missing, forged or expired. */
export function readPass(value: string | undefined | null): string | null {
  const [payload, sig] = (value ?? "").split(".");
  if (!payload || !sig || !signingSecret()) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const [id, expiresAt] = payload.split("~");
  return id && Number(expiresAt) > Date.now() ? id : null;
}

export type CaptchaVerdict = "human" | "refused" | "unavailable";

export async function verifyToken(token: string, host: string | null, fetcher: typeof fetch = fetch): Promise<CaptchaVerdict> {
  try {
    const r = await fetcher("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET_KEY!.trim(), response: token }),
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return "unavailable";
    const j = (await r.json()) as { success?: boolean; score?: number; action?: string; hostname?: string; "error-codes"?: string[] };
    if (!j.success) {
      // A wrong secret is our mistake, not the visitor's.
      const ours = (j["error-codes"] ?? []).some((c) => c.endsWith("input-secret") || c === "bad-request");
      if (ours) console.error(JSON.stringify({ level: "error", kind: "captcha", event: "misconfigured" }));
      return ours ? "unavailable" : "refused";
    }
    const own = hostnameOf(host);
    const hostOk = j.hostname === MARKETING_HOST || (!!own && j.hostname === own);
    return hostOk && j.action === CAPTCHA_ACTION && (j.score ?? 0) >= MIN_SCORE ? "human" : "refused";
  } catch {
    return "unavailable";
  }
}

/**
 * True when this request may go ahead. One pass is one visitor: it has its own
 * limit, so a pass copied to many addresses gains nothing.
 */
export async function hasHumanPass(req: NextRequest): Promise<boolean> {
  if (!captchaEnabled()) return true;
  const id = readPass(req.cookies.get(PASS_COOKIE)?.value);
  if (!id) return false;
  const { rateLimited } = await import("@/lib/platform/ratelimit");
  return !(await rateLimited(req, "human-pass", { max: 120, windowSec: 600, subject: id }));
}

/** What a guarded endpoint answers without a pass. The client runs the check
 *  and tries once more (lib/captcha/client.ts). */
export function humanCheckRequired(message: string): NextResponse {
  return NextResponse.json({ ok: false, code: "human_check", error: message, message }, { status: 403 });
}

import { NextRequest, NextResponse } from "next/server";
import { captchaEnabled, encodePass, OUTAGE_PASS_SECONDS, PASS_COOKIE, PASS_SECONDS, verifyToken } from "@/lib/captcha/server";
import { rateLimited } from "@/lib/platform/ratelimit";

/** POST /api/captcha — trades a reCAPTCHA token for a signed pass cookie. */
export async function POST(req: NextRequest) {
  const limited = await rateLimited(req, "captcha", { max: 10, windowSec: 600 });
  if (limited) return limited;
  if (!captchaEnabled()) return NextResponse.json({ ok: true });

  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  if (!token || token.length > 8192) return NextResponse.json({ ok: false, error: "A token is required." }, { status: 400 });

  const verdict = await verifyToken(token, req.headers.get("host"));
  if (verdict === "refused") return NextResponse.json({ ok: false, error: "The bot check didn't pass." }, { status: 403 });

  const seconds = verdict === "human" ? PASS_SECONDS : OUTAGE_PASS_SECONDS;
  const res = NextResponse.json({ ok: true });
  // Host-only: no other subdomain needs it.
  res.cookies.set(PASS_COOKIE, encodePass(Date.now() + seconds * 1000), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: seconds,
  });
  return res;
}

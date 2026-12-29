import { NextRequest, NextResponse } from "next/server";
import { CAPTCHA_ACTION, CAPTCHA_SITE_KEY, captchaParentOrigin } from "@/lib/captcha/shared";
import { hostKind } from "@/lib/hosts";

/**
 * GET /captcha/frame — the only page that loads Google's script. It gets one
 * token and posts it to the app, and can do nothing else: no network beyond
 * reCAPTCHA, no passkeys. Never served on the app's own host, where it would
 * share an origin with the wallet. Headers here replace the site-wide ones
 * (next.config.ts leaves this path out).
 */
export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  const kind = hostKind(host);
  if (!CAPTCHA_SITE_KEY || !/^[\w-]+$/.test(CAPTCHA_SITE_KEY) || (kind !== "marketing" && kind !== "unsplit")) {
    return new NextResponse("Not found", { status: 404 });
  }
  const parent = captchaParentOrigin(host, `${req.nextUrl.protocol}//${host}`);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Bot check</title></head><body><script>
function send(t){parent.postMessage({type:"payai-captcha",token:t},${JSON.stringify(parent)})}
function ready(){grecaptcha.ready(function(){grecaptcha.execute(${JSON.stringify(CAPTCHA_SITE_KEY)},{action:${JSON.stringify(CAPTCHA_ACTION)}}).then(send,function(){send(null)})})}
</script><script src="https://www.google.com/recaptcha/api.js?render=${CAPTCHA_SITE_KEY}" onload="ready()" onerror="send(null)"></script></body></html>`;
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-get=(), publickey-credentials-create=()",
      "Content-Security-Policy": [
        "default-src 'none'",
        "script-src 'unsafe-inline' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/",
        "frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
        "connect-src https://www.google.com/recaptcha/",
        "img-src https://www.gstatic.com/recaptcha/",
        "style-src 'unsafe-inline'",
        `frame-ancestors ${parent}`,
        "base-uri 'none'",
        "form-action 'none'",
      ].join("; "),
    },
  });
}

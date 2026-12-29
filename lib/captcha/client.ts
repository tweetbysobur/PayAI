/**
 * Browser side of the bot check. Nothing loads until an endpoint asks for it.
 */
import { CAPTCHA_FRAME_PATH, CAPTCHA_SITE_KEY, captchaFrameOrigin } from "./shared";

export const captchaOn = !!CAPTCHA_SITE_KEY;
const TIMEOUT_MS = 8000;

/** Opens the hidden frame, gets one token, and removes the frame again. */
function getToken(): Promise<string | null> {
  return new Promise((resolve) => {
    const origin = captchaFrameOrigin(window.location.host, window.location.origin);
    const frame = document.createElement("iframe");
    const done = (token: string | null) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      frame.remove();
      resolve(token);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.contentWindow) return;
      const d = e.data as { type?: string; token?: unknown } | null;
      if (d?.type === "payai-captcha") done(typeof d.token === "string" && d.token ? d.token : null);
    };
    const timer = setTimeout(() => done(null), TIMEOUT_MS);
    window.addEventListener("message", onMessage);
    frame.src = `${origin}${CAPTCHA_FRAME_PATH}`;
    frame.title = "Bot check";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(frame);
  });
}

let running: Promise<boolean> | null = null;

/** Runs the check once, however many requests are waiting on it. */
export function proveHuman(): Promise<boolean> {
  return (running ??= (async () => {
    try {
      const token = await getToken();
      if (!token) return false;
      const r = await fetch("/api/captcha", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      return r.ok;
    } catch {
      return false;
    } finally {
      running = null;
    }
  })());
}

/** fetch(), but when the server asks for a bot check it runs one and retries once. */
export async function fetchWithCheck(url: string, init: RequestInit): Promise<Response> {
  const r = await fetch(url, init);
  if (r.status !== 403 || !captchaOn) return r;
  const body = (await r.clone().json().catch(() => null)) as { code?: string } | null;
  if (body?.code !== "human_check" || !(await proveHuman())) return r;
  return fetch(url, init);
}

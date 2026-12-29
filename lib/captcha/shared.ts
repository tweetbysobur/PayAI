/**
 * reCAPTCHA v3, shared by client and server.
 *
 * Google's script never runs on the app's own origin: the passkey wallet lives
 * there, and a script on the page could reach it. It runs in a hidden frame on
 * the marketing origin, which only ever hands back a token.
 */
import { APP_ORIGIN, MARKETING_ORIGIN, hostKind } from "@/lib/hosts";

export const CAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim() ?? "";
export const CAPTCHA_ACTION = "payai";
export const CAPTCHA_FRAME_PATH = "/captcha/frame";

/** Where the frame is served from, given the page's host. Split hosts use the
 *  marketing origin; localhost and previews have only their own. */
export function captchaFrameOrigin(host: string, ownOrigin: string): string {
  return hostKind(host) === "app" ? MARKETING_ORIGIN : ownOrigin;
}

/** The one page allowed to embed the frame. */
export function captchaParentOrigin(host: string, ownOrigin: string): string {
  return hostKind(host) === "marketing" ? APP_ORIGIN : ownOrigin;
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const json = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
const good = { success: true, score: 0.9, action: "payai", hostname: "usepayai.xyz" };
const HOST = "app.usepayai.xyz";
let ip = 0;
const req = (url: string, body: unknown, cookie?: string) =>
  new NextRequest(`https://${HOST}${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: HOST, "x-real-ip": `10.9.0.${++ip}`, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

async function load(on = true) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_RECAPTCHA_SITE_KEY", on ? "site_key" : "");
  vi.stubEnv("RECAPTCHA_SECRET_KEY", on ? "secret_key" : "");
  return import("@/lib/captcha/server");
}

beforeEach(() => { vi.stubEnv("KV_REST_API_URL", ""); vi.stubEnv("ANTHROPIC_API_KEY", ""); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("pass", () => {
  it("round-trips, and rejects forged, edited and expired ones", async () => {
    const s = await load();
    const p = s.encodePass(Date.now() + 1000, "abc");
    expect(s.readPass(p)).toBe("abc");
    expect(s.readPass(p.replace("abc", "abd"))).toBeNull();
    expect(s.readPass(s.encodePass(Date.now() - 1, "abc"))).toBeNull();
    for (const bad of [undefined, "", "x", "a.b", "~.~"]) expect(s.readPass(bad)).toBeNull();
  });
  it("is off, and lets everything through, without both keys", async () => {
    const s = await load(false);
    expect(s.captchaEnabled()).toBe(false);
    expect(await s.hasHumanPass(req("/x", {}))).toBe(true);
  });
  it("stops one pass being shared across many addresses", async () => {
    const s = await load();
    const cookie = `${s.PASS_COOKIE}=${s.encodePass(Date.now() + 60_000)}`;
    const results: boolean[] = [];
    for (let i = 0; i < 125; i++) results.push(await s.hasHumanPass(req("/x", {}, cookie)));
    expect(results.filter(Boolean)).toHaveLength(120);
  });
});

describe("verifyToken", () => {
  it("accepts a good answer only", async () => {
    const s = await load();
    const v = (over: object) => s.verifyToken("t", HOST, json({ ...good, ...over }) as typeof fetch);
    expect(await v({})).toBe("human");
    expect(await v({ score: 0.2 })).toBe("refused");
    expect(await v({ score: undefined })).toBe("refused");
    expect(await v({ action: "other" })).toBe("refused");
    expect(await v({ hostname: "evil.example" })).toBe("refused");
    expect(await v({ success: false, "error-codes": ["timeout-or-duplicate"] })).toBe("refused");
  });
  it("treats an outage or a wrong secret as unavailable, not as a bot", async () => {
    const s = await load();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await s.verifyToken("t", HOST, json({}, 503) as typeof fetch)).toBe("unavailable");
    expect(await s.verifyToken("t", HOST, (async () => { throw new Error("down"); }) as typeof fetch)).toBe("unavailable");
    expect(await s.verifyToken("t", HOST, json({ success: false, "error-codes": ["invalid-input-secret"] }) as typeof fetch)).toBe("unavailable");
    expect(JSON.stringify(err.mock.calls)).not.toContain("secret_key");
  });
});

describe("routes", () => {
  it("POST /api/captcha sets a pass for a person and none for a bot", async () => {
    await load();
    const { POST } = await import("@/app/api/captcha/route");
    vi.stubGlobal("fetch", json(good));
    const ok = await POST(req("/api/captcha", { token: "t" }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toMatch(/payai_human=.*HttpOnly/i);
    vi.stubGlobal("fetch", json({ ...good, score: 0.1 }));
    const no = await POST(req("/api/captcha", { token: "t" }));
    expect(no.status).toBe(403);
    expect(no.headers.get("set-cookie")).toBeNull();
    expect((await POST(req("/api/captcha", {}))).status).toBe(400);
  });

  it("Ask asks for a check only when the paid model is needed, and `basic` never calls it", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    const s = await load();
    const net = vi.fn(async () => { throw new Error("no network in this test"); });
    vi.stubGlobal("fetch", net);
    const { POST } = await import("@/app/api/ask/understand/route");
    const text = "Send 50 USDC to 0x1111111111111111111111111111111111111111";
    const blocked = await POST(req("/api/ask/understand", { text }));
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).code).toBe("human_check");
    expect((await POST(req("/api/ask/understand", { text: "hi" }))).status).toBe(200);
    const basic = await POST(req("/api/ask/understand", { text, basic: true }));
    expect(basic.status).toBe(200);
    expect((await basic.json()).kind).toBe("send_payment");
    expect(net).not.toHaveBeenCalled();
    const cookie = `${s.PASS_COOKIE}=${s.encodePass(Date.now() + 60_000)}`;
    expect((await POST(req("/api/ask/understand", { text }, cookie))).status).toBe(200);
  });

  it("support reports need a pass", async () => {
    const s = await load();
    const { POST } = await import("@/app/api/support/route");
    const body = { category: "bug_report", description: "x" };
    expect((await POST(req("/api/support", body))).status).toBe(403);
    const cookie = `${s.PASS_COOKIE}=${s.encodePass(Date.now() + 60_000)}`;
    expect((await POST(req("/api/support", body, cookie))).status).toBe(200);
  });
});

describe("the frame that runs Google's script", () => {
  it("is never served on the app's own host, and only the app may embed it", async () => {
    await load();
    const { GET } = await import("@/app/captcha/frame/route");
    const get = (h: string) => GET(new NextRequest(`https://${h}/captcha/frame`, { headers: { host: h } }));
    for (const h of ["app.usepayai.xyz", "docs.usepayai.xyz", "veripayai.vercel.app"]) expect(get(h).status).toBe(404);
    const res = get("usepayai.xyz");
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy")!;
    expect(csp).toContain("frame-ancestors https://app.usepayai.xyz;");
    expect(csp).toContain("default-src 'none'");
    expect(res.headers.get("permissions-policy")).toContain("publickey-credentials-get=()");
    expect(await res.text()).toContain('"https://app.usepayai.xyz"');
  });
  it("leaves the app's own script-src without Google's captcha", async () => {
    await load();
    const cfg = (await import("@/next.config")).default;
    const [rule] = await cfg.headers!();
    const csp = rule.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain("frame-src 'self' https://usepayai.xyz");
    expect(csp.split("; ").find((d) => d.startsWith("script-src"))).not.toContain("google.com/recaptcha");
    const re = new RegExp(`^${rule.source}$`);
    expect(re.test("/captcha/frame")).toBe(false);
    for (const p of ["/", "/dashboard", "/api/x", "/captcha/frame/x", "/captcha/framed"]) expect(re.test(p)).toBe(true);
  });
});

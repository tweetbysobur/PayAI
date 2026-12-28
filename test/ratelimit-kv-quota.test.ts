import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 28 Dec 2026: a flood of GET /api/tokens spent the whole Upstash quota, one
 * command per request even for refused ones, and every API route returned 500.
 */
const kv = { commands: 0, down: false, counts: new Map<string, number>() };
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async incr(k: string) { return this.incrby(k, 1); }
    async incrby(k: string, n: number) {
      kv.commands++;
      if (kv.down) throw new Error("ERR max requests limit exceeded");
      const v = (kv.counts.get(k) ?? 0) + n; kv.counts.set(k, v); return v;
    }
    async expire() { kv.commands++; return 1; }
  },
}));

const saved = { url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN };
let n = 0, ip = "";
beforeEach(() => {
  vi.resetModules();
  (globalThis as { __veripayRL?: unknown }).__veripayRL = undefined;
  Object.assign(kv, { commands: 0, down: false }); kv.counts.clear();
  process.env.KV_REST_API_URL = "https://kv.example"; process.env.KV_REST_API_TOKEN = "t";
  ip = `10.7.0.${++n}`;
});
afterEach(() => {
  if (saved.url === undefined) delete process.env.KV_REST_API_URL; else process.env.KV_REST_API_URL = saved.url;
  if (saved.token === undefined) delete process.env.KV_REST_API_TOKEN; else process.env.KV_REST_API_TOKEN = saved.token;
});
const req = (method: string, addr = ip) => new NextRequest("http://localhost/api/x", { method, headers: { "x-real-ip": addr } });
const limiter = async () => (await import("@/lib/platform/ratelimit")).rateLimited;

describe("a flood can't spend the KV quota", () => {
  it("5,000 GETs, from one address or many, use no KV commands", async () => {
    const limit = await limiter();
    let refused = 0;
    for (let i = 0; i < 2_500; i++) if ((await limit(req("GET"), "tokens", { max: 60 }))?.status === 429) refused++;
    for (let i = 0; i < 2_500; i++) await limit(req("GET", `10.8.${i >> 8}.${i & 255}`), "tokens", { max: 60 });
    expect(refused).toBe(2_440);
    expect(kv.commands).toBe(0);
  });

  it("a refused writer stops costing KV commands", async () => {
    const limit = await limiter();
    for (let i = 0; i < 1_000; i++) await limit(req("POST"), "write", { max: 5 });
    expect(kv.commands).toBe(6); // five counts and one expiry
  });

  it("writes still share their count across instances", async () => {
    const limit = await limiter();
    kv.counts.set(`veripay:rl:write:${ip}`, 5);
    expect((await limit(req("POST"), "write", { max: 5 }))?.status).toBe(429);
    const after = kv.commands;
    expect((await limit(req("POST"), "write", { max: 5 }))?.status).toBe(429);
    expect(kv.commands).toBe(after);
  });

  it("with KV refusing commands, requests are served and still limited", async () => {
    kv.down = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const limit = await limiter();
    for (let i = 0; i < 5; i++) expect(await limit(req("POST"), "write", { max: 5 })).toBeNull();
    expect((await limit(req("POST"), "write", { max: 5 }))?.status).toBe(429);
    warn.mockRestore();
  });
});

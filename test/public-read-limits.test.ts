import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Public endpoints whose edge cache could be skipped with `?x=<anything>`. */

const ctl = { reads: 0, fail: false, limiterDown: false, simulations: 0 };

vi.mock("@/lib/platform/analytics", () => ({
  getPlatformActivity: async () => {
    ctl.reads++;
    await new Promise((r) => setTimeout(r, 5));
    if (ctl.fail) throw new Error("store down");
    return { totalPayments: 7 };
  },
}));
vi.mock("@/lib/platform/ratelimit", async (actual) => {
  const real = await actual<typeof import("@/lib/platform/ratelimit")>();
  return { rateLimited: async (...a: Parameters<typeof real.rateLimited>) => { if (ctl.limiterDown) throw new Error("kv"); return real.rateLimited(...a); } };
});
vi.mock("@/lib/monad/config", () => ({ getNetwork: () => "mainnet" }));
vi.mock("@/lib/monad/nadfun", () => ({ nadFunQuote: async () => null }));
vi.mock("@/lib/monad/wallet", () => ({
  getPublicClient: () => ({
    simulateContract: async ({ args }: { args: [{ amountIn: bigint }] }) => { ctl.simulations++; return { result: [args[0].amountIn / 10n ** 12n, 0n, 0, 0n] }; },
  }),
}));

let ip = 0;
// A new address per test: the limiter's counters outlive a module reset.
const req = (path: string, addr = `10.0.${ip}.1`) => new NextRequest(`http://localhost/api/${path}`, { headers: { "x-real-ip": addr } });
const token = (n: number) => `0x1${n.toString(16).padStart(39, "0")}`;

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  Object.assign(ctl, { reads: 0, fail: false, limiterDown: false, simulations: 0 });
  ip++;
});

describe("a random query string can't repeat the work", () => {
  it("50 different URLs, together and one after another, cost one read", async () => {
    const { GET } = await import("@/app/api/platform-stats/route");
    const together = await Promise.all(Array.from({ length: 25 }, (_, i) => GET(req(`platform-stats?x=${i}`, `10.1.${ip}.${i}`))));
    for (let i = 0; i < 25; i++) together.push(await GET(req(`platform-stats?y=${i}`)));
    expect(ctl.reads).toBe(1);
    for (const r of together) { expect(r.status).toBe(200); expect((await r.json()).totalPayments).toBe(7); }
  });

  it("all four public reads go through the shared read", () => {
    for (const r of ["platform-stats", "onchain", "health", "automation-config"])
      expect(readFileSync(`app/api/${r}/route.ts`, "utf8")).toMatch(/sharedRead\(\{/);
  });
});

describe("sharedRead", () => {
  const make = async (ttlMs: number, staleMs: number, read: () => Promise<number>) =>
    (await import("@/lib/platform/sharedRead")).sharedRead({ bucket: "t", ttlMs, staleMs, read });

  it("limits a caller who keeps starting reads, and only that caller", async () => {
    const get = await make(0, 0, async () => 1);
    for (let i = 0; i < 20; i++) expect((await get(req("t"))).value).toBe(1);
    expect((await get(req("t"))).limited?.status).toBe(429);
    expect((await get(req("t", `10.0.${ip}.2`))).value).toBe(1);
  });

  it("serves the last result while a read fails, then stops once it is too old", async () => {
    vi.useFakeTimers();
    let ok = true;
    const get = await make(1_000, 5_000, async () => { if (!ok) throw new Error("rpc"); return 1; });
    expect((await get(req("t"))).value).toBe(1);
    ok = false;
    vi.advanceTimersByTime(2_000);
    expect((await get(req("t"))).value).toBe(1);
    vi.advanceTimersByTime(4_000);
    await expect(get(req("t"))).rejects.toThrow("rpc");
    ok = true;
    expect((await get(req("t"))).value).toBe(1);
  });

  it("still answers when the rate-limit store is down", async () => {
    ctl.limiterDown = true;
    const get = await make(1_000, 1_000, async () => 3);
    expect((await get(req("t"))).value).toBe(3);
  });
});

describe("/api/prices", () => {
  const url = (from: number, n: number, dec = 18) => `prices?tokens=${Array.from({ length: n }, (_, i) => `${token(from + i)}:${dec}`).join(",")}`;

  it("stops a caller feeding new addresses, after a normal large portfolio fits", async () => {
    const { GET } = await import("@/app/api/prices/route");
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) statuses.push((await GET(req(url(i * 25, 25)))).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429, 429]);
    expect(ctl.simulations).toBe(150 * 6);
  });

  it("doesn't charge for prices already cached", async () => {
    const { GET } = await import("@/app/api/prices/route");
    for (let i = 0; i < 20; i++) expect((await GET(req(url(0, 25)))).status).toBe(200);
    expect(ctl.simulations).toBe(150);
  });

  it("wrong decimals from one caller never change another's price", async () => {
    const { GET } = await import("@/app/api/prices/route");
    const a = token(1);
    const price = async (dec: number) => (await (await GET(req(`prices?tokens=${a}:${dec}`))).json()).prices[a];
    const wrong = await price(20);
    expect(wrong).not.toBe(1);
    expect(await price(18)).toBe(1);
  });
});

describe("/api/merchants", () => {
  it("allows five sign-ups an hour per address", async () => {
    const { POST } = await import("@/app/api/merchants/route");
    const go = () => POST(new NextRequest("http://localhost/api/merchants", { method: "POST", headers: { "x-real-ip": "10.9.9.9" }, body: JSON.stringify({ name: "Shop" }) }));
    for (let i = 0; i < 5; i++) expect((await go()).status).toBe(200);
    expect((await go()).status).toBe(429);
  });
});

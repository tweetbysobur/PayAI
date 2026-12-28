/**
 * Rate limiting — fixed-window counter, in memory first.
 *
 * Writes also count in Upstash Redis (INCR + EXPIRE) when KV is configured, so
 * their limits hold across serverless instances. Reads, and any caller already
 * over the limit, never touch KV: every command counts against its quota.
 *
 * Server-only.
 */
import "server-only";
import { NextRequest, NextResponse } from "next/server";

const WINDOW_SEC = Number(process.env.VERIPAYAI_RATE_WINDOW || "60");
const MAX_REQ = Number(process.env.VERIPAYAI_RATE_MAX || "30");

const g = globalThis as unknown as { __veripayRL?: Map<string, { count: number; resetAt: number }> };
const mem = (g.__veripayRL ??= new Map());

interface RedisLike {
  incr(key: string): Promise<number>;
  incrby(key: string, by: number): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}
let _redis: RedisLike | null | undefined;
async function redis(): Promise<RedisLike | null> {
  if (_redis !== undefined) return _redis;
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return (_redis = null);
  try {
    const { Redis } = await import("@upstash/redis");
    const { kvSignal } = await import("@/lib/platform/kv");
    _redis = new Redis({ url, token, signal: kvSignal }) as unknown as RedisLike;
  } catch {
    _redis = null;
  }
  return _redis;
}

/** Callers remembered, so rotating addresses can't grow memory without end. */
const MAX_TRACKED = 20_000;

function countInMemory(key: string, cost: number, windowSec: number): number {
  const now = Date.now();
  const e = mem.get(key);
  if (e && e.resetAt >= now) return (e.count += cost);
  if (mem.size >= MAX_TRACKED) {
    for (const [k, v] of mem) if (v.resetAt < now) mem.delete(k);
    if (mem.size >= MAX_TRACKED) mem.delete(mem.keys().next().value as string);
  }
  mem.delete(key);
  mem.set(key, { count: cost, resetAt: now + windowSec * 1000 });
  return cost;
}

function raiseInMemory(key: string, count: number): void {
  const e = mem.get(key);
  if (e) e.count = Math.max(e.count, count);
}

function clientIp(req: NextRequest): string {
  // Prefer x-real-ip: on Vercel it's set by the platform to the true client IP
  // and is NOT settable by the caller. x-forwarded-for's leftmost entry is
  // attacker-controlled (a client can inject the header; the platform only
  // appends the real IP), so keying the limiter on it would let an attacker
  // rotate a fake IP every request and bypass rate limiting entirely.
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0].trim() : "") || "unknown";
}

/**
 * Returns a 429 response when the caller exceeds the window, else null.
 *
 * `opts` tightens the limit for buckets where the global default (built for
 * ordinary write traffic) is far too generous — sending sign-in emails, for
 * instance, costs real money per request and gates account access, so it
 * gets single-digit limits rather than 30/minute. `subject` keys the counter
 * on something other than the IP (e.g. the target email address), so an
 * attacker rotating IPs still can't flood one inbox. `cost` counts one request as
 * several, where the work depends on what it asks for.
 */
export async function rateLimited(
  req: NextRequest,
  bucket = "write",
  opts?: { max?: number; windowSec?: number; subject?: string; cost?: number },
): Promise<NextResponse | null> {
  const max = opts?.max ?? MAX_REQ;
  const windowSec = opts?.windowSec ?? WINDOW_SEC;
  const subject = opts?.subject?.trim().toLowerCase() || clientIp(req);
  const key = `veripay:rl:${bucket}:${subject}`;
  const cost = opts?.cost ?? 1;

  // Counted here first. A caller already over the limit is refused without a KV
  // command: the limiter used to spend one on every request, refused ones
  // included, so a flood used up the database's request quota and took down
  // everything that needs it.
  let count = countInMemory(key, cost, windowSec);

  // Reads stop there. They only need slowing down, and per instance is enough;
  // writes also share a count across instances. If KV can't answer, the count
  // here still applies, so the limiter never fails a request by itself.
  if (count <= max && req.method !== "GET" && req.method !== "HEAD") {
    try {
      const r = await redis();
      if (r) {
        const shared = cost === 1 ? await r.incr(key) : await r.incrby(key, cost);
        if (shared === cost) await r.expire(key, windowSec);
        count = Math.max(count, shared);
        // Another instance saw the rest: remember it, so the next one stops here.
        if (shared > max) raiseInMemory(key, shared);
      }
    } catch {
      console.warn(JSON.stringify({ level: "warn", kind: "ratelimit", event: "kv_unavailable" }));
    }
  }

  if (count > max) {
    return NextResponse.json(
      { error: `Rate limit exceeded — max ${max} requests per ${windowSec}s.` },
      { status: 429, headers: { "Retry-After": String(windowSec) } },
    );
  }
  return null;
}

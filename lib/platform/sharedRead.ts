/**
 * One shared result for public endpoints whose answer is the same for everyone.
 *
 * The edge cache alone doesn't protect these: its key includes the query
 * string, so `?x=<anything>` misses it and used to repeat the full work (every
 * tenant's records, a batch of RPC reads) on every request. Here the result is
 * held in the instance, whatever the URL says, and requests that arrive
 * together wait for one read instead of starting their own.
 *
 * Only a request that has to start a read is counted against the caller's rate
 * limit, so normal traffic costs nothing extra. A limited caller still gets the
 * last result when it is recent enough.
 *
 * Server-only.
 */
import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { rateLimited } from "./ratelimit";

/** Reads one caller may start per minute, per endpoint. */
const READS_PER_MINUTE = 20;

export type SharedRead<T> = { value: T; limited?: undefined } | { value?: undefined; limited: NextResponse };

export function sharedRead<T>(opts: {
  bucket: string;
  /** How long a result is reused. */
  ttlMs: number;
  /** How old a result may be when a new read fails or the caller is limited. */
  staleMs: number;
  read: () => Promise<T>;
}): (req: NextRequest) => Promise<SharedRead<T>> {
  let last: { value: T; at: number } | null = null;
  let running: Promise<T> | null = null;
  const within = (ms: number) => (last && Date.now() - last.at < ms ? last : null);

  return async (req) => {
    const fresh = within(opts.ttlMs);
    if (fresh) return { value: fresh.value };

    if (!running) {
      const limited = await rateLimited(req, opts.bucket, { max: READS_PER_MINUTE, windowSec: 60 })
        // The counter being down must not take these pages with it: reads are
        // still one at a time and reused.
        .catch(() => null);
      if (limited) {
        const stale = within(opts.staleMs);
        return stale ? { value: stale.value } : { limited };
      }
    }
    // Another request may have started, or finished, the read during the check.
    const now = within(opts.ttlMs);
    if (now) return { value: now.value };
    running ??= opts.read()
      .then((value) => { last = { value, at: Date.now() }; return value; })
      .finally(() => { running = null; });

    try {
      return { value: await running };
    } catch (e) {
      const stale = within(opts.staleMs);
      if (stale) return { value: stale.value };
      throw e;
    }
  };
}

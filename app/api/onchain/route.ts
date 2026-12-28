import { NextRequest, NextResponse } from "next/server";
import { sharedRead } from "@/lib/platform/sharedRead";

/**
 * GET  /api/onchain — on-chain analytics + payment history + merchants, read
 *                     live from the PaymentExecutor + MerchantRegistry contracts.
 *                     Powers the dashboard's analytics, history, compliance
 *                     history, event viewer, and merchant management panels.
 * POST /api/onchain — register a merchant on-chain { wallet, name }.
 *
 * Returns empty/zeroed data (not an error) when the suite isn't configured, so
 * the dashboard degrades gracefully in mock mode.
 */
// GET takes no request input, so Next.js could otherwise statically cache the
// first response and serve stale on-chain stats to every caller forever.
export const dynamic = "force-dynamic";

// Same live on-chain data for every caller (no per-user input) — a short edge
// cache absorbs the dashboard's + landing page's polling instead of re-reading
// four contract calls from RPC on every single request.
const CACHE_HEADER = "public, s-maxage=8, stale-while-revalidate=30";

/** Per-read time budget, well under the platform limit. */
const READ_BUDGET_MS = 10_000;
/** Most recent invoices / merchants returned (each is one RPC read). */
const MAX_LISTED = 100;

/** The read's value, or `fallback` (and its name in `unavailable`) when it
 *  fails or takes longer than READ_BUDGET_MS. */
async function withinBudget<T>(name: string, read: Promise<T>, fallback: T, unavailable: string[]): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((r) => { timer = setTimeout(() => r("timeout"), READ_BUDGET_MS); });
  try {
    const v = await Promise.race([read, timeout]);
    if (v === "timeout") { unavailable.push(name); return fallback; }
    return v as T;
  } catch {
    unavailable.push(name);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Each read gets its own time budget. A slow or rate-limited RPC used to hold
 * this request until the platform killed it at 300 s — and the marketing footer
 * calls this route on every page just for the contract addresses. A read that
 * runs out of time comes back empty and is listed in `unavailable`; the
 * addresses never depend on the RPC. Shared, so it can't be repeated per URL.
 */
const contractRead = sharedRead({
  bucket: "onchain-read",
  ttlMs: 8_000,
  staleMs: 60_000,
  read: async () => {
    const { getOnchainStats, getOnchainPayments, getOnchainMerchants, getOnchainRequests } = await import("@/lib/monad/contracts");
    const unavailable: string[] = [];
    const [stats, payments, merchants, requests] = await Promise.all([
      withinBudget("stats", getOnchainStats(), null, unavailable),
      withinBudget("payments", getOnchainPayments(25), [], unavailable),
      withinBudget("merchants", getOnchainMerchants(MAX_LISTED), [], unavailable),
      withinBudget("requests", getOnchainRequests(MAX_LISTED), [], unavailable),
    ]);
    return { stats, payments, merchants, requests, unavailable };
  },
});

export async function GET(req: NextRequest) {
  try {
    const { executorEnabled } =
      await import("@/lib/monad/contracts");
    const { explorerTx, explorerAddress, getPaymentExecutor, getMerchantRegistry, getPayAIForwarder, getPayAITradeExecutor, getAutomationVault, tradeExecutorEnabled } =
      await import("@/lib/monad/config");

    if (!executorEnabled()) {
      const res = NextResponse.json({ configured: false, stats: null, payments: [], merchants: [], requests: [] });
      res.headers.set("Cache-Control", CACHE_HEADER);
      return res;
    }

    const { value: reads, limited } = await contractRead(req);
    if (limited) return limited;
    const { stats, payments, merchants, requests, unavailable } = reads;

    const res = NextResponse.json({
      configured: true,
      contracts: {
        paymentExecutor: getPaymentExecutor(),
        merchantRegistry: getMerchantRegistry(),
        executorExplorer: explorerAddress(getPaymentExecutor() ?? ""),
        merchantRegistryExplorer: getMerchantRegistry() ? explorerAddress(getMerchantRegistry() as string) : null,
        vault: getAutomationVault(),
        vaultExplorer: getAutomationVault() ? explorerAddress(getAutomationVault() as string) : null,
        // The interactive-payment forwarder (PayAIForwarder). Present only when
        // configured (MONAD_MAINNET_PAYAI_FORWARDER set); null otherwise, so the
        // public footer only links it once it's genuinely live.
        forwarder: getPayAIForwarder(),
        forwarderExplorer: getPayAIForwarder() ? explorerAddress(getPayAIForwarder() as string) : null,
        // The interactive-trade executor (PayAITradeExecutor). Surfaced only
        // when it's genuinely LIVE — address configured AND the flag on
        // (tradeExecutorEnabled) — so the public footer never advertises it
        // while trades still use the direct path.
        tradeExecutor: tradeExecutorEnabled() ? getPayAITradeExecutor() : null,
        tradeExecutorExplorer: tradeExecutorEnabled() && getPayAITradeExecutor() ? explorerAddress(getPayAITradeExecutor() as string) : null,
      },
      stats,
      payments,
      merchants,
      requests,
      ...(unavailable.length ? { unavailable } : {}),
      explorerTxBase: explorerTx(""),
    });
    res.headers.set("Cache-Control", CACHE_HEADER);
    return res;
  } catch (e) {
    return NextResponse.json(
      { configured: false, error: e instanceof Error ? e.message : "read failed", stats: null, payments: [], merchants: [] },
      { status: 200 },
    );
  }
}

/**
 * POST actions:
 *   { action: "register_merchant", wallet, name }
 *   { action: "create_request",    merchant, amount, ref? }
 *   { action: "pay_request",       requestId, riskScore? }
 * (Defaults to register_merchant when action is omitted, for back-compat.)
 */
export async function POST(req: NextRequest) {
  const { authError } = await import("@/lib/platform/auth");
  const denied = authError(req);
  if (denied) return denied;
  const { rateLimited } = await import("@/lib/platform/ratelimit");
  const limited = await rateLimited(req, "onchain");
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const action = (body.action as string) || "register_merchant";
  const ADDR = /^0x[0-9a-fA-F]{40}$/;

  try {
    const c = await import("@/lib/monad/contracts");

    if (action === "register_merchant") {
      const wallet = String(body.wallet ?? "").trim();
      const name = String(body.name ?? "").trim();
      if (!ADDR.test(wallet) || !name) {
        return NextResponse.json({ ok: false, error: "Valid 0x wallet and name are required." }, { status: 400 });
      }
      return NextResponse.json({ ok: true, ...(await c.registerMerchant(wallet as `0x${string}`, name)) });
    }

    if (action === "create_request") {
      const merchant = String(body.merchant ?? "").trim();
      const amount = Number(body.amount);
      if (!ADDR.test(merchant) || !Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ ok: false, error: "Valid 0x merchant and positive amount required." }, { status: 400 });
      }
      return NextResponse.json({ ok: true, ...(await c.createPaymentRequest(merchant as `0x${string}`, amount, (body.ref as string) ?? null)) });
    }

    if (action === "pay_request") {
      const requestId = Number(body.requestId);
      if (!Number.isInteger(requestId) || requestId < 0) {
        return NextResponse.json({ ok: false, error: "Valid requestId required." }, { status: 400 });
      }
      const riskScore = Number.isFinite(Number(body.riskScore)) ? Number(body.riskScore) : 0;
      const { computeRequestId } = await import("@/lib/platform/idempotency");
      const idempotencyKey = (body.idempotencyKey as string) || computeRequestId({ action: "pay_request", requestId });
      return NextResponse.json({ ok: true, ...(await c.payRequest(requestId, riskScore, "invoice payment", idempotencyKey)) });
    }

    return NextResponse.json({ ok: false, error: `Unknown action "${action}".` }, { status: 400 });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Action failed." },
      { status: 502 },
    );
  }
}

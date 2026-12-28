"use client";

import { automationsPaused } from "@/lib/automation/maintenance";
import { stoppedNotice, STOPPED_LABEL } from "@/lib/hooks/stoppedPayments";
import { fetchHistory } from "@/lib/hooks/historyFetch";
import { fetchWalletMoves, mergeByTime } from "@/lib/hooks/walletMoves";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, AlertTriangle, Wallet as WalletIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { CountUp, Skeleton, SkeletonRows } from "@/components/ui";
import { Identicon } from "@/components/Identicon";
import { TokenLogo } from "@/components/TokenLogo";
import { useWalletService as useWallet } from "@/lib/wallet-service/WalletServiceContext";
import { AskEntry } from "@/components/dashboard/AskEntry";
import { useIdentity } from "@/lib/hooks/useIdentity";
import { formatBalance, usePortfolio, viewHoldings } from "@/lib/hooks/usePortfolio";
import { formatUsd } from "@/lib/hooks/useTokenPrices";
import { useSyncRefresher } from "@/lib/hooks/useSync";
import { SyncButton } from "@/components/dashboard/SyncButton";
import { useToast } from "@/components/Toast";
import { timeAgo } from "@/lib/hooks/useAgentConsole";
import {
  ActivityRow, EmptyState, SectionHeader, StatusIndicator, type StatusTone,
} from "@/components/dashboard/primitives";
// Lazy-loaded: pulls in viem + qrcode.react, only needed once someone opens it.
const ReceiveModal = dynamic(() => import("@/components/dashboard/ReceiveModal").then((m) => m.ReceiveModal), { ssr: false });

/**
 * The Dashboard — the entry point to PayAI: intent → plan → approval →
 * onchain execution. In order:
 *
 *   1–3  Welcome, what PayAI does, and the intent box (AskEntry). Submitting
 *        hands the exact words to Ask PayAI, which plans and asks for review
 *        and approval — the Dashboard executes nothing.
 *   4    Needs attention — wallet state, failing automations, payments the risk check stopped.
 *   5    Recent activity — this wallet's own transactions, deposits included.
 *   6    Coming up — the next scheduled and recurring actions.
 *   7    Wallet — balance and top holdings, last: supporting information,
 *        not the identity of the page.
 *
 * Every value is this wallet's real data from the endpoints the rest of the
 * dashboard uses (history via /api/agent show-history, automations via
 * /api/automations, holdings via usePortfolio — the hook PortfolioCard uses)
 * and is scoped to the connected wallet. Unknown values read "—".
 */

interface HistoryRow { at: number; decision: string; summary: string; amount: number | null; token: string; recipient?: string | null; domain?: string | null; txHash?: string; explorerUrl?: string; action?: string; feature?: string; direction?: "in" | "out" }
interface Automation { id: string; amount: number; token: string; recipient: string; domain?: string | null; cadence: string; nextRun: number; status: string; purpose?: string; failureCount?: number; lastError?: string | null }

const short = (s?: string | null) => (s ? `${s.slice(0, 6)}…${s.slice(-4)}` : "—");

const DECISION: Record<string, { label: string; tone: StatusTone }> = {
  executed: { label: "Settled", tone: "success" },
  needs_review: { label: STOPPED_LABEL, tone: "warning" },
  blocked: { label: "Blocked", tone: "danger" },
  refused: { label: "Refused", tone: "danger" },
  error: { label: "Failed", tone: "danger" },
  received: { label: "Received", tone: "success" },
  sent_out: { label: "Sent", tone: "neutral" },
};

/** No recipient to show: swaps and protocol actions (wrap, Aave) are titled by their summary. */
const isSwap = (h: HistoryRow) => h.feature === "swap" || h.feature === "trade" || h.feature === "protocol" || h.action === "swap";

function when(ms: number): string {
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? `Today, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
    : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

interface AttentionItem { key: string; tone: StatusTone; title: string; detail?: string; action?: { label: string; href?: string; onClick?: () => void } }

export default function Dashboard() {
  const wallet = useWallet();
  const identity = useIdentity(wallet.readAddress);
  const { toast } = useToast();
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    // Scoped to the connected wallet — the server returns only this wallet's
    // history and automations. Without a wallet there's nothing to scope to,
    // so these come back empty by design.
    return Promise.all([
      fetch(`/api/automations${wallet.address ? `?wallet=${wallet.address}` : ""}`).then((r) => r.json()).then((j) => setAutomations(j.automations ?? [])).catch(() => {}),
      Promise.all([
        // Each on its own: one failing read must not hide the other.
        fetchHistory(wallet.address).then((j) => (j.history ?? []) as HistoryRow[]).catch(() => [] as HistoryRow[]),
        fetchWalletMoves(wallet.address, wallet.providerId),
      ]).then(([rows, moves]) => setHistory(mergeByTime<HistoryRow>(rows, moves))),
    ]).finally(() => setLoaded(true));
  }, [wallet.address, wallet.providerId]);

  // Joins the dashboard's single sync (lib/hooks/useSync.tsx): the Refresh
  // button, a completed payment and the background heartbeat all land here.
  useSyncRefresher(refresh);
  // And straight away when the page opens or the wallet changes, rather than
  // waiting for the next heartbeat (which may have run before the wallet was
  // known).
  useEffect(() => { void refresh(); }, [refresh]);

  const upcoming = useMemo(
    () => automations
      .filter((a) => a.status === "active" || a.status === "scheduled" || a.status === "executing")
      .sort((x, y) => x.nextRun - y.nextRun),
    [automations],
  );

  const attention = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];
    if (wallet.isLocked) {
      items.push({
        key: "locked", tone: "warning", title: "Your wallet is locked",
        detail: "Unlock it with your passkey to send, swap or approve. You can still receive.",
        action: {
          label: busy ? "Unlocking…" : "Unlock",
          onClick: () => {
            setBusy(true);
            wallet.setUpEmbeddedWallet({ create: false })
              .then(() => toast("Wallet unlocked"))
              .catch(() => toast(wallet.error ?? "Couldn't unlock your wallet.", "error"))
              .finally(() => setBusy(false));
          },
        },
      });
    } else if (!wallet.address) {
      items.push({ key: "connect", tone: "neutral", title: "No wallet connected", detail: "Connect a wallet to see your activity and start paying.", action: { label: "Connect", href: "/auth" } });
    } else if (wallet.isWrongNetwork) {
      items.push({
        key: "network", tone: "warning", title: "Your wallet is on the wrong network",
        detail: "PayAI settles on Monad Mainnet.",
        action: {
          label: busy ? "Switching…" : "Switch to Monad",
          onClick: () => {
            setBusy(true);
            wallet.switchNetwork()
              .then(() => toast("Switched to Monad Mainnet"))
              .catch(() => toast("Couldn't switch network. Do it in your wallet.", "error"))
              .finally(() => setBusy(false));
          },
        },
      });
    }
    for (const a of automations) {
      const name = a.purpose || "Automation";
      if (a.status === "failed") {
        items.push({ key: `af-${a.id}`, tone: "danger", title: `${name} stopped`, detail: a.lastError ?? "Its last run failed and it won't run again until you act.", action: { label: "Review", href: "/dashboard/automations" } });
      } else if ((a.failureCount ?? 0) > 0 && (a.status === "active" || a.status === "scheduled")) {
        items.push({ key: `aw-${a.id}`, tone: "warning", title: `${name}: last run failed`, detail: a.lastError ?? "It will try again at its next run.", action: { label: "Review", href: "/dashboard/automations" } });
      }
    }
    // Payments the risk check stopped: nothing was sent and nothing is waiting
    // (lib/hooks/stoppedPayments.ts). Recent ones only, so the warning clears.
    const stopped = stoppedNotice(history);
    if (stopped) {
      items.push({ key: "stopped", tone: "warning", title: stopped.title, detail: stopped.detail, action: { label: "View them", href: stopped.href } });
    }
    return items;
  }, [wallet, automations, history, busy, toast]);

  const walletState: { tone: StatusTone; label: string } = wallet.isLocked
    ? { tone: "warning", label: "Locked" }
    : !wallet.address ? { tone: "neutral", label: "Not connected" }
      : wallet.isWrongNetwork ? { tone: "warning", label: "Wrong network" }
        : { tone: "success", label: "Monad Mainnet" };

  const portfolio = usePortfolio(wallet.readAddress, wallet.isLocked);
  const topHoldings = useMemo(() => viewHoldings(portfolio.holdings, { hideZero: true, sort: "value" }).slice(0, 5), [portfolio.holdings]);
  const unpriced = portfolio.holdings.filter((h) => (h.balance ?? 0) > 0 && h.valueUsd == null).length;
  // No wallet at all: one clear next step, not five empty sections each
  // saying "nothing here yet".
  const disconnected = !wallet.readAddress && !wallet.isLocked;

  // This month, from this wallet's own history: what went out, how many
  // settled, and how many of the payments PayAI tried went through.
  const month = useMemo(() => {
    const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
    const rows = history.filter((h) => h.at >= start.getTime() && h.direction !== "in");
    const settled = rows.filter((h) => h.decision === "executed");
    const tried = rows.filter((h) => ["executed", "error", "blocked", "refused", "needs_review"].includes(h.decision));
    const paid: Record<string, number> = {};
    for (const h of settled) if (h.amount != null && !isSwap(h)) paid[h.token] = (paid[h.token] ?? 0) + h.amount;
    const checks = {
      passed: settled.length,
      held: rows.filter((h) => h.decision === "needs_review").length,
      blocked: rows.filter((h) => h.decision === "blocked" || h.decision === "refused").length,
    };
    return { paid, settled: settled.length, rate: tried.length ? Math.round((settled.length / tried.length) * 100) : null, checks };
  }, [history]);
  const paidTokens = Object.entries(month.paid).sort((a, b) => b[1] - a[1]);
  const checksTotal = month.checks.passed + month.checks.held + month.checks.blocked;

  const btnPrimary = "inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const btnQuiet = "inline-flex h-10 items-center gap-2 rounded-md border-[1.5px] border-edge bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="mx-auto max-w-6xl">
      {/* Who and where, in one quiet line. */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {wallet.readAddress && (
            <span className="flex min-w-0 items-center gap-2">
              <Identicon address={wallet.readAddress} size={16} />
              <span className={identity.domain ? "truncate text-foreground" : "truncate font-mono text-foreground"}>{identity.domain ?? identity.display}</span>
            </span>
          )}
          <StatusIndicator tone={walletState.tone} label={walletState.label} />
        </span>
        <SyncButton />
      </div>

      {/* Ask first: tell PayAI what to do. */}
      <section aria-labelledby="welcome-title" className="mb-8">
        <h1 id="welcome-title" className="text-2xl font-semibold text-foreground sm:text-3xl">Overview</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Tell PayAI what you want done. You review every action before it runs.</p>
        <div className="mt-4 max-w-3xl">
          <AskEntry id="intent" hideLabel label="Ask PayAI" placeholder={automationsPaused() ? "Pay tobi.nad 25 USDC" : "Pay tobi.nad 25 USDC every Friday"} />
        </div>
      </section>

      {disconnected ? (
        <section aria-labelledby="connect-title" className="rounded-xl frame bg-panel p-6 sm:p-8">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary-ink"><WalletIcon size={18} aria-hidden /></span>
          <h2 id="connect-title" className="mt-4 text-lg font-semibold text-foreground">Connect a wallet to get started</h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Your balance, payments and automations show here once a wallet is connected. A PayAI Wallet takes a few seconds and only needs your passkey.
          </p>
          <Link href="/auth" className={`mt-5 ${btnPrimary}`}>Connect wallet <ArrowRight size={14} aria-hidden /></Link>
        </section>
      ) : (<>
      {attention.length > 0 && (
        <section aria-labelledby="attention-title" className="mb-6">
          <h2 id="attention-title" className="sr-only">Needs attention</h2>
          <ul className="divide-y divide-border rounded-xl frame bg-panel">
            {attention.map((item) => (
              <li key={item.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <AlertTriangle size={15} aria-hidden className={`shrink-0 ${item.tone === "neutral" ? "text-muted-foreground" : "text-danger"}`} />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm text-foreground">{item.title}</p>
                  {item.detail && <p className="mt-0.5 break-words text-xs text-muted-foreground">{item.detail}</p>}
                </div>
                {item.action && (item.action.href
                  ? <Link href={item.action.href} className="inline-flex h-8 shrink-0 items-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{item.action.label}</Link>
                  : <button type="button" disabled={busy} onClick={item.action.onClick} className="inline-flex h-8 shrink-0 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{item.action.label}</button>)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Wallet balance and this month, side by side. */}
      <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="wallet-title" className="min-w-0 rounded-xl frame bg-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="wallet-title" className="text-sm font-medium text-muted-foreground">Wallet balance</h2>
              <div className="figure mt-1 text-3xl font-semibold sm:text-4xl">
                {!wallet.readAddress ? "—"
                  : portfolio.loading && portfolio.holdings.length === 0 ? <Skeleton className="h-9 w-40" />
                  : portfolio.totalUsd >= 1 ? <CountUp value={portfolio.totalUsd} decimals={2} prefix="$" />
                  : formatUsd(portfolio.totalUsd) ?? "—"}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                On Monad{unpriced > 0 ? `, not counting ${unpriced} unpriced asset${unpriced === 1 ? "" : "s"}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/dashboard/payments" className={btnPrimary}><ArrowUpRight size={14} aria-hidden /> Send</Link>
              {wallet.readAddress && (
                <button type="button" onClick={() => setReceiveOpen(true)} className={btnQuiet}><ArrowDownLeft size={14} aria-hidden /> Receive</button>
              )}
            </div>
          </div>
          <div className="mt-5 border-t border-border">
            {!wallet.readAddress ? (
              <EmptyState compact title="No wallet connected" action={{ label: "Connect", href: "/auth" }} />
            ) : portfolio.loading && portfolio.holdings.length === 0 ? (
              <div className="py-4"><SkeletonRows rows={2} /></div>
            ) : topHoldings.length === 0 ? (
              <EmptyState compact title="No assets yet" hint="Add MON or USDC with Receive, then tell PayAI who to pay." />
            ) : (
              <ul className="divide-y divide-border">
                {topHoldings.map((h) => (
                  <li key={h.address} className="flex items-center gap-3 py-2.5">
                    <TokenLogo token={h.symbol} logoURI={h.logoURI} size={24} />
                    <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{h.symbol}</p>
                    <p className="shrink-0 text-sm tabular-nums text-foreground">{formatBalance(h.balance)}</p>
                    <p className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{formatUsd(h.valueUsd) ?? "—"}</p>
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-2 text-right">
              <Link href="/dashboard/wallets" className="rounded-sm text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">All assets</Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="month-title" className="min-w-0 rounded-xl frame bg-panel p-5 sm:p-6">
          <h2 id="month-title" className="text-sm font-medium text-muted-foreground">This month</h2>
          {!loaded ? <div className="mt-4"><SkeletonRows rows={3} /></div> : (
            <dl className="mt-3 divide-y divide-border">
              <div className="py-3">
                <dt className="text-xs text-muted-foreground">Paid out</dt>
                <dd className="figure mt-1 text-2xl font-semibold">
                  {paidTokens.length === 0 ? "0" : <><CountUp value={paidTokens[0][1]} decimals={2} /> <span className="text-sm font-medium">{paidTokens[0][0]}</span></>}
                </dd>
                {paidTokens.length > 1 && <p className="mt-0.5 text-xs text-muted-foreground">and {paidTokens.slice(1).map(([t, v]) => `${v.toFixed(2)} ${t}`).join(", ")}</p>}
              </div>
              <div className="flex items-baseline justify-between gap-3 py-3">
                <dt className="text-sm text-muted-foreground">Payments settled</dt>
                <dd className="figure text-lg font-semibold"><CountUp value={month.settled} /></dd>
              </div>
              <div className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-sm text-muted-foreground">Success rate</dt>
                  <dd className="figure text-lg font-semibold">{month.rate == null ? "—" : `${month.rate}%`}</dd>
                </div>
                {month.rate != null && (
                  <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-input">
                    <div className="grow-bar h-full rounded-full bg-primary" style={{ width: `${month.rate}%` }} />
                  </div>
                )}
              </div>
            </dl>
          )}
        </section>
      </div>

      {/* What happened, what's next, and what the checks caught. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="recent-title" className="min-w-0 rounded-xl frame bg-panel p-5 sm:p-6">
          <SectionHeader id="recent-title" title="Recent transactions" href="/dashboard/transactions" />
          {!loaded ? (
            <div className="py-2"><SkeletonRows rows={4} /></div>
          ) : history.length === 0 ? (
            <EmptyState compact title="No payments yet" hint="Add funds with Receive, then tell PayAI who to pay in the box above. Each payment settles on Monad in seconds." />
          ) : (
            <ul className="divide-y divide-border">
              {history.slice(0, 6).map((h, i) => {
                const d = DECISION[h.decision] ?? { label: h.decision, tone: "neutral" as const };
                const swap = isSwap(h);
                const received = h.direction === "in";
                return (
                  <ActivityRow
                    key={`${h.at}-${i}`}
                    icon={received ? ArrowDownLeft : swap ? ArrowLeftRight : ArrowUpRight}
                    title={received ? "Deposit received" : h.direction === "out" ? "Sent outside PayAI" : swap ? (h.summary || "Swap") : <>To {h.domain ?? short(h.recipient)}</>}
                    status={d}
                    meta={when(h.at)}
                    amount={h.amount != null ? <>{received ? "+" : ""}{h.amount} <span className="text-xs font-normal text-muted-foreground">{h.token}</span></> : "—"}
                    receipt={h.txHash && h.explorerUrl ? { href: h.explorerUrl, label: short(h.txHash) } : null}
                  />
                );
              })}
            </ul>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="next-title" className="rounded-xl frame bg-panel p-5 sm:p-6">
            <SectionHeader id="next-title" title="Next automations" href="/dashboard/automations" linkLabel="Manage" />
            {automationsPaused() && <p role="status" className="mt-1 text-sm text-muted-foreground">Paused for maintenance. Nothing scheduled will run for now.</p>}
            {!loaded ? (
              <SkeletonRows rows={2} />
            ) : upcoming.length === 0 ? (
              <EmptyState compact title="No automations yet" hint={automationsPaused() ? undefined : "Schedule a payment, or a swap between MON and USDC, and PayAI runs it on time."} action={automationsPaused() ? undefined : { label: "Create an automation", href: "/dashboard/automations" }} />
            ) : (
              <ul className="divide-y divide-border">
                {upcoming.slice(0, 4).map((a) => (
                  <li key={a.id} className="py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 truncate text-sm font-medium text-foreground">{a.purpose || "Automation"}</p>
                      <p className="figure shrink-0 text-sm font-semibold">{a.amount} <span className="text-xs font-normal">{a.token}</span></p>
                    </div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-x-2 text-xs text-muted-foreground">
                      <StatusIndicator tone={a.status === "executing" ? "pending" : "neutral"} label={a.status === "executing" ? "Running now" : when(a.nextRun)} className="shrink-0" />
                      <span className="truncate">· {a.cadence} · to {a.domain ?? short(a.recipient)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="checks-title" className="rounded-xl frame bg-panel p-5 sm:p-6">
            <SectionHeader id="checks-title" title="Payment checks" href="/dashboard/compliance" linkLabel="This month" />
            {!loaded ? <SkeletonRows rows={2} /> : checksTotal === 0 ? (
              <EmptyState compact title="Nothing screened yet" hint="Every payment is checked before it goes out. Results show here." />
            ) : (
              <ul className="divide-y divide-border">
                {[
                  { label: "Passed", n: month.checks.passed, tone: "success" as const },
                  { label: "Held for review", n: month.checks.held, tone: "pending" as const },
                  { label: "Blocked", n: month.checks.blocked, tone: "danger" as const },
                ].map((c) => (
                  <li key={c.label} className="flex items-center justify-between gap-3 py-2.5">
                    <StatusIndicator tone={c.tone} label={c.label} className="text-sm" />
                    <span className="figure text-sm font-semibold">{c.n}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      </>)}

      <ReceiveModal open={receiveOpen} onClose={() => setReceiveOpen(false)} />
    </div>
  );
}

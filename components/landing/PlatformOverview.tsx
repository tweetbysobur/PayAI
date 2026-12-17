"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Sparkles, ArrowLeftRight, Wallet, BarChart3, Layers, Target, BadgeCheck,
  ArrowRight, Fingerprint, Coins, CheckCircle2, Send, ShieldCheck,
  Bell, Clock, Activity, PieChart, ListChecks,
} from "lucide-react";
import { MonadMark } from "@/components/MonadMark";
import { TokenLogo } from "@/components/TokenLogo";
import { SignInMark, glassSignInRow } from "@/components/auth/SignInMark";

/**
 * The repositioning sections: PayAI is one natural-language intent layer,
 * not a bundle of separate products bolted together.
 *
 * Only the top-level overview belongs on the landing page. The rest of
 * these are the second-order questions — how it works mechanically, what the
 * operator does, what the wallet can do — and they live on /product and
 * /how-it-works, which is where someone goes once the front door has done its
 * job. Putting all of them on the landing page buries the pitch under the
 * detail, which is the exact mistake the page was slimmed down to fix once
 * already.
 *
 * Nothing here states a capability the deployment cannot back. The sign-in
 * list is read from the deployment's own status endpoint rather than typed
 * out, because a marketing page that hardcodes it starts lying the day the
 * configuration changes — and the person it lies to is a visitor deciding
 * whether to trust it with money.
 */

const H2 = "text-3xl font-semibold tracking-tighter sm:text-4xl text-foreground";
const SUB = "mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground";
const SECTION = "border-t border-border py-24 sm:py-28";

/** Shared section heading — centred, restrained, same rhythm as the rest. */
function Head({ title, body }: { title: string; body: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.4 }}
      className="mb-12 text-center"
    >
      <h2 className={H2}>{title}</h2>
      <p className={SUB}>{body}</p>
    </motion.div>
  );
}

/* ── 1. Product overview ────────────────────────────────────────────────── */

/** Ask PayAI is the natural-language front door to everything else in this
 *  list — it stays out of the grid below and renders as its own dominant
 *  banner card instead, so the layout reflects the positioning rather than
 *  just the copy. */
const ASK_PAYAI = {
  icon: Sparkles,
  title: "Ask PayAI",
  body: "Tell PayAI what you want to accomplish. PayAI interprets your intent, builds the transaction flow, and lets you review before signing.",
  href: "/dashboard/ask",
  action: "Ask PayAI",
};

const PRODUCTS = [
  {
    icon: Send,
    title: "Payments",
    body: "Send payments, automate recurring transfers, distribute funds, and manage payment workflows without switching between multiple tools.",
    href: "/dashboard/payments",
    action: "See payments",
  },
  {
    icon: ArrowLeftRight,
    title: "Trading",
    body: "Trade tokens across supported Monad venues through natural-language intent, with the execution handled on-chain.",
    href: "/dashboard/ask",
    action: "Trade with Ask PayAI",
  },
  {
    icon: Layers,
    title: "DeFi",
    body: "Interact with supported DeFi protocols without manually navigating every contract, router, or transaction flow.",
    href: "/dashboard/ask",
    action: "Explore DeFi",
  },
  {
    icon: Wallet,
    title: "PayAI Wallet",
    body: "Create or connect your wallet and keep control of your assets while PayAI coordinates the actions you approve.",
    href: "/dashboard/wallets",
    action: "Manage wallets",
  },
  {
    icon: BarChart3,
    title: "Activity",
    body: "See balances, transactions, executions, and automation activity in one place with verifiable on-chain records.",
    href: "/dashboard/activity",
    action: "View activity",
  },
];

export function ProductOverviewSection() {
  return (
    <section id="platform" className={SECTION}>
      <div className="mx-auto max-w-6xl px-6">
        <Head
          title="One Intent Layer. Multiple On-Chain Actions."
          body="Use natural-language intent to make payments, trade tokens, automate workflows, and interact with DeFi on Monad from one interface."
        />

        {/* Ask PayAI — the dominant card. Wider, elevated, glowing border:
            visually the source everything else flows from, not one tile
            among six equals. */}
        <motion.div
          initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-50px" }} transition={{ duration: 0.35 }}
          className="mb-4"
        >
          <Link
            href={ASK_PAYAI.href}
            className="group relative flex flex-col gap-5 overflow-hidden rounded-2xl surface-purple frame p-7 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between"
          >
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-primary/40" />
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center text-primary">
                <ASK_PAYAI.icon size={30} />
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-semibold tracking-tight text-foreground">{ASK_PAYAI.title}</h3>
                <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground">{ASK_PAYAI.body}</p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-primary px-4 py-2.5 text-xs font-medium text-primary-foreground shadow-sm shadow-primary/25 sm:self-center">
              {ASK_PAYAI.action}
              <ArrowRight size={13} className="transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </Link>
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PRODUCTS.map((p, i) => (
            <motion.div
              key={p.title}
              initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-50px" }}
              transition={{ delay: (i % 3) * 0.05, duration: 0.35 }}
            >
              <Link
                href={p.href}
                className="group flex h-full flex-col rounded-2xl surface-purple frame p-6 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="mb-6 flex text-primary">
                  <p.icon size={23} />
                </span>
                <h3 className="text-lg font-semibold leading-snug tracking-tight text-foreground">{p.title}</h3>
                <p className="mt-2 flex-1 text-[15px] leading-relaxed text-muted-foreground">{p.body}</p>
                <span className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary-ink">
                  {p.action}
                  <ArrowRight size={13} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 2. How PayAI works ─────────────────────────────────────────────────── */

/**
 * The execution lifecycle, one step per card, each with a small preview built
 * from the product's own UI primitives.
 *
 * These used to describe getting set up — create a wallet, fund it, build a
 * payment — which framed PayAI as a payment-automation tool you configure.
 * The stages below are the actual model instead: intent → interpretation →
 * plan → approval → execution → verification, which is the same path a
 * payment, a trade and a DeFi action all travel. Automation is one execution
 * mode inside this, not the thing being described.
 *
 * The previews show controls and stages, never figures. An invented balance
 * or recipient on the front door is the same lie whether it is in a chart or
 * a mockup, and the one thing a payments product cannot afford to be is
 * approximately honest.
 */
const STEPS: { title: string; body: string; icon: typeof Wallet; preview: React.ReactNode }[] = [
  {
    title: "Describe your intent",
    body: "Say what you want to accomplish in plain language — a payment, a trade, a schedule. No forms to map your goal onto first.",
    icon: Sparkles,
    preview: (
      <div className="flex items-center gap-2.5 rounded-lg border border-border bg-input/40 px-3 py-2">
        <Sparkles size={13} className="shrink-0 text-primary-ink" />
        <p className="truncate text-[11px] italic text-foreground">&ldquo;Swap 0.1 MON for USDC&rdquo;</p>
      </div>
    ),
  },
  {
    title: "PayAI interprets it",
    body: "The intent is resolved into structured fields — the action, the assets, the amount, and any constraints you stated.",
    icon: Target,
    preview: (
      <div className="flex flex-wrap gap-1.5">
        {["Action", "Asset", "Amount", "Constraints"].map((c) => (
          <span key={c} className="rounded-full border border-border bg-input/50 px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
            {c}
          </span>
        ))}
      </div>
    ),
  },
  {
    title: "PayAI prepares the execution",
    body: "A concrete plan: the route through a supported Monad venue, the quote read live from the chain, and every step the transaction will take.",
    icon: Layers,
    preview: (
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-lg border border-border bg-input/50 px-2.5 py-1.5 text-[11px] font-medium text-foreground">
          <TokenLogo token="MON" size={13} /> MON
        </span>
        <ArrowLeftRight size={13} className="shrink-0 text-primary-ink" />
        <span className="flex items-center gap-1.5 rounded-lg border border-border bg-input/50 px-2.5 py-1.5 text-[11px] font-medium text-foreground">
          <TokenLogo token="USDC" size={13} /> USDC
        </span>
      </div>
    ),
  },
  {
    title: "You review and approve",
    body: "The full plan is laid out before anything is signed — recipient resolved on-chain, amount checked against your balance, screened before it moves.",
    icon: ShieldCheck,
    preview: (
      <div className="space-y-1.5">
        {["Recipient resolved on-chain", "Amount and balance checked", "Screened before signing"].map((t) => (
          <p key={t} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <CheckCircle2 size={11} className="shrink-0 text-primary-ink" /> {t}
          </p>
        ))}
      </div>
    ),
  },
  {
    title: "It executes on Monad",
    body: "Your passkey confirms the plan once, or your connected wallet confirms each transaction. What you approved is exactly what is submitted.",
    icon: Fingerprint,
    preview: (
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-medium text-primary-foreground">
          <Fingerprint size={12} /> Approve
        </span>
        <span className="text-[10px] text-muted-foreground">Your key, your call</span>
      </div>
    ),
  },
  {
    title: "The result is verified on-chain",
    body: "Every execution settles on Monad Mainnet with a transaction hash and a contract event, and the dashboard records what happened.",
    icon: BadgeCheck,
    preview: (
      <div className="flex items-center gap-2 text-[10px]">
        <span className="flex items-center gap-1 rounded-full bg-success/12 px-2 py-1 font-medium text-success">
          <CheckCircle2 size={10} /> Verified
        </span>
        <span className="flex items-center gap-1 text-muted-foreground">
          <MonadMark size={10} /> On Monad Mainnet
        </span>
      </div>
    ),
  },
];

export function HowPayAIWorksSection() {
  return (
    <section id="how" className={`${SECTION} bg-panel/20`}>
      <div className="mx-auto max-w-6xl px-6">
        <Head
          title="From intent to verified execution"
          body="Every action PayAI takes follows the same six stages — whether it is a payment, a trade, or a DeFi interaction."
        />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <motion.div
              key={s.title}
              initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-50px" }}
              transition={{ delay: (i % 3) * 0.05, duration: 0.35 }}
              className="flex h-full flex-col overflow-hidden rounded-2xl surface-purple frame"
            >
              <div className="flex-1 p-6">
                <div className="mb-4 flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/12 text-[11px] font-semibold tabular-nums text-primary-ink">
                    {i + 1}
                  </span>
                  <s.icon size={15} className="text-muted-foreground" />
                </div>
                <h3 className="text-sm font-semibold tracking-tight text-foreground">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </div>
              {/* The preview sits on the card's own footer surface, so it
                  reads as product rather than decoration. */}
              <div className="border-t border-border bg-background/40 px-6 py-4">{s.preview}</div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 5. Embedded wallet ─────────────────────────────────────────────────── */

type AuthMethods = { google: boolean; apple: boolean; x: boolean; email: boolean };

/**
 * Sign-in options, as this deployment actually has them configured.
 *
 * `/api/wallet-service/status` is the same source the sign-in screen reads.
 * Listing "Continue with Apple" on the landing page while the deployment has
 * no Apple credentials would send someone to a dead end they only discover
 * after choosing to trust us — so an unconfigured method is shown, plainly,
 * as not ready yet. The passkey wallet needs no server configuration at all
 * and is therefore never gated.
 */
export function EmbeddedWalletSection() {
  const [methods, setMethods] = useState<AuthMethods | null>(null);

  useEffect(() => {
    fetch("/api/wallet-service/status")
      .then((r) => r.json())
      .then((j) => setMethods(j?.authMethods ?? null))
      .catch(() => setMethods(null));
  }, []);

  const social: { key: keyof AuthMethods; label: string }[] = [
    { key: "google", label: "Continue with Google" },
    { key: "apple", label: "Continue with Apple" },
    { key: "x", label: "Continue with X" },
    { key: "email", label: "Continue with Email" },
  ];

  return (
    <section id="wallet" className={SECTION}>
      <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-2 lg:items-center">
        <motion.div
          initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.45 }}
          className="relative order-2 overflow-hidden rounded-[22px] surface-purple frame lg:order-1"
        >
          <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
          <div className="space-y-2.5 p-6">
            <div className="flex items-center gap-2.5 rounded-xl border border-primary/30 bg-gradient-to-b from-primary/[0.08] to-transparent px-4 py-3.5">
              <Fingerprint size={16} className="shrink-0 text-primary-ink" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Create a PayAI wallet</p>
                <p className="text-[11px] text-muted-foreground">One passkey. No seed phrase to write down or lose.</p>
              </div>
            </div>

            {/* Only methods this deployment can actually complete. A method
                that is not configured is left off rather than listed with a
                caveat: a caveat is still an offer, and the person reading it
                has to work out that the thing in front of them does nothing.
                Nothing renders until the answer arrives, so a configured
                method never flickers in late as though it were an
                afterthought. */}
            {social.filter((s) => methods?.[s.key] === true).map((s) => (
              <div key={s.key} className={glassSignInRow}>
                <SignInMark method={s.key} />
                <span className="truncate">{s.label}</span>
              </div>
            ))}

            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-input/30 px-4 py-3">
              <Wallet size={15} className="shrink-0 text-muted-foreground" />
              <span className="text-sm text-foreground">Or connect an existing wallet</span>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.4 }}
          className="order-1 lg:order-2"
        >
          <h2 className={H2}>A wallet in seconds, or the one you already have.</h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
            The PayAI wallet is created from a passkey on your own device. There is no seed phrase, because there is nothing
            for us to hold: the key is derived on your device, and every send asks for the passkey again — once for a whole approved plan.
          </p>
          <ul className="mt-6 space-y-3">
            {[
              "Link a connected wallet to the same account",
              "Name each wallet and see when it was last connected",
              "Choose which wallet payments and automations propose",
              "Move funds between your own wallets",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-primary-ink" /> {t}
              </li>
            ))}
          </ul>
          <Link
            href="/auth"
            className="mt-7 inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-medium text-primary-foreground shadow-sm shadow-primary/25 transition hover:bg-primary/90"
          >
            <Sparkles size={15} /> Create your wallet
          </Link>
        </motion.div>
      </div>
    </section>
  );
}

/* ── 6. Trading ──────────────────────────────────────────────────────────── */

/** Execution venues PayAI actually routes through today. Deliberately shown
 *  small and secondary — the user describes a trade, not a venue, and the
 *  venue PayAI picks is an implementation detail surfaced for transparency,
 *  not the headline.
 *
 *  Exported because /product renders this list in three places on one page
 *  (here, the DeFi section, and the execution row of the intent flow). Three
 *  hardcoded copies is three chances for the page to contradict itself the
 *  day a venue is added or dropped. */
export const EXECUTION_VENUES = ["Uniswap", "Kuru", "Nad.Fun"] as const;

export function TradingSection() {
  return (
    <section id="trading" className={`${SECTION} bg-panel/20`}>
      <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-2 lg:items-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.4 }}
        >
          <h2 className={H2}>Trade across supported Monad venues from one interface.</h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
            Describe the trade in plain language. PayAI coordinates execution through supported Monad venues — quoting
            live, checking your balance, and preparing the transaction — then your own wallet signs it.
          </p>
          <ul className="mt-6 space-y-3">
            {[
              { icon: Coins, t: "MON, USDC, and any verified Monad token" },
              { icon: BarChart3, t: "Live quotes read from the chain, not an estimate" },
              { icon: ShieldCheck, t: "Non-custodial — your wallet signs the trade" },
              { icon: PieChart, t: "Your portfolio updates as soon as it settles" },
            ].map((r) => (
              <li key={r.t} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                <r.icon size={15} className="mt-0.5 shrink-0 text-primary-ink" /> {r.t}
              </li>
            ))}
          </ul>
          {/* The venue, named but kept secondary to the sentence above it. */}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Routed through:</span>
            {EXECUTION_VENUES.map((v) => (
              <span key={v} className="rounded-full border border-border bg-input/50 px-2.5 py-1 text-[11px] font-medium text-foreground">
                {v}
              </span>
            ))}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.45, delay: 0.1 }}
          className="overflow-hidden rounded-2xl surface-purple frame"
        >
          <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          <div className="p-6">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Trade</p>
              <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <MonadMark size={10} /> Monad Mainnet
              </span>
            </div>

            <div className="mt-4 space-y-2">
              {[
                { token: "MON", role: "From" },
                { token: "USDC", role: "To" },
              ].map((s) => (
                <div key={s.role} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-input/40 px-4 py-3.5">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{s.role}</span>
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <TokenLogo token={s.token} size={16} /> {s.token}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-border bg-background/40 p-4 text-[11px]">
              {[
                ["Venue", "Best available Monad route"],
                ["Quote", "Read live from the pool"],
                ["Signed by", "Your wallet"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="font-medium text-foreground">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ── 7. Analytics ───────────────────────────────────────────────────────── */

const ANALYTICS = [
  { icon: PieChart, title: "Portfolio", body: "Every asset the wallet holds, discovered from the chain rather than a fixed list." },
  { icon: Activity, title: "Automation status", body: "What is active, what is paused, and what failed — with the reason it failed." },
  { icon: BarChart3, title: "Payment volume", body: "Settled volume per token. Never blended into one number that means nothing." },
  { icon: Clock, title: "Upcoming executions", body: "What is due next, what it will draw, and from which wallet." },
  { icon: ListChecks, title: "Recent activity", body: "Payments, swaps and automation runs in one merged, filterable feed." },
  { icon: Bell, title: "Notifications", body: "Deposits, completed swaps, and failed runs surfaced as they happen." },
];

export function AnalyticsSection() {
  return (
    <section id="analytics" className={SECTION}>
      <div className="mx-auto max-w-6xl px-6">
        <Head
          title="See what PayAI did."
          body="Balances, executions, payments, trades and automation runs — one dashboard, scoped to your wallet, with a verifiable on-chain record behind every entry."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ANALYTICS.map((a, i) => (
            <motion.div
              key={a.title}
              initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-50px" }}
              transition={{ delay: (i % 3) * 0.05, duration: 0.35 }}
              className="h-full rounded-xl surface-purple frame p-6 sm:p-7 transition-colors"
            >
              <div className="mb-6 flex text-primary">
                <a.icon size={22} />
              </div>
              <h3 className="text-lg font-semibold leading-snug tracking-tight text-foreground">{a.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{a.body}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

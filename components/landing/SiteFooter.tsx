"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Logo } from "@/components/Logo";
import { MonadMark } from "@/components/MonadMark";
import { MONAD_EXPLORER } from "@/lib/monad/public";
import { APP_ORIGIN, DOCS_ORIGIN } from "@/lib/hosts";

/**
 * The marketing-site footer, shared by /, /product, and /how-it-works.
 *
 * Fetches its own /api/onchain rather than taking it as a prop: it's the only
 * consumer of that data on a marketing page, and threading it down from three
 * separate pages would mean three copies of the same fetch + state.
 *
 * Every link points at a real route in this app. No placeholder destinations,
 * nothing that 404s, and no entry that merely repeats another one — a footer
 * column that restates the column beside it is noise, not navigation.
 *
 * Nothing here discloses more than a visitor needs: no source repository (it
 * is private, so every such link 404s and the URL names a personal account),
 * and a role address rather than anyone's personal inbox.
 */

/* The source repository is not linked from public pages until it is public —
   a link that 404s for a visitor is worse than none. Support runs through the
   in-app Support Center and a role address. */
const SUPPORT_EMAIL = "support@usepayai.xyz";
const X_URL = "https://x.com/usepayAI";

type FooterLink = { label: string; href: string; external?: boolean };

const FOOTER_COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Product",
    links: [
      // Onboarding is /auth now; /connect is the secondary external-wallet
      // path, so sending new visitors there skipped the primary experience.
      { label: "Launch PayAI", href: `${APP_ORIGIN}/auth` },
      { label: "Product", href: "/product" },
      { label: "How it works", href: "/how-it-works" },
      { label: "How to ask", href: "/how-it-works#how-to-ask" },
      { label: "Security", href: "/security" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Docs", href: DOCS_ORIGIN },
      { label: "Support", href: `${APP_ORIGIN}/dashboard/help?tab=support` },
      { label: "Monad Explorer", href: MONAD_EXPLORER, external: true },
    ],
  },
  {
    title: "Contact",
    links: [
      { label: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` },
      { label: "X @usepayAI", href: X_URL, external: true },
    ],
  },
];

const LEGAL: FooterLink[] = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms of Service", href: "/terms" },
];

interface Onchain {
  configured?: boolean;
  contracts?: { executorExplorer: string; forwarderExplorer?: string | null; tradeExecutorExplorer?: string | null };
}

const LINK =
  "inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function FooterAnchor({ link, className = LINK }: { link: FooterLink; className?: string }) {
  if (link.external) {
    return (
      <a href={link.href} target="_blank" rel="noreferrer" className={className}>
        {link.label}
        <ArrowUpRight size={13} aria-hidden className="text-muted-foreground/60" />
      </a>
    );
  }
  if (link.href.startsWith("mailto:")) {
    return <a href={link.href} className={className}>{link.label}</a>;
  }
  return <Link href={link.href} className={className}>{link.label}</Link>;
}

/** A corner tick of the frame, matching the landing page's framed header. */
const TICK = "pointer-events-none absolute h-2.5 w-2.5 border-edge";

/** One live contract: a dot and the contract's name, linked to the explorer. */
function ContractLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href} target="_blank" rel="noreferrer"
      className="inline-flex items-center gap-2 rounded-sm font-mono text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-success" />
      {children}
      <ArrowUpRight size={12} aria-hidden className="text-muted-foreground/60" />
    </a>
  );
}

export function SiteFooter() {
  const [onchain, setOnchain] = useState<Onchain | null>(null);

  useEffect(() => {
    fetch("/api/onchain").then((r) => r.json()).then(setOnchain).catch(() => {});
  }, []);

  const c = onchain?.configured ? onchain.contracts : undefined;
  // Prefer the interactive-payment forwarder (the contract users' own
  // payments flow through); fall back to the executor if it isn't configured.
  const forwarder = c ? c.forwarderExplorer || c.executorExplorer : null;
  const trade = c?.tradeExecutorExplorer || null;

  return (
    <footer className="border-t border-border">
      <div className="mx-auto max-w-7xl px-3 py-10 sm:px-6 sm:py-14">
        {/* The same frame as the landing page's header, so the page opens and
            closes on one shape. */}
        <div className="relative border border-border bg-background">
          <span aria-hidden className={`${TICK} -left-1 -top-1 border-l-[1.5px] border-t-[1.5px]`} />
          <span aria-hidden className={`${TICK} -right-1 -top-1 border-r-[1.5px] border-t-[1.5px]`} />
          <span aria-hidden className={`${TICK} -bottom-1 -left-1 border-b-[1.5px] border-l-[1.5px]`} />
          <span aria-hidden className={`${TICK} -bottom-1 -right-1 border-b-[1.5px] border-r-[1.5px]`} />

          <div className="grid gap-10 px-5 py-10 sm:px-8 sm:py-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)] lg:gap-16">
            <div>
              <Link href="/" aria-label="PayAI home" className="inline-flex items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Logo size={32} />
                <span className="text-base font-semibold text-foreground">PayAI</span>
              </Link>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
                Turn natural language intent to onchain execution on Monad.
              </p>

              <div className="mt-8 border-t border-border pt-5">
                <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <MonadMark size={14} /> Monad Mainnet
                </p>
                {(forwarder || trade) && (
                  <ul className="mt-3 space-y-2">
                    {forwarder && (
                      <li><ContractLink href={forwarder}>PayAIForwarder Live on Monad</ContractLink></li>
                    )}
                    {trade && (
                      // Shown only once it's genuinely live (see /api/onchain's gating).
                      <li><ContractLink href={trade}>PayAITradeExecutor Live on Monad</ContractLink></li>
                    )}
                  </ul>
                ) /* Unknown status shows nothing, not a "status unavailable" label. */}
              </div>
            </div>

            <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
              {FOOTER_COLUMNS.map((col) => (
                <div key={col.title} className={col.title === "Contact" ? "col-span-2 sm:col-span-1" : undefined}>
                  <p className="text-sm font-medium text-foreground">{col.title}</p>
                  <ul className="mt-4 space-y-3">
                    {col.links.map((l) => (
                      <li key={l.label} className="min-w-0 break-words"><FooterAnchor link={l} /></li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>

          <div className="flex flex-col gap-3 border-t border-border px-5 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p>© {new Date().getFullYear()} UsePayAI. All rights reserved.</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {LEGAL.map((l) => (
                <li key={l.label}><FooterAnchor link={l} className={LINK.replace("text-sm", "text-xs")} /></li>
              ))}
            </ul>
          </div>
        </div>

        <p className="mt-5 max-w-2xl px-1 text-[11px] leading-relaxed text-muted-foreground">
          UsePayAI (usepayai.xyz, @usepayAI) is not affiliated with PayAI Network, payai.network, or the $PAYAI token.
        </p>
      </div>
    </footer>
  );
}

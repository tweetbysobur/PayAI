"use client";

import { Send, ArrowLeftRight, Clock3, Wallet } from "lucide-react";
import { Logo } from "@/components/Logo";

/**
 * CAPABILITY_SHORTCUTS: the four spoken on-ramps ("Send a payment", "Trade a
 * token"…). The welcome screen no longer shows them — it teaches how to ask
 * and offers real prompts instead (AskEmptyState below) — but the hidden
 * "coming soon" placeholder on /dashboard/ask still lists them, and their
 * labels stay valid requests: each one, typed, still reaches the right intent
 * (test/ask-swap-trade-entry.test.ts, test/ask-trade.test.ts). A hint
 * describes what the tile reaches, never what to type.
 */
export interface CapabilityShortcut {
  label: string;
  hint: string;
  icon: typeof Send;
}

export const CAPABILITY_SHORTCUTS: CapabilityShortcut[] = [
  { label: "Send a payment", hint: "To any wallet or .nad name.", icon: Send },
  { label: "Trade a token", hint: "Buy or sell any token on Monad.", icon: ArrowLeftRight },
  { label: "Automate a payment", hint: "Set it once, it runs on its own.", icon: Clock3 },
  { label: "Check my balance", hint: "See everything your wallet holds.", icon: Wallet },
];

/**
 * Ask PayAI's empty chat: the PayAI logo, one line on what it does, and one
 * line on how it works. Nothing else: no tips, no examples, no buttons. On
 * the Ask PayAI page it sits centred above the composer; in the command bar
 * the same block, smaller (sized by its container, not the screen).
 */
export function AskEmptyState() {
  return (
    <div className="@container flex w-full flex-col items-center px-4 py-6 text-center">
      <Logo size={80} className="ask-rise size-20 shrink-0 [animation-delay:0ms] @lg:size-28" />
      <h2 className="ask-rise mt-4 text-2xl font-semibold tracking-tight text-foreground @lg:mt-5 @lg:text-[30px] @lg:leading-[38px]">
        Say what you want done.
      </h2>
      <p className="ask-rise ask-rise-late mt-2 max-w-[460px] text-sm leading-relaxed text-muted-foreground @lg:text-[15px] @lg:leading-[22px]">
        Send, swap or schedule on Monad in plain words. You review the plan before anything runs.
      </p>
    </div>
  );
}

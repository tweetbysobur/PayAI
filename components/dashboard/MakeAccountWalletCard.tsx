"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui";
import { useWalletService as useWallet } from "@/lib/wallet-service/WalletServiceContext";

/**
 * For people who came in with an external wallet only.
 *
 * Linked wallets and Google sign-in both hang off a PayAI Wallet, so a
 * wallet-only sign-in has nothing to link to. This makes the PayAI Wallet in
 * place (no navigation, so the connected wallet stays connected) and then
 * links the wallet they came in with, using the same two-signature link as
 * the Wallets page. The acting wallet does not change.
 */
export function MakeAccountWalletCard({ className = "mb-4" }: { className?: string }) {
  const wallet = useWallet();
  const [step, setStep] = useState<"idle" | "making" | "linking">("idle");
  const [error, setError] = useState<string | null>(null);

  if (wallet.accountAddress || !wallet.externalAddress) return null;
  const ext = wallet.externalAddress;
  const short = `${ext.slice(0, 6)}…${ext.slice(-4)}`;

  async function make() {
    setError(null);
    setStep("making");
    try {
      await wallet.setUpEmbeddedWallet();
      setStep("linking");
      await wallet.linkExternalWallet();
      setStep("idle");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the PayAI Wallet.");
      setStep("idle");
    }
  }

  const busy = step !== "idle";
  const label = step === "making" ? "Approve the passkey" : step === "linking" ? "Approve the link" : "Make PayAI Wallet";

  return (
    <Card title="Make a PayAI Wallet to link more wallets" className={className}>
      <p className="text-sm text-foreground">
        Your account is a PayAI Wallet, secured by a passkey on this device. With one, you can link more wallets and add Google sign-in.
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        <span className="font-mono">{short}</span> stays connected and is linked to it. Your passkey and your wallet each ask once to approve. Nothing moves between them.
      </p>
      {error && <p className="mt-3 text-xs text-danger" role="alert">{error}</p>}
      <div className="mt-4">
        <button
          type="button"
          onClick={() => { void make(); }}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
        >
          {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
          {label}
        </button>
      </div>
    </Card>
  );
}

"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowRight, ChevronDown, ExternalLink, Loader2, Copy, Check, Share2, Fingerprint } from "lucide-react";
import { Card, Input } from "@/components/ui";
import { TokenLogo } from "@/components/TokenLogo";
import { PipelineStepper } from "@/components/PipelineStepper";
import { ConfirmDetails } from "@/components/dashboard/ConfirmDetails";
import { AmountHero, RecipientBlock, ReceiptRow, ReceiptRows, ReceiptTotal, StatusText, REVIEW_PRIMARY, REVIEW_SECONDARY } from "@/components/receipt/ReceiptKit";
import { PageHeader } from "@/components/dashboard/primitives";
import { AskEntry } from "@/components/dashboard/AskEntry";
import { useAgentConsole, friendlyError, phraseSummary } from "@/lib/hooks/useAgentConsole";
import { STOPPED_LABEL } from "@/lib/hooks/stoppedPayments";
import { useIdentity } from "@/lib/hooks/useIdentity";
import { useCopy } from "@/lib/hooks/useCopy";
import { amountError, recipientError, isValidAmount, isValidRecipient } from "@/lib/validation";
import { MONAD_CHAIN_NAME, MONAD_EXPLORER } from "@/lib/monad/public";

/** What the result card is titled, in the words a person would use. */
const RESULT_TITLE: Record<string, string> = {
  executed: "Payment sent",
  needs_review: "Payment stopped",
  blocked: "Payment blocked",
  refused: "Payment declined",
  error: "Payment not sent",
};
const RESULT_STATUS: Record<string, { tone: "success" | "danger"; label: string }> = {
  executed: { tone: "success", label: "Confirmed" },
  // The risk check stopped it: nothing was sent and nothing is waiting.
  needs_review: { tone: "danger", label: STOPPED_LABEL },
};
const NOT_SENT = { tone: "danger" as const, label: "Not sent" };

const NEXT_STEP: Record<string, string> = {
  needs_review: "The risk check stopped this payment. Nothing was sent. A smaller amount or a named recipient scores lower.",
  blocked: "This payment did not clear compliance and was not sent.",
  refused: "This payment was declined before settlement.",
  error: "Something interrupted settlement. No funds were moved.",
};

/**
 * The most this wallet can actually send.
 *
 * "Max" used to fill in the entire MON balance, which is the one amount a
 * native send can never succeed with — the fee has to come from somewhere, so
 * the request was always refused ("you need X plus ~0.01 for gas"). A button
 * whose only outcome is an error is worse than no button. Leaves the same
 * reserve the server checks against (lib/monad/balance.ts), so pressing Max
 * and sending works. ERC-20 sends spend no balance on gas, so they keep the
 * full amount.
 */
const GAS_RESERVE_MON = 0.01;
function maxSendable(available: string | null, token: "MON" | "USDC"): string {
  const balance = Number(available ?? 0);
  if (!Number.isFinite(balance) || balance <= 0) return "0";
  if (token !== "MON") return String(balance);
  const spendable = balance - GAS_RESERVE_MON;
  return spendable > 0 ? String(Number(spendable.toFixed(6))) : "0";
}

export default function Payments() {
  const c = useAgentConsole();
  const [amount, setAmount] = useState("");
  const [token, setToken] = useState<"MON" | "USDC">("MON");
  const [recipient, setRecipient] = useState("");
  const [showChecks, setShowChecks] = useState(false);
  const { copy, copied } = useCopy();
  const [switching, setSwitching] = useState(false);
  const [switchErr, setSwitchErr] = useState<string | null>(null);
  // Clicking Send Payment switches the page away from the composer to a
  // focused confirmation view — the composer reappearing beside a pending
  // signature (or a just-sent receipt) made it look like a second payment
  // was still queued up. Amount/recipient live in separate state above, so
  // switching back here never loses what was typed.
  const [composing, setComposing] = useState(true);
  function backToCompose() {
    c.reset();
    setComposing(true);
  }

  async function handleSwitchNetwork() {
    setSwitchErr(null); setSwitching(true);
    try { await c.wallet.switchNetwork(); }
    catch { setSwitchErr(`Couldn't switch automatically. Switch to ${MONAD_CHAIN_NAME} in your wallet.`); }
    finally { setSwitching(false); }
  }

  const amountErr = amountError(amount);
  const recipientErr = recipientError(recipient);
  const wallet = c.wallet;
  const identity = useIdentity(wallet.address);
  const available = token === "MON" ? c.balances.mon : c.balances.usdc;
  const insufficientBalance =
    wallet.address != null && !c.balances.loading && available != null &&
    isValidAmount(amount) && Number(amount) > Number(available);
  const canSubmit = isValidAmount(amount) && isValidRecipient(recipient) && !c.loading && !insufficientBalance && !wallet.isWrongNetwork;

  function submit() {
    if (!canSubmit) return;
    setShowChecks(false);
    setComposing(false);
    c.run(`Send ${amount} ${token} to ${recipient}`);
  }

  // Once a payment actually settles, the composer's job is done — leaving the
  // just-paid amount/recipient sitting there next to the receipt makes it
  // look like the same payment is still queued up to send again.
  useEffect(() => {
    if (c.res?.decision === "executed") {
      setAmount("");
      setRecipient("");
    }
  }, [c.res]);

  function copyHash(hash: string) {
    void copy(hash, "Transaction hash copied");
  }
  async function shareReceipt() {
    const res = c.res;
    if (!res) return;
    const lines = [
      phraseSummary(res.intent.summary, res.decision),
      res.transaction?.txHash ? `Tx: ${res.transaction.explorerUrl}` : null,
    ].filter(Boolean).join("\n");
    if (navigator.share) {
      try { await navigator.share({ title: "PayAI receipt", text: lines }); }
      catch { /* user cancelled */ }
    } else {
      // Same rule as everywhere else: confirm what happened, not what was
      // attempted. Swallowing the failure and claiming success sends the user
      // off to paste something that isn't there.
      await copy(lines, "Receipt copied");
    }
  }

  // Reached once the pipeline has a final answer — success or not. From here
  // the only way forward is an explicit "New payment"/"Try again", never an
  // automatic bounce back to the composer.
  const terminal = (c.res && !c.pendingConfirm) || (c.err && !c.pendingRecovery);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Send" description="Tell PayAI who should receive what, and when. You review the plan before anything is sent." />

      {/* Intent first: the request goes to Ask PayAI, which plans it and asks
          for approval. The form below is the single-transfer path. */}
      {composing && (
        <section className="mb-8 max-w-xl">
          <AskEntry
            id="send-intent"
            label="Send with intent"
            placeholder="For example: send 50 USDC to name.nad on Friday"
          />
        </section>
      )}

      {composing ? (
        <div className="max-w-xl">
          <h2 className="text-sm font-medium text-foreground">Or send directly</h2>
          <p className="mb-3 mt-1 text-sm text-muted-foreground">One transfer to an address or .nad name, signed in your wallet.</p>

          {wallet.isWrongNetwork && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/40 px-4 py-3 text-sm">
              <span className="text-foreground">Your wallet is on another network. Switch to {MONAD_CHAIN_NAME} to send.</span>
              <button
                onClick={handleSwitchNetwork}
                disabled={switching}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-input disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {switching ? <Loader2 size={13} className="animate-spin" /> : null}
                {switching ? "Switching…" : "Switch network"}
              </button>
            </div>
          )}
          {switchErr && <p className="mb-3 text-sm text-danger">{switchErr}</p>}

          {/* The composer reads top to bottom like the receipt it becomes:
              who pays, how much, to whom. */}
          <div className="rounded-xl frame bg-panel">
            <div className="flex items-baseline justify-between gap-4 border-b border-border/70 px-5 py-3 sm:px-6">
              <span className="text-[13px] text-muted-foreground">From</span>
              {wallet.address
                ? <span className="min-w-0 truncate font-mono text-[13px] text-foreground">{identity.display}</span>
                : <span className="text-sm text-muted-foreground">No wallet connected</span>}
            </div>

            <div className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
              <label htmlFor="send-amount" className="block text-[13px] text-muted-foreground">Amount</label>
              <div className="mt-1 flex items-center gap-3">
                <input
                  id="send-amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0"
                  inputMode="decimal"
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent text-[2.5rem] font-semibold leading-none tracking-tight text-foreground outline-none [font-variant-numeric:tabular-nums] placeholder:text-foreground/35"
                />
                <div role="group" aria-label="Token" className="flex shrink-0 gap-0.5 rounded-lg border border-border p-0.5">
                  {(["MON", "USDC"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={token === t}
                      onClick={() => setToken(t)}
                      className={`flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        token === t ? "logo-true bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <TokenLogo token={t} size={15} /> {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-2 min-h-5 text-[13px]">
                {amountErr ? (
                  <p className="text-danger">{amountErr}</p>
                ) : insufficientBalance ? (
                  <p className="text-danger">
                    Not enough {token}. You have {Number(available).toFixed(token === "MON" ? 4 : 2)} {token}.
                  </p>
                ) : wallet.address && !c.balances.loading && available != null ? (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <span className="[font-variant-numeric:tabular-nums]">{Number(available).toFixed(token === "MON" ? 4 : 2)} {token} available</span>
                    <button
                      type="button"
                      onClick={() => setAmount(maxSendable(available, token))}
                      className="rounded-sm font-medium text-foreground underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Use max
                    </button>
                  </p>
                ) : null}
              </div>

              <label htmlFor="send-recipient" className="mt-4 block text-[13px] text-muted-foreground">To</label>
              <Input
                id="send-recipient"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder=".nad name or 0x address"
                autoComplete="off"
                spellCheck={false}
                className="mt-1.5 h-11 w-full"
              />
              {recipientErr && <p className="mt-1.5 text-[13px] text-danger">{recipientErr}</p>}

              <button
                type="button"
                onClick={submit}
                disabled={!canSubmit}
                className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-foreground/15 disabled:text-foreground/70"
              >
                Review payment <ArrowRight size={15} aria-hidden />
              </button>
              {!wallet.address && <p className="mt-3 text-center text-[13px] text-muted-foreground">Connect your wallet from the top bar to send.</p>}
            </div>
          </div>

          {c.history.length > 0 && (
            <section aria-labelledby="send-recent" className="mt-8">
              <h2 id="send-recent" className="text-sm font-medium text-foreground">Recent</h2>
              <ul className="mt-2 divide-y divide-border border-y border-border">
                {c.history.map((h, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">{phraseSummary(h.summary, h.decision)}</span>
                    <StatusText tone={(RESULT_STATUS[h.decision] ?? NOT_SENT).tone}>{(RESULT_STATUS[h.decision] ?? NOT_SENT).label}</StatusText>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        /* Focused confirmation/result view — the composer is gone until this
           attempt reaches a terminal state and the user explicitly starts a
           new one, so it can never look like a second payment is queued. */
        <div className="max-w-xl space-y-4">
          {c.loading && (
            <Card>
              <p className="mb-4 text-base font-semibold tracking-tight text-foreground">Checking your payment</p>
              <PipelineStepper steps={c.steps} />
            </Card>
          )}

          {/* A signed transaction broadcast but confirmation didn't finish — this is
              NEVER a failed payment, so it gets its own reassuring card instead
              of the error. Recovery is automatic; Retry is just a nudge. */}
          {c.pendingRecovery && (
            <Card>
              <div className="flex items-start justify-between gap-3">
                <p className="text-base font-semibold tracking-tight text-foreground">Confirming your payment</p>
                <StatusText tone="active">On its way</StatusText>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Your transaction was sent and is safe onchain. Do not send it again.
              </p>
              <dl className="mt-4 border-t border-border/70">
                <ReceiptRow label="Transaction">
                  <a href={`${MONAD_EXPLORER}/tx/${c.pendingRecovery.txHash}`} target="_blank" rel="noreferrer" title={c.pendingRecovery.txHash} className="inline-flex items-center gap-1 font-mono text-[12px] text-foreground underline underline-offset-2 hover:no-underline">
                    {`${c.pendingRecovery.txHash.slice(0, 10)}…${c.pendingRecovery.txHash.slice(-8)}`} <ExternalLink size={11} aria-hidden />
                  </a>
                </ReceiptRow>
              </dl>
              <button onClick={c.retryPendingConfirm} disabled={c.recovering} className={`${REVIEW_SECONDARY} mt-3 gap-2`}>
                {c.recovering && <Loader2 size={14} className="animate-spin" aria-hidden />} Check again
              </button>
            </Card>
          )}

          {c.err && !c.pendingRecovery && (
            <Card>
              <div className="flex items-start justify-between gap-3">
                <p className="text-base font-semibold tracking-tight text-foreground">Payment not sent</p>
                <StatusText tone="danger">Not sent</StatusText>
              </div>
              <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{friendlyError(c.err)}</p>
            </Card>
          )}

          {/* REVIEW — the pipeline approved this payment, but no wallet
              signature has been requested yet. Nothing signs until Confirm. */}
          {c.pendingConfirm && (
            <Card>
              <p className="text-base font-semibold tracking-tight text-foreground">Review payment</p>
              <p className="mt-1 text-sm text-muted-foreground">Nothing moves until you confirm.</p>
              <div className="mt-5">
                <ConfirmDetails pending={c.pendingConfirm} kind={wallet.kind} />
              </div>
              {/* Edit and Cancel both went back to the form: one control. */}
              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_2fr]">
                <button onClick={c.confirmSign} className={`${REVIEW_PRIMARY} sm:order-2`}>
                  {wallet.kind === "embedded" && <Fingerprint size={15} aria-hidden />} Confirm and send
                </button>
                <button onClick={backToCompose} className={`${REVIEW_SECONDARY} sm:order-1`}>
                  Edit
                </button>
              </div>
            </Card>
          )}

          {/* The passkey prompt is a system dialog PayAI can't style, so the page
              says what it's waiting for — otherwise a dismissed prompt leaves a
              screen that looks like it froze. */}
          {c.walletBusy && !c.pendingConfirm && (
            <Card>
              <div className="flex items-start justify-between gap-3">
                <p className="text-base font-semibold tracking-tight text-foreground">
                  {wallet.kind === "embedded" ? "Approve with your passkey" : "Confirm in your wallet"}
                </p>
                <StatusText tone="active">Waiting</StatusText>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {wallet.kind === "embedded"
                  ? "Your device is asking you to verify. Nothing is signed or sent until you do."
                  : "Your wallet is asking you to confirm. Nothing is sent until you do."}
              </p>
            </Card>
          )}

          {/* Receipt / result — a plain div, not another <Card>: Card is
              already a motion.div that animates its own mount, and this is
              the densest card on the page. One enter animation, not two. */}
          <AnimatePresence>
            {c.res && !c.pendingConfirm && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: "easeOut" }}>
                <div className="rounded-xl frame bg-panel p-5 sm:p-6">
                  {/* What happened, said once. */}
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-base font-semibold tracking-tight text-foreground">{RESULT_TITLE[c.res.decision] ?? "Payment not sent"}</p>
                    <StatusText tone={(RESULT_STATUS[c.res.decision] ?? NOT_SENT).tone}>{(RESULT_STATUS[c.res.decision] ?? NOT_SENT).label}</StatusText>
                  </div>
                  {/* A sent payment's amount and recipient are the receipt
                      below; only an unsent one needs the sentence. */}
                  {c.res.decision !== "executed" && (
                    <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{c.res.intent.summary}</p>
                  )}
                  {NEXT_STEP[c.res.decision] && <p className="mt-3 text-sm text-muted-foreground">{NEXT_STEP[c.res.decision]}</p>}
                  {c.res.guardrail.violations.length > 0 && <p className="mt-3 text-sm text-danger">{c.res.guardrail.violations.join(" ")}</p>}

                  {c.res.intent.amount != null && (
                    <div className="mt-5">
                      <AmountHero amount={c.res.intent.amount} token={c.res.intent.token} />
                    </div>
                  )}

                  {/* Receipt — who, when, network, then the money. The money
                      rows are computed SERVER-SIDE (see AgentResult.receipt's
                      doc comment) and rendered as returned — never recomputed
                      here, since the live fee config only exists in the
                      server's environment. */}
                  {c.res.decision === "executed" && (
                    <ReceiptRows className="mt-4 border-t border-border/70">
                      {(c.res.intent.domain || c.res.intent.recipient) && (
                        // The name and the address it resolved to — a receipt
                        // for a .nad payment has to record which account was
                        // actually paid, not just the name that was typed.
                        <RecipientBlock domain={c.res.intent.domain} address={c.res.intent.recipient} />
                      )}
                      {c.res.transaction?.blockTimestamp != null && (
                        <ReceiptRow label="Date">{new Date(c.res.transaction.blockTimestamp).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</ReceiptRow>
                      )}
                      <ReceiptRow label="Network">{c.res.intent.network === "monad" ? MONAD_CHAIN_NAME : c.res.intent.network}</ReceiptRow>
                      {c.res.receipt && (
                        <>
                          <ReceiptRow label="PayAI fee">
                            <span>{c.res.receipt.platformFee.label.replace(/ — verified on-chain$/, "")}</span>
                          </ReceiptRow>
                          {c.res.receipt.recipientReceives && <ReceiptRow label="Recipient received" value={c.res.receipt.recipientReceives} />}
                          {c.res.receipt.gasFee && <ReceiptRow label="Network fee" value={`${c.res.receipt.gasFee} MON`} />}
                        </>
                      )}
                      {c.res.transaction?.txHash && (
                        <>
                          <ReceiptRow label="Transaction">
                            <span className="inline-flex items-center gap-1.5">
                              <span title={c.res.transaction.txHash} className="font-mono text-[12px]">
                                {`${c.res.transaction.txHash.slice(0, 10)}…${c.res.transaction.txHash.slice(-8)}`}
                              </span>
                              <button
                                onClick={() => copyHash(c.res!.transaction!.txHash!)}
                                aria-label="Copy transaction hash"
                                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-input hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {copied === c.res!.transaction!.txHash ? <Check size={13} /> : <Copy size={13} />}
                              </button>
                            </span>
                          </ReceiptRow>
                          <ReceiptRow label="Block" mono>{c.res.transaction.blockNumber != null ? String(c.res.transaction.blockNumber) : "—"}</ReceiptRow>
                        </>
                      )}
                    </ReceiptRows>
                  )}
                  {c.res.decision === "executed" && c.res.receipt && (
                    <dl className="mt-1">
                      <ReceiptTotal label="Total cost" value={c.res.receipt.totalCost} />
                    </dl>
                  )}

                  {/* The checks this payment went through — open to read them. */}
                  {c.res.compliance && (
                    <div className="mt-4 border-t border-border/70 pt-1">
                      <button
                        onClick={() => setShowChecks((s) => !s)}
                        aria-expanded={showChecks}
                        className="flex w-full items-center justify-between gap-3 rounded-sm py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>Checks: {c.res.compliance.status}</span>
                        <ChevronDown size={14} className={`transition-transform ${showChecks ? "rotate-180" : ""}`} aria-hidden />
                      </button>
                      <AnimatePresence>
                        {showChecks && (
                          <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                            {c.res.compliance.checks.map((chk) => (
                              <li key={chk.id} className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
                                <span className="text-muted-foreground">{chk.label}</span>
                                <StatusText tone={chk.passed ? "success" : "danger"}>{chk.passed ? "Passed" : "Failed"}</StatusText>
                              </li>
                            ))}
                          </motion.ul>
                        )}
                      </AnimatePresence>
                    </div>
                  )}

                  {c.res.transaction?.txHash && (
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <a href={c.res.transaction.explorerUrl} target="_blank" rel="noreferrer" className={`${REVIEW_SECONDARY} gap-1.5`}>
                        View onchain <ExternalLink size={13} aria-hidden />
                      </a>
                      <button onClick={shareReceipt} className={`${REVIEW_SECONDARY} gap-1.5`}>
                        <Share2 size={13} aria-hidden /> Share receipt
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Terminal state reached — nothing moves forward on its own from
              here. Success clears the composer (see the effect above) so
              this reopens it blank; anything else leaves the same
              amount/recipient in place to edit and resend. */}
          {terminal && (
            <button onClick={backToCompose} className={REVIEW_PRIMARY}>
              {c.res?.decision === "executed" ? "Send another payment" : "Edit and try again"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

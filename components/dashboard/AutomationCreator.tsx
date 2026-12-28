"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { X, Check, ChevronLeft, ChevronRight, FingerprintPattern } from "lucide-react";
import { encodeFunctionData, parseUnits, type Hex } from "viem";
import { useToast } from "@/components/Toast";
import { AutomationsPausedDialog } from "@/components/dashboard/AutomationsPaused";
import { automationsPaused } from "@/lib/automation/maintenance";
import { useWalletService as useWallet } from "@/lib/wallet-service/WalletServiceContext";
import { useTokenBalance } from "@/lib/hooks/useTokenBalance";
import { useTokenPrices, formatUsd } from "@/lib/hooks/useTokenPrices";
import { TokenSelector, type TokenInfo } from "@/components/dashboard/TokenSelector";
import { useModalA11y } from "@/lib/hooks/useModalA11y";
import { AUTOMATION_VAULT_ABI } from "@/lib/monad/abi";
import { toParseableAmount } from "@/lib/monad/verify";
import { feeOnTop, fromUnits, toUnits } from "@/lib/payment/feeOnTop";
import { fundingSummary } from "@/lib/automation/fundingSummary";
import { TEMPLATES, canLaunchWorkflow, type AutomationTemplate, type TemplateCategory } from "@/lib/automation/templates";
import { fetchHistory } from "@/lib/hooks/historyFetch";
import {
  NATIVE_TOKEN_ADDRESS, ERC20_APPROVE_ABI, PURPOSES,
  autoId32, confirmTx, rememberPendingReservation, forgetPendingReservation,
  signatureMessage, cadenceLabel, annualVolume, countOccurrences, money, short,
  type Automation, type AutomationSeed, type Cadence, type IntervalUnit,
  type EndMode, type EndCondition, type FundingMode, type OnchainConfig,
} from "@/components/dashboard/automationShared";

/**
 * The Payment Automation creation wizard — the ONE place an automation is
 * created, from either the standalone Automations page or in-chat from Ask
 * PayAI. Extracted verbatim from app/dashboard/automations/page.tsx so both
 * surfaces drive the exact same creation flow: same wallet signature, same
 * ERC-20 approval / vault reserve, same signed POST /api/automations, same
 * validation and error handling. Nothing about the creation logic changed in
 * the move — only its file home, so it can be mounted in two places.
 *
 * Layout (Dec 2026, the approved "New automation" design): six steps on a
 * left rail (Template, Recipient, Amount, Schedule, Purpose, Fund and sign),
 * the step in a framed card, and a running summary beside it. On the
 * Automations page it renders in place of the list (`inline`); Ask PayAI and
 * the command bar still open it as a dialog. Only the presentation changed:
 * creation still runs through create() below, unchanged.
 */
/** yyyy-mm-dd and hh:mm of an instant on the viewer's own calendar, for
 *  <input type="date"> / <input type="time">. Exported for tests. */
export function localDateInput(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function localTimeInput(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Every surface opens the wizard through here, so maintenance stops all of them. */
export function AutomationCreator(props: Parameters<typeof AutomationCreatorWizard>[0]) {
  if (automationsPaused()) return props.open ? <AutomationsPausedDialog onClose={props.onClose} /> : null;
  return <AutomationCreatorWizard {...props} />;
}

function AutomationCreatorWizard({ open, seed, inline = false, onClose, onCreated }: { open: boolean; seed?: AutomationSeed | null; inline?: boolean; onClose: () => void; onCreated: (created?: { nextRun: number; cadence: Cadence; amount: number; token: string; recipient: string; domain: string | null }) => void }) {
  const wallet = useWallet();
  const { toast } = useToast();
  useModalA11y(open && !inline, onClose);
  const [step, setStep] = useState(1);
  /** Furthest step reached; the rail only opens steps up to here. */
  const [maxStep, setMaxStep] = useState(1);
  /** Which template started this, for the summary. null = built from scratch. */
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [done, setDone] = useState<{ name: string; amount: string; to: string; firstRun: number } | null>(null);
  /** USDC and MON from the verified token list, for the quick toggle. */
  const [quick, setQuick] = useState<Partial<Record<"USDC" | "MON", TokenInfo>>>({});
  const [otherToken, setOtherToken] = useState(false);
  /** People this wallet has paid before, newest first, from its own history. */
  const [people, setPeople] = useState<{ to: string; label: string }[]>([]);
  const [recipientInput, setRecipientInput] = useState("");
  const [resolved, setResolved] = useState<{ recipient: string; domain: string | null } | null>(null);
  const [recipientError, setRecipientError] = useState<string | null>(null);
  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);
  const { balance, loading: balanceLoading } = useTokenBalance(tokenInfo?.address ?? null, tokenInfo?.decimals ?? null, wallet.address);
  // Unit price fetched once per token (module-cached); the dollar figures are
  // plain multiplications, so typing stays instant. Derived after `amount` is
  // declared below.
  const { usdValue } = useTokenPrices(tokenInfo ? [{ address: tokenInfo.address, decimals: tokenInfo.decimals }] : []);
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState<Cadence>("weekly");
  const [intervalCount, setIntervalCount] = useState("1");
  const [intervalUnit, setIntervalUnit] = useState<IntervalUnit>("weeks");
  const [date, setDate] = useState(() => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [time, setTime] = useState("10:00");
  const [endMode, setEndMode] = useState<EndMode>("never");
  const [endCount, setEndCount] = useState("12");
  const [endDate, setEndDate] = useState(() => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos");
  const [purpose, setPurpose] = useState("Savings");
  const [customPurpose, setCustomPurpose] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingStep, setSavingStep] = useState<string | null>(null);
  const [fundingMode, setFundingMode] = useState<FundingMode>("wallet");
  const [config, setConfig] = useState<OnchainConfig | null>(null);
  /** Set only when this creation started from an Automation Template — carried
   *  through to the create() call so the record stores what it came from.
   *  Never set for a duplicate or an AI-parsed draft. */
  const [templateMeta, setTemplateMeta] = useState<{ id: string; category: TemplateCategory } | null>(null);
  const startAt = useMemo(() => new Date(`${date}T${time}:00`).getTime(), [date, time]);
  const amountNum = Number(amount);
  const balanceNum = balance == null ? null : Number(balance);
  const amountUsd = tokenInfo ? formatUsd(usdValue(tokenInfo.address, amountNum)) : null;
  const balanceUsd = tokenInfo && balanceNum != null ? formatUsd(usdValue(tokenInfo.address, balanceNum)) : null;
  const invalidAmount = !Number.isFinite(amountNum) || amountNum <= 0 || (balanceNum != null && amountNum > balanceNum);
  const finalPurpose = purpose === "Other" ? customPurpose.trim() : purpose;
  const estimateGas = tokenInfo?.address === NATIVE_TOKEN_ADDRESS ? "0.002 MON" : "0.004 MON";

  useEffect(() => {
    if (!open) return;
    // A seed (a duplicate, or a draft from Ask PayAI) already chose what to
    // automate, so it opens on Recipient with the template step done.
    setStep(seed ? 2 : 1); setMaxStep(seed ? 2 : 1); setRecipientError(null); setDone(null); setOtherToken(false);
    if (seed) {
      // Pre-fill from either a duplicated automation or an AI-parsed draft —
      // either way, the recipient still goes through the same live
      // re-verification as a fresh entry; nothing here is trusted blindly,
      // and nothing is created until the user reviews and signs below.
      if (seed.domain || seed.recipient) setRecipientInput(seed.domain ?? seed.recipient ?? "");
      setResolved(null);
      if (seed.tokenAddress) {
        // A real Duplicate carries the exact token forward, address and all.
        setTokenInfo({
          address: seed.tokenAddress, symbol: seed.token ?? "", name: seed.token ?? "",
          decimals: seed.tokenDecimals ?? 18, logoURI: seed.tokenLogo ?? null, verified: false,
        });
      } else if (seed.token) {
        // A Template only hints at a symbol — resolve it against the verified
        // list so the wizard opens with a real, selectable token pre-filled.
        fetch(`/api/tokens?q=${encodeURIComponent(seed.token)}`)
          .then((r) => r.json())
          .then((j) => { if (j.success && j.tokens[0]) setTokenInfo(j.tokens[0]); })
          .catch(() => {});
      } else {
        setTokenInfo(null);
      }
      if (seed.amount != null) setAmount(String(seed.amount));
      if (seed.cadence) setCadence(seed.cadence);
      if (seed.intervalCount != null) setIntervalCount(String(seed.intervalCount));
      if (seed.intervalUnit) setIntervalUnit(seed.intervalUnit);
      if (seed.nextRun) {
        // Both from the LOCAL calendar — the inputs below are local. Taking
        // the date from UTC and the time from local put the first run a whole
        // day off wherever the two calendars disagree (e.g. 09:00 UTC is the
        // previous evening west of UTC−9).
        setDate(localDateInput(seed.nextRun));
        setTime(localTimeInput(seed.nextRun));
      }
      const seedPurpose = seed.purpose ?? seed.memo;
      setPurpose(seedPurpose && PURPOSES.includes(seedPurpose) ? seedPurpose : "Other");
      setCustomPurpose(seedPurpose && PURPOSES.includes(seedPurpose) ? "" : (seedPurpose ?? ""));
      if (seed.fundingMode) setFundingMode(seed.fundingMode);
      if (seed.endMode) setEndMode(seed.endMode);
      setTemplateMeta(seed.templateId && seed.templateCategory ? { id: seed.templateId, category: seed.templateCategory } : null);
      const seededTemplate = seed.templateId ? TEMPLATES.find((t) => t.id === seed.templateId) : undefined;
      setTemplateName(seededTemplate ? sentenceCase(seededTemplate.name) : seed.amount != null ? "Your draft" : "Your own");
      setName(seed.memo && seed.memo !== seedPurpose ? seed.memo : (seededTemplate ? sentenceCase(seededTemplate.name) : seedPurpose ?? ""));
    } else {
      setRecipientInput(""); setResolved(null); setTokenInfo(null); setAmount(""); setPurpose(""); setCustomPurpose("");
      setFundingMode("wallet"); setEndMode("never"); setTemplateMeta(null); setTemplateName(null); setName("");
    }
  }, [open, seed]);

  useEffect(() => {
    if (!recipientInput.trim()) { setResolved(null); setRecipientError(null); return; }
    const handle = setTimeout(() => {
      fetch(`/api/automations?resolve=${encodeURIComponent(recipientInput.trim())}`)
        .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
        .then(({ ok, j }) => {
          if (!ok || !j.success) { setResolved(null); setRecipientError(j.error ?? "Recipient could not be verified."); return; }
          setResolved({ recipient: j.recipient, domain: j.domain }); setRecipientError(null);
        })
        .catch(() => { setResolved(null); setRecipientError("Recipient verification failed."); });
    }, 350);
    return () => clearTimeout(handle);
  }, [recipientInput]);

  // Load the public on-chain addresses the browser needs to build approve/reserve txs.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/automation-config").then((r) => r.json()).then((c: OnchainConfig) => { if (!cancelled) setConfig(c); }).catch(() => {});
    for (const sym of ["USDC", "MON"] as const) {
      fetch(`/api/tokens?q=${sym}`).then((r) => r.json())
        .then((j) => {
          const t = j.success ? (j.tokens as TokenInfo[]).find((x) => x.symbol.toUpperCase() === sym) : undefined;
          if (!cancelled && t) setQuick((q) => ({ ...q, [sym]: t }));
        })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [open]);

  // A fresh automation starts in USDC once the verified USDC entry is known.
  useEffect(() => {
    if (open && !tokenInfo && !seed?.token && !seed?.tokenAddress && quick.USDC) setTokenInfo(quick.USDC);
  }, [open, tokenInfo, seed, quick.USDC]);

  // "People you've paid": recipients of this wallet's own sent payments,
  // newest first, one chip each. Nothing is shown when there are none.
  useEffect(() => {
    if (!open || !wallet.address) { setPeople([]); return; }
    let live = true;
    fetchHistory(wallet.address)
      .then((j) => {
        if (!live) return;
        type Row = { at: string | number; decision: string; recipient?: string | null; domain?: string | null };
        const seen = new Set<string>();
        const out: { to: string; label: string }[] = [];
        for (const h of [...((j.history ?? []) as Row[])].sort((x, y) => Number(new Date(y.at)) - Number(new Date(x.at)))) {
          if (h.decision !== "executed" || !h.recipient) continue;
          const key = h.recipient.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ to: h.domain ?? h.recipient, label: h.domain ?? short(h.recipient) });
          if (out.length === 6) break;
        }
        setPeople(out);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [open, wallet.address]);

  /** Step 1: a template seeds the same defaults the old picker did. */
  function pickTemplate(t: AutomationTemplate | null) {
    if (t && !canLaunchWorkflow(t)) return;
    if (t) {
      const d = t.defaults;
      const sym = (d.token ?? "USDC").toUpperCase();
      const q = sym === "USDC" || sym === "MON" ? quick[sym as "USDC" | "MON"] : undefined;
      if (q) setTokenInfo(q);
      else if (d.token) fetch(`/api/tokens?q=${encodeURIComponent(d.token)}`).then((r) => r.json()).then((j) => { if (j.success && j.tokens[0]) setTokenInfo(j.tokens[0]); }).catch(() => {});
      if (d.cadence) setCadence(d.cadence);
      if (d.intervalCount != null) setIntervalCount(String(d.intervalCount));
      if (d.intervalUnit) setIntervalUnit(d.intervalUnit);
      setPurpose(d.purpose && PURPOSES.includes(d.purpose) ? d.purpose : ""); setCustomPurpose("");
      setFundingMode(d.fundingMode ?? "wallet");
      setEndMode(d.endMode ?? "never");
      setTemplateMeta({ id: t.id, category: t.category });
      setTemplateName(sentenceCase(t.name));
      setName(sentenceCase(t.name));
    } else {
      setCadence("monthly"); setPurpose(""); setCustomPurpose(""); setFundingMode("wallet"); setEndMode("after_count");
      setTemplateMeta(null); setTemplateName("Your own"); setName("");
    }
    go(2);
  }

  function go(n: number) {
    setStep(n);
    setMaxStep((m) => Math.max(m, n));
  }

  // Wallet Automation needs an ERC-20 allowance: any non-native token works
  // directly; native MON only works if WMON is configured. When unavailable
  // for the chosen token, the choice collapses to Reserved Funds so we never
  // offer an impossible path.
  const isNativeToken = tokenInfo?.address === NATIVE_TOKEN_ADDRESS;
  const walletAvailableForToken = tokenInfo ? (isNativeToken ? !!config?.wmon : !!config?.walletModeAvailable) : false;
  const reservedAvailable = !!config?.reservedModeAvailable;
  useEffect(() => {
    if (fundingMode === "wallet" && !walletAvailableForToken && reservedAvailable) setFundingMode("reserved");
  }, [fundingMode, walletAvailableForToken, reservedAvailable]);

  // End condition — the user controls how long this runs, so the total that
  // gets authorized/reserved is always a number they chose, never a surprise.
  const endUntilMs = useMemo(() => new Date(`${endDate}T23:59:59`).getTime(), [endDate]);
  const occurrences = useMemo(() => countOccurrences({
    startAt, cadence, intervalCount: Number(intervalCount) || 1, intervalUnit,
    endMode, endCount: Number(endCount) || 1, endUntilMs,
  }), [startAt, cadence, intervalCount, intervalUnit, endMode, endCount, endUntilMs]);

  const perPayment = amountNum || 0;
  // PayAI's fee is charged ON TOP of every payment (lib/payment/feeOnTop.ts):
  // the recipient gets `amount` in full, and each run needs amount + fee from
  // the approval / reservation — at the live rate of the contract that run
  // calls. Exact base-unit math; null while the rate is unknown.
  const contractFeeBps = fundingMode === "wallet" ? config?.executorFeeBps : config?.vaultFeeBps;
  const perPaymentFee = useMemo(() => {
    if (!tokenInfo || !(perPayment > 0) || contractFeeBps == null) return null;
    const net = toUnits(toParseableAmount(perPayment, tokenInfo.decimals), tokenInfo.decimals);
    if (net === null || net <= 0n) return null;
    const f = feeOnTop(net, contractFeeBps);
    return { ...f, feeText: fromUnits(f.fee, tokenInfo.decimals), grossNum: Number(fromUnits(f.gross, tokenInfo.decimals)) };
  }, [tokenInfo, perPayment, contractFeeBps]);
  const perPaymentGross = perPaymentFee ? perPaymentFee.grossNum : perPayment;
  // The balance covers the payment but not PayAI's fee on top — said plainly,
  // before anything is approved, reserved or signed.
  const feeNotCovered = !invalidAmount && balanceNum != null && perPaymentFee != null && perPaymentFee.grossNum > balanceNum;
  // Total the schedule will move over its whole (bounded) life, fee included. null = open-ended.
  const totalScheduled = occurrences != null ? perPaymentGross * occurrences : null;

  // Wallet Automation only grants an ALLOWANCE (no funds move until each run):
  // a bounded schedule approves its exact total; an open-ended one approves ~a
  // year and re-approves later. Reserved Funds MOVES real money up front, so a
  // bounded schedule reserves its exact total (true guaranteed execution) while
  // an open-ended one reserves only the next payment (can't lock infinity).
  const walletBudgetAmount = totalScheduled != null
    ? totalScheduled
    : annualVolume({ amount: perPaymentGross, token: tokenInfo?.symbol ?? "", cadence, intervalCount: Number(intervalCount), intervalUnit } as Automation);
  const reservedBudgetAmount = totalScheduled != null ? totalScheduled : perPaymentGross;
  // What the Review screen shows depends on the chosen mode.
  const budgetAmount = fundingMode === "wallet" ? walletBudgetAmount : reservedBudgetAmount;
  // Display only: the exact payment, fee and total — the same base units the
  // approval / reservation is built from below — so the summary reconciles.
  const summary = perPaymentFee && tokenInfo
    ? fundingSummary({ ...perPaymentFee, decimals: tokenInfo.decimals, symbol: tokenInfo.symbol, occurrences, mode: fundingMode })
    : null;

  const endCondition: EndCondition = cadence === "once" || endMode === "never"
    ? { type: "never" }
    : endMode === "after_count"
      ? { type: "after_count", totalRuns: Math.max(1, Math.floor(Number(endCount) || 1)) }
      : { type: "until_date", untilMs: endUntilMs };

  async function create() {
    if (!wallet.address || !resolved || invalidAmount || !finalPurpose || !config || !tokenInfo) return;
    if (!perPaymentFee) {
      toast("PayAI's fee rate couldn't be read, so nothing was approved or reserved. Try again in a moment.", "error");
      return;
    }
    const isNative = tokenInfo.address === NATIVE_TOKEN_ADDRESS;
    const decimals = tokenInfo.decimals;
    // Exact for a bounded schedule: (amount + fee) × runs, in base units.
    // toParseableAmount, not String(), for the open-ended estimate — a
    // sub-1-unit amount stringifies to exponential notation otherwise.
    const exactTotal = occurrences != null ? perPaymentFee.gross * BigInt(occurrences) : null;
    const budget = exactTotal ?? parseUnits(toParseableAmount(walletBudgetAmount, decimals), decimals);
    const reservedBudget = exactTotal ?? perPaymentFee.gross;
    setSaving(true);
    try {
      if (wallet.isWrongNetwork) await wallet.switchNetwork();
      const message = signatureMessage({ walletAddress: wallet.address, recipient: resolved.recipient, amount: amountNum, token: tokenInfo.symbol, cadence, startAt, timezone, purpose: finalPurpose });
      setSavingStep("Confirm the automation in your wallet");
      const signature = await wallet.signMessage(message);

      const body: Record<string, unknown> = {
        walletAddress: wallet.address, recipient: recipientInput, amount: amountNum, token: tokenInfo.symbol, tokenAddress: tokenInfo.address, cadence,
        intervalCount: Number(intervalCount), intervalUnit, startAt, timezone, purpose: finalPurpose,
        signature, signatureMessage: message, fundingMode, endCondition,
        // The name shown on the list. Stored as the memo; not part of what is signed.
        memo: name.trim() || finalPurpose,
        ...(templateMeta ? { templateId: templateMeta.id, templateCategory: templateMeta.category } : {}),
      };

      if (fundingMode === "wallet") {
        // Non-custodial: approve the executor to pull up to the budget. Native
        // MON has no ERC-20 allowance, so it lands with the WMON address instead.
        if (!config.executor) throw new Error("Wallet Automation isn't available right now.");
        const token = isNative ? config.wmon : tokenInfo.address;
        if (!token) throw new Error("This token can't use Wallet Automation yet. Choose Reserved Funds.");
        setSavingStep("Approve PayAI to send from your wallet");
        const data = encodeFunctionData({ abi: ERC20_APPROVE_ABI, functionName: "approve", args: [config.executor as Hex, budget] });
        setSavingStep("Waiting for approval to confirm on Monad");
        await confirmTx(wallet, token, data);
      } else {
        // Reserved Funds: deposit the budget into the vault, keyed to a client id.
        if (!config.vault) throw new Error("Reserved Funds isn't available right now.");
        const id = `sch_${crypto.randomUUID()}`;
        body.id = id;
        if (!isNative) {
          // ERC-20 must approve the vault before it can pull the reserve.
          setSavingStep("Approve the reserved amount");
          const approveData = encodeFunctionData({ abi: ERC20_APPROVE_ABI, functionName: "approve", args: [config.vault as Hex, reservedBudget] });
          await confirmTx(wallet, tokenInfo.address, approveData);
        }
        setSavingStep("Reserve funds for this automation");
        const reserveData = encodeFunctionData({
          abi: AUTOMATION_VAULT_ABI, functionName: "reserve",
          args: [autoId32(id), (isNative ? "0x0000000000000000000000000000000000000000" : tokenInfo.address) as Hex, resolved.recipient as Hex, reservedBudget],
        });

        // Write the id down BEFORE the funds move.
        //
        // reserve() moves real money, and the automation record is only saved
        // after it. If anything between the two fails — validation, a dropped
        // request, a closed tab — the funds are in the vault and the id, which
        // is generated in this tab and needed by refund(), is gone on reload.
        // That is how 400 MON became unrecoverable-by-UI once already.
        // Persisting first means a failed create leaves a durable handle, so
        // the refund banner can surface the money without the user having to
        // hunt down a transaction hash. Cleared on success below.
        rememberPendingReservation(id, wallet.address);

        setSavingStep("Waiting for the reservation to confirm on Monad");
        const rHash = await confirmTx(wallet, config.vault, reserveData, isNative ? reservedBudget : undefined);
        body.reserveTxHash = rHash;
      }

      setSavingStep("Activating your automation");
      const r = await fetch("/api/automations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || "Could not create automation.");
      // Record exists now, so the pending handle is no longer the only way
      // back to the funds — the automation itself is.
      if (typeof body.id === "string") forgetPendingReservation(body.id);
      toast("Automation created");
      setDone({
        name: name.trim() || finalPurpose,
        amount: money(amountNum, tokenInfo.symbol),
        to: resolved.domain ?? short(resolved.recipient),
        firstRun: typeof j.automation?.nextRun === "number" ? j.automation.nextRun : startAt,
      });
      // Pass the real created fields back so a caller (Ask PayAI) can render a
      // success state from actual data — nextRun comes from the record the
      // server just returned, never invented. The standalone page ignores the
      // argument (its onCreated just reloads the list), so behaviour there is
      // unchanged.
      onCreated({
        nextRun: typeof j.automation?.nextRun === "number" ? j.automation.nextRun : startAt,
        cadence, amount: amountNum, token: tokenInfo.symbol,
        recipient: resolved.recipient, domain: resolved.domain,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Automation creation failed");
    } finally {
      setSaving(false);
      setSavingStep(null);
    }
  }

  const finalCount = Math.max(1, Math.floor(Number(endCount) || 1));
  const endValid = cadence === "once" || endMode === "never"
    || (endMode === "after_count" ? Number(endCount) >= 1 : Number.isFinite(endUntilMs) && endUntilMs >= startAt);
  const startOk = Number.isFinite(startAt) && startAt > Date.now() - 60_000;
  const canNext =
    step === 1 ? templateName != null
    : step === 2 ? !!resolved
    : step === 3 ? !!tokenInfo && !invalidAmount && !feeNotCovered
    : step === 4 ? startOk && (cadence !== "custom" || Number(intervalCount) > 0) && endValid
    : step === 5 ? !!finalPurpose && !!name.trim()
    : true;

  const sym = tokenInfo?.symbol ?? "";
  const howOften = cadence === "custom" ? `Every ${intervalCount || "?"} ${intervalUnit}` : cadenceLabel({ cadence });
  const firstRunText = Number.isFinite(startAt) ? whenText(startAt) : "Not set";
  const endsText = cadence === "once" ? "After one payment" : endMode === "never" ? "No end date" : endMode === "after_count" ? `After ${finalCount} payment${finalCount === 1 ? "" : "s"}` : `By ${new Date(endUntilMs).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
  const tokenChoice: "USDC" | "MON" | "other" | null = !tokenInfo ? null : tokenInfo.symbol.toUpperCase() === "USDC" ? "USDC" : tokenInfo.symbol.toUpperCase() === "MON" ? "MON" : "other";

  // The plain total for the funding step, built only from the same exact
  // figures create() signs. Nothing here is estimated except where it says so.
  const totalLine = !summary
    ? "PayAI's fee couldn't be read yet, so the total isn't shown. Nothing is approved or set aside until it is."
    : occurrences != null
      ? `${occurrences} payment${occurrences === 1 ? "" : "s"} of ${summary.perPayment}, plus ${summary.feePerPayment} PayAI fee each. ${summary.total} in total. ${fundingMode === "reserved" ? "All of it is set aside when you sign." : "Each payment leaves your wallet only when it is due."}`
      : fundingMode === "reserved"
        ? `No end date, so only the next payment (${summary.perRunTotal}) is set aside. Add an end to set aside the whole run.`
        : `No end date. You approve about a year at a time (about ${money(walletBudgetAmount, sym)}), and money only moves on each payment day.`;

  const summaryRows: { k: string; v: string | null; accent?: boolean }[] = [
    { k: "Template", v: templateName },
    { k: "To", v: resolved ? (resolved.domain ?? short(resolved.recipient)) : null },
    { k: "Each payment", v: amountNum > 0 && tokenInfo ? money(amountNum, sym) : null, accent: true },
    { k: "How often", v: maxStep >= 4 ? howOften : null },
    { k: "First payment", v: maxStep >= 4 ? firstRunText : null },
    { k: "Ends", v: maxStep >= 4 ? endsText : null },
    { k: "Purpose", v: finalPurpose || null },
    { k: "Funding", v: maxStep >= 6 ? (fundingMode === "wallet" ? "From my wallet" : "Set aside now") : null },
  ];

  const signing = saving && !done;
  const showNav = !signing && !done;

  const body = (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {inline
          ? <button type="button" onClick={onClose} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronLeft size={16} aria-hidden /> Automations</button>
          : <h2 className="text-base font-semibold text-foreground">New automation</h2>}
        <div className="flex items-center gap-3">
          <p className="text-[13px] text-muted-foreground">Step {step} of 6</p>
          {!inline && <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-input hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X size={16} /></button>}
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <ol aria-label="Steps" className="flex w-full flex-row gap-1 overflow-x-auto lg:w-auto lg:max-w-[220px] lg:flex-[1_1_180px] lg:flex-col">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const cur = n === step;
            const isDone = n < step || (n < maxStep && !cur);
            const locked = n > maxStep || signing || !!done;
            return (
              <li key={label} className="shrink-0">
                <button type="button" onClick={() => setStep(n)} disabled={locked} aria-current={cur ? "step" : undefined}
                  className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed ${cur ? "bg-primary/10 text-foreground" : locked ? "text-muted-foreground/60" : "text-foreground hover:bg-input"}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${cur ? "bg-primary text-primary-foreground" : isDone ? "bg-primary/15 text-primary-ink" : "bg-input text-muted-foreground"}`}>
                    {isDone && !cur ? <Check size={13} aria-hidden /> : n}
                  </span>
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <section aria-live="polite" className="min-w-0 flex-[3_1_460px] rounded-[10px] frame bg-panel p-6">
          {step === 1 && <>
            <StepHead title="What would you like to automate?" detail="Start from one of these, or set it up yourself." />
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
              {LAUNCHABLE.map((t) => (
                <button key={t.id} type="button" aria-pressed={templateMeta?.id === t.id} onClick={() => pickTemplate(t)} className={choice(templateMeta?.id === t.id, "flex min-h-[84px] flex-col items-start gap-1 px-3.5 py-3")}>
                  <span className="font-semibold">{sentenceCase(t.name)}</span>
                  <span className="text-[13px] font-normal text-muted-foreground">{t.description}</span>
                </button>
              ))}
              <button type="button" aria-pressed={templateName === "Your own"} onClick={() => pickTemplate(null)} className={choice(templateName === "Your own", "flex min-h-[84px] flex-col items-start gap-1 px-3.5 py-3")}>
                <span className="font-semibold">Build your own</span>
                <span className="text-[13px] font-normal text-muted-foreground">Pick every detail yourself.</span>
              </button>
            </div>
            {COMING_SOON.length > 0 && <>
              <p className="mb-2 mt-5 text-[13px] font-medium text-foreground/80">Coming soon</p>
              <p className="mb-2.5 text-[13px] text-muted-foreground">Business, bulk, launchpad, NFT, DAO and creator payments need their own approval steps before they move real money.</p>
              <ul className="flex flex-wrap gap-1.5">
                {COMING_SOON.map((n) => <li key={n} className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground">{n}</li>)}
              </ul>
            </>}
          </>}

          {step === 2 && <>
            <StepHead title="Who gets paid?" detail="PayAI checks the name or address before you go on." />
            <label htmlFor="auto-to" className={LABEL}>To</label>
            <input id="auto-to" value={recipientInput} onChange={(e) => setRecipientInput(e.target.value)} placeholder=".nad name or 0x address" autoComplete="off" spellCheck={false} className={`${FIELD} h-12 text-[15px]`} />
            {recipientInput.trim() && (
              <p className="mt-2 flex items-center gap-2 text-[13px] text-foreground/80">
                <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${resolved ? "bg-success" : recipientError ? "bg-danger" : "bg-muted-foreground"}`} />
                {resolved ? <span>{resolved.domain ? `${resolved.domain} · ` : "Address checked · "}<span className="font-mono">{short(resolved.recipient)}</span></span> : recipientError ?? "Checking…"}
              </p>
            )}
            {people.length > 0 && <>
              <p className="mb-2 mt-4 text-[13px] text-muted-foreground">People you&apos;ve paid</p>
              <div className="flex flex-wrap gap-2">
                {people.map((p) => <button key={p.to} type="button" aria-pressed={recipientInput.trim().toLowerCase() === p.to.toLowerCase()} onClick={() => setRecipientInput(p.to)} className={choice(recipientInput.trim().toLowerCase() === p.to.toLowerCase(), "min-h-10 px-3.5")}>{p.label}</button>)}
              </div>
            </>}
          </>}

          {step === 3 && <>
            <StepHead title="How much each time?" detail="This is the amount for one payment, not the total." />
            <label htmlFor="auto-amount" className={LABEL}>Amount per payment</label>
            <div className="flex items-center gap-3 rounded-[10px] border-[1.5px] border-border bg-panel py-2 pl-4 pr-2 focus-within:border-primary">
              <input id="auto-amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" className="figure h-[52px] min-w-0 flex-1 bg-transparent text-4xl font-semibold outline-none placeholder:text-foreground/25" />
              <div role="group" aria-label="Token" className="flex shrink-0 gap-1 rounded-[10px] bg-input p-1">
                {(["USDC", "MON"] as const).map((t) => (
                  <button key={t} type="button" aria-pressed={tokenChoice === t} disabled={!quick[t]} onClick={() => { setTokenInfo(quick[t]!); setOtherToken(false); }} className={seg(tokenChoice === t)}>{t}</button>
                ))}
                <button type="button" aria-pressed={tokenChoice === "other" || otherToken} onClick={() => setOtherToken((v) => !v)} className={seg(tokenChoice === "other")}>{tokenChoice === "other" ? sym : "Other"}</button>
              </div>
            </div>
            {(otherToken) && <div className="mt-3 max-w-xs"><TokenSelector value={tokenInfo} onChange={(t) => { setTokenInfo(t); setOtherToken(false); }} walletAddress={wallet.address} /></div>}
            <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
              <span>Balance {balanceLoading ? "…" : balance != null ? `${money(Number(balance), sym)}${balanceUsd ? ` (${balanceUsd})` : ""}` : "unknown"}</span>
              {amountUsd && <span>About {amountUsd} a payment</span>}
              <span>Network fee about {estimateGas} a run</span>
            </div>
            {amount && invalidAmount && <p className="mt-2 text-[13px] text-danger">{balanceNum != null && amountNum > balanceNum ? `That's more than your ${sym} balance.` : "Enter an amount above zero."}</p>}
            {feeNotCovered && perPaymentFee && <p className="mt-2 text-[13px] text-danger">{`Your balance covers ${amount} ${sym} but not PayAI's ${perPaymentFee.feeText} ${sym} fee on top.`}</p>}
          </>}

          {step === 4 && <>
            <StepHead title="When should it pay?" detail={`Times use your timezone, ${timezone}.`} />
            <p className={LABEL}>How often</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-2">
              {(["once", "daily", "weekly", "monthly", "custom"] as Cadence[]).map((c) => <button key={c} type="button" aria-pressed={cadence === c} onClick={() => setCadence(c)} className={choice(cadence === c, "px-3.5")}>{CADENCE_LABEL[c]}</button>)}
            </div>
            {cadence === "custom" && (
              <div className="mt-2.5 flex items-center gap-2 text-foreground/80">
                <span>Every</span>
                <input aria-label="Interval" inputMode="numeric" value={intervalCount} onChange={(e) => setIntervalCount(e.target.value.replace(/[^0-9]/g, ""))} className={`${FIELD} w-[72px]`} />
                <select aria-label="Interval unit" value={intervalUnit} onChange={(e) => setIntervalUnit(e.target.value as IntervalUnit)} className={`${FIELD} w-auto`}>
                  <option value="days">days</option><option value="weeks">weeks</option><option value="months">months</option>
                </select>
              </div>
            )}
            <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
              <div><label htmlFor="auto-date" className={LABEL}>First payment</label><input id="auto-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} /></div>
              <div><label htmlFor="auto-time" className={LABEL}>Time</label><input id="auto-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={FIELD} /></div>
            </div>
            {cadence !== "once" && <>
              <p className={`${LABEL} mt-4`}>When should it stop?</p>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
                {([["never", "No end date"], ["after_count", "After a number"], ["until_date", "On a date"]] as [EndMode, string][]).map(([m, label]) =>
                  <button key={m} type="button" aria-pressed={endMode === m} onClick={() => setEndMode(m)} className={choice(endMode === m, "px-3.5")}>{label}</button>)}
              </div>
              {endMode === "after_count" && <div className="mt-2.5 flex items-center gap-2 text-foreground/80"><span>Stop after</span><input aria-label="Number of payments" inputMode="numeric" value={endCount} onChange={(e) => setEndCount(e.target.value.replace(/[^0-9]/g, ""))} className={`${FIELD} w-[72px]`} /><span>payments</span></div>}
              {endMode === "until_date" && <div className="mt-2.5 max-w-[220px]"><label htmlFor="auto-end" className={LABEL}>Last payment on or before</label><input id="auto-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={FIELD} /></div>}
            </>}
            <p className="mt-4 rounded-lg bg-primary/10 px-3 py-2.5 text-foreground">First payment <strong className="font-semibold text-primary-ink">{firstRunText}</strong></p>
            {Number.isFinite(startAt) && !startOk && <p className="mt-2 text-[13px] text-danger">Pick a time that hasn&apos;t passed yet.</p>}
            {!endValid && <p className="mt-2 text-[13px] text-danger">The last payment date has to be on or after the first.</p>}
          </>}

          {step === 5 && <>
            <StepHead title="What's it for?" detail="This labels your receipts, history and analytics." />
            <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
              {PURPOSES.map((p) => <button key={p} type="button" aria-pressed={purpose === p} onClick={() => { setPurpose(p); if (!name.trim() && p !== "Other") setName(p); }} className={choice(purpose === p, "px-3.5")}>{p}</button>)}
            </div>
            {purpose === "Other" && <input aria-label="What it's for" value={customPurpose} onChange={(e) => setCustomPurpose(e.target.value)} placeholder="What it's for" className={`${FIELD} mt-3`} />}
            <label htmlFor="auto-name" className={`${LABEL} mt-4`}>Name</label>
            <input id="auto-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Monthly rent" maxLength={60} className={FIELD} />
          </>}

          {step === 6 && !signing && !done && <>
            <StepHead title="How should it be funded?" detail="Pick one, check the details, then sign once to start it." />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
              <button type="button" aria-pressed={fundingMode === "wallet"} disabled={!walletAvailableForToken} onClick={() => setFundingMode("wallet")} className={choice(fundingMode === "wallet", "flex flex-col items-start gap-1.5 p-3.5 disabled:cursor-not-allowed disabled:opacity-45")}>
                <span className="flex items-center gap-2 font-semibold">From my wallet <span className="rounded-full bg-input px-2 py-0.5 text-[11px] font-medium text-foreground/80">Recommended</span></span>
                <span className="text-[13px] font-normal text-foreground/80">Money stays in your wallet until each payment is due. PayAI never holds it.</span>
                <span className="text-xs font-normal text-muted-foreground">{isNativeToken && !walletAvailableForToken ? "Not available for MON yet." : "Each payment needs enough balance on the day."}</span>
              </button>
              <button type="button" aria-pressed={fundingMode === "reserved"} disabled={!reservedAvailable} onClick={() => setFundingMode("reserved")} className={choice(fundingMode === "reserved", "flex flex-col items-start gap-1.5 p-3.5 disabled:cursor-not-allowed disabled:opacity-45")}>
                <span className="font-semibold">Set it aside now</span>
                <span className="text-[13px] font-normal text-foreground/80">Money moves into a reserve for this automation, so a payment never misses for lack of balance.</span>
                <span className="text-xs font-normal text-muted-foreground">You get what&apos;s left back when you cancel.</span>
              </button>
            </div>
            <p className="mt-4 rounded-lg bg-primary/10 px-3.5 py-3 text-foreground">{totalLine}</p>
            <dl className="mt-3 text-sm">
              <Row k="Recipient gets each time" v={summary?.perPayment ?? money(amountNum || 0, sym)} />
              <Row k="PayAI fee per payment (added on top)" v={summary ? (perPaymentFee && perPaymentFee.fee === 0n ? "Free" : summary.feePerPayment) : "Not read yet"} accent />
              <Row k="Network fee" v={`About ${estimateGas} a run`} />
              <Row k="Network" v="Monad" />
            </dl>
          </>}

          {signing && (
            <div className="flex items-start gap-3.5">
              <span className="shrink-0 animate-pulse text-primary-ink motion-reduce:animate-none"><FingerprintPattern size={18} aria-hidden /></span>
              <div>
                <h2 className="text-base font-semibold text-foreground">{savingStep ?? "Confirm in your wallet"}</h2>
                <p className="mt-1 text-foreground/80">Your wallet is asking you to confirm. Nothing starts until you do.</p>
              </div>
            </div>
          )}

          {done && (
            <div>
              <p className="flex items-center gap-2 text-[13px] text-foreground/80"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-success" /> Running</p>
              <h2 className="mt-2 text-base font-semibold text-foreground">{done.name} is set up</h2>
              <p className="mt-1.5 text-foreground/80">The first payment of <span className="font-semibold text-primary-ink">{done.amount}</span> goes to {done.to} on {whenText(done.firstRun)}. You can pause or cancel it any time.</p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <button type="button" onClick={() => { setDone(null); setRecipientInput(""); setResolved(null); setAmount(""); setStep(1); setMaxStep(1); setTemplateName(null); setTemplateMeta(null); setName(""); setPurpose(""); }} className={SECONDARY_BTN}>Set up another</button>
                <button type="button" onClick={onClose} className={PRIMARY_BTN}>See my automations</button>
              </div>
            </div>
          )}

          {showNav && step > 1 && (
            <div className="mt-6 flex justify-between gap-2.5 border-t border-border pt-4">
              <button type="button" onClick={() => setStep((s) => Math.max(1, s - 1))} className={SECONDARY_BTN}><ChevronLeft size={16} aria-hidden /> Back</button>
              {step < 6
                ? <button type="button" onClick={() => go(step + 1)} disabled={!canNext} className={PRIMARY_BTN}>Continue <ChevronRight size={16} aria-hidden /></button>
                : <button type="button" onClick={create} disabled={!canNext || saving || !summary} className={PRIMARY_BTN}><FingerprintPattern size={18} aria-hidden /> Sign and start</button>}
            </div>
          )}
        </section>

        <aside aria-labelledby="auto-summary" className="min-w-0 flex-[2_1_260px] rounded-[10px] frame bg-panel p-5">
          <h2 id="auto-summary" className="text-base font-semibold text-foreground">This automation</h2>
          <dl className="mt-2 text-sm">
            {summaryRows.map((r) => <Row key={r.k} k={r.k} v={r.v ?? "Not set"} accent={!!r.v && r.accent} muted={!r.v} />)}
          </dl>
        </aside>
      </div>
    </div>
  );

  if (!open) return null;
  if (inline) return body;
  // No AnimatePresence — see the note in components/dashboard/TemplatePicker.tsx.
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18, ease: "easeOut" }} className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm" onClick={onClose}>
      <motion.div role="dialog" aria-modal="true" aria-label="New automation" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2, ease: "easeOut" }} className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-xl frame bg-background p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
        {body}
      </motion.div>
    </motion.div>
  );
}

const STEPS = ["Template", "Recipient", "Amount", "Schedule", "Purpose", "Fund and sign"];
const CADENCE_LABEL: Record<Cadence, string> = { once: "One time", daily: "Daily", weekly: "Weekly", monthly: "Monthly", custom: "Custom" };
/** Step 1 lists only the single-recipient templates that can run today. */
const LAUNCHABLE = TEMPLATES.filter((t) => t.category === "personal" && canLaunchWorkflow(t));
/** Everything else in the catalogue is named, not offered. */
const COMING_SOON = TEMPLATES.filter((t) => !canLaunchWorkflow(t)).map((t) => sentenceCase(t.name));

const LABEL = "mb-1.5 block text-[13px] font-medium text-foreground/80";
const FIELD = "h-11 w-full rounded-[10px] border-[1.5px] border-border bg-panel px-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-primary sm:text-sm";
const PRIMARY_BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-edge bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40";
const SECONDARY_BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-edge bg-panel px-4 text-sm font-medium text-foreground shadow-[2px_2px_0_0_hsl(var(--edge))] transition-[background-color,transform,box-shadow] duration-150 hover:bg-input active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A selectable chip or card: purple outline and tint when chosen. */
function choice(selected: boolean, extra = "") {
  return `min-h-11 rounded-[10px] border-[1.5px] text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
    selected ? "border-primary bg-primary/10 text-primary-ink" : "border-border bg-panel text-foreground hover:border-primary/40"
  } ${extra}`;
}

function seg(selected: boolean) {
  return `min-h-10 min-w-16 rounded-lg px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 ${
    selected ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:text-foreground"
  }`;
}

function sentenceCase(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

function whenText(ms: number) {
  return new Date(ms).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function StepHead({ title, detail }: { title: string; detail: string }) {
  return <><h2 className="text-base font-semibold text-foreground">{title}</h2><p className="mb-4 mt-1 text-muted-foreground">{detail}</p></>;
}

function Row({ k, v, accent, muted }: { k: string; v: string; accent?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-border py-2.5">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className={`text-right ${muted ? "text-muted-foreground" : accent ? "font-medium text-primary-ink" : "text-foreground"}`}>{v}</dd>
    </div>
  );
}

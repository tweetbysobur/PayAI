"use client";

import { useLandingHref } from "@/lib/hooks/useLandingHref";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { safeReturnPath } from "@/lib/platform/returnPath";
import { motion, AnimatePresence } from "motion/react";
import {
  ShieldCheck, ArrowRight, Loader2, ChevronLeft,
  Fingerprint, AlertTriangle, Wallet as WalletIcon,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { CountUp } from "@/components/ui";
import { useWalletService } from "@/lib/wallet-service/WalletServiceContext";
import { CaptchaNote } from "@/components/CaptchaNote";
import { SignInMark } from "@/components/auth/SignInMark";
import { FirstRunSteps } from "@/components/onboarding/FirstRunSteps";
import { inAppBrowserName, prfSupport, suggestedBrowser } from "@/lib/wallet-service/passkeyEnvironment";

const CONSENT_KEY = "payai_tos_accepted_v1";

type Step = "start" | "email-code" | "wallet" | "choice" | "creating" | "first-run";

/** Tells the user, before they tap, when this browser can't make a passkey
 *  wallet — and what to open instead. */
function PasskeyEnvNotice({ env }: { env: { inApp: string | null; browser: string; prf: boolean | null } }) {
  const msg = env.inApp
    ? `You're in ${env.inApp}'s built-in browser, where passkeys often don't work. Open this page in ${env.browser} to create or unlock your PayAI Wallet.`
    : env.prf === false
      ? `This browser can't create a passkey wallet. Use the latest ${env.browser}, or connect an existing wallet below.`
      : null;
  if (!msg) return null;
  return (
    <p role="status" className="mt-2 flex items-start gap-1.5 text-pretty text-[11px] leading-relaxed text-warning">
      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
      {msg}
    </p>
  );
}

/** Fire-and-forget: wakes the status endpoint so the check that runs between
 *  a tap and the passkey prompt answers quickly. */
function warmStatus() {
  fetch("/api/wallet-service/status", { cache: "no-store" }).catch(() => {});
}

function AuthFlow() {
  const landing = useLandingHref();
  const wallet = useWalletService();
  const router = useRouter();
  const params = useSearchParams();

  const [step, setStep] = useState<Step>("start");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [newAddress, setNewAddress] = useState<string | null>(null);
  // Why a passkey might not work in this browser — known before the tap.
  const [env, setEnv] = useState<{ inApp: string | null; browser: string; prf: boolean | null }>({ inApp: null, browser: "Chrome", prf: null });

  useEffect(() => {
    const ua = navigator.userAgent;
    void prfSupport().then((prf) => setEnv({ inApp: inAppBrowserName(ua), browser: suggestedBrowser(ua), prf }));
    // Warm the status check the wallet set-up makes before its passkey
    // prompt. Mobile browsers only allow that prompt shortly after a tap; a
    // cold server response could outlast that window and the browser would
    // block the prompt (it then reads as "cancelled").
    warmStatus();
  }, []);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const err = params.get("error");
    if (err) {
      setError(
        err === "invalid_state" ? "That sign-in link expired. Please try again."
          : err === "apple_not_configured" ? "Continue with Apple is coming soon."
            : err,
      );
    }
    if (typeof window !== "undefined" && localStorage.getItem(CONSENT_KEY) === "1") setAgreed(true);
    // OAuth lands here with a session and no user gesture. A passkey ceremony
    // started from this effect is both unreliable (browsers reject it) and
    // dangerous (it used to register a brand-new passkey). The next screen
    // asks for one tap, then looks up an existing passkey before creating.
    if (params.get("step") === "wallet") { setAgreed(true); setStep("wallet"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  function rememberConsent() {
    if (agreed) localStorage.setItem(CONSENT_KEY, "1");
  }

  /** Looks up an existing PayAI passkey first. Creates one only when this
   *  device has none and — for a signed-in account — that account has no
   *  wallet yet. */
  async function openWallet(opts?: { create?: boolean; switchPasskey?: boolean }) {
    setError(null);
    setBlocked(false);
    rememberConsent();
    setStep("creating");
    try {
      const { address, created } = await wallet.setUpEmbeddedWallet(opts);
      if (created) {
        setNewAddress(address);
        setStep("first-run");
      } else {
        router.push(safeReturnPath(params.get("next")) ?? "/dashboard");
      }
    } catch (e) {
      const code = e && typeof e === "object" && "code" in e ? String((e as { code?: string }).code) : "";
      if (code === "need-create" || code === "existing-account") {
        setBlocked(code === "existing-account");
        setError(code === "existing-account" ? (e instanceof Error ? e.message : null) : null);
        setStep("choice");
        warmStatus();
        return;
      }
      // Creating didn't finish. On phones this is often the browser blocking
      // the prompt (it reports that the same way as a cancel). Stay on the
      // create screen so one more tap — now with a warm server — retries it.
      if (opts?.create && code === "cancelled") {
        setBlocked(false);
        setError("The passkey prompt closed before a wallet was created. If you didn't cancel it, your browser may have blocked it — tap “I'm new — create a wallet” again.");
        setStep("choice");
        warmStatus();
        return;
      }
      setError(e instanceof Error ? e.message : wallet.error ?? "Couldn't open your wallet. Please try again.");
      setStep(params.get("step") === "wallet" ? "wallet" : "start");
    }
  }

  async function sendCode() {
    setError(null);
    setPending("email");
    rememberConsent();
    try {
      await wallet.requestEmailCode(email);
      setStep("email-code");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the code.");
    } finally {
      setPending(null);
    }
  }

  async function verifyCode() {
    setError(null);
    try {
      await wallet.verifyEmailCode(email, code);
      setAgreed(true);
      setStep("wallet");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid code.");
    }
  }

  // Unconfigured methods are left off entirely rather than shown disabled
  // with a "Soon" badge. A greyed-out button is still an offer — it just
  // moves the disappointment to the moment someone clicks it. Each one
  // reappears on its own the day this deployment gets real credentials;
  // nothing here needs to change to add it back.
  const social = (
    [
      { method: "google", label: "Google" },
      { method: "apple", label: "Apple" },
      { method: "x", label: "X" },
    ] as const
  ).filter((s) => wallet.authMethods[s.method]);
  const emailAvailable = wallet.authMethods.email;
  const returning = wallet.hasEmbeddedCredential;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-0 lg:p-6">
      <div className="flex min-h-screen w-full max-w-[1360px] flex-wrap gap-4 bg-panel p-0 lg:min-h-[640px] lg:rounded-3xl lg:border-[1.5px] lg:border-edge lg:p-4 lg:shadow-[6px_6px_0_0_hsl(var(--offset))]">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col px-6 py-4">
          <Link href={landing} className="flex min-h-11 w-fit items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="PayAI home">
            <Logo size={32} />
            <span className="font-display text-lg font-semibold tracking-[-0.01em] text-foreground">PayAI</span>
          </Link>

          {/* Near the top on phones and tall screens, centred beside the art on wide ones. */}
          <div className="flex flex-1 items-start justify-center pb-12 pt-[clamp(2rem,7vh,6rem)] lg:items-center lg:py-12">
          <div className="w-full max-w-[380px]">
          <AnimatePresence mode="wait">
            {/* ── The single onboarding card ─────────────────────────────── */}
            {step === "start" && (
              <motion.div
                key="start"
                initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="text-center">
                  <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-foreground">
                    {returning ? "Welcome back" : "Sign in to PayAI"}
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {returning
                      ? "Unlock your wallet with the passkey on this device."
                      : "Your PayAI wallet is secured by a passkey on this device."}
                  </p>
                </div>

                <div className="mt-8 flex flex-col gap-2.5">
                  <button
                    onClick={() => { void openWallet(); }}
                    disabled={!agreed || !wallet.embeddedSupported}
                    className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[10px] border-[1.5px] border-edge bg-primary px-4 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Fingerprint size={18} aria-hidden className="shrink-0" />
                    {returning ? "Unlock with passkey" : "Continue with passkey"}
                  </button>
                  <p className="text-center text-xs text-muted-foreground">
                    {returning ? "Face ID, Touch ID or your device PIN." : "New here? The same button creates your wallet."}
                  </p>
                  {returning && (
                    <button
                      type="button"
                      onClick={() => { void openWallet({ switchPasskey: true }); }}
                      disabled={!agreed || wallet.embeddedBusy}
                      className="mx-auto text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40"
                    >
                      Not this wallet? Use a different passkey
                    </button>
                  )}
                  {!wallet.embeddedSupported && (
                    <p className="flex items-start gap-1.5 text-xs text-warning">
                      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                      This device can&apos;t secure a wallet with a passkey. Connect an existing wallet below.
                    </p>
                  )}
                  <PasskeyEnvNotice env={env} />
                </div>

                <div aria-hidden className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
                </div>

                {/* Only the methods this deployment can actually complete.
                    An unconfigured one is left off the page, never greyed out. */}
                <div className="flex flex-col gap-2.5">
                  {social.map((s) => (
                    <button
                      key={s.method}
                      disabled={!agreed}
                      onClick={() => wallet.connectEmbeddedOAuth(s.method)}
                      className={OUTLINE_BTN}
                    >
                      <SignInMark method={s.method} size={16} />
                      Continue with {s.label}
                    </button>
                  ))}

                  {emailAvailable && (
                    <div className="flex gap-2">
                      <label className="sr-only" htmlFor="auth-email">Email</label>
                      <input
                        id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com" disabled={!agreed}
                        className="min-h-11 min-w-0 flex-1 rounded-[10px] border-[1.5px] border-edge bg-panel px-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                      />
                      <button
                        onClick={sendCode} disabled={!email.includes("@") || pending === "email" || !agreed}
                        className={`${OUTLINE_BTN} w-auto shrink-0`}
                      >
                        {pending === "email" ? <Loader2 size={15} className="animate-spin" /> : <>Email me a code <ArrowRight size={14} aria-hidden /></>}
                      </button>
                    </div>
                  )}

                  <Link href="/connect" className={OUTLINE_BTN}>
                    <WalletIcon size={16} aria-hidden className="text-muted-foreground" />
                    Connect an EVM wallet
                  </Link>
                  <p className="text-center text-xs text-muted-foreground">MetaMask, Rabby, Backpack and other wallets that support Monad.</p>
                </div>

                <label className="mt-7 flex cursor-pointer items-start gap-2.5 text-[13px] leading-[18px] text-muted-foreground">
                  <input
                    type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-px h-[18px] w-[18px] shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <span>
                    I agree to PayAI&apos;s{" "}
                    <Link href="/terms" target="_blank" className="text-foreground underline underline-offset-[3px] hover:text-primary-ink">Terms of Service</Link>{" "}
                    and <Link href="/privacy" target="_blank" className="text-foreground underline underline-offset-[3px] hover:text-primary-ink">Privacy Policy</Link>.
                  </span>
                </label>

                {emailAvailable && <CaptchaNote className="mt-3" />}
                {error && <p className="mt-3 text-center text-xs text-danger">{error}</p>}
              </motion.div>
            )}

            {/* ── Email code ────────────────────────────────────────────── */}
            {step === "email-code" && (
              <motion.div
                key="code" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.25 }}
                className="py-2"
              >
                <button onClick={() => setStep("start")} className="mb-4 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  <ChevronLeft size={13} /> Back
                </button>
                <div className="mx-auto mb-5 flex justify-center">
                  <SignInMark method="email" size={18} />
                </div>
                <h1 className="text-center text-xl font-semibold tracking-tight text-foreground">Check your email</h1>
                <p className="mt-2 text-center text-sm text-muted-foreground">We sent a 6-digit code to {email}.</p>
                <input
                  value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" inputMode="numeric"
                  className="mt-5 w-full rounded-xl border border-border bg-background px-3 py-3 text-center text-lg tracking-[0.3em] text-foreground outline-none focus-visible:border-primary/60 placeholder:text-sm placeholder:tracking-normal placeholder:text-muted-foreground"
                />
                <button
                  onClick={verifyCode} disabled={code.length < 6 || wallet.embeddedBusy}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3.5 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {wallet.embeddedBusy ? <Loader2 size={15} className="animate-spin" /> : "Verify code"}
                </button>
                {error && <p className="mt-3 text-center text-xs text-danger">{error}</p>}
              </motion.div>
            )}

            {/* ── After Google / email: one tap, then the passkey ─────────── */}
            {step === "wallet" && (
              <motion.div
                key="wallet" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3 }}
                className="py-2"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Fingerprint size={20} />
                </span>
                <h1 className="mt-5 text-xl font-semibold tracking-tight text-foreground">Open your wallet</h1>
                <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                  You&apos;re signed in. Confirm with the passkey on this device to open your PayAI Wallet.
                </p>
                <p className="mt-3 text-pretty text-xs leading-relaxed text-muted-foreground/80">
                  A new wallet is only created if you don&apos;t have one yet.
                </p>
                <button
                  onClick={() => { void openWallet(); }}
                  disabled={wallet.embeddedBusy || !wallet.embeddedSupported}
                  className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {wallet.embeddedBusy ? <Loader2 size={15} className="animate-spin" /> : <>Continue <ArrowRight size={14} /></>}
                </button>
                <button
                  type="button"
                  onClick={() => { void openWallet({ switchPasskey: true }); }}
                  disabled={wallet.embeddedBusy}
                  className="mt-3 flex h-10 w-full items-center justify-center text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40"
                >
                  I have more than one passkey
                </button>
                {error && <p className="mt-3 text-sm text-danger">{error}</p>}
              </motion.div>
            )}

            {/* ── Existing passkey wasn't used. Don't create unless asked. ── */}
            {step === "choice" && (
              <motion.div
                key="choice" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3 }}
                className="py-2"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Fingerprint size={20} />
                </span>
                <h1 className="mt-5 text-balance text-xl font-semibold tracking-tight text-foreground">
                  {blocked ? "This account already has a wallet" : "No passkey was selected"}
                </h1>
                {blocked ? (
                  <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                    {error ?? "Unlock the passkey that belongs to this sign-in. A new one would be a different, empty wallet."}
                  </p>
                ) : (
                  <>
                    <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                      Used PayAI before? Try again and pick that passkey — it may be saved in iCloud Keychain or Google Password Manager.
                    </p>
                    <p className="mt-3 rounded-lg border border-border bg-background/40 px-3 py-2.5 text-pretty text-xs leading-relaxed text-muted-foreground">
                      A new passkey creates a new, empty wallet. It doesn&apos;t move funds from an old one.
                    </p>
                    {error && <p role="alert" className="mt-3 text-pretty text-xs leading-relaxed text-danger">{error}</p>}
                    <PasskeyEnvNotice env={env} />
                  </>
                )}
                <button
                  onClick={() => { void openWallet({ switchPasskey: true }); }}
                  className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-95"
                >
                  <Fingerprint size={16} /> Use my existing passkey
                </button>
                {!blocked && (
                  <button
                    onClick={() => { void openWallet({ create: true }); }}
                    className="mt-2.5 flex h-12 w-full items-center justify-center rounded-xl border border-border px-4 text-sm font-medium text-foreground transition hover:border-primary/40"
                  >
                    I&apos;m new — create a wallet
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { setError(null); setStep("start"); }}
                  className="mt-3 flex h-10 w-full items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <ChevronLeft size={13} /> Back
                </button>
              </motion.div>
            )}

            {/* ── Item 12 — creating state ──────────────────────────────── */}
            {step === "creating" && (
              <motion.div
                key="creating" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="py-10 text-center"
              >
                <div className="relative mx-auto mb-6 flex h-16 w-16 items-center justify-center">
                  <motion.span
                    className="absolute inset-0 rounded-2xl border-2 border-primary/30"
                    animate={{ scale: [1, 1.12, 1], opacity: [0.5, 0.15, 0.5] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  />
                  <span className="flex h-16 w-16 items-center justify-center text-primary">
                    <Fingerprint size={30} />
                  </span>
                </div>
                <p className="text-base font-semibold text-foreground">Confirm on your device</p>
                <p className="mx-auto mt-1.5 max-w-xs text-balance text-sm leading-relaxed text-muted-foreground">
                  Use Face ID, Touch ID or your device PIN.
                </p>
                <p className="mx-auto mt-2 max-w-xs text-balance text-xs leading-relaxed text-muted-foreground/80">
                  Have more than one PayAI passkey? Choose the original.
                </p>
              </motion.div>
            )}

            {/* ── Items 8 + 13 — success, then guided first run ──────────── */}
            {step === "first-run" && newAddress && (
              <FirstRunSteps
                key="first-run"
                address={newAddress}
                onFinish={() => router.push(safeReturnPath(params.get("next")) ?? "/dashboard")}
              />
            )}
          </AnimatePresence>
          </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><ShieldCheck size={12} aria-hidden /> PayAI never asks for your seed phrase or private key.</span>
            <span>© PayAI</span>
          </footer>
        </div>

        <ExampleReview />
      </div>
    </main>
  );
}

const OUTLINE_BTN =
  "flex min-h-11 w-full items-center justify-center gap-2.5 rounded-[10px] border-[1.5px] border-edge bg-panel px-4 text-sm font-medium text-foreground shadow-[2px_2px_0_0_hsl(var(--edge))] transition-[background-color,transform,box-shadow] duration-150 hover:bg-input active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40";

/** The purple side panel: one example of what PayAI does, a sentence typed
 *  in and the payment it turns into, waiting for a passkey. Decorative only. */
function ExampleReview() {
  const [amount, setAmount] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAmount(250), 650);
    return () => clearTimeout(t);
  }, []);
  const rows: [string, ReactNode][] = [
    ["To", <span key="to">design-team.nad<br /><span className="font-mono text-xs text-[#6B6B76]">0x3b9c…a41e</span></span>],
    ["Repeats", "Monthly, first on Jan 1"],
    ["Network", "Monad"],
    ["Recipient check", <span key="check" className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#16A34A]" />No known risks</span>],
  ];
  return (
    <aside className="relative hidden min-w-0 flex-[1.05_1_480px] flex-col items-center justify-center gap-12 overflow-hidden rounded-2xl bg-offset p-12 text-white lg:flex">
      <svg viewBox="0 0 32 32" aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] opacity-[0.12]">
        <path d="M20.65 6.03 L16 16 L25.97 11.35 A11 11 0 1 1 20.65 6.03 Z" fill="#FFFFFF" />
      </svg>

      <div aria-hidden className="relative flex w-full max-w-[400px] flex-col gap-3 text-sm text-[#111114]">
        <div className="auth-rise max-w-[300px] self-end rounded-[14px_14px_4px_14px] border-[1.5px] border-[#111114] bg-white px-3.5 py-2.5 shadow-[4px_4px_0_0_#111114]">
          Pay design-team.nad 250 USDC on the 1st of every month
        </div>
        <div className="auth-rise auth-rise-late rounded-[14px] border-[1.5px] border-[#111114] bg-white p-5 shadow-[6px_6px_0_0_#111114]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-display text-base font-semibold">Review payment</span>
            <span className="text-xs text-[#6B6B76]">Example</span>
          </div>
          <div className="mt-1.5 font-display text-[32px] font-semibold leading-10 tabular-nums text-[#6D28D9]">
            <CountUp value={amount} decimals={2} /> <span className="text-base text-[#6B6B76]">USDC</span>
          </div>
          <div className="mt-3">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-t border-[#E6E6EA] py-2.5">
                <span className="text-[#6B6B76]">{k}</span>
                <span className="text-right">{v}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-[#111114] bg-[#7C3AED] font-medium text-white shadow-[2px_2px_0_0_#111114]">
            <Fingerprint size={16} /> Approve with passkey
          </div>
        </div>
      </div>

      <div className="relative max-w-[400px] text-center">
        <p className="font-display text-[28px] font-semibold leading-[34px] tracking-[-0.02em]">Write the payment. Sign it yourself.</p>
        <p className="mt-3 text-[15px] leading-[22px] text-white/85">
          PayAI turns what you type into a payment on Monad, checks who it goes to, and waits for your passkey before anything moves. It never holds your keys.
        </p>
      </div>
    </aside>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={null}>
      <AuthFlow />
    </Suspense>
  );
}

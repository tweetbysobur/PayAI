"use client";

import { useEffect, useRef } from "react";
import { ListOrdered, ArrowUp } from "lucide-react";
import { Logo } from "@/components/Logo";
import { HERO_EXAMPLE } from "@/components/landing/intentExamples";

/**
 * The landing hero's picture: Ask PayAI at work, on a purple band.
 *
 * A 12-second loop: the sentence is typed into Ask PayAI and sent, PayAI
 * thinks and answers, the plan fills in step by step, the checks run, and
 * "Approve 2 actions" lights up. Nothing is ever signed. The loop is CSS
 * (hero-a-* in globals.css), paused while the picture is off-screen, and
 * under reduced motion the finished state shows at once.
 *
 * It is a sample, and says so under the band. Everything in it comes from
 * HERO_EXAMPLE, whose sentence test/intent-examples.test.ts runs through the
 * real plan grammar and checks against these exact steps, so the picture
 * never shows a plan the product would not make. The labels follow the real
 * plan card (Network, Recipients receive, PayAI fee, Approve N actions).
 *
 * Nothing in the window can be clicked or focused: the whole window is
 * `inert` and hidden from screen readers, which get one plain sentence
 * instead. A button that looks live but does nothing would be a lie.
 */

const FEE_RATE = 0.0025; // 0.25%, as stated in the FAQ
const DESKTOP = 900; // px: the width the window is drawn at

export function HeroPlanPreview() {
  const { say, steps, automate } = HERO_EXAMPLE;
  const token = steps[0].token;
  const total = steps.reduce((n, s) => n + Number(s.amount), 0);
  const fee = total * FEE_RATE;
  const ref = useRef<HTMLElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  const winRef = useRef<HTMLDivElement>(null);

  // The window keeps its desktop shape on every screen. Below DESKTOP px it
  // is drawn at DESKTOP px and scaled down to fit, like a screenshot, so a
  // phone sees the same landscape picture smaller, never a tall stack.
  useEffect(() => {
    const fit = fitRef.current, win = winRef.current;
    if (!fit || !win || typeof ResizeObserver === "undefined") return;
    const size = () => {
      const k = Math.min(1, fit.clientWidth / DESKTOP);
      win.style.width = k < 1 ? `${DESKTOP}px` : "100%";
      win.style.transform = k < 1 ? `scale(${k})` : "";
      fit.style.height = `${win.offsetHeight * k}px`;
    };
    const ro = new ResizeObserver(size);
    ro.observe(fit);
    ro.observe(win);
    return () => ro.disconnect();
  }, []);

  // No work while nobody can see it.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("hero-paused", !e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <figure ref={ref} className="hero-rise-4 m-0">
      <p className="sr-only">
        A sample of Ask PayAI at work, not a real plan: one sentence becomes {steps.length} {token} transfers, waiting for you to approve them with your wallet.
      </p>

      {/* Above the picture, so the band can run down to the next section's line. */}
      <figcaption className="mb-3 text-center text-[13px] text-muted-foreground">
        Sample plan. Nothing in it has been signed or sent.
      </figcaption>

      <div aria-hidden inert className="bg-hero-band px-3 pt-3 sm:px-10 sm:pt-10 lg:px-14 lg:pt-14">
        <div ref={fitRef} className="overflow-hidden">
        <div ref={winRef} className="flex origin-top-left border-[1.5px] border-b-0 border-edge bg-background text-left">
          {/* Ask PayAI */}
          <div className="flex min-h-[28rem] w-[21rem] shrink-0 flex-col gap-3.5 border-r border-border p-5">
            <div className="flex items-center gap-3 border-b border-border pb-3.5">
              <Logo size={36} className="shrink-0" />
              <div>
                <div className="font-[family-name:var(--font-geist)] text-base font-semibold">Ask PayAI</div>
                <div className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Plans, never signs</div>
              </div>
            </div>

            <p className="hero-a-user m-0 max-w-[88%] self-end rounded-[10px] bg-input px-3 py-2.5 text-[15px] leading-[22px]">{say}</p>
            <div className="relative">
              <p className="hero-a-think absolute left-0 top-0 m-0 rounded-[10px] bg-panel px-3.5 py-3 text-[15px] leading-[10px] text-primary-ink">
                <span className="hero-dot">●</span> <span className="hero-dot [animation-delay:.15s]">●</span> <span className="hero-dot [animation-delay:.3s]">●</span>
              </p>
              <p className="hero-a-reply m-0 max-w-[92%] rounded-[10px] bg-panel px-3 py-2.5 text-[15px] leading-[22px]">
                Here is the plan: {steps.length} transfers, in order. Check each amount and recipient, then approve with your wallet.
              </p>
            </div>
            <div className="hero-a-auto frame overflow-hidden rounded-[10px] bg-background">
              <div className="flex justify-between border-b border-border bg-input px-3 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                <span>Make it weekly</span><span>Automation</span>
              </div>
              <p className="m-0 p-3 text-[13px] leading-5 text-muted-foreground">
                Ask <span className="text-foreground">&ldquo;{automate.say}&rdquo;</span>. Automations run from a capped agent wallet, only within the limit you approve.
              </p>
            </div>

            <div className="mt-auto flex items-center gap-2 rounded-[10px] border-[1.5px] border-edge py-1.5 pl-3 pr-1.5">
              <div className="relative flex min-h-8 min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap text-[15px]">
                <span className="hero-a-ph text-muted-foreground">Send, swap or schedule in plain words</span>
                <span className="hero-a-type absolute left-0 text-foreground">{say}<span className="hero-cursor text-primary-ink">|</span></span>
              </div>
              <span className="hero-a-send grid h-9 w-9 shrink-0 place-items-center rounded-md border-[1.5px] border-edge bg-primary text-primary-foreground">
                <ArrowUp size={16} strokeWidth={1.75} />
              </span>
            </div>
          </div>

          {/* The plan */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center border-b border-border text-[13px]">
              <span className="flex items-center gap-2 border-b-2 border-primary px-4 py-3.5 font-medium text-foreground">
                <ListOrdered size={14} strokeWidth={1.5} />Plan
              </span>
              <span className="px-4 py-3.5 text-muted-foreground">Activity</span>
              <span className="ml-auto px-4 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Not signed</span>
            </div>

            <div className="relative flex flex-1 flex-col">
              <p className="hero-a-wait absolute inset-0 m-0 grid place-items-center text-sm text-muted-foreground">Your plan appears here when you ask.</p>

              <ol className="m-0 list-none pt-2 text-sm">
                {steps.map((s, i) => (
                  <li key={s.to} className={`${i === 0 ? "hero-a-s1" : "hero-a-s2"} grid grid-cols-[3rem_1fr_auto] items-center border-b border-border py-3 pr-5 ${i === 1 ? "bg-panel shadow-[inset_3px_0_0_hsl(var(--primary))]" : ""}`}>
                    <span className={`pr-4 text-right font-mono text-[13px] ${i === 1 ? "text-primary-ink" : "text-muted-foreground"}`}>{String(i + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 truncate">
                      <span className="font-medium">Send</span> <span className="text-muted-foreground">to</span> {s.to} <span className="text-muted-foreground">· Monad</span>
                    </span>
                    <span className="font-mono font-medium [font-variant-numeric:tabular-nums]">{s.amount} {s.token}</span>
                  </li>
                ))}
              </ol>

              <dl className="hero-a-tot m-0 ml-12 mr-5 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 py-4 text-[13px]">
                <dt className="text-muted-foreground">Network</dt>
                <dd className="m-0 text-right">Monad</dd>
                <dt className="text-muted-foreground">Recipients receive</dt>
                <dd className="m-0 text-right font-mono font-medium [font-variant-numeric:tabular-nums]">{total.toFixed(2)} {token}</dd>
                <dt className="text-muted-foreground">PayAI fee, 0.25%</dt>
                <dd className="m-0 text-right font-mono font-medium [font-variant-numeric:tabular-nums]">≈ {fee.toFixed(3)} {token}</dd>
              </dl>

              <div className="hero-a-btn flex flex-wrap items-center gap-2 pb-5 pl-12 pr-5">
                <span className="hero-a-ring inline-flex h-11 items-center rounded-md border-[1.5px] border-edge bg-primary px-[18px] text-sm font-medium text-primary-foreground shadow-[2px_2px_0_0_hsl(var(--edge))]">
                  Approve {steps.length} actions
                </span>
                <span className="inline-flex h-11 items-center rounded-md border border-border px-[18px] text-sm font-medium text-foreground">Edit</span>
              </div>

              <div className="mt-auto min-h-28 border-t border-border bg-input px-5 pb-5 pt-3 font-mono text-[13px] leading-[22px]">
                <div className="mb-2 flex gap-5 font-sans text-xs font-medium text-muted-foreground">
                  <span className="text-foreground">Checks</span><span>Log</span>
                </div>
                <div className="hero-a-c1"><span className="text-primary-ink">[plan]</span> {steps.length} actions read from your message, in order</div>
                <div className="hero-a-c2"><span className="text-primary-ink">[check]</span> Recipients and amounts ready to review</div>
                <div className="hero-a-c3"><span className="text-muted-foreground">[wait]</span> Nothing runs until you approve</div>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>

    </figure>
  );
}

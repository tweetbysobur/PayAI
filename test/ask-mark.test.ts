import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";

/**
 * Ask PayAI wears the PayAI logo itself, unchanged: the plain notch mark on
 * every surface that names it (Dec 17: "Use plain logo in ask payai"). It
 * had a speech-tail variant and an animated mascot before; both are gone.
 */

describe("Ask PayAI identifies itself with the PayAI logo, never a stock glyph", () => {
  const SURFACES = [
    "../components/ask/AskEmptyState.tsx",
    "../components/ask/ChatMessage.tsx",
    "../app/dashboard/ask/page.tsx",
    "../components/dashboard/CommandBar.tsx",
  ];

  for (const rel of SURFACES) {
    it(`${rel.split("/").pop()} uses the PayAI logo and no longer imports Sparkles`, () => {
      const src = readFileSync(new URL(rel, import.meta.url), "utf8");
      expect(src).toMatch(/from "@\/components\/Logo"/);
      expect(src).not.toMatch(/AskMark|AskLogo|AskMascot/);
      expect(src).not.toMatch(/\bSparkles\b/);
    });
  }

  it("the speech-tail mark and the mascot no longer exist", () => {
    expect(existsSync(new URL("../components/AskMark.tsx", import.meta.url))).toBe(false);
    expect(existsSync(new URL("../components/ask/AskMascot.tsx", import.meta.url))).toBe(false);
  });

  it("the sidebar's Ask PayAI entry carries the PayAI logo", () => {
    const src = readFileSync(new URL("../components/dashboard/Sidebar.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/label: "Ask PayAI", icon: LogoMark/);
  });
});

describe("the capability shortcuts still send only their label", () => {
  const src = readFileSync(new URL("../components/ask/AskEmptyState.tsx", import.meta.url), "utf8");

  it("the welcome screen sends nothing — it only explains how to ask", () => {
    const welcome = src.slice(src.indexOf("export function AskEmptyState("));
    expect(welcome).not.toMatch(/onPick|onFill|send\(|\.send\b|onClick=/);
    for (const page of ["../app/dashboard/ask/page.tsx", "../components/dashboard/CommandBar.tsx"]) {
      expect(readFileSync(new URL(page, import.meta.url), "utf8"), page).toMatch(/<AskEmptyState \/>/);
    }
  });

  it("still offers all four on-ramps, phrased as spoken intents", () => {
    expect(src).toMatch(/label: "Send a payment"/);
    expect(src).toMatch(/label: "Trade a token"/);
    expect(src).toMatch(/label: "Automate a payment"/);
    expect(src).toMatch(/label: "Check my balance"/);
  });

  it("no longer says 'swap' — trade is the capability that handles buy/sell on any token", () => {
    expect(src).not.toMatch(/label: "Swap/);
  });

  it("the Trade hint describes scope, never a worked example with a figure in it", () => {
    // A concrete "buy $50 of X" reads as a command to copy rather than a
    // description of what the tile reaches, and it puts an arbitrary amount
    // in front of someone who hasn't chosen one yet — flagged directly against
    // this exact tile. Matches the register of the other three hints (Automate:
    // "Set it once, it runs on its own.", Check balance: "See everything your
    // wallet holds.") — describing what happens, not what to type.
    expect(src).toMatch(/label: "Trade a token", hint: "[^"]*"/);
    const hint = /label: "Trade a token", hint: "([^"]*)"/.exec(src)?.[1] ?? "";
    expect(hint).not.toMatch(/\$\d/);
    expect(hint).not.toMatch(/\bTry:/i);
  });
});

describe("every shortcut label is actually understood, not just nice copy", () => {
  // The tiles send their label through the real pipeline. Copy that reads well
  // but classifies as `unclear` is a dead end on the product's first screen —
  // which is exactly what "Swap tokens" turned out to be. These run the real
  // classifier with no API key, i.e. the WORST case (production reaches
  // Anthropic for all of these), so passing here means passing everywhere.
  const LABELS: [string, string][] = [
    ["Send a payment", "send_payment"],
    ["Trade a token", "trade"],
    ["Automate a payment", "schedule_payment"],
    ["Check my balance", "wallet_balance"],
  ];

  for (const [label, kind] of LABELS) {
    it(`"${label}" resolves to ${kind}, never unclear`, async () => {
      const { understand } = await import("@/lib/ask/intent/classify");
      const u = await understand(label, [], null);
      expect(u.kind).toBe(kind);
      expect(u.outcome).not.toBe("unclear");
    });
  }

  it("teaching the fallback these two words did not swallow neighbouring phrasings", async () => {
    const { understand } = await import("@/lib/ask/intent/classify");
    // `automate` must not catch automation LISTING, and the anchored trade
    // clause must not catch tradability or market questions. None of these may
    // become a money-moving intent.
    for (const text of [
      "show my automations",
      "pause my automation",
      "can I trade it?",
      "is this tradable?",
      "what is the trade volume?",
    ]) {
      const u = await understand(text, [], null);
      expect(["trade", "swap", "send_payment", "schedule_payment"]).not.toContain(u.kind);
    }
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * The Dashboard follows the approved Overview design (Dec 2026): the heading,
 * the Ask box, then wallet balance, this month, recent transactions, next
 * automations and payment checks. Every figure on it comes from the wallet's
 * own data. When there is nothing to measure it shows "—", never a made-up
 * number.
 *
 * Wallet figures come from usePortfolio, the hook PortfolioCard on the
 * Wallets page uses, which discovers holdings on-chain and prices them or
 * shows "—". There is no second pricing path.
 */

const src = readFileSync(new URL("../app/dashboard/page.tsx", import.meta.url), "utf8");
const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("Dashboard: approved Overview layout", () => {
  it("orders the page: heading, Ask box, wallet, this month, recent, next automations, checks", () => {
    const order = [">Overview<", "<AskEntry", ">Wallet balance<", ">This month<", 'title="Recent transactions"', 'title="Next automations"', 'title="Payment checks"'].map((m) => code.indexOf(m));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("shows the Ask box alone, with no shortcut chips", () => {
    expect(code).not.toMatch(/const CAPABILITIES|suggestions=\{/);
  });

  it("never invents a rate: no tries means no number", () => {
    expect(code).toMatch(/rate: tried\.length \?/);
    expect(code).toMatch(/month\.rate == null \? "—"/);
    expect(code).not.toMatch(/AI insights|strokeDasharray/);
  });

  it("reads wallet figures through usePortfolio, and never prints an unknown balance as a number", () => {
    expect(code).toMatch(/usePortfolio\(wallet\.readAddress, wallet\.isLocked\)/);
    expect(code).toMatch(/formatUsd\(portfolio\.totalUsd\) \?\? "—"/);
  });
});

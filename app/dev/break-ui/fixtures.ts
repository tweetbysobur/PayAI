// Dev-only fixtures for /dev/break-ui. Same shapes as the Plan API's DTOs.
import type { PlanReviewDTO, ReviewStepDTO } from "@/lib/plans-client/api";
import type { PlanViewDTO, PlanNodeViewDTO } from "@/lib/plans-client/runner";

export type DataSet = "demo" | "worst" | "long";

const A = (n: number) => `0x${n.toString(16).padStart(4, "0")}a3F9c27E5b0D41c8A6e2F7b9C3d1E0f4A2b8C6`.slice(0, 42);
const HASH = "0x8f3a1c9e7d2b4f6a0c5e8d1b3a7f9c2e4d6b8a0f1c3e5d7b9a2c4e6f8d0b3b2c1d0e";
const ref = { protocolId: "payai", actionId: "transfer", version: "1" };

function node(nodeId: string, state: PlanNodeViewDTO["state"], tx = false): PlanNodeViewDTO {
  return { nodeId, ref, dependsOn: [], state, quoteAttempts: 1, quoteId: null, txHash: tx ? HASH : null, result: null, signing: null };
}
function plan(nodes: PlanNodeViewDTO[]): PlanViewDTO {
  return { planId: "p1", state: "running", approved: true, abandoned: false, expired: false, approvable: false, createdAt: 0, approveBy: 0, expiresAt: 0, currentStep: null, nodes, recipients: {} };
}
const exact = (decimal: string, symbol: string) => ({ kind: "exact" as const, units: "0", decimal, symbol });

const DEMO_STEPS: ReviewStepDTO[] = [
  { nodeId: "n1", order: 1, action: "swap", pay: exact("10", "MON"), receiveToken: { symbol: "USDC", address: null }, slippageBps: 50 },
  { nodeId: "n2", order: 2, action: "transfer", amount: { kind: "output", fromStep: "n1", output: "amountOut", symbol: "USDC", known: false }, recipient: { display: "name.nad", source: "nad", address: A(1) } },
];

// Real shapes, worst plausible values: a long .nad name, a long saved-payee
// name, a bare address, a huge and a tiny amount, a long Nad.Fun-style symbol.
const WORST_STEPS: ReviewStepDTO[] = [
  { nodeId: "w1", order: 1, action: "transfer", amount: exact("1284000.123456", "USDC"), recipient: { display: "aleksandra-wisniewska-kowalczyk.nad", source: "nad", address: A(2) } },
  { nodeId: "w2", order: 2, action: "transfer", amount: exact("0.000000000000000001", "MON"), recipient: { display: "Bartholomew Fitzgerald (Northwind contractor payouts)", source: "payee", address: A(3) } },
  { nodeId: "w3", order: 3, action: "swap", pay: exact("99999999.999999999999999999", "MON"), receiveToken: { symbol: "GMONADCOIN", address: A(4) }, slippageBps: 300 },
  { nodeId: "w4", order: 4, action: "transfer", amount: exact("1", "USDC"), recipient: { display: A(5), source: "address", address: A(5) } },
  { nodeId: "w5", order: 5, action: "unsupported" },
];

export function fixture(ds: DataSet): { review: PlanReviewDTO; plan: PlanViewDTO } {
  if (ds === "demo") {
    return { review: { planId: "p1", request: "", steps: DEMO_STEPS, reviewable: true }, plan: plan([node("n1", "confirmed", true), node("n2", "submitted", true)]) };
  }
  if (ds === "worst") {
    return {
      review: { planId: "p1", request: "", steps: WORST_STEPS, reviewable: false },
      plan: plan([node("w1", "confirmed", true), node("w2", "reverted", true), node("w3", "submitted", true), node("w4", "skipped"), node("w5", "pending")]),
    };
  }
  // A bulk payout: 120 recipients, the 40th under way.
  const steps: ReviewStepDTO[] = Array.from({ length: 120 }, (_, i) => ({
    nodeId: `b${i}`, order: i + 1, action: "transfer" as const, amount: exact(String(5 + (i % 7) * 12.5), "USDC"),
    recipient: { display: i % 3 === 0 ? A(100 + i) : `member${i + 1}.nad`, source: (i % 3 === 0 ? "address" : "nad") as "address" | "nad", address: A(100 + i) },
  }));
  const nodes = steps.map((s, i) => node(s.nodeId, i < 39 ? "confirmed" : i === 39 ? "submitted" : "pending", i <= 39));
  return { review: { planId: "p1", request: "", steps, reviewable: true }, plan: plan(nodes) };
}

export const RECEIPT = {
  demo: { amount: "25", token: "USDC", domain: "name.nad", address: A(1), fee: "0.0625 USDC", total: "25.0625 USDC" },
  worst: { amount: "1284000.123456789", token: "GMONADCOIN", domain: "aleksandra-wisniewska-kowalczyk.nad", address: A(2), fee: "3210.000308641972 GMONADCOIN", total: "1287210.123765430972 GMONADCOIN" },
  long: { amount: "0.000000000000000001", token: "MON", domain: null, address: A(9), fee: "0.000000000000000001 MON", total: "0.000000000000000002 MON" },
};
export { HASH };

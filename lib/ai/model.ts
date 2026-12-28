/**
 * The language model behind Ask PayAI: the one file that knows the provider.
 *
 * Optional. With no key the deterministic engine handles everything it can.
 * Everything else imports from here, so changing provider starts here.
 *
 * Server-only.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export type ModelClient = Anthropic;
export type ModelTool = Anthropic.Tool;
export type ModelToolCall = Anthropic.ToolUseBlock;

export const modelConfigured = (): boolean => !!process.env.ANTHROPIC_API_KEY;

export const modelClient = (): ModelClient => new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/** A mid-size model: these are narrow, schema-bound extraction tasks, and a
 *  larger one only added latency. VERIPAYAI_MODEL overrides it. */
const DEFAULT_MODEL = "claude-sonnet-5";

export const textModel = (): string => process.env.VERIPAYAI_MODEL || DEFAULT_MODEL;
export const visionModel = (): string => process.env.VERIPAYAI_VISION_MODEL || textModel();

/** USD per 1M tokens, for the cost estimate in the logs. */
const PRICE_PER_MILLION: Record<string, { input: number; output: number }> = {
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-opus-4-7": { input: 5, output: 25 },
  "claude-opus-4-6": { input: 5, output: 25 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-sonnet-5": { input: 3, output: 15 },
  "claude-sonnet-4-6": { input: 3, output: 15 },
  "claude-haiku-4-5": { input: 1, output: 5 },
};

/** Never shown to users, only logged. Null for a model with no listed price. */
export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const rate = PRICE_PER_MILLION[model];
  return rate ? (inputTokens * rate.input + outputTokens * rate.output) / 1_000_000 : null;
}

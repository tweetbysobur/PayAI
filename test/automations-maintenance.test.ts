import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ran = vi.hoisted(() => ({ due: 0, executed: 0, refunds: 0, beats: 0 }));
vi.mock("@/lib/platform/schedules", async (actual) => ({
  ...(await actual<typeof import("@/lib/platform/schedules")>()),
  dueSchedules: async () => { ran.due++; return []; },
  dueForReminder: async () => { ran.due++; return []; },
  retryPendingRefunds: async () => { ran.refunds++; return 2; },
}));
vi.mock("@/lib/automation/execute", () => ({
  executeScheduleNow: async () => { ran.executed++; }, executeBulkScheduleNow: async () => { ran.executed++; },
}));
vi.mock("@/lib/platform/cronHealth", async (actual) => ({
  ...(await actual<typeof import("@/lib/platform/cronHealth")>()),
  recordHeartbeat: async () => { ran.beats++; },
}));

const secret = process.env.CRON_SECRET;
beforeEach(() => { vi.stubEnv("PAYAI_TEST_AUTOMATIONS", ""); vi.stubEnv("CRON_SECRET", "s3"); Object.assign(ran, { due: 0, executed: 0, refunds: 0, beats: 0 }); });
afterEach(() => { vi.unstubAllEnvs(); expect(process.env.CRON_SECRET).toBe(secret); });

const send = (method: string, path: string, body: unknown) =>
  new NextRequest(`http://localhost/api/${path}`, { method, body: JSON.stringify(body), headers: { "x-real-ip": "10.3.3.3" } });

/** While PAUSED is false these don't apply, and the live tests cover the rest. */
const paused = /const PAUSED: boolean = true;/.test(readFileSync("lib/automation/maintenance.ts", "utf8"));

describe.runIf(paused)("automations during maintenance", () => {
  it("the scheduler runs nothing, but still returns reserved funds and reports in", async () => {
    const { GET } = await import("@/app/api/cron/run-schedules/route");
    const r = await GET(new NextRequest("http://localhost/api/cron/run-schedules", { headers: { authorization: "Bearer s3" } }));
    expect(await r.json()).toMatchObject({ ran: 0, maintenance: true, refundsRetried: 2 });
    expect(ran).toEqual({ due: 0, executed: 0, refunds: 1, beats: 1 });
  });

  it("refuses new single, bulk and legacy schedules", async () => {
    const { POST } = await import("@/app/api/automations/route");
    const { POST: legacy } = await import("@/app/api/schedule/route");
    expect((await POST(send("POST", "automations", { amount: 1 }))).status).toBe(503);
    expect((await POST(send("POST", "automations", { recipients: [{ input: "a.nad", amount: 1 }] }))).status).toBe(503);
    expect((await legacy(send("POST", "schedule", { amount: 1 }))).status).toBe(503);
  });

  it("refuses resume and pay now; pause, cancel and refund reports still reach their own checks", async () => {
    const { PATCH } = await import("@/app/api/automations/route");
    const status = async (action: string) => (await PATCH(send("PATCH", "automations?id=x", { action }))).status;
    expect(await status("resume")).toBe(503);
    expect(await status("execute_now")).toBe(503);
    for (const a of ["pause", "cancel", "report_self_refund"]) expect(await status(a)).toBe(401); // unsigned
    expect(ran.executed).toBe(0);
  });

  it("Ask PayAI says so instead of preparing one", async () => {
    const src = readFileSync("lib/ask/intent/orchestrate.ts", "utf8");
    expect(src).toMatch(/async function dispatchSchedule\([\s\S]{0,420}automationsPaused\(\)\) return assistantText\(MAINTENANCE_ERROR\)/);
  });

  it("the setup wizards never open, so no funds can be reserved for one", () => {
    for (const n of ["AutomationCreator", "BulkPaymentCreator"])
      expect(readFileSync(`components/dashboard/${n}.tsx`, "utf8")).toMatch(new RegExp(`export function ${n}\\(props[^{]*\\{\\s*if \\(automationsPaused\\(\\)\\) return`));
  });
});

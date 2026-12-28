/**
 * Maintenance switch for automations and bulk payments.
 *
 * While paused: nothing due runs, and nothing can be created, resumed or paid
 * now. Viewing, pausing, cancelling and refunding reserved funds keep working,
 * so nobody is locked out of their money.
 *
 * Payments that come due meanwhile are skipped, not sent late: the scheduler
 * moves each automation to its next date and tells its owner. To end
 * maintenance set PAUSED to false AND RESUMED_AT to that moment, so any it has
 * not reached yet are skipped too.
 *
 * Safe to import from client and server.
 */
const PAUSED: boolean = true;
/** When maintenance last ended (UTC), or null if it never has. */
const RESUMED_AT: string | null = null;

/** Only the test runner sets the override, to keep covering the live paths. */
export const automationsPaused = (): boolean => PAUSED && process.env.PAYAI_TEST_AUTOMATIONS !== "on";

/** Payments due at or before this are skipped instead of sent. 0 = none. */
export function skipDueBefore(now: number = Date.now()): number {
  if (automationsPaused()) return now;
  return RESUMED_AT ? Date.parse(RESUMED_AT) : 0;
}

export const MAINTENANCE_TITLE = "Automations are paused for maintenance";
export const MAINTENANCE_DETAIL =
  "Scheduled and bulk payments won't run, and new ones can't be created, until we're done. You can still view or cancel yours, and withdraw reserved funds. Sending and swapping work as usual.";
/** One sentence, for API errors and Ask PayAI. */
export const MAINTENANCE_ERROR =
  "Automations are paused for maintenance, so this can't be set up or run right now. Please try again later.";

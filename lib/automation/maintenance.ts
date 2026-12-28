/**
 * Maintenance switch for automations and bulk payments.
 *
 * While paused: nothing due runs, and nothing can be created, resumed or paid
 * now. Viewing, pausing, cancelling and refunding reserved funds keep working,
 * so nobody is locked out of their money.
 *
 * To end maintenance set PAUSED to false. Occurrences that came due meanwhile
 * are still due, so they run on the scheduler's next tick: review them first.
 *
 * Safe to import from client and server.
 */
const PAUSED: boolean = true;

/** Only the test runner sets the override, to keep covering the live paths. */
export const automationsPaused = (): boolean => PAUSED && process.env.PAYAI_TEST_AUTOMATIONS !== "on";

export const MAINTENANCE_TITLE = "Automations are paused for maintenance";
export const MAINTENANCE_DETAIL =
  "Scheduled and bulk payments won't run, and new ones can't be created, until we're done. You can still view or cancel yours, and withdraw reserved funds. Sending and swapping work as usual.";
/** One sentence, for API errors and Ask PayAI. */
export const MAINTENANCE_ERROR =
  "Automations are paused for maintenance, so this can't be set up or run right now. Please try again later.";

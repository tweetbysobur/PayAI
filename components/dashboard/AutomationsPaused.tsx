"use client";

import { Button } from "@/components/ui";
import { useModalA11y } from "@/lib/hooks/useModalA11y";
import { MAINTENANCE_DETAIL, MAINTENANCE_TITLE } from "@/lib/automation/maintenance";

/** The maintenance notice shown at the top of Automations. */
export function AutomationsPausedNotice() {
  return (
    <section role="status" className="rounded-xl frame bg-panel p-5 sm:p-6">
      <h2 className="font-display text-base font-semibold text-foreground">{MAINTENANCE_TITLE}</h2>
      <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">{MAINTENANCE_DETAIL}</p>
    </section>
  );
}

/** Takes the place of the setup wizards, before anything can be signed: a
 *  reserved automation moves funds before it is saved. */
export function AutomationsPausedDialog({ onClose }: { onClose: () => void }) {
  useModalA11y(true, onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="paused-title" className="w-full max-w-md rounded-xl frame bg-panel p-6" onClick={(e) => e.stopPropagation()}>
        <h2 id="paused-title" className="font-display text-lg font-semibold text-foreground">{MAINTENANCE_TITLE}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{MAINTENANCE_DETAIL}</p>
        <Button onClick={onClose} className="mt-5">Close</Button>
      </div>
    </div>
  );
}

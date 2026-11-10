"use client";

import { useEffect, useState } from "react";
import { StatusText, type StatusTone } from "@/components/receipt/ReceiptKit";

/** Fired by PayWithWallet once the server has verified the payment. */
export const LINK_PAID_EVENT = "payai:link-paid";

const STATUS: Record<string, { tone: StatusTone; label: string }> = {
  active: { tone: "active", label: "Awaiting payment" },
  paid: { tone: "success", label: "Paid" },
};

/**
 * The pay page's status. The page is rendered on the server, so without this
 * it kept saying "Awaiting payment" right after the customer had paid.
 */
export function PayLinkStatus({ status }: { status: string }) {
  const [now, setNow] = useState(status);
  useEffect(() => {
    const paid = () => setNow("paid");
    window.addEventListener(LINK_PAID_EVENT, paid);
    return () => window.removeEventListener(LINK_PAID_EVENT, paid);
  }, []);
  const s = STATUS[now] ?? { tone: "neutral" as const, label: "Expired" };
  return <StatusText tone={s.tone}>{s.label}</StatusText>;
}

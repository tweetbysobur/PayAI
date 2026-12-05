"use client";
import { StepList } from "@/components/ask/PlanCard";
import { AmountHero, RecipientBlock, ReceiptRow, ReceiptRows, ReceiptTotal, StatusText, TxLink } from "@/components/receipt/ReceiptKit";
import { fixture, RECEIPT, HASH, type DataSet } from "./fixtures";

const SETS: { id: DataSet; label: string }[] = [
  { id: "demo", label: "Demo data" },
  { id: "worst", label: "Worst case" },
  { id: "long", label: "120 actions" },
];

export function BreakView({ ds }: { ds: DataSet }) {
  const { review, plan } = fixture(ds);
  const r = RECEIPT[ds];
  return (
    <main className="min-h-dvh bg-background p-4 pb-24 text-foreground sm:p-8">
      <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
        <section className="w-full max-w-md rounded-xl surface-purple p-5" aria-label="Plan">
          <StepList review={review} plan={plan} activeNode={null} running={false} />
        </section>
        <section className="w-full max-w-md rounded-xl border border-border bg-panel p-5" aria-label="Receipt">
          <div className="flex items-start justify-between gap-3">
            <AmountHero eyebrow="Sent" amount={r.amount} token={r.token} />
            <StatusText tone="success">Confirmed</StatusText>
          </div>
          <RecipientBlock domain={r.domain} address={r.address} />
          <ReceiptRows>
            <ReceiptRow label="Network" value="Monad" />
            <ReceiptRow label="Network fee" value={r.fee} />
            <ReceiptRow label="Transaction"><TxLink hash={HASH} href="#" /></ReceiptRow>
          </ReceiptRows>
          <ReceiptTotal label="Total" value={r.total} />
        </section>
      </div>
      <nav className="fixed bottom-4 left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-neutral-200 p-1 font-sans text-xs text-neutral-700" aria-label="Fixture">
        {SETS.map((s) => (
          <a key={s.id} href={`?data=${s.id}`} className={`rounded-full px-3 py-1.5 ${ds === s.id ? "bg-white text-neutral-900 shadow-sm" : ""}`}>{s.label}</a>
        ))}
      </nav>
    </main>
  );
}

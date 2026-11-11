import { getLinkGlobal } from "@/lib/platform/store";
import { PayWithWallet } from "@/components/PayWithWallet";
import { Logo } from "@/components/Logo";
import { PayLinkStatus } from "@/components/PayLinkStatus";
import { AmountHero, RecipientBlock, ReceiptRow, ReceiptRows } from "@/components/receipt/ReceiptKit";
import { MONAD_CHAIN_NAME } from "@/lib/monad/public";

/**
 * Hosted checkout page for a payment link (/pay/{id}).
 * Server component — reads the link from the store and lays it out the way
 * every PayAI review and receipt reads (components/receipt): the amount, who
 * is paid in full, the network, then the status.
 */
export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const link = await getLinkGlobal(id);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-12 sm:px-6">
      <div className="mb-4 flex items-center gap-2 text-sm font-medium text-foreground"><Logo size={22} /> PayAI</div>
      <div className="rounded-xl surface-purple p-6 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <p className="text-base font-semibold tracking-tight text-foreground">Payment request</p>
          {link && <PayLinkStatus status={link.status} />}
        </div>

        {!link ? (
          <div className="mt-6">
            <p className="text-base font-semibold text-foreground">Payment link not found</p>
            <p className="mt-1 text-sm text-muted-foreground">This link may have been removed or never existed.</p>
          </div>
        ) : (
          <>
            <div className="mt-5">
              <AmountHero amount={link.amount} token={link.token} />
              {link.memo && <p className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{link.memo}</p>}
            </div>

            <ReceiptRows className="mt-5 border-t border-border/70">
              {link.recipient && <RecipientBlock address={link.recipient} />}
              <ReceiptRow label="Network">{MONAD_CHAIN_NAME}</ReceiptRow>
              {link.expiresAt && (
                <ReceiptRow label="Expires">{new Date(link.expiresAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</ReceiptRow>
              )}
            </ReceiptRows>

            <div className="mt-5">
              {link.status === "active" ? (
                link.recipient ? (
                  <>
                    <PayWithWallet linkId={link.id} amount={link.amount} recipient={link.recipient as `0x${string}`} />
                    <p className="mt-3 text-center text-[13px] text-muted-foreground">
                      Straight from your wallet to the address above. PayAI never holds it.
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">This link has no payout wallet yet, so it can&apos;t be paid.</p>
                )
              ) : link.status === "paid" ? (
                <p className="text-sm text-muted-foreground">This payment has been completed.</p>
              ) : (
                <p className="text-sm text-muted-foreground">This payment link has expired.</p>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/**
 * Ties an on-chain payment to the one invoice it was made for.
 *
 * An invoice is paid with a plain USDC transfer. On its own, a transfer says
 * only "this much reached that wallet", which is equally true for every open
 * invoice of the same merchant: anyone holding another invoice for an equal or
 * smaller amount could present a stranger's payment as their own.
 *
 * So the pay page appends a 32-byte tag, derived from the invoice id, to the
 * transfer's calldata. The token ignores the extra bytes, but they are part of
 * the signed transaction, so nobody can add or change them afterwards. The
 * confirm route accepts a transaction for an invoice only if it carries that
 * invoice's tag.
 *
 * Pure and browser-safe.
 */
import { keccak256, toBytes, type Hex } from "viem";

/** The tag for an invoice: keccak256("payai-invoice:" + id). */
export function invoiceTag(linkId: string): Hex {
  return keccak256(toBytes(`payai-invoice:${linkId}`));
}

/** Calldata with the invoice's tag appended. */
export function withInvoiceTag(data: Hex, linkId: string): Hex {
  return `${data}${invoiceTag(linkId).slice(2)}` as Hex;
}

/**
 * True if the transaction's calldata carries this invoice's tag. A contract
 * wallet wraps the transfer inside its own call, so the tag is looked for
 * anywhere in the input, on a byte boundary.
 */
export function hasInvoiceTag(input: string | null | undefined, linkId: string): boolean {
  if (!input || !/^0x([0-9a-fA-F]{2})*$/.test(input)) return false;
  const hay = input.slice(2).toLowerCase();
  const tag = invoiceTag(linkId).slice(2).toLowerCase();
  for (let i = hay.indexOf(tag); i !== -1; i = hay.indexOf(tag, i + 1)) {
    if (i % 2 === 0) return true;
  }
  return false;
}

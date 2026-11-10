import { describe, expect, it } from "vitest";
import { hasInvoiceTag, invoiceTag, withInvoiceTag } from "@/lib/monad/invoiceTag";

const TRANSFER = "0xa9059cbb000000000000000000000000333333333333333333333333333333333333333300000000000000000000000000000000000000000000000000000000000f4240";

describe("invoice tag", () => {
  it("is 32 bytes and different for every invoice", () => {
    expect(invoiceTag("lnk_a")).toMatch(/^0x[0-9a-f]{64}$/);
    expect(invoiceTag("lnk_a")).not.toBe(invoiceTag("lnk_b"));
  });
  it("leaves the transfer itself untouched and adds the tag after it", () => {
    const tagged = withInvoiceTag(TRANSFER, "lnk_a");
    expect(tagged.startsWith(TRANSFER)).toBe(true);
    expect(tagged.length).toBe(TRANSFER.length + 64);
  });
  it("matches only its own invoice", () => {
    const tagged = withInvoiceTag(TRANSFER, "lnk_a");
    expect(hasInvoiceTag(tagged, "lnk_a")).toBe(true);
    expect(hasInvoiceTag(tagged.toUpperCase().replace("0X", "0x"), "lnk_a")).toBe(true);
    expect(hasInvoiceTag(tagged, "lnk_b")).toBe(false);
    expect(hasInvoiceTag(TRANSFER, "lnk_a")).toBe(false);
  });
  it("is found inside a contract wallet's wrapping call, but not off a byte boundary", () => {
    const tag = invoiceTag("lnk_a").slice(2);
    expect(hasInvoiceTag(`0xb61d27f6${"00".repeat(40)}${TRANSFER.slice(2)}${tag}${"00".repeat(28)}`, "lnk_a")).toBe(true);
    expect(hasInvoiceTag(`0xa${tag}b`, "lnk_a")).toBe(false);
  });
  it("refuses empty or malformed input", () => {
    for (const bad of [null, undefined, "", "0x", "nothex", "0xzz"]) expect(hasInvoiceTag(bad, "lnk_a")).toBe(false);
  });
});

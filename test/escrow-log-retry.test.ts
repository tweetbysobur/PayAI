import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// One shared backend object, so a write can be made to fail once.
vi.mock("@/lib/rooms/store", async (orig) => {
  const real = await orig<typeof import("@/lib/rooms/store")>();
  const shared = await real.roomsBackend();
  return { ...real, roomsBackend: async () => shared };
});

import { roomsBackend } from "@/lib/rooms/store";
import { logEscrowEvent, readEscrowLog } from "@/lib/rooms/escrowStore";

const ID = "er_0123456789abcdef01234567";
const A = "0xa000000000000000000000000000000000000001";
const B = "0xb000000000000000000000000000000000000002";
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const entry = (n: number, actor = A) => ({ kind: "contributed" as const, txHash: tx(n), actor, amountUnits: "5", at: 1000 + n });

describe("escrow log survives a failed write", () => {
  it("a retry writes the entry the first attempt failed to write", async () => {
    const b = await roomsBackend();
    const spy = vi.spyOn(b, "lpush").mockRejectedValueOnce(new Error("kv down"));
    await expect(logEscrowEvent(ID, entry(1))).rejects.toThrow("kv down");
    expect(await readEscrowLog(ID)).toHaveLength(0);
    expect(await logEscrowEvent(ID, entry(1))).toBe(true);
    expect((await readEscrowLog(ID)).map((e) => e.txHash)).toEqual([tx(1)]);
    spy.mockRestore();
  });

  it("a repeat of a logged transaction adds nothing, and nobody else can take it", async () => {
    expect(await logEscrowEvent(ID, entry(2))).toBe(true);
    const b = await roomsBackend();
    const spy = vi.spyOn(b, "lpush");
    expect(await logEscrowEvent(ID, entry(2))).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    expect(await logEscrowEvent(ID, entry(2, B))).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect((await readEscrowLog(ID)).filter((e) => e.txHash === tx(2))).toHaveLength(1);
  });
});

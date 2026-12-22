import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import { actualCost, reserveCost } from "@/lib/hydra/provider.server";
import { verifiedLamports } from "@/lib/hydra/rewards";

describe("generation cost reservation", () => {
  it("fails closed for a model without a registered price", () => {
    expect(() => reserveCost("unpriced", "text", 400, 0, 800)).toThrow("unknown_pricing");
  });
  it("reserves more for vision and web search than for plain text", () => {
    const plain = reserveCost("gpt-4.1-mini", "text", 400, 0, 800);
    expect(reserveCost("gpt-4.1-mini", "vision", 400, 1, 800)).toBeGreaterThan(plain);
    expect(reserveCost("gpt-4.1-mini", "web", 400, 0, 800)).toBeGreaterThan(plain);
  });
  it("keeps the actual cost of a small reply under its reservation", () => {
    const reserved = reserveCost("gpt-4.1-mini", "text", 400, 0, 800);
    expect(actualCost("gpt-4.1-mini", "text", { input_tokens: 24, output_tokens: 9 }, 0)).toBeLessThan(reserved);
    expect(actualCost("gpt-4.1-mini", "text", undefined, 0)).toBeNull();
  });
});

describe("creator reward classifier", () => {
  const rule = { program: "approvedProgram", vault: "approvedVault", discriminator: "0102030405060708" };
  const data = bs58.encode(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
  const transfer = (source: string, lamports: number) => ({
    programId: "11111111111111111111111111111111", stackHeight: 2, parsed: { type: "transfer", info: { source, destination: "wallet", lamports } },
  });
  const tx = {
    blockTime: 1737000000,
    transaction: { message: { instructions: [
      { programId: rule.program, accounts: ["wallet", rule.vault], data },
      { programId: "unrelated", accounts: ["wallet", rule.vault], data },
    ] } },
    meta: { err: null as unknown, innerInstructions: [
      { index: 0, instructions: [transfer(rule.vault, 1000), transfer("other", 500)] },
      { index: 1, instructions: [transfer(rule.vault, 600)] },
    ] },
  };
  it("counts only the approved claim's transfer from the verified vault", () => {
    expect(verifiedLamports(tx, "wallet", rule)).toBe(1000n);
  });
  it("ignores failed transactions and other wallets", () => {
    expect(verifiedLamports({ ...tx, meta: { ...tx.meta, err: "failed" } }, "wallet", rule)).toBe(0n);
    expect(verifiedLamports(tx, "other-wallet", rule)).toBe(0n);
  });
});

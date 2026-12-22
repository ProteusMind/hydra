/* eslint-disable @typescript-eslint/no-explicit-any */
import bs58 from "bs58";

export type RewardRule = { program: string; vault: string; discriminator: string };

/** Lamports paid by the approved claim instruction, straight from the verified vault to the rewards wallet. */
export function verifiedLamports(tx: any, wallet: string, rule: RewardRule): bigint {
  if (!tx?.meta || tx.meta.err || !tx.blockTime || !Array.isArray(tx.transaction?.message?.instructions)) return 0n;
  const indexed = new Map<number, unknown[]>(tx.meta.innerInstructions?.map((row: any) => [row.index, row.instructions]) ?? []);
  let total = 0n;
  for (const [index, ix] of tx.transaction.message.instructions.entries()) {
    if (ix.programId !== rule.program || typeof ix.data !== "string" || !ix.accounts?.includes(wallet) || !ix.accounts?.includes(rule.vault))
      continue;
    let hex;
    try {
      hex = Array.from(bs58.decode(ix.data), (byte) => byte.toString(16).padStart(2, "0")).join("");
    } catch {
      continue;
    }
    if (!hex.startsWith(rule.discriminator)) continue;
    // Accept only a direct System Program CPI originating from the approved claim instruction.
    for (const inner of (indexed.get(index) ?? []) as any[]) {
      const info = inner.parsed?.info;
      if (
        inner.programId === "11111111111111111111111111111111" &&
        inner.stackHeight === 2 &&
        inner.parsed?.type === "transfer" &&
        info?.source === rule.vault &&
        info?.destination === wallet &&
        Number.isSafeInteger(info.lamports) &&
        info.lamports > 0
      )
        total += BigInt(info.lamports);
    }
  }
  return total;
}

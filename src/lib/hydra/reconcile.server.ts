/* eslint-disable @typescript-eslint/no-explicit-any */
import { check, config, db, env, Fault, latestPrice, log, publicKey, rpc, solMint, solPriceAt, type DB } from "./services.server";
import { verifiedLamports, type RewardRule } from "./rewards";

export function rewardRule(): RewardRule | null {
  const program = env("REWARD_PROGRAM_ID"),
    vault = env("REWARD_VAULT_ADDRESS"),
    discriminator = env("REWARD_DISCRIMINATOR").toLowerCase();
  return publicKey(program) && publicKey(vault) && /^[a-f0-9]{16,64}$/.test(discriminator) && discriminator.length % 2 === 0
    ? { program, vault, discriminator }
    : null;
}

/** Fills in the USD price of rewards that were recorded without one. The reward itself always counts. */
async function completePrices(store: DB, wallet: string, limit = 8) {
  const pending = await store.from("rewards").select("signature,block_time").eq("wallet", wallet).is("sol_usd", null)
    .order("block_time", { ascending: false }).limit(limit);
  let completed = 0;
  for (const row of pending.data ?? []) {
    const price = await solPriceAt(Date.parse(row.block_time));
    if (!price) continue;
    const saved = await store.from("rewards").update({ sol_usd: price.usd, price_at: new Date(price.at).toISOString() })
      .eq("signature", row.signature).is("sol_usd", null);
    if (!saved.error) completed++;
  }
  return completed;
}

export type SyncResult = { state: "inactive" | "in_progress" | "caught_up" | "more_history"; verified: number; priced: number };

/** Reads one page of finalized history for the rewards wallet and records verified creator-reward claims. */
export async function reconcilePage(): Promise<SyncResult> {
  const store = db();
  const { rewards_wallet: wallet } = await config(store);
  const rule = rewardRule();
  if (!rule || !publicKey(wallet) || !env("HELIUS_API_KEY")) return { state: "inactive", verified: 0, priced: 0 };
  const lease = crypto.randomUUID();
  const [state] = check(await store.rpc("claim_treasury", { p_wallet: wallet, p_lease: lease })) as any[];
  if (!state) return { state: "in_progress", verified: 0, priced: 0 };
  try {
    const pageSize = 20;
    const signatures = (await rpc("getSignaturesForAddress", [
      wallet,
      { limit: pageSize, commitment: "finalized", ...(state.before_signature ? { before: state.before_signature } : {}) },
    ])) as { signature: string; err: unknown }[];
    if (!Array.isArray(signatures)) throw new Fault("helius_unavailable", 503);
    const stop = signatures.findIndex((row) => row.signature === state.high_watermark);
    const work = stop < 0 ? signatures : signatures.slice(0, stop);
    const pendingHead = state.pending_head ?? signatures[0]?.signature ?? state.high_watermark;
    const spot = await latestPrice(solMint).catch(() => null);
    let saved = 0;
    for (let offset = 0; offset < work.length; offset += 5) {
      const found = await Promise.all(
        work.slice(offset, offset + 5).map(async (row) => {
          if (row.err) return null;
          const tx = await rpc("getTransaction", [
            row.signature,
            { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 0 },
          ]);
          if (!tx) throw new Fault("historical_transaction_unavailable", 503);
          if (tx.transaction?.signatures?.[0] !== row.signature) throw new Fault("invalid_transaction", 503);
          const amount = verifiedLamports(tx, wallet, rule);
          return amount ? { signature: row.signature, amount, time: tx.blockTime * 1000 } : null;
        }),
      );
      for (const claim of found) {
        if (!claim) continue;
        // A live price close to the block is used when there is one; otherwise the price at the block's minute.
        const price =
          spot && Math.abs(spot.at - claim.time) <= 15 * 60_000 ? spot : await solPriceAt(claim.time).catch(() => null);
        const result = await store.from("rewards").upsert(
          {
            signature: claim.signature,
            wallet,
            program: rule.program,
            lamports: String(claim.amount),
            sol_usd: price?.usd ?? null,
            price_at: price ? new Date(price.at).toISOString() : null,
            block_time: new Date(claim.time).toISOString(),
          },
          { onConflict: "signature", ignoreDuplicates: true },
        );
        if (result.error) throw new Fault("database_unavailable", 503);
        saved++;
      }
    }
    const complete = stop >= 0 || signatures.length < pageSize;
    const update = await store
      .from("treasury_sync")
      .update({
        high_watermark: complete ? pendingHead : state.high_watermark,
        before_signature: complete ? null : signatures.at(-1)?.signature,
        pending_head: complete ? null : pendingHead,
        last_success: new Date().toISOString(),
        lease_until: null,
        lease_id: null,
      })
      .eq("wallet", wallet)
      .eq("lease_id", lease);
    if (update.error) throw new Fault("database_unavailable", 503);
    const priced = await completePrices(store, wallet).catch(() => 0);
    return { state: complete ? "caught_up" : "more_history", verified: saved, priced };
  } catch (error) {
    await store.from("treasury_sync").update({ last_error: new Date().toISOString(), lease_until: null, lease_id: null })
      .eq("wallet", wallet).eq("lease_id", lease);
    log("reconcile", error);
    throw error;
  }
}

/** Works through up to `pages` pages of history in one go, stopping as soon as it has caught up. */
export async function reconcile(pages = 5): Promise<SyncResult> {
  let total: SyncResult = { state: "inactive", verified: 0, priced: 0 };
  for (let page = 0; page < pages; page++) {
    const result = await reconcilePage();
    total = { state: result.state, verified: total.verified + result.verified, priced: total.priced + result.priced };
    if (result.state !== "more_history") break;
  }
  return total;
}

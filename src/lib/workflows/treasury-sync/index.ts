import { createWorkflow } from "@lovable.dev/workflows-sdk";

async function syncTreasury() {
  const { reconcile } = await import("@/lib/hydra/reconcile.server");
  return reconcile(5);
}

export const treasurySync = createWorkflow({
  id: "treasury-sync",
  version: "v1",
  description: "Keeps the Network page's creator rewards in step with the rewards wallet on Solana.",
}).handler(async (ctx) => {
  return ctx.step("sync-treasury", () => syncTreasury(), {
    timeout: 300000,
    meta: {
      title: "Record verified reward claims",
      description: `Reads the newest finalized transactions of the rewards wallet and records the creator-reward claims among them.
- Does nothing until the rewards wallet, the Solana connection and the claim rule are configured.
- Counts only transfers made by the approved claim instruction from the verified vault to the rewards wallet.
- Reads up to 100 transactions per run and continues from where it stopped, so older history is caught up over several runs.
- Each claim is recorded once, with its amount in SOL; 80% is allocated to operations and 20% to the reserve.
- Adds the SOL price in USD from the time of the claim, and fills in the price later for claims that were recorded without one.`,
    },
  });
});

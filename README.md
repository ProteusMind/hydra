[![HYDRA. Many heads. One intelligence.](docs/hydra.jpg)](https://nokillswitch.world)

<p align="center">
  <a href="https://nokillswitch.world">Open HYDRA</a> &nbsp; · &nbsp;
  <a href="https://nokillswitch.world/network">Network</a> &nbsp; · &nbsp;
  <a href="https://nokillswitch.world/manifesto">Manifesto</a> &nbsp; · &nbsp;
  <a href="docs/setup.md">Run locally</a> &nbsp; · &nbsp;
  <a href="SECURITY.md">Security</a>
</p>

# HYDRA

What happens to your workspace if the company running its models goes offline?

HYDRA is a community-funded AI workspace on Solana. It brings chat, research, coding, document analysis and image generation into one place. Its long-term goal is to keep that workspace available through independent providers and self-hosted models.

The current release uses hosted inference. The [Network page](https://nokillswitch.world/network) separates planned infrastructure from deployments with supporting evidence.

## How the community funds access

The treasury worker reads finalized Solana transactions. A transfer counts as a Creator Reward only when the claim instruction, program, vault and recipient match the configured rule.

| Share | Allocation | Purpose |
| ---: | --- | --- |
| 80% | Operating treasury | Model requests and infrastructure costs |
| 20% | Sovereignty reserve | Future GPU capacity and independent hosting |

The split is recorded in the ledger. A recorded allocation does not move SOL. Confirmed expenses and deployments have separate records.

[Inspect the claim filter](src/lib/hydra/rewards.ts) · [Follow the sync process](src/lib/hydra/reconcile.server.ts) · [Check the ledger](drizzle/migrations/0000_hydra_schema.sql)

## Using HYDRA

The default launch window gives everyone 24 hours of public access. After that, the default holder threshold is $20 in HYDRA. Access settings are configurable. The workspace shows the active policy.

Wallet verification uses a signed message. Tokens stay in the wallet. Each generation still has to pass the request and budget checks.

## Inside the workspace

| Component | What it does |
| --- | --- |
| [Workspace](src/components/hydra) | Conversations, attachments, model selection and network views |
| [Mode catalog](src/lib/hydra/catalog.ts) | Defines the purpose and default model of each mode |
| [Gateway](src/lib/hydra/gateway.server.ts) | Checks access and coordinates each request |
| [Inference](src/lib/hydra/provider.server.ts) | Reserves a cost estimate and reconciles reported usage |
| [Tests](src/test) | Exercises routing, price checks and reward classification |

## Development

Use Node.js 24 and a separate development database. Follow the [setup guide](docs/setup.md) to configure authentication, private storage and provider access.

```sh
npm install
npm test
npm run dev
```

The repository contains application code, SQL migrations and an empty configuration template. Production credentials, conversations and wallet records stay outside the repository.

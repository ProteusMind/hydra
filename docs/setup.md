# Run HYDRA locally

[Overview](../README.md) · [Security](../SECURITY.md)

## 1. Start with an empty project

Use Node.js 24, npm and a dedicated Supabase development project. Copy `.env.example` to `.env.local`. Use a fresh database so you can test access and budget changes without affecting users.

Enable anonymous sign-ins for guest sessions and email confirmation for administrators. Create a private Storage bucket named `hydra-images`. Apply the SQL files below in order, with a database role that can create functions and policies.

1. [Workspace and ledger](../drizzle/migrations/0000_hydra_schema.sql)
2. [Role and chat permissions](../drizzle/migrations/0001_tighten_role_check_and_chat_delete.sql)

The migrations contain no administrator identities. To provision a development administrator, add the lowercase address to the private `admin_invites` table before the account confirms its email. Never commit that record.

## 2. Configure the server

- Set the browser URL and publishable key in the two `VITE_` variables. Configure the matching server URL, publishable key and service role key on the server.
- Set `IP_HASH_SALT` to a random secret per environment. Set `HYDRA_ORIGIN` to the exact origin used for wallet challenges.
- Configure the inference provider in the server environment. The current adapter expects `OPENAI_API_KEY`. Set conservative spending limits before enabling generation.
- Configure Turnstile only when the site and server keys are both available.

## 3. Check the application

```sh
npm install
npm test
npm run build
npm run dev
```

Open the URL printed by Vite. Check the home route, then `/manifesto` and `/network`. Missing funding data should never be interpreted as a confirmed balance. The unit tests use synthetic claims and do not submit transactions.

## 4. Optional Solana features

Wallet valuation needs a token mint, a Solana RPC connection and a supported price source. The rewards worker separately requires the rewards wallet, program, vault and hexadecimal instruction discriminator. Configure those values from your own verified claim instructions. Do not use a wallet private key.

The [treasury workflow](../src/lib/workflows/treasury-sync/index.ts) calls the reconciliation worker. Configure scheduling in the target environment. Cloning the source does not provision a scheduler or connect to the live treasury.

A verified claim of 1 SOL adds 0.8 SOL to the operating allocation and 0.2 SOL to the reserve allocation. The database rounds the operating share down to whole lamports and assigns the remainder to the reserve.

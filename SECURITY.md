# Security

For a suspected vulnerability, use GitHub private vulnerability reporting if available. Otherwise request a private contact channel from the maintainer. Keep credentials, reproduction details involving live accounts, wallet signatures and chat content out of public issues.

## Deployment checklist

- Keep service role and provider keys in server secrets. Only browser-safe configuration should use the Vite public prefix.
- Use an isolated database for local development. Apply both SQL migrations. Leave row-level security enabled and the image bucket private.
- Check that a guest cannot read a second guest's chats or access administrator actions.
- Set budget limits before accepting public traffic. Check the configured model prices against your provider agreement.
- Use a message signature for wallet verification. HYDRA does not need a seed phrase or a signing key to read finalized transactions.
- If a secret ever appears in a commit, revoke it immediately and inspect the history before making the repository public.

# Chat Assistant
The purple sparkle button opens a separate, authenticated text assistant. It sends only the prompt users submit, never automatically including chat history, contacts, account details, or previous assistant prompts. The app does not persist prompts or replies. The selected model receives the prompt through Vercel AI Gateway; the request asks the Gateway to route without prompt training. Avoid sharing sensitive information. This is not the account owner's ChatGPT Dot and does not have its tools or permissions.

## Enable explicitly
Base deployments require no migration and do not send AI requests. To enable in a specific Vercel environment:

1. Review [AI Gateway budget controls](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets), set an appropriate project cap, and select a text model available to the team.
2. Apply [chat-assistant-quota.sql](chat-assistant-quota.sql) to the existing Chat PostgreSQL database. This creates a separate table for counters only; it makes no changes to existing accounts or chats. Keep the matching table in the Drizzle schema.
3. Provision Gateway authentication through the project's native Vercel OIDC or a separately configured secret `AI_GATEWAY_API_KEY`. Never set it as a client-visible variable. See [AI Gateway authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok).
4. Set server-only `CHAT_AI_MODEL` to the Gateway model ID (for example, `google/gemini-2.5-flash-lite` if available to your team), and set `CHAT_AI_ENABLED=true` only in the target environment. Redeploy.
5. Sign in, open Chat Assistant, send a harmless prompt, and check the result. Disable it at any time by removing `CHAT_AI_ENABLED` or changing it to `false`, then redeploy.

The PostgreSQL counters enforce up to 8 requests per user and 80 per deployment database per day across function instances, resetting at 00:00 UTC. Rejected over-limit requests never reach the model provider. Attempts that reach the provider count even if it fails; this prevents retries from bypassing quotas. The SQL file includes an optional housekeeping statement for older counters.

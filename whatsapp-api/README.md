# WhatsApp API bridge for Masarak

This small Node.js service receives WhatsApp Cloud API webhooks, sends each supported incoming text message to an ElevenLabs text conversation, and sends the agent's reply back through WhatsApp. The static site on GitHub Pages cannot host this API; deploy this folder as a separate long-running service with a public HTTPS URL.

Arabic setup walkthrough: [SETUP_AR.md](SETUP_AR.md).

## If your agent is ElevenLabs

ElevenLabs has a native WhatsApp channel. For that route, open **Channels → WhatsApp → Import account**, authorize ElevenLabs in Meta, then assign your agent to the imported number. You do not need to deploy this bridge or manually enter its Verify Token in ElevenLabs. The local Verify Token is only for this custom bridge. Do not connect the same phone number through both routes.

See the [official ElevenLabs WhatsApp setup](https://elevenlabs.io/docs/eleven-agents/whatsapp/getting-started). Numbers already active in the WhatsApp Business app or registered with another provider may not be importable; an existing WhatsApp Business Account created under a Meta developer app is also listed as a limitation.

## ElevenLabs text conversations

Set `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID`. Optionally set `ELEVENLABS_AGENT_BRANCH_ID` to route conversations to a specific agent branch. The bridge creates a text conversation for each WhatsApp sender and reuses it while the process is running. ElevenLabs' create/send conversation endpoints are currently documented as Alpha and may change. Conversation IDs are held in memory, so a service restart starts a fresh agent conversation for each customer. See [AGENT_INSTRUCTIONS_AR.md](AGENT_INSTRUCTIONS_AR.md) for the Arabic customer-service prompt.

## Configure and run

1. Copy `.env.example` to `.env` and fill in the values from your Meta app and WhatsApp Business account. Keep `.env` private; never commit it or paste tokens into the website's HTML or JavaScript.
2. Add the ElevenLabs API key, agent ID, and optional branch ID to the environment. Do not put the API key in website code or chat.
3. Run with Node.js 22 or newer after setting the environment variables: `node server.mjs`.
4. Deploy this directory as a Docker service on a host that supports an always-on Node.js container and HTTPS. Configure all environment variables in the host's secret settings. Use the public `https://.../webhook` URL in Meta. The health endpoint is `/health`.
5. In your Meta developer app, add the WhatsApp webhook callback URL and the same `WHATSAPP_VERIFY_TOKEN`, then subscribe the WhatsApp Business Account to the `messages` field. Use the Meta app secret as `META_APP_SECRET`; the bridge checks Meta's `X-Hub-Signature-256` on every webhook POST.
6. Send a test message to the connected business number and check the service logs for delivery or configuration errors.

## Meta values needed

- `WHATSAPP_ACCESS_TOKEN`: a valid token with permission to send WhatsApp messages.
- `WHATSAPP_PHONE_NUMBER_ID`: the API phone number ID, not the visible telephone number.
- `META_APP_SECRET`: App Secret from the Meta developer app, used to validate webhook signatures.
- `WHATSAPP_VERIFY_TOKEN`: a random secret you choose and enter both here and in Meta's webhook setup.
- `META_GRAPH_API_VERSION`: a currently supported Graph API version for your Meta app.
- `ELEVENLABS_API_KEY`: a private API key entered only in the hosting provider's secret settings.
- `ELEVENLABS_AGENT_ID`: the ElevenLabs agent to answer WhatsApp messages.
- `ELEVENLABS_AGENT_BRANCH_ID`: optional branch ID for the agent configuration to use.

The bridge currently handles incoming text, button, and interactive button/list replies. Other message types are acknowledged but not forwarded. It does not store message contents; conversation IDs and recent message IDs are kept in memory only. The connected Meta account, phone verification, access token, webhook subscription, HTTPS hosting, and ElevenLabs API key must all be configured before end-to-end replies work.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const required = [
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'META_APP_SECRET',
  'ELEVENLABS_API_KEY',
  'ELEVENLABS_AGENT_ID',
];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

const port = Number(process.env.PORT || 3000);
const graphVersion = process.env.META_GRAPH_API_VERSION || 'v27.0';
const maxBodyBytes = 1_000_000;
const conversationByUser = new Map();
const processedMessageIds = new Map();

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBodyBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => tooLarge ? reject(new Error('Request body too large')) : resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function extractText(message) {
  if (message.type === 'text') return message.text?.body || '';
  if (message.type === 'button') return message.button?.text || '';
  if (message.type === 'interactive') {
    return message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || '';
  }
  return '';
}

async function elevenLabsRequest(path, body) {
  const response = await fetch(`https://api.elevenlabs.io${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'xi-api-key': process.env.ELEVENLABS_API_KEY,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Number(process.env.AGENT_TIMEOUT_MS || 25_000)),
  });
  const raw = await response.text();
  let result;
  try { result = raw ? JSON.parse(raw) : {}; } catch { result = {}; }
  if (!response.ok) throw new Error(`ElevenLabs returned HTTP ${response.status}: ${raw.slice(0, 400)}`);
  return result;
}

async function relayToAgent(payload) {
  let conversationId = conversationByUser.get(payload.from);
  if (!conversationId) {
    const agent = { type: 'persisted', agent_id: process.env.ELEVENLABS_AGENT_ID };
    if (process.env.ELEVENLABS_AGENT_BRANCH_ID) agent.branch_id = process.env.ELEVENLABS_AGENT_BRANCH_ID;
    const created = await elevenLabsRequest('/v1/convai/conversations', {
      agent,
      user_id: payload.from,
    });
    if (!created.conversation_id) throw new Error('ElevenLabs did not return a conversation ID');
    conversationId = created.conversation_id;
    conversationByUser.set(payload.from, conversationId);
  }

  const result = await elevenLabsRequest(`/v1/convai/conversations/${encodeURIComponent(conversationId)}/messages`, {
    input: [{
      type: 'user_message',
      content: [{ type: 'text', text: payload.text }],
    }],
  });
  if (result.error) throw new Error(`ElevenLabs agent error: ${result.error.message || result.error.code || 'unknown error'}`);
  if (result.required_actions?.length) throw new Error('ElevenLabs agent is waiting for an unhandled client tool');
  return (result.output || [])
    .filter(item => item.role === 'agent' && typeof item.text === 'string')
    .map(item => item.text.trim())
    .filter(Boolean)
    .join('\n');
}

async function sendWhatsAppText(to, body) {
  const url = `https://graph.facebook.com/${graphVersion}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { body } }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`WhatsApp API returned HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
}

async function processWebhook(payload) {
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const profileById = new Map((value.contacts || []).map(contact => [contact.wa_id, contact.profile?.name || '']));
      for (const message of value.messages || []) {
        const text = extractText(message).trim();
        if (!text || !message.from) continue;
        if (message.id && processedMessageIds.has(message.id)) continue;
        if (message.id) {
          processedMessageIds.set(message.id, Date.now());
          if (processedMessageIds.size > 10_000) {
            const cutoff = Date.now() - 24 * 60 * 60 * 1000;
            for (const [id, seenAt] of processedMessageIds) {
              if (seenAt < cutoff || processedMessageIds.size > 8_000) processedMessageIds.delete(id);
              else break;
            }
          }
        }
        try {
          const reply = await relayToAgent({
            channel: 'whatsapp',
            from: message.from,
            profile_name: profileById.get(message.from) || '',
            text,
            message_id: message.id || '',
            phone_number_id: value.metadata?.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID,
            timestamp: message.timestamp || '',
          });
          if (reply) await sendWhatsAppText(message.from, reply);
        } catch (error) {
          console.error('Message processing failed:', error.message);
        }
      }
    }
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/webhook') {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && safeEqual(token || '', process.env.WHATSAPP_VERIFY_TOKEN)) {
      res.writeHead(200, { 'content-type': 'text/plain' }).end(challenge || '');
    } else {
      res.writeHead(403).end('Forbidden');
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/webhook') {
    let raw;
    try {
      raw = await readBody(req);
    } catch {
      res.writeHead(413).end('Payload too large');
      return;
    }
    const signature = req.headers['x-hub-signature-256'] || '';
    const expected = `sha256=${createHmac('sha256', process.env.META_APP_SECRET).update(raw).digest('hex')}`;
    if (!safeEqual(signature, expected)) {
      res.writeHead(401).end('Invalid signature');
      return;
    }
    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      res.writeHead(400).end('Invalid JSON');
      return;
    }
    res.writeHead(200).end('EVENT_RECEIVED');
    void processWebhook(payload);
    return;
  }

  res.writeHead(404).end('Not found');
});

server.listen(port, '0.0.0.0', () => console.log(`WhatsApp webhook listening on port ${port}`));

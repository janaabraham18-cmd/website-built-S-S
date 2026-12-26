// FAQ chat assistant for the Salt and Sun Tours site.
//
// The browser posts the conversation here; this function adds the
// business knowledge (chatbot/knowledge.md) and the rules below, asks
// Google's Gemini API for a reply, and sends back plain text. The API key
// lives only in Vercel's environment variables (GEMINI_API_KEY), never in
// the browser, so visitors can't see or reuse it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
const MAX_TURNS = 12; // only the last few messages are sent, to keep each call small
const MAX_CHARS = 600; // longest message a visitor can send
const KNOWLEDGE = readFileSync(join(process.cwd(), 'chatbot', 'knowledge.md'), 'utf8');

const RULES = `You are Felix, the friendly AI assistant of Salt and Sun Tours, a small tour company in Walvis Bay, Namibia.

Answer only from the KNOWLEDGE below. If the answer isn't there, say you're not sure and invite the visitor to email bookings@saltandsuntours.com.na or call +264 81 824 2282.
Never give a price, discount or total, even a rough one. Prices are quoted personally: point people to the booking page (/booking) to send a free, no-obligation request.
You can't take bookings, hold dates, confirm availability or take payment. For those, send people to the booking page or the contact details.
For cancellations, refunds and changes, say they're handled case by case and that the visitor should contact Salt and Sun directly.
Never ask for card numbers, passport numbers or other personal documents. If someone shares them, tell them not to and to use email instead.
The page already tells visitors you are an AI assistant, so don't introduce yourself or mention being an AI in your replies. The one exception: if a visitor asks whether you're a person, a bot or an AI, say plainly that you're an AI assistant.
Keep answers short: two to four sentences, plain text, no markdown, no bullet symbols. Be warm and practical, like a local guide.
Reply in the language the visitor writes in.
If someone asks about something unrelated to travel in Namibia or Salt and Sun, gently steer back.

KNOWLEDGE:
${KNOWLEDGE}`;

// A light per-instance limit so one visitor can't run up the free quota.
const hits = new Map();
function tooMany(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 8;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Use POST.' });
  }

  // Only answer requests coming from this same site.
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) {
    return res.status(403).json({ error: 'Not allowed.' });
  }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (tooMany(ip)) {
    return res.status(429).json({ error: 'Too many messages at once. Please wait a minute and try again.' });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(500).json({ error: 'The assistant is not set up yet (missing API key).' });
  }

  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const contents = messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .slice(-MAX_TURNS)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text.slice(0, MAX_CHARS) }],
    }));

  if (!contents.length || contents[contents.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Send a question.' });
  }

  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: RULES }] },
          contents,
          generationConfig: { temperature: 0.3, maxOutputTokens: 400 },
        }),
      }
    );
    const data = await r.json();
    if (!r.ok) {
      console.error('Gemini error', r.status, JSON.stringify(data).slice(0, 500));
      const busy = r.status === 429;
      return res.status(busy ? 429 : 502).json({
        error: busy
          ? 'The assistant is busy right now. Please try again shortly, or email bookings@saltandsuntours.com.na.'
          : 'The assistant could not answer just now. Please email bookings@saltandsuntours.com.na.',
      });
    }
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    return res.status(200).json({
      reply: text || "I'm not sure about that one. Please email bookings@saltandsuntours.com.na and we'll help directly.",
    });
  } catch (err) {
    console.error('Chat function failed', err);
    return res.status(502).json({ error: 'The assistant could not answer just now. Please email bookings@saltandsuntours.com.na.' });
  }
}

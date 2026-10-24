import express from 'express';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// The prompts live HERE, not in the frontend: the browser only sends a
// `kind` + aggregate `facts`, so nobody can use your API key as a free
// general-purpose chatbot, and the key never leaves the server.

const SYSTEM = [
  'You are a careful data analyst writing for readers with no technical background.',
  'Rules: use ONLY the numbers and names present in the data you are given.',
  'Never invent figures, causes, or what a column means beyond its name.',
  'Describe relationships as associations, never as causes.',
  'If a result looks weak or limited (class imbalance, low recall, tiny groups), say so plainly.',
  'Plain text only: no markdown, no asterisks, no bullet characters.',
  'Keep sentences short and concrete.',
].join(' ');

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const strList = (v) => Array.isArray(v) && v.length > 0 && v.every(isStr);

const SPECS = {
  'dataset-summary': {
    build: (f) =>
      'Write a plain-English summary of this dataset for someone who has never seen it.\n' +
      'Return JSON: {"points": [s1, s2, s3, s4]} with exactly 4 short sentences:\n' +
      '1) what the dataset contains (size and column makeup);\n' +
      '2) data quality: missing values and duplicates, and what to do about them;\n' +
      '3) the chosen target column, and whether it suits a yes/no prediction (it does only if it has exactly 2 unique values);\n' +
      '4) one sensible next step.\n' +
      'Dataset facts (JSON): ' + JSON.stringify(f),
    validate: (p) => (p && strList(p.points) ? { points: p.points.slice(0, 5) } : null),
  },

  report: {
    build: (f) => {
      const n = Array.isArray(f.charts) ? f.charts.length : 0;
      return (
        'Write the explanatory text for a data report.\n' +
        'Return JSON: {"narrative": [paragraphs], "chartExplanations": [strings]}.\n' +
        'narrative: 4 to 6 paragraphs of 2-4 sentences each. Paragraph 1: the dataset and how it was cleaned. ' +
        'Paragraph 2: the outcome column and the overall rate. Then the clearest patterns, using "keyFindings" and the charts. ' +
        'If "model" is present, one paragraph on how well it performed, including any weakness the numbers reveal ' +
        '(for example, decent accuracy but very low recall means it rarely finds the positive cases). ' +
        'Last paragraph: sensible takeaways and cautions.\n' +
        `chartExplanations: exactly ${n} entries, in the same order as "charts". Each is 2-3 sentences: what that chart or table shows, and why it matters.\n` +
        'Report facts (JSON): ' + JSON.stringify(f)
      );
    },
    validate: (p) => {
      if (!p || !strList(p.narrative)) return null;
      const ex = Array.isArray(p.chartExplanations) ? p.chartExplanations.map((s) => (isStr(s) ? s : '')) : [];
      return { narrative: p.narrative, chartExplanations: ex };
    },
  },

  'model-insights': {
    build: (f) =>
      'Explain these model results to a non-technical reader.\n' +
      'Return JSON: {"paragraph": string} — one paragraph of 90 to 140 words that covers: which model did best and what accuracy, precision and recall mean in plain words here; ' +
      'which columns influenced it most (say this is association, not proof of cause); and one honest weakness or caution visible in the numbers, with a practical suggestion.\n' +
      'Model facts (JSON): ' + JSON.stringify(f),
    validate: (p) => (p && isStr(p.paragraph) ? { paragraph: p.paragraph } : null),
  },
};

// Tiny per-user limiter so a few clicks (or a bug) can't burn the free quota.
const WINDOW_MS = 60_000;
const MAX_CALLS = 8;
const hits = new Map();
function allow(userId) {
  const now = Date.now();
  const recent = (hits.get(userId) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_CALLS) { hits.set(userId, recent); return false; }
  recent.push(now);
  hits.set(userId, recent);
  return true;
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

async function callGemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw httpError(503, 'Gemini is not configured on the server.');
  // Model names change over time — set GEMINI_MODEL in .env to whatever your
  // AI Studio free tier currently lists, no code change needed.
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            // Generous on purpose: some models spend part of this budget on
            // internal reasoning, and a small cap can cut the answer short.
            maxOutputTokens: 3000,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`Gemini error ${res.status} (model ${model}):`, body.slice(0, 300));
      if (res.status === 429) throw httpError(429, 'Gemini rate limit reached. Try again in a minute.');
      throw httpError(502, 'Gemini request failed.');
    }

    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    if (!text) throw httpError(502, 'Gemini returned an empty response.');
    return text;
  } catch (err) {
    if (err.name === 'AbortError') throw httpError(504, 'Gemini took too long to respond.');
    // Node's fetch throws a TypeError ("fetch failed") when the network call
    // itself fails (DNS, firewall, proxy, offline) — before Google ever replies.
    if (err instanceof TypeError) {
      throw httpError(502, `Could not reach Gemini (${(err.cause && err.cause.code) || 'network error'}). Check internet, DNS, VPN or proxy.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(cleaned); } catch { return null; }
}

// POST /api/ai/generate  { kind, facts }
router.post('/generate', requireAuth, async (req, res) => {
  const { kind, facts } = req.body || {};
  const spec = SPECS[kind];
  if (!spec) return res.status(400).json({ message: 'Unknown AI request kind.' });
  if (!facts || typeof facts !== 'object') return res.status(400).json({ message: 'facts are required.' });
  if (JSON.stringify(facts).length > 30_000) return res.status(413).json({ message: 'Facts payload is too large.' });
  if (!allow(req.userId)) return res.status(429).json({ message: 'Too many AI requests — wait a minute.' });

  try {
    const text = await callGemini(spec.build(facts));
    const result = spec.validate(parseJson(text));
    if (!result) throw httpError(502, 'Gemini returned an unexpected format.');
    res.json({ result });
  } catch (err) {
    // Printed in the backend terminal so failures are never silent.
    console.error(`AI generate (${kind}) failed:`, err.message);
    res.status(err.status || 500).json({ message: err.message || 'AI generation failed.' });
  }
});

export default router;
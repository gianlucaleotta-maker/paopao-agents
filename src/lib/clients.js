import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import Anthropic from '@anthropic-ai/sdk';

export const cfg = {
  shopify: {
    store: process.env.SHOPIFY_STORE,
    token: process.env.SHOPIFY_ADMIN_TOKEN,
    version: process.env.SHOPIFY_API_VERSION || '2024-10',
  },
  pricing: {
    perBottle: parseFloat(process.env.WHOLESALE_PRICE_PER_BOTTLE || '2.40'),
    perCase: parseInt(process.env.BOTTLES_PER_CASE || '12', 10),
    minCases: parseInt(process.env.MIN_ORDER_CASES || '2', 10),
  },
  b2b: {
    enabled: process.env.B2B_NATIVE_ENABLED === 'true',
    caseVariantGid: process.env.SHOPIFY_CASE_VARIANT_GID,
  },
  model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-5',
};

export const db = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { auth: { persistSession: false } }
);

export const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Helper: chiede a Claude un JSON strutturato e lo parsa in sicurezza
export async function askJSON(system, user, maxTokens = 1024) {
  const res = await claude.messages.create({
    model: cfg.model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }],
  });
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const clean = text.replace(/```json|```/g, '').trim();
  try { return JSON.parse(clean); }
  catch { return { _raw: text, _parseError: true }; }
}

// Helper: testo libero da Claude
export async function askText(system, user, maxTokens = 800) {
  const res = await claude.messages.create({
    model: cfg.model, max_tokens: maxTokens, system,
    messages: [{ role: 'user', content: user }],
  });
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
}

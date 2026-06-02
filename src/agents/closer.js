import 'dotenv/config';
import { Resend } from 'resend';
import { db, askText, askJSON, cfg } from '../lib/clients.js';
import { priceForCases } from '../lib/shopify.js';

// ─── CLOSER ──────────────────────────────────────────────────
// Genera e invia il primo contatto personalizzato (email + WhatsApp),
// poi qualifica le risposte e gestisce le obiezioni più comuni.

const resend = new Resend(process.env.RESEND_API_KEY);

const SALES_BRAIN = `Sei il responsabile commerciale di Pào Pào Kombucha, kombucha
artigianale vivo prodotto in Italia (Meda, Brianza), non microfiltrato e non
pastorizzato. Vendi casse da ${cfg.pricing.perCase} bottiglie da 330ml a pub, bar e
locali (B2B on-trade). Punti di forza: prodotto vivo italiano, gusti unici
(Yuzu-Rosmarino, Lemongrass-Zenzero, Alloro-Pepe Rosa, Lavanda-Camomilla, Classico),
alternativa analcolica premium per aperitivi, ottimo margine per il locale.
Tono: professionale ma diretto, mai aggressivo, mai prolisso. Italiano impeccabile.
Niente promesse non mantenibili. Usa le virgole, non i trattini lunghi.`;

const OBJECTIONS = `Gestione obiezioni standard:
- "Margine?": il locale rivende a 5-7€ a bottiglia, costo cassa wholesale molto inferiore.
- "Prodotto vivo, scadenza?": refrigerato dura settimane, rotazione rapida in un bar.
- "Refrigerazione?": basta il frigo bibite esistente.
- "Minimo d'ordine?": ${cfg.pricing.minCases} casse, consegna gestita.
- "Non conosco il brand": campioncini omaggio alla prima consegna, materiale POP.`;

async function draftOutreach(lead, medium) {
  const example = priceForCases(cfg.pricing.minCases);
  const sys = `${SALES_BRAIN}\n${OBJECTIONS}`;
  const user = `Scrivi un primo messaggio di contatto ${medium === 'email' ? 'EMAIL (con oggetto)' : 'WHATSAPP (breve, max 5 righe)'} per questo locale.
Locale: ${lead.name} (${lead.category}), ${lead.city}.
Motivi di fit rilevati: ${JSON.stringify(lead.fit_reasons)}.
Prezzo indicativo cassa minima (${cfg.pricing.minCases} casse): ${example.perCaseEur}€/cassa.
Obiettivo: ottenere risposta e proporre un test di ${cfg.pricing.minCases} casse con campioni omaggio.
${medium === 'email' ? 'Rispondi in JSON: {"subject": "...", "body": "..."}' : 'Rispondi col solo testo del messaggio.'}`;

  if (medium === 'email') return askJSON(sys, user, 700);
  return { body: await askText(sys, user, 400) };
}

async function sendEmail(lead, subject, body) {
  return resend.emails.send({
    from: `${process.env.SENDER_NAME} <${process.env.SENDER_EMAIL}>`,
    to: lead.email, subject, text: body,
  });
}

async function sendWhatsApp(lead, body) {
  const to = (lead.whatsapp || lead.phone || '').replace(/\D/g, '');
  if (!to) throw new Error('numero WhatsApp mancante');
  return fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body } }),
  }).then(r => r.json());
}

// Contatta un singolo lead sul canale disponibile
export async function contactLead(lead) {
  const medium = lead.email ? 'email' : (lead.phone || lead.whatsapp) ? 'whatsapp' : null;
  if (!medium) { console.log(`  skip ${lead.name}: nessun contatto`); return; }

  const msg = await draftOutreach(lead, medium);
  if (medium === 'email') await sendEmail(lead, msg.subject, msg.body);
  else await sendWhatsApp(lead, msg.body);

  await db.from('conversations').insert({
    lead_id: lead.id, medium, direction: 'out',
    body: msg.body, meta: { subject: msg.subject || null },
  });
  await db.from('leads').update({ status: 'contacted', updated_at: new Date() }).eq('id', lead.id);
  console.log(`  contattato ${lead.name} via ${medium}`);
}

// Qualifica una risposta in arrivo e decide il next step
export async function handleReply(lead, inboundText) {
  await db.from('conversations').insert({
    lead_id: lead.id, medium: lead.email ? 'email' : 'whatsapp', direction: 'in', body: inboundText,
  });
  const sys = `${SALES_BRAIN}\n${OBJECTIONS}`;
  const decision = await askJSON(sys,
    `Risposta del locale "${lead.name}": "${inboundText}".
Classifica e proponi azione. JSON:
{"intent":"interested|objection|not_now|not_interested","reply":"testo risposta da inviare","ready_to_order":true|false,"suggested_cases":N}`, 700);

  const statusMap = { interested: 'qualified', objection: 'replied', not_now: 'nurture', not_interested: 'lost' };
  await db.from('leads').update({
    status: statusMap[decision.intent] || 'replied', updated_at: new Date(),
  }).eq('id', lead.id);

  if (decision.ready_to_order) {
    await db.from('tasks').insert({
      lead_id: lead.id, type: 'create_order',
      payload: { cases: decision.suggested_cases || cfg.pricing.minCases },
    });
  }
  return decision;
}

// Batch: contatta i lead "new" con fit_score più alto
export async function runBatch(limit = 10, minScore = 45) {
  const { data: leads } = await db.from('leads')
    .select('*').eq('status', 'new').gte('fit_score', minScore)
    .order('fit_score', { ascending: false }).limit(limit);
  console.log(`CLOSER: contatto ${leads?.length || 0} lead (score >= ${minScore})`);
  for (const lead of leads || []) {
    try { await contactLead(lead); } catch (e) { console.log(`  errore ${lead.name}: ${e.message}`); }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runBatch().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
}

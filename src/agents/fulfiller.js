import 'dotenv/config';
import { db, cfg } from '../lib/clients.js';
import { createDraftOrder, sendDraftInvoice } from '../lib/shopify.js';
import { createCompany, createB2BOrder, sendB2BInvoice } from '../lib/shopifyB2B.js';

// ─── FULFILLER ───────────────────────────────────────────────
// Trasforma un lead qualificato in un ordine wholesale e invia il link di
// pagamento (sempre pagamento immediato, nessun net term).
//
// Strategia su piano Grow:
//   1. Se B2B nativo abilitato -> promuove il lead a Company + location, crea
//      l'ordine sul catalogo wholesale nativo (prezzi B2B gestiti da Shopify).
//   2. Se l'API rifiuta per limiti di piano (planLimited) -> fallback automatico
//      ai Draft Orders REST con sconto volume calcolato lato codice.

// Stima quando il locale dovra riordinare (~6 bottiglie/giorno medio bar)
function nextReorderDate(cases) {
  const bottles = cases * cfg.pricing.perCase;
  const days = Math.max(14, Math.round(bottles / 6));
  return new Date(Date.now() + days * 86400_000);
}

// Percorso A: B2B nativo
async function fulfillNative(lead, cases) {
  let companyId = lead.shopify_company_id;
  let locationId = lead.shopify_location_id;

  // crea la Company solo se non gia promossa
  if (!locationId) {
    const c = await createCompany(lead);
    companyId = c.companyId;
    locationId = c.locationId;
    await db.from('leads').update({
      shopify_company_id: companyId, shopify_location_id: locationId, updated_at: new Date(),
    }).eq('id', lead.id);
  }

  const order = await createB2BOrder({
    companyLocationId: locationId,
    variantId: cfg.b2b.caseVariantGid,
    quantity: cases,
    note: `Lead B2B: ${lead.name} (${lead.city})`,
  });
  await sendB2BInvoice(order.id);
  return { ...order, mode: 'b2b_native', shopify_draft_id: order.id };
}

// Percorso B: Draft Order REST (fallback)
async function fulfillDraft(lead, cases) {
  const order = await createDraftOrder({ lead, cases });
  await sendDraftInvoice(order.id);
  return { ...order, mode: 'draft', shopify_draft_id: String(order.id) };
}

export async function fulfill(leadId, cases) {
  const { data: lead } = await db.from('leads').select('*').eq('id', leadId).single();
  if (!lead) throw new Error('lead non trovato');

  let order;
  if (cfg.b2b.enabled) {
    try {
      order = await fulfillNative(lead, cases);
    } catch (e) {
      if (e.planLimited) {
        console.log(`  B2B nativo non disponibile sul piano, fallback a Draft Order: ${e.message}`);
        order = await fulfillDraft(lead, cases);
      } else {
        throw e;
      }
    }
  } else {
    order = await fulfillDraft(lead, cases);
  }

  const reorderAt = nextReorderDate(cases);
  const { data: row } = await db.from('orders').insert({
    lead_id: leadId, shopify_draft_id: order.shopify_draft_id, order_mode: order.mode,
    cases, total_eur: order.total, invoice_url: order.invoice_url,
    status: 'sent', next_reorder_at: reorderAt,
  }).select().single();

  await db.from('leads').update({ status: 'won', updated_at: new Date() }).eq('id', leadId);
  await db.from('tasks').insert({
    lead_id: leadId, type: 'followup', run_after: reorderAt,
    payload: { kind: 'reorder', last_cases: cases },
  });

  console.log(`FULFILLER [${order.mode}]: ${cases} casse per ${lead.name} -> ${order.total}EUR, invoice inviato. Riordino ~${reorderAt.toISOString().slice(0,10)}`);
  return row;
}

// Processa i task create_order in coda
export async function processOrderQueue() {
  const { data: tasks } = await db.from('tasks')
    .select('*').eq('type', 'create_order').eq('status', 'pending')
    .lte('run_after', new Date().toISOString());
  for (const t of tasks || []) {
    try {
      await fulfill(t.lead_id, t.payload?.cases || cfg.pricing.minCases);
      await db.from('tasks').update({ status: 'done' }).eq('id', t.id);
    } catch (e) {
      console.log(`  errore ordine task ${t.id}: ${e.message}`);
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  processOrderQueue().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
}

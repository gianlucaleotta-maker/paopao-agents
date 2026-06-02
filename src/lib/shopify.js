import { cfg } from './clients.js';

const base = () =>
  `https://${cfg.shopify.store}/admin/api/${cfg.shopify.version}`;

async function shopify(path, method = 'GET', body) {
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: {
      'X-Shopify-Access-Token': cfg.shopify.token,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Shopify ${method} ${path} -> ${res.status}: ${txt}`);
  }
  return res.json();
}

// Calcola il prezzo cassa wholesale con sconti volume
export function priceForCases(cases) {
  const { perBottle, perCase } = cfg.pricing;
  let unit = perBottle;
  if (cases >= 20) unit *= 0.85;       // -15% da 20 casse
  else if (cases >= 10) unit *= 0.90;  // -10% da 10 casse
  else if (cases >= 5) unit *= 0.95;   // -5% da 5 casse
  const perCaseEur = +(unit * perCase).toFixed(2);
  return { perCaseEur, total: +(perCaseEur * cases).toFixed(2), unit: +unit.toFixed(3) };
}

// Crea un Draft Order wholesale -> ritorna { id, invoice_url, total }
// Percorso di fallback: Draft Orders API disponibile su tutti i piani, incluso Grow
export async function createDraftOrder({ lead, cases, note }) {
  const { perCaseEur, total } = priceForCases(cases);
  const payload = {
    draft_order: {
      line_items: [{
        title: `Cassa Pao Pao Kombucha (${cfg.pricing.perCase}x330ml) - wholesale`,
        price: perCaseEur.toFixed(2),
        quantity: cases,
      }],
      customer: lead.email ? { email: lead.email } : undefined,
      email: lead.email || undefined,
      note: note || `Lead B2B: ${lead.name} (${lead.city})`,
      tags: 'wholesale,agent-generated',
      use_customer_default_address: false,
    },
  };
  const { draft_order } = await shopify('/draft_orders.json', 'POST', payload);
  return { id: draft_order.id, invoice_url: draft_order.invoice_url, total };
}

// Invia l'invoice al cliente (link di pagamento Shopify)
export async function sendDraftInvoice(draftId) {
  return shopify(`/draft_orders/${draftId}/send_invoice.json`, 'POST', {
    draft_order_invoice: {},
  });
}

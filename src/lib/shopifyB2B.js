import { cfg } from './clients.js';

// ─── Shopify B2B nativo (GraphQL Admin API) ──────────────────
// Disponibile su Grow da aprile 2026: Company, location, catalogo wholesale.
// NB: la docs API può ancora marcare alcune mutation come "Plus only"; per questo
// ogni funzione segnala l'errore di piano in modo che il chiamante faccia fallback
// ai Draft Orders. Pagamento sempre immediato (nessun net term) per scelta.

const gqlUrl = () =>
  `https://${cfg.shopify.store}/admin/api/${cfg.shopify.version}/graphql.json`;

async function gql(query, variables) {
  const res = await fetch(gqlUrl(), {
    method: 'POST',
    headers: {
      'X-Shopify-Access-Token': cfg.shopify.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) {
    const msg = JSON.stringify(json.errors);
    const err = new Error(`Shopify GraphQL: ${msg}`);
    // segnala il caso "funzione non disponibile sul piano" per il fallback
    if (/Plus|not available|ACCESS_DENIED|not enabled/i.test(msg)) err.planLimited = true;
    throw err;
  }
  return json.data;
}

// Errore strutturato dalle userErrors di una mutation
function checkUserErrors(payload, label) {
  const ue = payload?.userErrors || [];
  if (ue.length) {
    const err = new Error(`${label}: ${ue.map(e => `${e.field}=${e.message}`).join('; ')}`);
    if (ue.some(e => /Plus|plan|not available/i.test(e.message || ''))) err.planLimited = true;
    throw err;
  }
}

const COMPANY_CREATE = `
mutation companyCreate($input: CompanyCreateInput!) {
  companyCreate(input: $input) {
    company {
      id name externalId
      locations(first: 1) { edges { node { id name } } }
      mainContact { id customer { id email } }
    }
    userErrors { field message code }
  }
}`;

// Crea una Company B2B con location e contatto. Ritorna {companyId, locationId}.
// lead deve avere: name, email, address, city. shippingAddress completo è
// obbligatorio se billingSameAsShipping=true (altrimenti Shopify dà Invalid input).
export async function createCompany(lead) {
  const shippingAddress = {
    firstName: 'Ufficio',
    lastName: 'Acquisti',
    address1: lead.address || 'Indirizzo da confermare',
    city: lead.city || 'Milano',
    countryCode: 'IT',
    zip: lead.zip || '20100',
  };
  const input = {
    company: { name: lead.name, externalId: String(lead.id) },
    companyLocation: {
      name: `${lead.name} - sede`,
      shippingAddress,
      billingSameAsShipping: true,
    },
    companyContact: lead.email
      ? { email: lead.email, firstName: 'Referente', lastName: lead.name.slice(0, 40) }
      : undefined,
  };
  const data = await gql(COMPANY_CREATE, { input });
  checkUserErrors(data.companyCreate, 'companyCreate');
  const company = data.companyCreate.company;
  const locationId = company.locations?.edges?.[0]?.node?.id || null;
  return { companyId: company.id, locationId, contactId: company.mainContact?.id || null };
}

const DRAFT_FOR_LOCATION = `
mutation draftOrderCreate($input: DraftOrderInput!) {
  draftOrderCreate(input: $input) {
    draftOrder { id invoiceUrl totalPrice }
    userErrors { field message }
  }
}`;

// Crea un draft order AGGANCIATO alla company location, così applica il catalogo
// wholesale e i prezzi B2B nativi. Pagamento immediato (paymentTermsTemplateId omesso).
export async function createB2BOrder({ companyLocationId, variantId, quantity, note }) {
  const input = {
    purchasingEntity: { companyLocationId },
    lineItems: [{ variantId, quantity }],
    note: note || 'Ordine wholesale B2B',
    tags: ['wholesale', 'agent-generated', 'b2b-native'],
  };
  const data = await gql(DRAFT_FOR_LOCATION, { input });
  checkUserErrors(data.draftOrderCreate, 'draftOrderCreate(B2B)');
  const o = data.draftOrderCreate.draftOrder;
  return { id: o.id, invoice_url: o.invoiceUrl, total: parseFloat(o.totalPrice) };
}

// Invia l'invoice (link pagamento) per un draft order GraphQL
const SEND_INVOICE = `
mutation draftOrderInvoiceSend($id: ID!) {
  draftOrderInvoiceSend(id: $id) { draftOrder { id } userErrors { field message } }
}`;
export async function sendB2BInvoice(draftOrderId) {
  const data = await gql(SEND_INVOICE, { id: draftOrderId });
  checkUserErrors(data.draftOrderInvoiceSend, 'draftOrderInvoiceSend');
  return true;
}

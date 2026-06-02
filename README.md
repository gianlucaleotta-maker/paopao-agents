# Pào Pào Kombucha — Sales Agents Pipeline

Macchina di vendita ad agenti virtuali per Pào Pào Kombucha. Vende casse di kombucha
a **Pub/Bar (B2B)** e **privati (D2C)** appoggiandosi allo store Shopify esistente
(piano **Grow**, con funzioni B2B native + fallback **Draft Orders API**).

## Architettura

```
              ┌─────────────────────────────────────────────┐
              │            DASHBOARD (Next.js)              │
              │   pipeline, lead, ordini, KPI, approvazioni │
              └───────────────────┬─────────────────────────┘
                                  │
        ┌──────────────┬──────────┴───────────┬──────────────┐
        ▼              ▼                      ▼              ▼
   ┌─────────┐   ┌───────────┐         ┌─────────────┐  ┌──────────┐
   │ HUNTER  │──▶│  CLOSER   │────────▶│  FULFILLER  │  │ Supabase │
   │ trova   │   │ contatta  │         │ ordini      │  │  (CRM +  │
   │ locali  │   │ email/WA  │         │ Shopify     │  │  datastore)
   └─────────┘   └───────────┘         └─────────────┘  └──────────┘
        │              │                      │
   Google Places   Resend +              Shopify Admin API
   / OSM           WhatsApp Cloud         (Draft Orders)
```

## I tre agenti

### 1. HUNTER — Lead generation geo-targetizzata
Interroga Google Places (o OpenStreetMap/Overpass come fallback gratuito) per trovare
pub, bar, bistrot, ristoranti in un raggio. Arricchisce ogni lead con un **fit score**
(0-100) calcolato da segnali pro-kombucha: locale healthy/bio/brunch, presenza di
craft beer, dehors, fascia di prezzo, rating. Deduplica contro Supabase.

### 2. CLOSER — Outreach e qualifica conversazionale
Genera messaggi personalizzati (LLM) per email (Resend) e WhatsApp (Cloud API),
gestisce le risposte, qualifica il lead, risponde alle obiezioni più comuni
(margine, scadenza prodotto vivo, refrigerazione, minimo d'ordine). Quando il lead
è caldo → passa al FULFILLER.

### 3. FULFILLER — Ordini e riordino automatico
Promuove il lead a **Company B2B** nativa e crea l'ordine sul catalogo wholesale
(prezzi gestiti da Shopify). Se l'API rifiuta per limiti di piano, fa fallback
automatico a un **Draft Order** con sconto volume calcolato lato codice. Genera
l'invoice_url (link di pagamento immediato) e schedula i follow-up di riordino in
base al sell-through stimato.

## Stack & costi (budget basso)

| Componente        | Servizio                    | Costo iniziale          |
|-------------------|-----------------------------|-------------------------|
| App/orchestrazione| Next.js + Vercel            | €0 (hobby) → €20/mese    |
| DB / CRM          | Supabase                    | €0 (free tier)           |
| Email             | Resend                      | €0 (3k/mese) → €20       |
| WhatsApp          | Meta WhatsApp Cloud API     | €0 + costo conversazioni |
| Lead data         | OSM/Overpass gratis, Places a consumo | €0 → ~€20         |
| LLM               | Claude API a consumo        | ~€10-40/mese             |
| Ordini            | Shopify (già attivo)        | incluso                  |
| **Totale**        |                             | **~€0-150/mese**         |

## Setup
```bash
npm install
cp config/.env.example .env
# compila le chiavi
npm run migrate        # crea le tabelle Supabase
npm run hunter -- --city "Milano" --radius 5000
npm run dev            # dashboard su localhost:3000
```

Vedi `config/.env.example` per tutte le variabili.

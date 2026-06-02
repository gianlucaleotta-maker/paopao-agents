# Sviluppare con Cursor

Il progetto include un layer `.cursor/rules/` che dà a Cursor il contesto completo
(architettura, vincolo Shopify Grow, convenzioni, dominio kombucha). Tre file:

- `00-project.mdc`, sempre attivo: cosa è il progetto e architettura a 3 agenti.
- `10-conventions.mdc`, sempre attivo: stile codice, ES modules, virgole non em-dash.
- `20-domain.mdc`, su richiesta: conoscenza kombucha e compliance (richiamalo con
  `@20-domain` in chat quando lavori sui pitch del CLOSER).

## Workflow consigliato in Cursor

1. **Apri la cartella** `paopao-agents` in Cursor. Le regole vengono caricate da sole.
2. **Setup**: `npm install`, poi copia `config/.env.example` in `.env` e compila.
3. **Crea le tabelle**: incolla `src/lib/schema.sql` nel SQL Editor di Supabase.
4. **Primo test HUNTER** (gratis, senza chiavi Places):
   `npm run hunter -- --city "Milano" --radius 4000`
5. **Itera con Cursor Composer** (Cmd+I): chiedi modifiche tipo
   "aggiungi un secondo gusto nel pitch del closer" e Cursor rispetterà le regole.

## Prompt utili da dare a Cursor
- "Aggiungi un webhook Next.js in `src/api/` che riceve le risposte WhatsApp in arrivo
  e chiama `handleReply` del closer." (Cursor sa già dove e come, grazie alle regole.)
- "Scrivi il file `vercel.json` con un cron che lancia l'orchestrator ogni mattina."
- "Genera la pagina dashboard in `src/dashboard/` che mostra leads per fit_score e
  stato della pipeline, leggendo da Supabase."

## Shopify B2B: mantieni sempre il doppio percorso
Lo store è su **piano Grow**. Da aprile 2026 le funzioni B2B native (Company,
cataloghi wholesale via Markets, prezzi a volume, quantity rules) sono disponibili
anche su Grow. Il FULFILLER usa quindi una strategia a due percorsi:

1. **B2B nativo** (`src/lib/shopifyB2B.js`, GraphQL): percorso primario, promuove il
   lead a Company e crea l'ordine sul catalogo wholesale.
2. **Fallback Draft Order** (`src/lib/shopify.js`, REST): scatta quando l'API rifiuta
   per limiti di piano, innescato dal flag `err.planLimited`.

Non rimuovere il fallback né il flag `err.planLimited`: alcune mutation restano marcate
"Plus only" nonostante il rollout, quindi il doppio percorso è obbligatorio.
Prerequisito B2B nativo: lo store deve usare "new Shopify Markets" (verificare in admin).
Scelta di prodotto: **pagamento sempre immediato, nessun net term** (zero rischio credito).

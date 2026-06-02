import 'dotenv/config';
import { hunt } from './hunter.js';
import { runBatch } from './closer.js';
import { processOrderQueue } from './fulfiller.js';
import { db } from '../lib/clients.js';

// ─── ORCHESTRATOR ────────────────────────────────────────────
// Esegue un ciclo completo della pipeline. Pensato per girare schedulato
// (Vercel Cron / GitHub Actions) p.es. 1-2 volte al giorno.

async function processReorders() {
  const { data: tasks } = await db.from('tasks')
    .select('*, leads(*)').eq('type', 'followup').eq('status', 'pending')
    .lte('run_after', new Date().toISOString());
  for (const t of tasks || []) {
    await db.from('tasks').insert({
      lead_id: t.lead_id, type: 'send_outreach',
      payload: { kind: 'reorder', last_cases: t.payload?.last_cases },
    });
    await db.from('tasks').update({ status: 'done' }).eq('id', t.id);
    console.log(`  riordino schedulato per lead ${t.lead_id}`);
  }
}

export async function runCycle({ city, radius } = {}) {
  console.log('═══ PIPELINE CYCLE ═══', new Date().toISOString());
  if (city) await hunt({ city, radius });   // 1. trova nuovi locali
  await runBatch();                          // 2. contatta i migliori
  await processOrderQueue();                 // 3. evadi ordini pronti
  await processReorders();                   // 4. gestisci riordini dovuti
  console.log('═══ CYCLE DONE ═══\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const ci = args.indexOf('--city');
  const city = ci >= 0 ? args[ci + 1] : undefined;
  const ri = args.indexOf('--radius');
  const radius = ri >= 0 ? parseInt(args[ri + 1], 10) : 5000;
  runCycle({ city, radius }).then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
}

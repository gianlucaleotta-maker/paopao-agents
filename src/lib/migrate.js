import 'dotenv/config';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { db } from './clients.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Supabase non espone exec SQL via client JS: applica schema.sql dal SQL Editor
// del dashboard Supabase, oppure via `psql`. Questo script verifica solo la
// connessione e che le tabelle attese esistano.
const EXPECTED = ['leads', 'conversations', 'orders', 'tasks'];

async function main() {
  console.log('Verifico connessione Supabase e tabelle...\n');
  for (const t of EXPECTED) {
    const { error } = await db.from(t).select('id').limit(1);
    if (error) {
      console.log(`  [MANCANTE] ${t} — ${error.message}`);
    } else {
      console.log(`  [OK]       ${t}`);
    }
  }
  const sqlPath = join(__dirname, 'schema.sql');
  console.log(`\nSe mancano tabelle, incolla questo file nel SQL Editor di Supabase:\n  ${sqlPath}`);
  console.log(readFileSync(sqlPath, 'utf8').slice(0, 120) + '...');
}

main().catch(e => { console.error(e); process.exit(1); });

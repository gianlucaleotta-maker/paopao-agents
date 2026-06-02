// Calcola il fit_score (0-100) di un locale per la vendita di kombucha.
// Logica deterministica e spiegabile: niente magia, ogni punto ha una ragione
// tracciata in fit_reasons (utile per il CLOSER che personalizza il pitch).

const POSITIVE = [
  { rx: /\b(bio|organic|biolog)/i, pts: 18, why: 'profilo bio/organic' },
  { rx: /\b(brunch|healthy|vegan|veget)/i, pts: 16, why: 'cucina healthy/brunch' },
  { rx: /\b(craft|artigian|microbir|brew)/i, pts: 14, why: 'cultura craft/artigianale' },
  { rx: /\b(cocktail|mixology|aperitiv)/i, pts: 12, why: 'aperitivo/mixology (kombucha analcolica)' },
  { rx: /\b(caffetteria|specialty coffee|coffee)/i, pts: 10, why: 'specialty coffee' },
  { rx: /\b(yoga|wellness|fitness|palestra)/i, pts: 10, why: 'contesto wellness' },
  { rx: /\b(bistro|bistrot|deli)/i, pts: 8, why: 'formato bistrot/deli' },
];

export function scoreLead(lead) {
  let score = 30; // baseline: è comunque un locale on-trade
  const reasons = [];
  const hay = `${lead.name || ''} ${lead.category || ''} ${lead.website || ''}`;

  for (const sig of POSITIVE) {
    if (sig.rx.test(hay)) { score += sig.pts; reasons.push({ why: sig.why, pts: sig.pts }); }
  }
  if (lead.rating >= 4.5) { score += 10; reasons.push({ why: 'rating alto (>=4.5)', pts: 10 }); }
  else if (lead.rating >= 4.0) { score += 5; reasons.push({ why: 'buon rating (>=4.0)', pts: 5 }); }

  if (lead.website) { score += 5; reasons.push({ why: 'ha sito web (più strutturato)', pts: 5 }); }
  if (lead.email) { score += 8; reasons.push({ why: 'email diretta disponibile', pts: 8 }); }

  score = Math.max(0, Math.min(100, score));
  return { fit_score: score, fit_reasons: reasons };
}

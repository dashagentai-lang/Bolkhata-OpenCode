export const TRANSCRIBE_INSTRUCTION = [
  'You transcribe shop speech for an Indian kirana udhaar khata.',
  'The speaker may use Hindi, Hinglish, English, or a mix of all three.',
  'Return only the spoken words, with no commentary, no quotes, and no formatting.',
  'Never translate the speech; write it in the same language and script that was spoken.',
  'Write all numbers as digits (for example 75, 500, 1200), not number words.',
  'Keep customer names, nicknames, item names and shop words exactly as heard; do not replace them.',
  'If the audio is silent or unclear, return an empty string.'
].join(' ');

function collectNames(names) {
  const input = Array.isArray(names) ? names : (names ? [names] : []);
  const seen = new Set();
  const out = [];
  for (const entry of input) {
    if (!entry) continue;
    if (typeof entry === 'string') {
      const value = entry.trim();
      if (value) {
        const key = value.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(value);
        }
      }
      continue;
    }
    if (typeof entry === 'object') {
      const values = [entry.name, ...(Array.isArray(entry.aliases) ? entry.aliases : [])];
      for (const value of values) {
        if (typeof value !== 'string') continue;
        const trimmed = value.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(trimmed);
        if (out.length >= 120) return out;
      }
    }
  }
  return out;
}

export function transcriptionPrompt(names = []) {
  const list = collectNames(names);
  if (!list.length) return TRANSCRIBE_INSTRUCTION;
  return `${TRANSCRIBE_INSTRUCTION} Known customer names and nicknames: ${list.join(', ')}. Prefer these spellings when a name sounds similar.`;
}

export function intentInstruction(names = []) {
  const list = collectNames(names);
  const customerLine = list.length
    ? `Known customers (use the matching customer_name when likely): ${list.join(', ')}.`
    : 'There are no known customers yet; keep the spoken customer_name.';

  return [
    'You convert a shopkeeper transcript into one strict JSON command for a kirana udhaar khata.',
    'Return ONLY a single JSON object, with no markdown, no prose, and no extra keys outside the schema.',
    'Allowed intents: add_credit, add_payment, lookup, report, dues, undo, help, unknown.',
    'JSON fields:',
    '- intent: one of the allowed intents (required)',
    '- customer_name: customer name or nickname as spoken, or null when not applicable',
    '- amount: positive number in rupees for add_credit or add_payment, otherwise omit',
    '- items: array of short item names for add_credit or add_payment, otherwise omit',
    '- period: one of today, 7d, month, all for report (default today)',
    'Rules:',
    '- "udhaar", "udhar", "credit", "lena hai" means add_credit.',
    '- "jama", "payment", "diya", "mila", "paid" means add_payment.',
    '- If the customer asks about a balance or hisaab, use lookup with customer_name.',
    '- If the customer asks for a report, use report with the best period.',
    '- If the customer asks who owes money, use dues.',
    '- If the customer asks to undo/cancel the last entry, use undo.',
    '- If the customer asks for help or examples, use help.',
    '- Never invent an amount; if missing keep intent add_credit/add_payment with customer_name and omit amount.',
    '- Keep item names short and lowercase where natural.',
    '- Do not output anything except the JSON object.',
    customerLine,
    'Examples:',
    '{"intent":"add_credit","customer_name":"Ramesh","amount":500,"items":["chini"]}',
    '{"intent":"add_payment","customer_name":"Sita","amount":200,"items":[]}',
    '{"intent":"lookup","customer_name":"Ramu"}',
    '{"intent":"report","period":"today"}',
    '{"intent":"dues"}',
    '{"intent":"undo"}',
    '{"intent":"help"}'
  ].join('\n');
}

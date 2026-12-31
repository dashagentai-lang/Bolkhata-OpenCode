import {
  normalizeText,
  tokenize,
  findAmount,
  isNumberToken,
  CREDIT_WORDS,
  PAYMENT_WORDS,
  STRONG_CREDIT_WORDS,
  STRONG_PAYMENT_WORDS,
  GENERIC_PAYMENT_WORDS,
  STOP_WORDS,
  FILLER_WORDS,
  QUANTITY_WORDS,
  HONORIFICS
} from './normalize.js';

export const HINTS = Object.freeze({
  ambiguous_customer: 'More than one customer matches the spoken name; ask the shopkeeper to pick one.',
  two_customers: 'The sentence mentions two different customers; ask which one to use.',
  invalid_amount: 'An amount was found but it is not a valid positive number.',
  missing_amount: 'No amount was spoken for this credit or payment.',
  no_customer: 'No plausible customer name was found in the sentence.',
  no_such_customer: 'The customer asked for does not exist in the roster.',
  new_customer: 'No roster customer matched; the spoken name can be used to create a new customer.',
  empty: 'The transcript was empty.',
  unknown: 'The sentence did not match any supported intent.'
});

export const AI_ALLOWED_INTENTS = ['add_credit', 'add_payment', 'lookup', 'report', 'dues', 'undo', 'help', 'unknown'];
Object.defineProperty(AI_ALLOWED_INTENTS, 'has', {
  value: (value) => AI_ALLOWED_INTENTS.includes(value),
  enumerable: false
});

const VALID_PERIODS = ['today', '7d', 'month', 'all'];
const EPSILON = 0.001;

const RELATIONAL_MARKERS = new Set([
  'ko', 'se', 'ne', 'ka', 'ki', 'ke', 'par', 'me', 'mein',
  'को', 'से', 'ने', 'का', 'की', 'के', 'पर', 'में'
]);

const UNDO_TOKEN_WORDS = new Set([
  'undo', 'galti', 'गलती', 'hatao', 'hata', 'delete', 'remove', 'हटाओ', 'हटा',
  'डिलीट', 'मिटाओ', 'pichhli', 'pichla', 'previous', 'last', 'पिछली',
  'पिछला', 'आखिरी', 'आख़िरी'
]);

const HELP_WORDS = new Set([
  'help', 'madad', 'sahayata', 'guide', 'commands',
  'मदद', 'सहायता', 'गाइड'
]);

const DUES_WORDS = new Set([
  'dues', 'due', 'pending', 'बकाया', 'बाकी'
]);

const LOOKUP_WORDS = new Set([
  'balance', 'balence', 'hisaab', 'hisab', 'khata', 'khaata', 'statement',
  'बैलेंस', 'हिसाब', 'खाता', 'स्टेटमेंट'
]);

const QUESTION_WORDS = new Set([
  'kitna', 'kitne', 'kitni', 'kitno', 'kya', 'kahan', 'kab', 'kaun', 'kis',
  'koun', 'kon', 'how', 'what', 'who',
  'कितना', 'कितने', 'कितनी', 'क्या', 'कहाँ', 'कब', 'कौन', 'किस'
]);

const PERIOD_TODAY = new Set(['aaj', 'today', 'आज']);
const PERIOD_WEEK = new Set(['hafta', 'hafte', 'week', 'weeks', 'saptah', 'हफ्ता', 'हफ्ते', 'सप्ताह']);
const PERIOD_MONTH = new Set(['month', 'months', 'mahina', 'mahine', 'mas', 'महीना', 'महीने', 'माह']);
const PERIOD_ALL = new Set(['all', 'sab', 'total', 'pura', 'poora', 'सब', 'कुल', 'पूरा']);

const DIRECTION_NOISE = new Set([
  ...CREDIT_WORDS,
  ...PAYMENT_WORDS,
  ...FILLER_WORDS,
  ...QUESTION_WORDS,
  ...LOOKUP_WORDS,
  ...DUES_WORDS,
  ...HELP_WORDS,
  ...PERIOD_TODAY,
  ...PERIOD_WEEK,
  ...PERIOD_MONTH,
  ...PERIOD_ALL,
  ...QUANTITY_WORDS,
  ...STOP_WORDS
]);

const NAME_NOISE = new Set([
  ...DIRECTION_NOISE,
  ...UNDO_TOKEN_WORDS,
  'udi', 'udhaar', 'udhar', 'likho', 'likh', 'lagao', 'dikhao', 'batao',
  'report', 'dues', 'balance', 'hisaab', 'kitna', 'kaun', 'kis', 'kya',
  'lena', 'dena', 'diya', 'diye', 'jama', 'paid', 'payment', 'credit',
  'रिपोर्ट', 'बैलेंस', 'हिसाब', 'कितना', 'कौन', 'किस', 'क्या'
]);

function hasPhrase(tokens, phrase) {
  if (!phrase.length || tokens.length < phrase.length) return false;
  for (let i = 0; i <= tokens.length - phrase.length; i += 1) {
    let matched = true;
    for (let j = 0; j < phrase.length; j += 1) {
      if (tokens[i + j] !== phrase[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function phoneticKey(token) {
  let raw = String(token ?? '').trim().toLowerCase();
  if (!raw) return '';
  if (/[\u0900-\u097F]/.test(raw)) {
    return raw.normalize('NFC').replace(/[^\u0900-\u097F\p{M}\p{N}]/gu, '');
  }
  raw = raw.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  let s = raw.replace(/[^a-z0-9]/g, '');
  s = s.replace(/aa+/g, 'a');
  s = s.replace(/ee+/g, 'i');
  s = s.replace(/ii+/g, 'i');
  s = s.replace(/oo+/g, 'u');
  s = s.replace(/uu+/g, 'u');
  s = s.replace(/ph/g, 'f');
  s = s.replace(/v/g, 'w');
  s = s.replace(/z/g, 'j');
  s = s.replace(/q/g, 'k');
  s = s.replace(/x/g, 'ks');
  s = s.replace(/sh/g, 's');
  s = s.replace(/chh/g, 'ch');
  s = s.replace(/([a-z])\1+/g, '$1');
  return s;
}

function tokenKeys(tokens) {
  return tokens.map(phoneticKey);
}

function normalizeRoster(roster) {
  if (!Array.isArray(roster)) return [];
  return roster.filter((item) => item && typeof item === 'object');
}

function aliasList(customer) {
  if (Array.isArray(customer.aliases)) return customer.aliases.filter((alias) => String(alias ?? '').trim());
  if (typeof customer.aliases === 'string') {
    return customer.aliases.split(',').map((part) => part.trim()).filter(Boolean);
  }
  return [];
}

function bestAlignment(spokenKeys, phraseKeys) {
  if (!phraseKeys.length || !spokenKeys.length) return null;
  let best = null;
  const joinedPhrase = phraseKeys.join('');

  for (let s = 0; s < spokenKeys.length; s += 1) {
    if (phraseKeys.length > 1 && spokenKeys[s] && spokenKeys[s] === joinedPhrase) {
      const score = phraseKeys.length * 100 + 50 + 20 + 2;
      if (!best || score > best.score) {
        best = {
          start: s,
          end: s + 1,
          length: phraseKeys.length,
          phraseLength: phraseKeys.length,
          full: true,
          score
        };
      }
    }
    for (let p = 0; p < phraseKeys.length; p += 1) {
      let k = 0;
      while (
        s + k < spokenKeys.length
        && p + k < phraseKeys.length
        && spokenKeys[s + k]
        && spokenKeys[s + k] === phraseKeys[p + k]
      ) {
        k += 1;
      }
      if (k === 0) continue;
      const full = k === phraseKeys.length;
      const score = k * 100
        + (full ? 50 : 0)
        + Math.round((k / phraseKeys.length) * 20)
        + (p === 0 ? 2 : 0);
      if (!best || score > best.score || (score === best.score && s < best.start)) {
        best = {
          start: s,
          end: s + k,
          length: k,
          phraseLength: phraseKeys.length,
          full,
          score
        };
      }
    }
  }
  return best;
}

function rangeIndexes(alignment) {
  const list = [];
  for (let i = alignment.start; i < alignment.end; i += 1) list.push(i);
  return list;
}

function matchCustomer(customer, spokenKeys, tokens) {
  const phrases = [];
  const name = String(customer.name ?? '').trim();
  if (name) {
    const keys = tokenKeys(tokenize(name));
    if (keys.length) phrases.push({ source: 'name', phrase: name, keys });
  }
  for (const alias of aliasList(customer)) {
    const keys = tokenKeys(tokenize(alias));
    if (keys.length) phrases.push({ source: 'alias', phrase: alias, keys });
  }

  let bestPrimary = null;
  for (const entry of phrases) {
    const align = bestAlignment(spokenKeys, entry.keys);
    if (!align) continue;
    const candidate = { ...entry, align };
    if (
      !bestPrimary
      || align.score > bestPrimary.align.score
      || (align.score === bestPrimary.align.score && align.length > bestPrimary.align.length)
      || (align.score === bestPrimary.align.score && entry.source === 'name' && bestPrimary.source !== 'name')
    ) {
      bestPrimary = candidate;
    }
  }

  const note = String(customer.note ?? '').trim();
  let bestNote = null;
  if (note) {
    const noteKeys = tokenKeys(tokenize(note));
    if (noteKeys.length) {
      const align = bestAlignment(spokenKeys, noteKeys);
      if (align) {
        const score = align.length * 60
          + (align.full ? 30 : 0)
          + Math.round((align.length / align.phraseLength) * 10);
        bestNote = {
          source: 'note',
          phrase: note,
          keys: noteKeys,
          align,
          score
        };
      }
    }
  }

  if (!bestPrimary && !bestNote) return null;

  const matchedBy = bestPrimary ? bestPrimary.source : 'note';
  const score = (bestPrimary ? bestPrimary.align.score : 0) + (bestNote ? bestNote.score : 0);
  const matchedIndexes = new Set();
  if (bestPrimary) {
    for (const index of rangeIndexes(bestPrimary.align)) matchedIndexes.add(index);
  }
  if (bestNote) {
    for (const index of rangeIndexes(bestNote.align)) matchedIndexes.add(index);
  }
  const indexes = [...matchedIndexes].sort((a, b) => a - b);
  if (!indexes.length) return null;
  const span = { start: indexes[0], end: indexes[indexes.length - 1] + 1 };

  return {
    id: customer.id,
    customer,
    name: customer.name,
    aliases: aliasList(customer),
    note: String(customer.note ?? ''),
    balance: Number.isFinite(Number(customer.balance)) ? Number(customer.balance) : 0,
    lastActivityAt: customer.lastActivityAt ?? null,
    score,
    primaryScore: bestPrimary ? bestPrimary.align.score : 0,
    noteScore: bestNote ? bestNote.score : 0,
    matchedBy,
    matchedIndexes: indexes,
    matchedSpans: [
      ...(bestPrimary ? [{ start: bestPrimary.align.start, end: bestPrimary.align.end }] : []),
      ...(bestNote ? [{ start: bestNote.align.start, end: bestNote.align.end }] : [])
    ],
    span,
    matchedText: indexes.map((index) => tokens[index]).join(' '),
    phrases
  };
}

/** Match spoken tokens against roster names, aliases and notes; returns sorted match objects with scores and spans. */
export function matchCustomers(tokens, roster = []) {
  const list = Array.isArray(tokens) ? tokens : tokenize(tokens);
  if (!list.length) return [];
  const spokenKeys = tokenKeys(list);
  const items = normalizeRoster(roster);
  const matches = [];
  for (const customer of items) {
    const match = matchCustomer(customer, spokenKeys, list);
    if (match) matches.push(match);
  }
  matches.sort((a, b) => (b.score - a.score)
    || ((b.span.end - b.span.start) - (a.span.end - a.span.start))
    || String(a.name ?? '').localeCompare(String(b.name ?? '')));
  return matches;
}

function spansDisjoint(a, b) {
  return a.end <= b.start || b.end <= a.start;
}

function spanContains(outer, inner) {
  return outer.start <= inner.start && inner.end <= outer.end;
}

function selectMentions(matches) {
  const sorted = (Array.isArray(matches) ? matches : [])
    .filter(Boolean)
    .slice()
    .sort((a, b) => (b.score - a.score) || ((b.span.end - b.span.start) - (a.span.end - a.span.start)));
  const kept = [];
  for (const match of sorted) {
    let shadowed = false;
    for (const winner of kept) {
      if (winner.id === match.id) continue;
      if (winner.score > match.score + EPSILON && spanContains(winner.span, match.span)) {
        shadowed = true;
        break;
      }
    }
    if (!shadowed) kept.push(match);
  }
  return kept;
}

function mentionsAreDisjoint(mentions) {
  if (mentions.length < 2) return false;
  for (let i = 0; i < mentions.length; i += 1) {
    for (let j = i + 1; j < mentions.length; j += 1) {
      if (spansDisjoint(mentions[i].span, mentions[j].span)) return true;
    }
  }
  return false;
}

function toCandidate(match) {
  return {
    id: match.id,
    name: match.name,
    aliases: match.aliases,
    balance: match.balance,
    note: match.note
  };
}

/** Pick the unique top customer, or report ambiguous_customer / two_customers from match results. */
export function pickCustomer(matches) {
  const list = Array.isArray(matches) ? matches.filter(Boolean) : [];
  if (!list.length) {
    return {
      status: 'none',
      customer: null,
      match: null,
      matches: [],
      candidates: [],
      ambiguous: false
    };
  }
  const mentions = selectMentions(list);
  if (mentions.length > 1) {
    const disjoint = mentionsAreDisjoint(mentions);
    if (disjoint) {
      return {
        status: 'two_customers',
        customer: null,
        match: null,
        matches: mentions,
        candidates: mentions.map(toCandidate),
        ambiguous: true,
        hint: 'two_customers'
      };
    }
    const topScore = Math.max(...mentions.map((match) => match.score));
    const top = mentions.filter((match) => Math.abs(match.score - topScore) <= EPSILON);
    return {
      status: 'ambiguous',
      customer: null,
      match: null,
      matches: top,
      candidates: top.map(toCandidate),
      ambiguous: true,
      hint: 'ambiguous_customer'
    };
  }
  const match = mentions[0];
  return {
    ...match,
    status: 'matched',
    customer: match.customer,
    match,
    matches: [match],
    candidates: [toCandidate(match)],
    ambiguous: false
  };
}

function detectPeriod(tokens, normalized) {
  const set = new Set(tokens);
  if (hasPhrase(tokens, ['all', 'time']) || hasPhrase(tokens, ['all', 'report']) || hasPhrase(tokens, ['सब', 'का']) || hasPhrase(tokens, ['सब', 'रिपोर्ट'])) {
    return 'all';
  }
  if (tokens.some((token) => PERIOD_ALL.has(token))) return 'all';
  if (tokens.some((token) => PERIOD_MONTH.has(token))) return 'month';
  if (tokens.some((token) => PERIOD_WEEK.has(token))) return '7d';
  for (const phrase of [
    ['7', 'din'], ['7', 'days'], ['7', 'दिन'], ['seven', 'days'],
    ['saat', 'din'], ['सात', 'दिन'], ['7', 'दिनों'], ['७', 'दिन']
  ]) {
    if (hasPhrase(tokens, phrase)) return '7d';
  }
  if (/7\s*(?:din|days|दिन)/.test(normalized)) return '7d';
  if (tokens.some((token) => PERIOD_TODAY.has(token))) return 'today';
  if (set.has('din') && /7/.test(normalized)) return '7d';
  return null;
}

function isUndo(tokens, normalized) {
  const set = new Set(tokens);
  if (set.has('undo')) return true;
  if (hasPhrase(tokens, ['galti', 'ho', 'gayi']) || hasPhrase(tokens, ['गलती', 'हो', 'गई'])) return true;
  if ((set.has('galti') || set.has('गलती')) && (set.has('wapas') || set.has('वापस') || set.has('undo'))) return true;
  if (hasPhrase(tokens, ['wapas', 'karo']) || hasPhrase(tokens, ['वापस', 'करो'])) {
    const hasCustomerSignal = tokens.some((token) => !NAME_NOISE.has(token) && !RELATIONAL_MARKERS.has(token));
    const hasAmount = findAmount(normalized) !== null;
    if (!hasCustomerSignal && !hasAmount) return true;
  }
  const hasEntryWord = set.has('entry') || set.has('transaction') || set.has('txn') || set.has('एंट्री');
  const hasRemoveWord = set.has('hatao') || set.has('hata') || set.has('delete') || set.has('remove')
    || set.has('हटाओ') || set.has('हटा') || set.has('डिलीट') || set.has('मिटाओ');
  if (hasEntryWord && hasRemoveWord) return true;
  const hasPrevious = set.has('pichhli') || set.has('pichla') || set.has('previous')
    || set.has('last') || set.has('पिछली') || set.has('पिछला') || set.has('आखिरी') || set.has('आख़िरी');
  if (hasPrevious && (hasEntryWord || hasRemoveWord)) return true;
  if (hasPhrase(tokens, ['last', 'entry', 'delete'])) return true;
  return false;
}

function isHelp(tokens, normalized) {
  if (tokens.some((token) => HELP_WORDS.has(token))) return true;
  if (/(kya|what)\s+(bol|kar)\s+sakta/.test(normalized)) return true;
  if (normalized.includes('how to use')) return true;
  if (normalized.includes('what can you do')) return true;
  return false;
}

function isDues(tokens, normalized) {
  const set = new Set(tokens);
  if (set.has('dues') && (set.has('list') || !tokens.some((token) => !NAME_NOISE.has(token)))) return true;
  if (set.has('dues')) return true;
  const hasList = set.has('list') || set.has('लिस्ट') || set.has('सूची');
  if (hasList && (set.has('baki') || set.has('baaki') || set.has('bakaya') || set.has('due')
    || set.has('dues') || set.has('pending') || set.has('बाकी') || set.has('बकाया'))) {
    return true;
  }
  if (/kis\s+kis\s+se\s+lena/.test(normalized)) return true;
  if (/kis\s+se\s+lena/.test(normalized)) return true;
  if (/किस\s+किस\s+से\s+लेना/.test(normalized)) return true;
  if (/किस\s+से\s+लेना/.test(normalized)) return true;
  if (/kaun\s+kaun\s+(baki|baaki|bakaya|lena)/.test(normalized)) return true;
  if (/कौन\s+कौन\s+(बाकी|बकाया|लेना)/.test(normalized)) return true;
  if (/who\s+owes/.test(normalized)) return true;
  if (/कितनों\s+से\s+लेना/.test(normalized) || /kitno\s+se\s+lena/.test(normalized)) return true;
  if (tokens.filter((token) => token === 'kis').length >= 2 && set.has('lena')) return true;
  if (tokens.filter((token) => token === 'kaun').length >= 2 && (set.has('baki') || set.has('baaki') || set.has('bakaya'))) {
    return true;
  }
  if (/बाकी\s+की\s+लिस्ट/.test(normalized)) return true;
  if (/baki\s+ki\s+list/.test(normalized) || /baaki\s+ki\s+list/.test(normalized)) return true;
  return false;
}

function isLookup(tokens, normalized, mentions) {
  const set = new Set(tokens);
  if (tokens.some((token) => LOOKUP_WORDS.has(token))) return true;
  const hasQuestion = tokens.some((token) => QUESTION_WORDS.has(token) || token === 'triangle');
  const hasBalanceWord = set.has('baki') || set.has('baaki') || set.has('bakaya')
    || set.has('बाकी') || set.has('बकाया');
  if (hasQuestion && hasBalanceWord) return true;
  if (hasQuestion && mentions.length > 0) return true;
  if (hasQuestion && (set.has('udhaar') || set.has('udhar') || set.has('उधार') || set.has('उधर')
    || set.has('lena') || set.has('dena') || set.has('लेना') || set.has('देना') || set.has('jama') || set.has('जमा'))) {
    return true;
  }
  if (hasBalanceWord && mentions.length > 0) return true;
  if (/kya\s+baki\s+hai/.test(normalized) || /kya\s+baaki\s+hai/.test(normalized)) return true;
  return false;
}

function detectDirection(tokens, normalized) {
  const set = new Set(tokens);
  const strongPay = tokens.some((token) => STRONG_PAYMENT_WORDS.has(token))
    || hasPhrase(tokens, ['de', 'diya'])
    || hasPhrase(tokens, ['de', 'diye'])
    || hasPhrase(tokens, ['de', 'di'])
    || hasPhrase(tokens, ['wapas', 'kiya'])
    || hasPhrase(tokens, ['wapas', 'diya'])
    || hasPhrase(tokens, ['wapas', 'diye'])
    || hasPhrase(tokens, ['cash', 'diya'])
    || hasPhrase(tokens, ['jama', 'kiya'])
    || hasPhrase(tokens, ['jama', 'hue'])
    || hasPhrase(tokens, ['jama', 'hua'])
    || hasPhrase(tokens, ['रुपये', 'दिए'])
    || hasPhrase(tokens, ['वापस', 'किया'])
    || hasPhrase(tokens, ['जमा', 'किया'])
    || hasPhrase(tokens, ['जमा', 'हुए']);
  if (strongPay) return 'payment';
  const strongCredit = tokens.some((token) => STRONG_CREDIT_WORDS.has(token));
  if (strongCredit) return 'credit';
  const genericPay = tokens.some((token) => GENERIC_PAYMENT_WORDS.has(token));
  if (genericPay) return 'payment';
  if (set.has('rupaye') && (set.has('diye') || set.has('diya'))) return 'payment';
  return null;
}

function isNameNoiseToken(token) {
  if (!token) return true;
  if (isNumberToken(token)) return true;
  if (NAME_NOISE.has(token)) return true;
  if (NAME_NOISE.has(token.replace(/\./g, ''))) return true;
  if (RELATIONAL_MARKERS.has(token)) return true;
  if (/^[0-9]+$/.test(token)) return true;
  return false;
}

function titleCaseName(tokens) {
  return tokens.map((token) => {
    if (/[\u0900-\u097F]/.test(token)) return token;
    return token
      .split('-')
      .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
      .join('-');
  }).join(' ');
}

function extractCustomerName(tokens) {
  if (!tokens.length) return { name: null, indexes: [] };
  const markerIndexes = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (RELATIONAL_MARKERS.has(tokens[i])) markerIndexes.push(i);
  }
  const tryPrefix = (endIndex) => {
    const candidate = [];
    const candidateIndexes = [];
    for (let i = 0; i < endIndex; i += 1) {
      const token = tokens[i];
      if (isNameNoiseToken(token)) continue;
      candidate.push(token);
      candidateIndexes.push(i);
      if (candidate.length >= 4) break;
    }
    return { candidate, candidateIndexes };
  };

  let chosen = null;
  for (const markerIndex of markerIndexes) {
    const { candidate, candidateIndexes } = tryPrefix(markerIndex);
    if (candidate.length) {
      chosen = { candidate, candidateIndexes };
      break;
    }
  }

  if (!chosen) {
    let boundary = tokens.length;
    let boundaryFound = false;
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (
        isNumberToken(token)
        || CREDIT_WORDS.has(token)
        || PAYMENT_WORDS.has(token)
        || QUESTION_WORDS.has(token)
        || LOOKUP_WORDS.has(token)
        || /report|dues|balance|hisaab|hisab/.test(token)
        || (FILLER_WORDS.has(token) && !RELATIONAL_MARKERS.has(token))
      ) {
        boundary = i;
        boundaryFound = true;
        break;
      }
    }
    if (boundary > 0) {
      const { candidate, candidateIndexes } = tryPrefix(boundary);
      if (candidate.length) chosen = { candidate, candidateIndexes };
    } else if (boundaryFound) {
      const first = tokens[0];
      const startsWithQuestion = QUESTION_WORDS.has(first) || LOOKUP_WORDS.has(first);
      if (!startsWithQuestion) return { name: null, indexes: [] };
    }
  }

  if (!chosen) {
    const candidate = [];
    const candidateIndexes = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (isNameNoiseToken(token)) continue;
      candidate.push(token);
      candidateIndexes.push(i);
      if (candidate.length >= 4) break;
    }
    if (candidate.length) chosen = { candidate, candidateIndexes };
  }

  if (!chosen || !chosen.candidate.length) return { name: null, indexes: [] };

  const nonHonorific = chosen.candidate.filter((token) => !HONORIFICS.has(token));
  const useTokens = nonHonorific.length ? nonHonorific : chosen.candidate;
  const useIndexes = nonHonorific.length
    ? chosen.candidateIndexes.filter((index) => !HONORIFICS.has(tokens[index]))
    : chosen.candidateIndexes.slice();
  return {
    name: titleCaseName(useTokens),
    indexes: useIndexes
  };
}

function extractItems(tokens, consumedIndexes = []) {
  const consumed = new Set(consumedIndexes);
  const items = [];
  const seen = new Set();
  for (let i = 0; i < tokens.length; i += 1) {
    if (consumed.has(i)) continue;
    const token = tokens[i];
    if (!token) continue;
    if (isNumberToken(token)) continue;
    if (DIRECTION_NOISE.has(token)) continue;
    if (HONORIFICS.has(token)) continue;
    if (/^[a-z]$/.test(token)) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    items.push(token);
  }
  return items;
}

function buildResult(transcript, command, extra = {}) {
  const result = {
    transcript,
    command,
    customerId: command.customerId ?? null
  };
  if (extra.candidates !== undefined) result.candidates = extra.candidates;
  if (extra.hint !== undefined) result.hint = extra.hint;
  if (extra.matchedBy !== undefined) result.matchedBy = extra.matchedBy;
  return result;
}

function clarifyResult(transcript, matches, hint) {
  return buildResult(transcript, { intent: 'clarify' }, {
    candidates: matches.map(toCandidate),
    hint
  });
}

function resolveMentions(transcript, mentions) {
  if (!mentions.length) return { kind: 'none' };
  if (mentions.length === 1) return { kind: 'one', match: mentions[0] };
  const disjoint = mentionsAreDisjoint(mentions);
  if (disjoint) {
    return { kind: 'two', matches: mentions };
  }
  const topScore = Math.max(...mentions.map((match) => match.score));
  const top = mentions.filter((match) => Math.abs(match.score - topScore) <= EPSILON);
  if (top.length > 1) return { kind: 'ambiguous', matches: top };
  return { kind: 'one', match: top[0] };
}

/** Rule-based offline turn resolver: transcript + roster -> intent command, candidates and hints. */
export function resolveTurn(transcript, roster = [], options = {}) {
  const rawTranscript = String(transcript ?? '');
  const normalized = normalizeText(rawTranscript);
  const tokens = tokenize(rawTranscript);
  const trimmedRaw = rawTranscript.trim();

  if (!trimmedRaw || !tokens.length) {
    return buildResult(rawTranscript, { intent: 'unknown' }, { hint: 'empty' });
  }

  if (isUndo(tokens, normalized)) {
    return buildResult(rawTranscript, { intent: 'undo' });
  }

  if (isHelp(tokens, normalized)) {
    return buildResult(rawTranscript, { intent: 'help' });
  }

  const rawMatches = matchCustomers(tokens, roster);
  const mentions = selectMentions(rawMatches);

  if (isDues(tokens, normalized)) {
    return buildResult(rawTranscript, { intent: 'dues' });
  }

  const period = detectPeriod(tokens, normalized);
  const hasReportWord = tokens.some((token) => token === 'report' || token === 'reports' || token === 'रिपोर्ट');
  const hasHisaabWord = tokens.some((token) => token === 'hisaab' || token === 'hisab' || token === 'हिसाब');

  if ((hasReportWord || hasHisaabWord) && mentions.length === 0) {
    return buildResult(rawTranscript, {
      intent: 'report',
      period: period || 'today'
    });
  }

  if (isLookup(tokens, normalized, mentions)) {
    const resolved = resolveMentions(rawTranscript, mentions);
    if (resolved.kind === 'two') {
      return clarifyResult(rawTranscript, resolved.matches, 'two_customers');
    }
    if (resolved.kind === 'ambiguous') {
      return clarifyResult(rawTranscript, resolved.matches, 'ambiguous_customer');
    }
    if (resolved.kind === 'one') {
      const match = resolved.match;
      return buildResult(rawTranscript, {
        intent: 'lookup',
        customerId: match.id,
        customer_name: match.name
      }, {
        matchedBy: match.matchedBy
      });
    }
    const extracted = extractCustomerName(tokens);
    if (extracted.name) {
      return buildResult(rawTranscript, {
        intent: 'lookup',
        customerId: null,
        customer_name: extracted.name
      }, {
        hint: 'no_such_customer'
      });
    }
    return buildResult(rawTranscript, {
      intent: 'lookup',
      customerId: null
    }, {
      hint: 'no_customer'
    });
  }

  const direction = detectDirection(tokens, normalized);
  const amountInfo = findAmount(rawTranscript);
  const mentionResolution = resolveMentions(rawTranscript, mentions);

  if (mentionResolution.kind === 'two') {
    return clarifyResult(rawTranscript, mentionResolution.matches, 'two_customers');
  }
  if (mentionResolution.kind === 'ambiguous') {
    return clarifyResult(rawTranscript, mentionResolution.matches, 'ambiguous_customer');
  }

  let customerMatch = mentionResolution.kind === 'one' ? mentionResolution.match : null;
  let customerName = null;
  let newCustomer = false;
  let consumedIndexes = [];

  if (customerMatch) {
    customerName = customerMatch.name;
    consumedIndexes = customerMatch.matchedIndexes;
  } else {
    const extracted = extractCustomerName(tokens);
    if (extracted.name) {
      customerName = extracted.name;
      consumedIndexes = extracted.indexes;
      newCustomer = true;
    }
  }

  let intent = null;
  if (direction === 'payment') intent = 'add_payment';
  else if (direction === 'credit') intent = 'add_credit';
  else if (customerName && amountInfo !== null) intent = 'add_credit';

  if (!intent) {
    return buildResult(rawTranscript, { intent: 'unknown' }, { hint: 'unknown' });
  }

  const items = extractItems(tokens, consumedIndexes);
  const command = {
    intent,
    items
  };
  if (customerMatch) {
    command.customerId = customerMatch.id;
    command.customer_name = customerMatch.name;
  } else if (customerName) {
    command.customerId = null;
    command.customer_name = customerName;
  } else {
    command.customerId = null;
  }

  let hint;
  let amount;
  if (!customerName) {
    hint = 'no_customer';
  }
  if (amountInfo === null) {
    if (!hint) hint = 'missing_amount';
  } else if (!Number.isFinite(amountInfo.amount) || amountInfo.amount <= 0) {
    hint = 'invalid_amount';
  } else {
    amount = amountInfo.amount;
    command.amount = amount;
  }

  let matchedBy;
  if (customerMatch) matchedBy = customerMatch.matchedBy;
  if (!hint && newCustomer && customerMatch === null) hint = 'new_customer';

  return buildResult(rawTranscript, command, {
    ...(hint ? { hint } : {}),
    ...(matchedBy !== undefined ? { matchedBy } : {})
  });
}

function validateAiItems(rawItems) {
  if (rawItems === undefined || rawItems === null) return { ok: true, items: [] };
  if (!Array.isArray(rawItems)) return { ok: false, hint: 'invalid_items' };
  if (rawItems.length > 20) return { ok: false, hint: 'invalid_items' };
  const items = [];
  for (const item of rawItems) {
    if (typeof item !== 'string') return { ok: false, hint: 'invalid_items' };
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 50) return { ok: false, hint: 'invalid_items' };
    items.push(trimmed);
  }
  return { ok: true, items };
}

function resolveUniqueCustomerName(name, roster) {
  const matches = selectMentions(matchCustomers(tokenize(name), roster));
  if (!matches.length) return { kind: 'none' };
  if (matches.length > 1) return { kind: 'ambiguous', matches };
  return { kind: 'one', match: matches[0] };
}

/** Validate and normalize an LLM-produced command; resolves customer names only when unique. */
export function sanitizeAiCommand(raw, roster = []) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, hint: 'invalid_command' };
  }
  const intentRaw = typeof raw.intent === 'string' ? raw.intent.trim().toLowerCase() : '';
  if (!AI_ALLOWED_INTENTS.includes(intentRaw)) {
    return { ok: false, hint: 'invalid_intent' };
  }
  const intent = intentRaw;
  const command = { intent };

  let customerName;
  if (raw.customer_name !== undefined && raw.customer_name !== null) {
    if (typeof raw.customer_name !== 'string') {
      return { ok: false, hint: 'invalid_customer' };
    }
    const trimmed = raw.customer_name.trim();
    if (trimmed.length > 120) {
      return { ok: false, hint: 'invalid_customer' };
    }
    if (trimmed) customerName = trimmed;
  }

  const itemsResult = validateAiItems(raw.items);
  if (!itemsResult.ok) return itemsResult;

  let period;
  if (raw.period !== undefined && raw.period !== null && raw.period !== '') {
    if (typeof raw.period !== 'string' || !VALID_PERIODS.includes(raw.period.trim().toLowerCase())) {
      return { ok: false, hint: 'invalid_period' };
    }
    period = raw.period.trim().toLowerCase();
  }

  let amount;
  if (intent === 'add_credit' || intent === 'add_payment') {
    if (typeof raw.amount !== 'number' || !Number.isFinite(raw.amount)) {
      return { ok: false, hint: 'invalid_amount' };
    }
    if (raw.amount <= 0 || raw.amount > 1000000) {
      return { ok: false, hint: 'invalid_amount' };
    }
    amount = Math.round(raw.amount * 100) / 100;
  }

  if (intent === 'add_credit' || intent === 'add_payment' || intent === 'lookup') {
    if (customerName) {
      const resolved = resolveUniqueCustomerName(customerName, roster);
      if (resolved.kind === 'ambiguous') {
        return { ok: false, hint: 'ambiguous_customer' };
      }
      if (resolved.kind === 'one') {
        command.customerId = resolved.match.id;
        command.customer_name = resolved.match.name;
      } else {
        command.customerId = null;
        command.customer_name = customerName;
      }
    } else if (intent === 'add_credit' || intent === 'add_payment') {
      return { ok: false, hint: 'no_customer' };
    } else {
      command.customerId = null;
    }
  }

  if (intent === 'add_credit' || intent === 'add_payment') {
    command.amount = amount;
    command.items = itemsResult.items;
  }

  if (intent === 'report') {
    command.period = period || 'today';
  }

  if (typeof raw.note === 'string') {
    const trimmed = raw.note.trim();
    if (trimmed && trimmed.length <= 200) command.note = trimmed;
  }

  return { ok: true, command };
}

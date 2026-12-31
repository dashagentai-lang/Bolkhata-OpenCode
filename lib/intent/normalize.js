function vocab(values) {
  const set = new Set(values);
  Object.defineProperty(set, 'includes', {
    value: (value) => set.has(value),
    enumerable: false
  });
  return set;
}

const DEV_DIGITS = '०१२३४५६७८९';

export function toAsciiDigits(value) {
  return String(value ?? '').replace(/[०-९]/g, (ch) => String(DEV_DIGITS.indexOf(ch)));
}

/** Lowercase, NFKC-normalize and strip punctuation/extra spaces while keeping Devanagari and ₹. */
export function normalizeText(text) {
  let s = String(text ?? '').normalize('NFKC').toLowerCase();
  s = s.replace(/([0-9०-९]),(?=[0-9०-९])/g, '$1');
  s = s.replace(/[^\p{L}\p{M}\p{N}\s₹.]/gu, ' ');
  s = s.replace(/(?<![0-9०-९])\.|\.(?![0-9०-९])/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/** Split normalized text into tokens (leading ₹ is removed from numeric tokens). */
export function tokenize(text) {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  return normalized
    .split(/\s+/)
    .map((token) => token.replace(/^₹+/, ''))
    .filter(Boolean);
}

export const NUMBER_WORDS = Object.freeze({
  ek: 1, one: 1, 'एक': 1,
  do: 2, two: 2, 'दो': 2,
  teen: 3, tin: 3, three: 3, 'तीन': 3,
  char: 4, chaar: 4, four: 4, 'चार': 4,
  paanch: 5, panch: 5, pancha: 5, five: 5, 'पाँच': 5, 'पांच': 5,
  chhe: 6, che: 6, cheh: 6, chhah: 6, chah: 6, six: 6, 'छह': 6, 'छे': 6,
  saat: 7, sat: 7, seven: 7, 'सात': 7,
  aath: 8, ath: 8, eight: 8, 'आठ': 8,
  nau: 9, nine: 9, 'नौ': 9,
  das: 10, dus: 10, ten: 10, 'दस': 10,

  gyarah: 11, gyara: 11, eleven: 11, 'ग्यारह': 11,
  barah: 12, baarah: 12, bara: 12, twelve: 12, 'बारह': 12,
  terah: 13, tera: 13, thirteen: 13, 'तेरह': 13,
  chaudah: 14, chauda: 14, fourteen: 14, 'चौदह': 14,
  pandrah: 15, pandra: 15, fifteen: 15, 'पंद्रह': 15, 'पन्द्रह': 15,
  solah: 16, sola: 16, sixteen: 16, 'सोलह': 16,
  satrah: 17, satra: 17, seventeen: 17, 'सत्रह': 17,
  atharah: 18, athara: 18, eighteen: 18, 'अठारह': 18,
  unnis: 19, unnees: 19, nineteen: 19, 'उन्नीस': 19,

  bees: 20, bis: 20, beesh: 20, twenty: 20, 'बीस': 20,
  ikees: 21, ikkis: 21, 'इक्कीस': 21,
  baees: 22, bais: 22, 'बाईस': 22,
  teis: 23, teeis: 23, 'तेईस': 23,
  chaubees: 24, chaubis: 24, 'चौबीस': 24,
  pachees: 25, pachis: 25, pacheesh: 25, 'पच्चीस': 25,
  chhabbees: 26, chhabbis: 26, 'छब्बीस': 26,
  sattaees: 27, sattais: 27, 'सत्ताईस': 27,
  atthaees: 28, atthais: 28, 'अट्ठाईस': 28,
  untees: 29, untis: 29, 'उनतीस': 29,
  tees: 30, tis: 30, thirty: 30, 'तीस': 30,
  ikattis: 31, 'इकतीस': 31,
  battees: 32, 'बत्तीस': 32,
  taintis: 33, 'तैंतीस': 33,
  chautees: 34, 'चौंतीस': 34,
  paintis: 35, paitis: 35, pentis: 35, 'पैंतीस': 35,
  chhattis: 36, 'छत्तीस': 36,
  saintis: 37, 'सैंतीस': 37,
  adtees: 38, 'अड़तीस': 38,
  unchalis: 39, 'उनतालीस': 39,
  chaalis: 40, chalis: 40, chalees: 40, forty: 40, 'चालीस': 40,
  iktalis: 41, 'इकतालीस': 41,
  bayalis: 42, 'बयालीस': 42,
  taintalis: 43, 'तैंतालीस': 43,
  chawalis: 44, 'चवालीस': 44,
  paintalis: 45, 'पैंतालीस': 45,
  chhiyalis: 46, 'छियालीस': 46,
  saintalis: 47, 'सैंतालीस': 47,
  adtalis: 48, 'अड़तालीस': 48,
  unchas: 49, 'उनचास': 49,
  pachas: 50, pachaas: 50, pachash: 50, pachchas: 50, fifty: 50, 'पचास': 50,
  ikyavan: 51, 'इक्यावन': 51,
  baavan: 52, 'बावन': 52,
  tirpan: 53, 'तिरपन': 53,
  chauvan: 54, 'चौवन': 54,
  pachpan: 55, 'पचपन': 55,
  chhappan: 56, 'छप्पन': 56,
  sattavan: 57, 'सत्तावन': 57,
  atthavan: 58, 'अट्ठावन': 58,
  unsath: 59, 'उनसठ': 59,
  saath: 60, sath: 60, sixty: 60, 'साठ': 60,
  iksath: 61, 'इकसठ': 61,
  baasath: 62, 'बासठ': 62,
  tirsath: 63, 'तिरसठ': 63,
  chausath: 64, 'चौंसठ': 64,
  pachasath: 65, 'पैंसठ': 65,
  chhiyasath: 66, 'छियासठ': 66,
  satsath: 67, 'सड़सठ': 67,
  atthsath: 68, 'अड़सठ': 68,
  unhattar: 69, 'उनहत्तर': 69,
  sattar: 70, seventy: 70, 'सत्तर': 70,
  ikhattar: 71, 'इकहत्तर': 71,
  bahattar: 72, 'बहत्तर': 72,
  tihattar: 73, 'तिहत्तर': 73,
  chauhattar: 74, 'चौहत्तर': 74,
  pachattar: 75, 'पचहत्तर': 75,
  chhihattar: 76, 'छिहत्तर': 76,
  sathattar: 77, 'सतहत्तर': 77,
  athahattar: 78, 'अठहत्तर': 78,
  unyasi: 79, 'उन्यासी': 79,
  assi: 80, asi: 80, assee: 80, eighty: 80, 'अस्सी': 80,
  ikyasi: 81, 'इक्यासी': 81,
  bayasi: 82, 'बयासी': 82,
  tirasi: 83, 'तिरासी': 83,
  chaurasi: 84, 'चौरासी': 84,
  pachasi: 85, 'पचासी': 85,
  chhiyasi: 86, 'छियासी': 86,
  sattasi: 87, 'सत्तासी': 87,
  atthasi: 88, 'अट्ठासी': 88,
  navasi: 89, 'नवासी': 89,
  nabbe: 90, ninety: 90, 'नब्बे': 90,
  ikyanve: 91, 'इक्यानवे': 91,
  banve: 92, 'बानवे': 92,
  tiranve: 93, 'तिरानवे': 93,
  chauranve: 94, 'चौरानवे': 94,
  pachanve: 95, 'पचानवे': 95,
  chhiyanve: 96, 'छियानवे': 96,
  sattanve: 97, 'सत्तानवे': 97,
  atthanve: 98, 'अट्ठानवे': 98,
  ninyanve: 99, 'निन्यानवे': 99
});

export const SCALE_WORDS = Object.freeze({
  sau: 100, so: 100, hundred: 100, 'सौ': 100,
  hazaar: 1000, hajar: 1000, hazar: 1000, hajaar: 1000, thousand: 1000,
  'हज़ार': 1000, 'हजार': 1000, k: 1000,
  lakh: 100000, lakhs: 100000, lac: 100000, lak: 100000, 'लाख': 100000,
  crore: 10000000, crores: 10000000, karod: 10000000, krore: 10000000,
  'करोड़': 10000000, 'करोड': 10000000
});

export const MODIFIER_WORDS = Object.freeze({
  dedh: { type: 'factor', value: 1.5 },
  derh: { type: 'factor', value: 1.5 },
  dhedh: { type: 'factor', value: 1.5 },
  dedha: { type: 'factor', value: 1.5 },
  'डेढ़': { type: 'factor', value: 1.5 },
  'डेढ': { type: 'factor', value: 1.5 },
  dhai: { type: 'factor', value: 2.5 },
  dhaai: { type: 'factor', value: 2.5 },
  dhay: { type: 'factor', value: 2.5 },
  'ढाई': { type: 'factor', value: 2.5 },
  sawa: { type: 'factor', value: 1.25 },
  sava: { type: 'factor', value: 1.25 },
  savva: { type: 'factor', value: 1.25 },
  'सवा': { type: 'factor', value: 1.25 },
  paune: { type: 'paune' },
  pona: { type: 'paune' },
  pauna: { type: 'paune' },
  'पौने': { type: 'paune' },
  adha: { type: 'factor', value: 0.5 },
  aadha: { type: 'factor', value: 0.5 },
  'आधा': { type: 'factor', value: 0.5 }
});

export const CURRENCY_WORDS = vocab([
  'rupaye', 'rupay', 'rupya', 'rupaya', 'rupee', 'rupees', 'rs', 'r',
  'paisa', 'paise', 'pैसा', 'पैसा', 'पैसे', 'रुपये', 'रुपया', 'रुपए', 'रुपयों', '₹'
]);

export const QUANTITY_WORDS = vocab([
  'kilo', 'kg', 'kilogram', 'gram', 'gm', 'g', 'litre', 'liter', 'ltr', 'ml',
  'packet', 'pkt', 'pack', 'piece', 'pcs', 'pc', 'dozen', 'darjan', 'bottle',
  'botal', 'peti', 'bori', 'meter', 'metre', 'box', 'dibba', 'dibbi', 'cup',
  'glass', 'thoda', 'kuch', 'some',
  'किलो', 'किलोग्राम', 'ग्राम', 'लीटर', 'लिटर', 'पैकेट', 'पीस', 'दर्जन',
  'बोतल', 'पेटी', 'बोरी', 'मीटर', 'डिब्बा', 'डिब्बी', 'थोड़ा', 'कुछ'
]);

export const STRONG_CREDIT_WORDS = vocab([
  'udhaar', 'udhar', 'udhari', 'udhaari', 'credits', 'credit', 'kharid',
  'kharidi', 'kharida', 'khareeda', 'liya', 'liye', 'liyaa', 'li', 'lena',
  'lene', 'leni', 'उधार', 'उधर', 'उधारी', 'क्रेडिट', 'खरीद', 'खरीदा',
  'लिया', 'लिए', 'लेना', 'लेनी', 'लेने'
]);

export const STRONG_PAYMENT_WORDS = vocab([
  'jama', 'jamaa', 'jam', 'jamaa', 'payment', 'payments', 'paid', 'pay',
  'bhugtan', 'clearing', 'clear', 'mila', 'mili', 'mile', 'aya', 'aaya',
  'aayi', 'aaye', 'received', 'receive', 'cash', 'jamaa',
  'जमा', 'भुगतान', 'मिला', 'मिली', 'मिले', 'आया', 'आई', 'आए', 'कैश', 'नकद',
  'प्राप्त'
]);

export const GENERIC_PAYMENT_WORDS = vocab([
  'diya', 'diye', 'di', 'de', 'dena', 'dene', 'दिया', 'दिए', 'देना', 'देने'
]);

export const CREDIT_WORDS = vocab([
  ...STRONG_CREDIT_WORDS,
  'udhaar liya', 'udhar liya', 'udhaar diya', 'उधार लिया', 'उधार दिया'
]);
export const PAYMENT_WORDS = vocab([
  ...STRONG_PAYMENT_WORDS,
  ...GENERIC_PAYMENT_WORDS,
  'wapas', 'वापस',
  'de diya', 'de diye', 'de di', 'wapas kiya', 'wapas diya',
  'cash diya', 'jama hue', 'jama hua', 'jama kiya', 'rupaye diye',
  'रुपये दिए', 'वापस किया', 'जमा किया', 'जमा हुए', 'जमा हुआ'
]);

export const STOP_WORDS = vocab([
  'ko', 'se', 'ne', 'ka', 'ki', 'ke', 'par', 'me', 'mein', 'tak', 'aur',
  'and', 'or', 'to', 'bhi', 'hi', 'ji', 'bhai', 'bhaiya', 'bhaiyya',
  'bhaiyaji', 'sir', 'sahab', 'saheb', 'madam', 'shri', 'sri', 'mr', 'mrs',
  'bhai sahab', 'bhai sahib',
  'hai', 'hain', 'ho', 'hun', 'hu', 'hoon', 'tha', 'thi', 'the', 'hoga',
  'hogi', 'na', 'nahi', 'nahin', 'haan', 'ha', 'ok', 'okay',
  'rupaye', 'rupay', 'rupya', 'rupaya', 'rupee', 'rupees', 'rs', 'paisa',
  'paise', '₹', 'cash',
  'को', 'से', 'ने', 'का', 'की', 'के', 'पर', 'में', 'तक', 'और', 'तो', 'भी',
  'ही', 'जी', 'भाई', 'भैया', 'भाईया', 'साहब', 'सर', 'मैडम',
  'है', 'हैं', 'हो', 'था', 'थी', 'थे', 'न', 'नहीं', 'हाँ', 'रुपये', 'रुपया',
  'रुपए', 'रुपयों', 'पैसा', 'पैसे',
  'the', 'a', 'an', 'of', 'for', 'from', 'with', 'by', 'at', 'on', 'in',
  'is', 'are', 'was', 'were', 'be', 'this', 'that', 'these', 'those', 'my',
  'me', 'i', 'you', 'your', 'we', 'us', 'please', 'pls', 'plz', 'just',
  'only', 'some', 'any', 'give', 'add', 'put', 'write', 'record', 'make',
  'entry', 'amount', 'stuff'
]);

export const FILLER_WORDS = vocab([
  'likho', 'likh', 'likhna', 'likhdo', 'likhai', 'lagao', 'laga', 'lagado',
  'lagaao', 'kar', 'karo', 'karna', 'kijiye', 'kardo', 'kro', 'dedo', 'de',
  'dijiye', 'batao', 'bata', 'bataiye', 'dikhao', 'dikha', 'dikhaiye',
  'chahiye', 'abhi', 'bas', 'sirf', 'hua', 'hue', 'hui', 'gaya', 'gayi',
  'gaye', 'kiya', 'kiye', 'kije', 'jama', 'huya',
  'kitna', 'kitne', 'kitni', 'kitno', 'kya', 'kahan', 'kab', 'kaun', 'kis',
  'kisko', 'kiski', 'kiska', 'kon', 'koun',
  'balance', 'balence', 'hisaab', 'hisab', 'khata', 'khaata', 'statement',
  'report', 'dues', 'list', 'baki', 'baaki', 'bakaya', 'pending', 'due',
  'today', 'aaj', 'hafta', 'hafte', 'week', 'month', 'mahina', 'mahine',
  'all', 'sab', 'total', 'pura', 'poora',
  'help', 'madad', 'guide', 'undo', 'delete', 'remove', 'hatao', 'hata',
  'pichhli', 'pichla', 'last', 'previous',
  'लिखो', 'लिख', 'लिखना', 'लगाओ', 'लगा', 'कर', 'करो', 'करना', 'कीजिए',
  'देदो', 'बताओ', 'बता', 'दिखाओ', 'दिखा', 'चाहिए', 'अभी', 'बस', 'सिर्फ',
  'हुआ', 'हुई', 'हुए', 'गया', 'गई', 'गये', 'किया', 'किये',
  'कितना', 'कितने', 'कितनी', 'क्या', 'कहाँ', 'कब', 'कौन', 'किस', 'किसको',
  'बैलेंस', 'हिसाब', 'खाता', 'रिपोर्ट', 'लिस्ट', 'बाकी', 'बकाया', 'आज',
  'हफ्ता', 'हफ्ते', 'सप्ताह', 'महीना', 'महीने', 'माह', 'सब', 'कुल', 'पूरा',
  'मदद', 'सहायता', 'हटाओ', 'हटा', 'डिलीट', 'पिछली', 'पिछला', 'आखिरी',
  'आख़िरी', 'गलती', 'वापस', 'करो'
]);

export const HONORIFICS = vocab([
  'bhai', 'bhaiya', 'bhaiyya', 'bhaiyaji', 'sir', 'ji', 'sahab', 'saheb',
  'madam', 'shri', 'sri', 'mr', 'mrs',
  'भाई', 'भैया', 'भाईया', 'सर', 'जी', 'साहब', 'मैडम'
]);

function cleanNumberToken(token) {
  const raw = String(token ?? '').toLowerCase();
  return toAsciiDigits(raw).replace(/^₹+/, '');
}

function parseDigitToken(token) {
  const clean = cleanNumberToken(token);
  if (!clean) return null;
  const match = /^(?:rs\.?)?(\d+(?:\.\d+)?)(k|lakh|lac|crore|cr)?$/.exec(clean);
  if (!match) return null;
  let value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const suffix = match[2];
  let suffixScale = false;
  if (suffix === 'k') {
    value *= 1000;
    suffixScale = true;
  } else if (suffix === 'lakh' || suffix === 'lac') {
    value *= 100000;
    suffixScale = true;
  } else if (suffix === 'crore' || suffix === 'cr') {
    value *= 10000000;
    suffixScale = true;
  }
  return { value, suffixScale, hasDecimal: match[1].includes('.') };
}

function getSimpleNumberValue(token) {
  const clean = cleanNumberToken(token);
  if (!clean) return null;
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, clean)) {
    return NUMBER_WORDS[clean];
  }
  const digit = parseDigitToken(token);
  if (digit && !digit.suffixScale) return digit.value;
  return null;
}

function parseNumberAt(tokens, start) {
  let i = start;
  let total = 0;
  let current = null;
  let hasDigit = false;
  let hasScale = false;
  let hasMod = false;
  let any = false;

  while (i < tokens.length) {
    const clean = cleanNumberToken(tokens[i]);
    if (!clean) break;

    if (Object.prototype.hasOwnProperty.call(MODIFIER_WORDS, clean)) {
      const mod = MODIFIER_WORDS[clean];
      if (mod.type === 'factor') {
        if (current !== null) break;
        current = mod.value;
        hasMod = true;
        any = true;
        i += 1;
        continue;
      }
      if (mod.type === 'paune') {
        const nextToken = tokens[i + 1];
        if (nextToken === undefined) {
          current = 0.75;
          hasMod = true;
          any = true;
          i += 1;
          continue;
        }
        const nextClean = cleanNumberToken(nextToken);
        const nextValue = getSimpleNumberValue(nextToken);
        if (nextValue !== null) {
          current = nextValue - 0.25;
          hasMod = true;
          any = true;
          i += 2;
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(SCALE_WORDS, nextClean)) {
          current = 0.75;
          hasMod = true;
          any = true;
          i += 1;
          continue;
        }
        current = 0.75;
        hasMod = true;
        any = true;
        i += 1;
        continue;
      }
    }

    if (Object.prototype.hasOwnProperty.call(SCALE_WORDS, clean)) {
      const factor = current === null ? 1 : current;
      total += factor * SCALE_WORDS[clean];
      current = null;
      hasScale = true;
      any = true;
      i += 1;
      continue;
    }

    const digit = parseDigitToken(tokens[i]);
    if (digit) {
      hasDigit = true;
      any = true;
      if (digit.suffixScale) {
        if (current !== null) {
          total += current;
          current = null;
        }
        total += digit.value;
        hasScale = true;
        i += 1;
        continue;
      }
      const nextClean = tokens[i + 1] === undefined ? '' : cleanNumberToken(tokens[i + 1]);
      if (nextClean && Object.prototype.hasOwnProperty.call(SCALE_WORDS, nextClean)) {
        if (current !== null) {
          total += current;
          current = null;
        }
        current = digit.value;
        i += 1;
        continue;
      }
      if (current !== null) {
        total += current;
        current = null;
      }
      total += digit.value;
      i += 1;
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, clean)) {
      const value = NUMBER_WORDS[clean];
      any = true;
      if (current === null) current = value;
      else current += value;
      i += 1;
      continue;
    }

    break;
  }

  if (!any) return null;
  if (current !== null) total += current;
  return {
    value: Math.round(total * 100) / 100,
    end: i,
    hasDigit,
    hasScale,
    hasMod
  };
}

function isPaisaWord(token) {
  const clean = cleanNumberToken(token);
  return clean === 'paisa' || clean === 'paise' || clean === 'पैसा' || clean === 'पैसे';
}

function isCurrencyToken(token) {
  const raw = String(token ?? '');
  if (raw.includes('₹')) return true;
  const clean = cleanNumberToken(raw);
  if (CURRENCY_WORDS.has(clean)) return true;
  return clean === 'rupaye' || clean === 'rupee' || clean === 'rupees' || clean === 'rs';
}

export function isNumberToken(token) {
  const clean = cleanNumberToken(token);
  if (!clean) return false;
  if (parseDigitToken(token)) return true;
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, clean)) return true;
  if (Object.prototype.hasOwnProperty.call(SCALE_WORDS, clean)) return true;
  if (Object.prototype.hasOwnProperty.call(MODIFIER_WORDS, clean)) return true;
  if (CURRENCY_WORDS.has(clean)) return true;
  if (isCurrencyToken(token)) return true;
  return false;
}

/** Find the strongest amount expression and return { amount, start, end, raw } or null. */
export function findAmount(text) {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  const entries = [];
  const pattern = /\S+/g;
  let match;
  while ((match = pattern.exec(normalized)) !== null) {
    entries.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length
    });
  }
  const tokens = entries.map((entry) => entry.text);
  const candidates = [];

  let i = 0;
  while (i < tokens.length) {
    const parsed = parseNumberAt(tokens, i);
    if (!parsed || parsed.end <= i) {
      i += 1;
      continue;
    }
    const end = parsed.end;
    const nextToken = tokens[end];
    const skip = nextToken !== undefined && isPaisaWord(nextToken);
    if (!skip) {
      const prevToken = tokens[i - 1];
      const lastToken = tokens[end - 1];
      const nearCurrency = isCurrencyToken(tokens[i])
        || isCurrencyToken(lastToken)
        || (prevToken !== undefined && isCurrencyToken(prevToken))
        || (nextToken !== undefined && isCurrencyToken(nextToken));
      let tier;
      if (parsed.hasDigit) tier = 4;
      else if (parsed.hasScale) tier = 3;
      else if (parsed.hasMod) tier = 3;
      else tier = 1;
      let score = tier * 100;
      if (nearCurrency) score += 20;
      if (parsed.hasDigit && parsed.hasScale) score += 10;
      if (!parsed.hasDigit && (parsed.hasScale || parsed.hasMod)) score += 5;
      const start = entries[i].start;
      const rawEnd = entries[end - 1].end;
      candidates.push({
        amount: parsed.value,
        start,
        end: rawEnd,
        raw: normalized.slice(start, rawEnd),
        score,
        position: start
      });
    }
    i = end;
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => (b.score - a.score) || (a.position - b.position));
  const best = candidates[0];
  return {
    amount: best.amount,
    start: best.start,
    end: best.end,
    raw: best.raw
  };
}

/** Return the strongest parsed amount (digits, Devanagari digits, Hindi/Hinglish/English words) or null. */
export function parseAmount(text) {
  const found = findAmount(text);
  return found ? found.amount : null;
}

/** Alias of parseAmount for number-word and mixed digit expressions. */
export function parseNumberWords(text) {
  return parseAmount(text);
}

/** Tokens minus stop words and currency noise, useful for item extraction. */
export function contentTokens(text) {
  return tokenize(text).filter((token) => !STOP_WORDS.has(token) && !CURRENCY_WORDS.has(token));
}

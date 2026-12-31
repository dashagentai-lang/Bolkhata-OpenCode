const DEFAULT_COUNTRY = '91';

export function normalizePhone(raw, defaultCountry = DEFAULT_COUNTRY) {
  const country = String(defaultCountry ?? DEFAULT_COUNTRY).replace(/\D/g, '') || DEFAULT_COUNTRY;
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('00')) digits = digits.slice(2);

  if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  } else if (digits.startsWith(`0${country}`) && digits.length === 1 + country.length + 10) {
    digits = digits.slice(1 + country.length);
  }

  if (digits.startsWith(`${country}0`) && digits.length === country.length + 11) {
    digits = digits.slice(country.length + 1);
  } else if (digits.startsWith(country) && digits.length === country.length + 10) {
    digits = digits.slice(country.length);
  }

  return digits;
}

export function isValidIndianMobile(phone) {
  const digits = normalizePhone(phone);
  return /^[6-9]\d{9}$/.test(digits);
}

export function formatPhone(phone) {
  const digits = normalizePhone(phone);
  if (!digits) return '';
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return `+${digits}`;
}

function fullNumber(phone) {
  const digits = normalizePhone(phone);
  if (!digits) return '';
  return digits.length === 10 ? `${DEFAULT_COUNTRY}${digits}` : digits;
}

export function telLink(phone) {
  const full = fullNumber(phone);
  return full ? `tel:+${full}` : '';
}

export function waLink(phone, text = '') {
  const full = fullNumber(phone);
  if (!full) return '';
  const base = `https://wa.me/${full}`;
  const body = String(text ?? '');
  return body ? `${base}?text=${encodeURIComponent(body)}` : base;
}

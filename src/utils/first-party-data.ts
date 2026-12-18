const HONORIFICS_REGEX = /^(sr\.?|sra\.?|srta\.?|dr\.?|dra\.?|ing\.?|lic\.?|msc\.?|ph\.?d\.?)\s+|\s+(jr\.?|sr\.?|ii|iii|iv)$/gi;

export function normalizeName(raw: string): string {
  return raw
    .trim()
    .replace(HONORIFICS_REGEX, '')
    .replace(/\s+/g, ' ')
    .toLowerCase(); // Conserva acentos (ej. "andrés", "pérez") según especificación Google Ads
}

export function normalizeEmail(raw: string): string {
  return raw.replace(/\s+/g, '').toLowerCase();
}

export function normalizeCountryISO2(raw: string): string {
  const clean = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(clean) ? clean : 'CO';
}

export function normalizePhoneE164(rawPhone: string, dialCode: string): string | null {
  const digitsOnly = rawPhone.replace(/[^\d+]/g, '');
  if (!digitsOnly) return null; // Nunca hashear cadenas vacías

  const cleanDial = dialCode.startsWith('+') ? dialCode : `+${dialCode.replace(/\D/g, '')}`;
  const e164 = digitsOnly.startsWith('+')
    ? `+${digitsOnly.slice(1).replace(/\D/g, '')}`
    : `${cleanDial}${digitsOnly.replace(/\D/g, '')}`;

  return /^\+[1-9]\d{6,14}$/.test(e164) ? e164 : null;
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

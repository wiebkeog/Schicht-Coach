// Passwörter, Startcodes, Sitzungen und eine Bremse gegen Durchprobieren.
// Nur Bordmittel von Node (crypto), keine zusätzlichen Pakete.
import { randomBytes, randomInt, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const COST = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 32;

// Geheimnis (Passwort oder Startcode) nie im Klartext speichern, nur als scrypt-Hash mit Salz
export async function hashSecret(secret) {
  const salt = randomBytes(16);
  const key = await scryptAsync(secret, salt, KEY_LENGTH, COST);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifySecret(secret, stored) {
  if (!stored) {
    // Gleich viel Rechenzeit wie ein echter Vergleich, damit man an der Antwortzeit
    // nicht ablesen kann, ob es den Benutzernamen gibt.
    await scryptAsync(String(secret), 'kein-salz-vorhanden', KEY_LENGTH, COST);
    return false;
  }
  const [, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await scryptAsync(String(secret), Buffer.from(salt, 'base64'), expected.length, COST);
  return timingSafeEqual(actual, expected);
}

// Codes ohne leicht verwechselbare Zeichen (kein 0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode() {
  let code = '';
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export const normalizeCode = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

// Nach `max` Fehlversuchen ist für `windowMs` Schluss (pro Schlüssel, z. B. pro Benutzername)
export function createLimiter({ max = 5, windowMs = 10 * 60 * 1000 } = {}) {
  const hits = new Map();
  const current = (key) => {
    const entry = hits.get(key);
    if (entry && Date.now() - entry.since > windowMs) {
      hits.delete(key);
      return null;
    }
    return entry;
  };
  return {
    blocked: (key) => (current(key)?.count ?? 0) >= max,
    fail(key) {
      const entry = current(key);
      if (entry) entry.count += 1;
      else hits.set(key, { count: 1, since: Date.now() });
    },
    reset: (key) => hits.delete(key),
  };
}

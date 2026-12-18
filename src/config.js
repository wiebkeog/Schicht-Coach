// Einstellungen aus Umgebungsvariablen (siehe .env.example).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Eine .env-Datei ist optional. Echte Umgebungsvariablen (z. B. auf Railway) haben Vorrang.
try {
  process.loadEnvFile(path.join(root, '.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}

export const dataDir = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(root, 'data');
export const dbFile = path.join(dataDir, 'schicht-coach.db');
export const timeZone = process.env.APP_TIMEZONE || 'Europe/Berlin';

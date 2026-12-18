// Startet den Schicht-Coach.  Aufruf:  npm start
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { openDb } from './src/db.js';
import { createHandler } from './src/app.js';
import { randomCode, normalizeCode } from './src/auth.js';
import { localNow } from './src/time.js';
import { dataDir, dbFile, timeZone } from './src/config.js';

const port = Number(process.env.PORT) || 3000;
mkdirSync(dataDir, { recursive: true });
const db = openDb(dbFile);

// Einrichtungscode für das allererste Team-Setup: aus SETUP_CODE oder zufällig
const setupCode = normalizeCode(process.env.SETUP_CODE) ? process.env.SETUP_CODE : randomCode();

const handler = createHandler({ db, setupCode, now: () => localNow(timeZone) });

const server = createServer(handler);
server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error(`Port ${port} ist schon belegt. Läuft der Schicht-Coach schon in einem anderen Fenster?`);
  console.error(`Dann einfach http://localhost:${port} im Browser öffnen.`);
  process.exit(1);
});
server.listen(port, () => {
  console.log(`Schicht-Coach läuft: http://localhost:${port}`);
  console.log(`Datenbank: ${dbFile}`);
  if (!db.prepare('SELECT 1 AS x FROM team').get()) {
    console.log(`Noch kein Team eingerichtet. Einrichtungscode: ${setupCode}`);
  }
});

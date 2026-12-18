# Schicht-Coach

Prototyp einer Web-App für Gastro-Teams. Die Schichtleitung plant Schichten im Kalender und legt pro Schicht Aufgaben mit XP fest. Das Team hakt die Aufgaben am Handy ab, die nächste Schicht prüft die Übergabe und gibt Feedback. Wer eine gute Idee hat, meldet sie in der App. Jede Person meldet sich mit einem eigenen Passwort an.

Die App läuft im Browser. Auf dem Handy lässt sie sich auf den Startbildschirm legen und sieht dann aus wie eine App.

Ziele und Entscheidungen stehen in [BRIEF.md](BRIEF.md), das Skript für den Nutzertest in [NUTZERTEST.md](NUTZERTEST.md).

## Starten (Windows)

Voraussetzung ist Node.js ab Version 22.13, auf diesem Laptop ist es installiert. Weitere Pakete braucht die App nicht, `npm install` ist also nicht nötig.

**Am einfachsten per Doppelklick im Projektordner:**

1. `demo-neu-laden.cmd` legt erfundene Demo-Daten an. Achtung: Vorher werden alle Daten gelöscht.
2. `start.cmd` startet die App und öffnet nach zwei Sekunden http://localhost:3000 im Browser. Das schwarze Fenster muss offen bleiben. Wer es schließt, beendet die App.

**Oder im Terminal** (PowerShell im Projektordner):

```powershell
npm.cmd run demo:reset
```

```powershell
npm.cmd start
```

Danach http://localhost:3000 im Browser öffnen.

Warum `npm.cmd` statt `npm`? Windows blockiert in PowerShell standardmäßig das Skript `npm.ps1`, `npm.cmd` ist davon nicht betroffen. In der Eingabeaufforderung (cmd) funktioniert auch einfach `npm`.

## Demo ausprobieren

Alle Personen und Daten sind erfunden. Das Passwort ist für alle Konten `demo1234`. Wer ein anderes will, trägt es in `.env` unter `DEMO_PASSWORD` ein.

| Benutzername | Rolle | Was man dort ausprobieren kann |
|---|---|---|
| `mara` | Schichtleitung | Schichten und Termine anlegen, Aufgaben und XP festlegen, Ideen entscheiden, Team verwalten |
| `lena` | Team | arbeitet gerade, hakt Aufgaben ab und prüft die Übergabe der vorherigen Schicht |
| `aylin`, `jonas` | Team | arbeiten gerade mit Lena |
| `tom`, `sven` | Team | waren in der vorherigen Schicht und sehen nach Lenas Prüfung das Feedback im Profil |
| `noah` | neu | noch nicht aktiviert: unter „Konto aktivieren“ mit dem Startcode, den `demo-neu-laden` anzeigt |

Die Demo rechnet alle Uhrzeiten ab dem Moment, in dem sie angelegt wird. Vor einer Vorführung oder dem Nutzertest sollte man sie deshalb kurz vorher neu laden.

Um zwei Personen gleichzeitig zu sehen, ein zweites Browserfenster im privaten Modus öffnen. Abmelden geht über Profil → Abmelden.

## Mit dem Handy testen (im selben WLAN)

1. Die App am Laptop starten.
2. Die IP-Adresse des Laptops herausfinden: in PowerShell `ipconfig` eingeben und die Zeile „IPv4-Adresse“ suchen, zum Beispiel `192.168.178.23`.
3. Am Handy im Browser `http://192.168.178.23:3000` öffnen (mit deiner Adresse).
4. Beim ersten Start fragt Windows nach der Firewall. Dort „Private Netzwerke“ erlauben, sonst kommt das Handy nicht durch. Wer die Frage weggeklickt hat, ändert das später unter Windows-Sicherheit → Firewall → „Zugriff von App durch Firewall zulassen“ → Node.js → Privat.
5. Optional die Seite zum Startbildschirm hinzufügen: Android über das Browsermenü, iPhone über Teilen → „Zum Home-Bildschirm“.

## Eigenes Team einrichten (ohne Demo)

1. Die App beenden und den Ordner `data` löschen. Damit ist alles weg, auch die Demo.
2. Die App starten. Im schwarzen Fenster steht dann ein Einrichtungscode, zum Beispiel `Einrichtungscode: K7PQ-4XZ2`.
3. Im Browser „Team einrichten“ ausfüllen. Wer das tut, wird die erste Schichtleitung.
4. Unter Team → „Person hinzufügen“ eintragen. Die App zeigt **einmalig** einen Startcode, den man der Person persönlich gibt.
5. Die Person öffnet die App, wählt „Konto aktivieren“ und gibt Benutzername und Startcode ein. Danach legt sie ihr eigenes Passwort fest, das nur sie kennt.
6. Wer das Passwort vergessen hat, bekommt von der Schichtleitung unter Team → „Neuen Startcode erzeugen“ einen neuen Code. Das alte Passwort gilt dann nicht mehr.
7. Wer das Team verlässt, wird unter Team → „Deaktivieren“ sofort abgemeldet.

## So funktioniert es

- **Abhaken:** Jede Person hakt nur in ihrer eigenen Schicht ab, und zwar ab einer Stunde vor Schichtbeginn bis zur Übergabe-Prüfung. Zugewiesene Aufgaben hakt nur die zugewiesene Person ab, Aufgaben „für alle“ jede Person der Schicht. Rückgängig machen kann nur, wer abgehakt hat. Auf dem Kreppband stehen Name und Uhrzeit.
- **XP:** Die Schichtleitung legt die XP für jede Aufgabe einzeln fest. Abgehakte XP zählen sofort, aber erst einmal vorläufig. Bestätigt die Folgeschicht „Passt“, gelten sie fest. Bei „Lücke“ gibt es für diese Aufgabe keine XP.
- **Übergabe prüfen:** Die nächste Schicht prüft, sobald die vorherige vorbei ist, frühestens eine Stunde vor ihrem eigenen Beginn. Für jede Aufgabe wählt sie „Passt“ oder „Lücke“ und nennt bei einer Lücke den Grund. Dazu kommen 1 bis 5 Sterne und auf Wunsch ein Kommentar. Der Name der prüfenden Person steht dabei, und niemand prüft die eigene Schicht. Die Schichtleitung kann jede beendete Schicht prüfen, in der sie nicht selbst gearbeitet hat. Nach der Prüfung ist die Schicht abgeschlossen.
- **Ideen:** Jede Person kann Ideen einreichen. Die Schichtleitung nimmt sie an und vergibt XP als Belohnung, oder sie lehnt mit einer Antwort ab. Eine angenommene Idee kann zur Standardaufgabe werden und steht dann in allen offenen und künftigen Schichten.
- **Plan:** Der Monatskalender zeigt Schichten und Termine wie Lieferungen oder Teamsitzungen. Im Profil stehen die geplanten Stunden für diese Woche und diesen Monat.

## Automatische Tests

```powershell
npm.cmd test
```

Die 10 Tests prüfen Einrichtung, Login, Startcode, die Sperre nach 5 Fehlversuchen, den Kern-Ablauf (Schicht anlegen, abhaken, prüfen, bewerten), Schichten über Mitternacht, Ideen, Kalender, Deaktivieren und den Schutz der Dateien. Sie laufen mit einer Datenbank im Arbeitsspeicher und rühren die echten Daten nicht an.

## Online stellen mit Railway

**Kosten** (Stand 4. Dezember 2026, vor dem Start bitte auf [railway.com/pricing](https://railway.com/pricing) nachsehen):

- Der **Free-Plan** enthält 5 $ Nutzung pro Monat und braucht keine Kreditkarte. Dazu gehört ein Volume mit 0,5 GB, das für die Datenbank reicht. Neue Konten starten mit 30 Tagen Testphase. Quellen: [Changelog vom 4.12.2026](https://railway.com/changelog/2026-12-04-free-plan-5-dollars), [Free-Plan-Doku](https://docs.railway.com/pricing/free-plan).
- Im Free-Plan schläft die App nach einigen Minuten ohne Nutzung ein. Der erste Aufruf danach dauert ein paar Sekunden. Ist das Guthaben aufgebraucht, stoppt sie bis zum nächsten Monat. Die Daten bleiben erhalten.
- Der **Hobby-Plan** kostet 5 $ im Monat, dort läuft die App ohne Pause.
- Lokal am Laptop kostet die App nichts.

**Schritte:**

1. Den Code auf GitHub bringen: Der Projektordner ist schon mit einem GitHub-Repository verbunden. In GitHub Desktop die Änderungen committen und mit „Push origin“ hochladen.
2. Auf railway.com mit GitHub anmelden, ein neues Projekt anlegen, „Deploy from GitHub repo“ wählen und das Repository aussuchen. Railway erkennt Node.js selbst und startet die App mit `npm start`.
3. Ein Volume anlegen und an den Service hängen, Mount Path `/data`. Die App findet das Volume von selbst.
4. Unter „Variables“ eintragen:
   - `SETUP_CODE`: ein selbst ausgedachter Code für die Einrichtung. Es zählen nur Buchstaben und Ziffern, Groß- und Kleinschreibung ist egal.
   - `APP_TIMEZONE`: `Europe/Berlin`
5. Unter „Settings → Networking“ eine Domain erzeugen, die Adresse öffnen und mit dem `SETUP_CODE` das Team einrichten.

Die Adresse ist öffentlich erreichbar. Dagegen schützen der Einrichtungscode, die eigenen Passwörter und die Sperre nach Fehlversuchen.

## Daten und Sicherheit

- **Gespeichert werden** Teamname, Name, Benutzername und Rolle, außerdem Schichten, Termine, Aufgaben, wer wann abgehakt hat, Übergabe-Prüfungen mit Sternen und Kommentar, Ideen und XP. E-Mail-Adressen, Telefonnummern und Trinkgeld speichert die App nicht.
- Passwörter und Startcodes liegen nur als Hash in der Datenbank (scrypt). Die Anmeldung läuft über ein Cookie, das 30 Tage gilt. Nach 5 Fehlversuchen ist ein Benutzername 10 Minuten gesperrt.
- Die App nutzt keine externen Dienste: kein Tracking, keine Webfonts, keine KI. Alles liegt in `data/schicht-coach.db` beziehungsweise im Railway-Volume.
- Im Repo liegen keine Geheimnisse. Die Datei `.env` steht in `.gitignore`, die Vorlage ist `.env.example`.
- **Alles löschen:** die App beenden und den Ordner `data` löschen (auf Railway das Volume).
- Der Projektordner liegt in OneDrive, die Datenbank wird also mitsynchronisiert. Für den Prototyp ist das in Ordnung. Wer das nicht will, trägt in `.env` einen anderen Ordner ein, zum Beispiel `DATA_DIR=C:\SchichtCoachDaten`.
- Für Tests nur erfundene Namen verwenden. Für den Nutzertest steht in [NUTZERTEST.md](NUTZERTEST.md), wie Einwilligung und Datensparsamkeit funktionieren.

## Grenzen des Prototyps

- Pro Installation gibt es nur ein Team.
- Jede Schicht wird einzeln angelegt, Vorlagen für ganze Wochen gibt es noch nicht.
- Es gibt keine Push-Benachrichtigungen und keine E-Mails. Bei vergessenem Passwort hilft ein neuer Startcode von der Schichtleitung.
- Folgende Funktionen sind nicht enthalten: Chat, der Nachrichten in Aufgaben verwandelt, Trinkgeld und weitere persönliche Arbeitsdaten außer den geplanten Stunden.
- Alle Uhrzeiten gelten in einer Zeitzone (`APP_TIMEZONE`).
- Getestet wurde lokal am Laptop. Auf Railway lief die App noch nicht.

## Projektaufbau

| Datei | Inhalt |
|---|---|
| `server.js` | startet den Server |
| `src/app.js` | alle Regeln und die Schnittstelle (API) |
| `src/db.js` | Tabellen der Datenbank (SQLite, in Node.js eingebaut) |
| `src/auth.js` | Passwörter, Startcodes, Sperre nach Fehlversuchen |
| `src/time.js` | Uhrzeiten und Zeitzone |
| `src/config.js` | Einstellungen aus `.env` und Umgebungsvariablen |
| `public/` | Oberfläche: `index.html`, `app.js`, `style.css` |
| `scripts/demo.js` | erfundene Demo-Daten |
| `test/api.test.js` | automatische Tests |
| `start.cmd`, `demo-neu-laden.cmd` | Doppelklick-Start für Windows |

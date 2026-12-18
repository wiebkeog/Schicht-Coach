# Build-Brief: Schicht-Coach (Stand nach dem Bau des Prototyps)

Grundlage sind die Idee-Screenshots, der freigegebene Brief aus Phase 1 und eure Antworten darauf. Was sich gegenüber dem Entwurf geändert hat, ist mit **(geändert)** markiert. Unbelegtes ist als **(Annahme)** markiert.

## 1. Problem und Nutzer

- **Nutzer:** Mitarbeitende in Gastro-Teams und ihre Schichtleitung. Testumfeld ist der Nudelladen. Nagelstudios und Friseure sind nur eine spätere Perspektive.
- **Problem:** Die Arbeit ist ungleich verteilt. Manche übersehen Aufgaben oder lassen sie liegen, andere übernehmen sie zusätzlich. Das führt zu Mehrbelastung, Frust und dem Gefühl, ungerecht behandelt zu werden. Verbesserungsideen aus dem Alltag gehen verloren, zum Beispiel neue Lappen kaufen statt die alten zu waschen.
- **Heutige Lösung:** mündliche Absprachen, Zettel oder WhatsApp **(Annahme, nicht besprochen)**.

## 2. Evidenz

- **Belegt:** eigene Erfahrung im Nudelladen, inklusive des Lappen-Beispiels.
- **Annahmen:**
  - Das Problem gibt es auch in anderen Gastro-Teams.
  - Die Schichtleitung will Aufgaben digital anlegen.
  - XP motivieren die Mitarbeitenden.

## 3. Riskanteste Annahme

> Mitarbeitende haken ihre Aufgaben während der Schicht wirklich am Handy ab und empfinden den Übergabe-Check als fair und nicht als Kontrolle.

- **Test (geändert):** Der Test wird simuliert, als Rollenspiel mit erfundenen Personen und der Demo-Version. Das Skript steht in [NUTZERTEST.md](NUTZERTEST.md). Ein Rollenspiel zeigt, ob die App verständlich ist und wie sich die Prüfung anfühlt. Ob echte, wenig motivierte Mitarbeitende sie im Alltag nutzen, kann es nicht beweisen. Dafür bleibt der Wochentest im Nudelladen der nächste Schritt.
- **Weitermachen:** Mindestens 4 von 5 schaffen ihre Aufgaben ohne Hilfe. Der Check wird im Schnitt mit mindestens 3 von 5 als fair bewertet.
- **Ändern:** Die Bedienung klappt, aber der Check fühlt sich nach Kontrolle an. Dann wird er umgebaut, zum Beispiel ohne Namen und als „offene Punkte“ statt „Lücken“.
- **Verwerfen:** Höchstens 2 von 5 würden die App in echten Schichten nutzen, auch nach Erklärung.

## 4. Lösung: Kern-Flow und Umfang des Prototyps

**Kern-Flow (gebaut):**

1. Die Schichtleitung legt Schichten im Kalender an, teilt Personen ein und legt Aufgaben mit **variablen XP pro Aufgabe** fest **(geändert, euer Wunsch)**.
2. Mitarbeitende sehen „Heute“ mit ihrer Schicht und ihrer persönlichen Aufgabenliste, haken ab und sammeln XP.
3. Die Folgeschicht prüft die Übergabe: für jede Aufgabe „Passt“ oder „Lücke“ mit Grund, dazu 1 bis 5 Sterne und Feedback mit Namen **(geändert: Bewertung kam dazu, euer Wunsch)**. XP für Lücken verfallen.

**Ebenfalls gebaut:**

4. „Idee melden“: Eine angenommene Idee bringt XP und kann eine Standardaufgabe für alle Schichten werden.
5. Kalender mit Schichtplan und Terminen, geplante Stunden pro Woche und Monat **(geändert: war erst außerhalb des Umfangs)**.
6. Team-Übersicht für die Schichtleitung mit XP, erledigten Aufgaben, Lücken und Sternen der letzten 30 Tage.
7. **Login (geändert):** Statt Team-Code und Namensliste meldet sich jede Person selbst an. Die Schichtleitung legt die Person an und gibt ihr einen einmaligen Startcode, die Person setzt dann ihr eigenes Passwort. So kann sich niemand als jemand anderes ausgeben.

## 5. Rahmenbedingungen

- **Zeit:** so viel wie jetzt möglich, Ziel ist ein vorführbarer Prototyp.
- **Erfahrung:** keine Programmiererfahrung. Deshalb gibt es Doppelklick-Start, eine README für Einsteiger und keine Zusatzpakete.
- **Budget:** kostenlos. Lokal am Laptop kostet nichts. Der Railway Free-Plan enthält derzeit 5 $ pro Monat, die App schläft dort aber bei Nichtnutzung ein.
- **Zielgerät:** Smartphone im Browser, mobile-first. Am Laptop funktioniert die App auch.

## 6. Technik

- **(geändert)** Node.js ohne Zusatzpakete, also auch ohne Express. Der Webserver, die SQLite-Datenbank, die Passwort-Verschlüsselung und die Tests sind alle in Node.js eingebaut. Dadurch muss man nichts installieren, und nichts kann veralten.
- Die Oberfläche besteht aus schlichtem HTML, CSS und JavaScript ohne Build-Schritt.
- Hosting ist lokal oder auf Railway mit Volume für die Datenbank. Der Code kommt auf GitHub.

## 7. Daten und Sicherheit

- **Gespeichert werden:**
  - Team: Teamname
  - Personen: Name, Benutzername, Rolle
  - Planung: Schichten, Termine, Aufgaben
  - Abhaken: wer wann abgehakt hat
  - Übergabe: Prüfungen mit Sternen und Kommentar
  - Ideen und XP

  E-Mail-Adressen, Telefonnummern und Trinkgeld werden nicht gespeichert.
- Passwörter und Startcodes werden nur als Hash gespeichert. Nach 5 Fehlversuchen ist der Benutzername 10 Minuten gesperrt. Deaktivierte Personen werden sofort abgemeldet.
- Im Repo liegen keine Geheimnisse: `.env` steht in `.gitignore`, die Vorlage ist `.env.example`.
- Entwicklung und automatische Tests laufen nur mit erfundenen Daten.
- Es gibt keine KI-Funktion, also keine API-Kosten und kein Kostenlimit nötig.
- **Nutzertest:** Es werden nur Spitznamen und Notizen erhoben, keine Aufnahmen. Vorher holt ihr die Einwilligung ein, nach der Auswertung werden die Daten gelöscht.

## 8. Nicht im Umfang

- Chat, der Nachrichten in Aufgaben verwandelt
- Trinkgeld und persönliche Arbeitsdaten außer den geplanten Stunden
- Push-Benachrichtigungen und E-Mails
- native App
- mehrere Teams oder Filialen
- andere Branchen
- Wochenvorlagen für Schichten

## 9. Offene Fragen

1. Wann kann der echte Test im Nudelladen stattfinden? Ist die Ladenleitung einverstanden?
2. Reicht Railway im Free-Plan, mit Einschlafen, oder läuft die Vorführung lokal?
3. Soll beim Übergabe-Feedback der Name der prüfenden Person stehen bleiben? Das klärt der Nutzertest.
4. Die Team-Übersicht der Schichtleitung zeigt XP und Lücken pro Person. Hilft das der Fairness, oder erzeugt es Druck? Auch das klärt der Nutzertest.

## 10. Definition of Done

- [x] Die Schichtleitung legt Schichten mit Aufgaben an, teilt sie zu und legt die XP pro Aufgabe fest.
- [x] Mitarbeitende sehen ihre Liste am Handy, haken ab und sehen ihre XP.
- [x] Die Folgeschicht prüft die Übergabe, nennt bei Lücken einen Grund und bewertet mit Sternen und Feedback.
- [x] Ideen lassen sich melden. Angenommene Ideen werden zur Aufgabe für alle.
- [x] Es gibt einen Kalender mit Schichtplan und Terminen.
- [x] Jede Person hat ein eigenes Login mit eigenem Passwort.
- [x] Im Repo liegen keine Geheimnisse. Die Beispieldaten sind erfunden.
- [x] Haupt-Flow und Fehlerfälle sind getestet: 10 automatische Tests, dazu von Hand im Browser durchgeklickt.
- [x] Die README erklärt Start und Deployment.
- [ ] Die App läuft auf Railway. Dafür braucht es euer Railway-Konto, die Schritte stehen in der README.

# Betrieb: Sicherung, Wiederherstellung, Reverse-Proxy, VPN und Secrets

**Status:** Anleitung und Skripte für Punkt 1 von #281 („Backup und Wiederherstellung, geübt“). Der DE-Restore ist einmal in einem Container geübt (Abschnitt 8); der Restore auf einem frischen Rechner steht noch aus und wird vom Projektinhaber auf dem Produktivrechner durchgeführt und eingetragen. Die Fragen aus #286 sind entschieden (Abschnitt 10) (Entscheidung des Projektinhabers, 2026-11-06). `technology.md` §34 verlangt einen **getesteten** Restore, nicht nur einen dokumentierten.

**Grundlage:** `docker-compose.yml` (Dienste, Volumes, Datenbanknamen), `technology.md` §34. Nur synthetische Beispiele: diese Datei nennt keine Person, keinen Rechnernamen und keine Zugangsdaten einer echten Installation.

**Gliederung:** ein Betriebsdokument für #281 (Entscheidung des Projektinhabers, 2026-11-06): Abschnitte 1 bis 8 Sicherung und Wiederherstellung (Punkt 1), Abschnitt 9 Reverse-Proxy, VPN und Secrets (Punkt 4), Abschnitt 10 Entscheidungen zu #286, Abschnitt 11 Pinning und Aktualisierung der Images und Actions (VC-X-09), mit Dependabot (11.6).

## 1. Was gesichert wird

| Teil | Dienst (Compose) | Datenbank | Volume | Werkzeug | Datei |
|---|---|---|---|---|---|
| DE (Vermieter Cockpit) | `de-postgres` (PostgreSQL 16) | `${DE_DB_NAME:-de}`, Benutzer `${DE_DB_USER:-de}` | `de-postgres-data` | `pg_dump -Fc` (custom format) | `de-<Zeitstempel>.dump` |
| MRE (MicroRealEstate) | `mongo` (MongoDB 7) | `mredb` (aus `MONGO_URL` der MRE-Dienste) | `mre-mongo-data` | `mongodump --archive --gzip` | `mre-<Zeitstempel>.archive.gz` |
| MRE-Dateien | `pdfgenerator` | – (Dateien) | `mre-pdf-uploads` → `/usr/app/services/pdfgenerator/uploads`, `mre-pdf-data` → `/usr/app/services/pdfgenerator/pdf_documents` | `tar` im Container | `mre-files-<Zeitstempel>.tar.gz` |

**MRE-Dateien (Befund vom 2026-11-06):** Der gepinnte `pdfgenerator` (`MRE_VERSION` 479d0ad, Image auf `node:20.17-alpine`, `WORKDIR /usr/app`) legt hochgeladene Dokumente mit multer `diskStorage` unter `UPLOADS_DIRECTORY` ab, Standard `/usr/app/services/pdfgenerator/uploads` (je Organisation ein Unterordner); erzeugte PDFs schreibt er nach `PDF_DIRECTORY`, Standard `/usr/app/services/pdfgenerator/pdf_documents` (`services/pdfgenerator/src/index.js` Zeilen 36 bis 44, `src/utils/uploadmiddelware.js`, `src/pdf.js`). Ohne Volume liegen beide auf der Schicht des Containers und gehen bei jedem Neuerstellen verloren; das Upstream-Compose hat dieselbe Lücke (Backlog VC-X-60). `docker-compose.yml` hängt deshalb zwei benannte Volumes an (Entscheidung des Projektinhabers, 2026-11-06). Erzeugte PDFs entstehen bei jedem Abruf neu aus den Daten in MongoDB; gesichert werden sie trotzdem, sie sind klein.

**Abweichung von der Entscheidung, zur Bestätigung:** Die Entscheidung nennt `data/` als zweites Verzeichnis. `/usr/app/services/pdfgenerator/data` enthält aber keinen Datenbestand, sondern Code des Images (`data/index.js`, `data/invoice/index.js`, `data/rentcall*/index.js`, die Datenquellen der Vorlagen, geladen über `DATA_DIRECTORY` in `src/datapicker.js`). Ein Volume darüber würde diesen Code beim ersten Start einfrieren und bei jedem MRE-Update veralten lassen. `mre-pdf-data` hängt deshalb an `pdf_documents/`, dem Ort der erzeugten PDFs.

**Umstellung einer bestehenden Installation:** Beim ersten `docker compose up` mit den Volumes wird `pdfgenerator` neu erstellt, und was bis dahin in seinen Verzeichnissen lag, ist weg. Vorher sichern: `docker compose cp pdfgenerator:/usr/app/services/pdfgenerator/uploads ./uploads-vorher`, danach mit `docker compose cp ./uploads-vorher/. pdfgenerator:/usr/app/services/pdfgenerator/uploads/` zurückspielen. Neue benannte Volumes übernehmen beim ersten Einhängen Inhalt und Eigentümer (UID 1000) des Image-Verzeichnisses.

Nicht in den Dumps, aber für eine Wiederherstellung nötig:

- **`.env`** mit allen Secrets (`DE_DB_PASSWORD`, `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`, `RESET_TOKEN_SECRET`, `APPCREDZ_TOKEN_SECRET`, `REDIS_PASSWORD`, `CIPHER_KEY`, `CIPHER_IV_KEY`, ggf. `MRE_VERSION`). Wird **getrennt** gesichert (Passwortmanager oder verschlüsselter Speicher), nie neben den Dumps und nie im Repository. **`CIPHER_KEY` und `CIPHER_IV_KEY` sind unverzichtbar:** MRE verschlüsselt damit Felder in MongoDB; ein MRE-Dump ohne diese beiden Werte ist nicht vollständig nutzbar.
- **Der Code-Stand:** die Datei `MANIFEST` jeder Sicherung nennt den Git-Commit der Installation und die MRE-Version. Der Restore läuft mit demselben oder einem neueren Commit; ein neuerer wendet beim Start nur die fehlenden Migrationen an.
- Redis wird nicht gesichert: dort liegen nur Sitzungen und Tokens des MRE-Authenticators, die nach einem Restore neu entstehen (alle Nutzer melden sich neu an).
- DE speichert keine Dokument-Binärdateien.
- Ist für eine Organisation in MRE ein Backblaze-B2-Speicher eingetragen, lädt der `pdfgenerator` Uploads zusätzlich dorthin; dieser Speicher wird von hier nicht gesichert.

## 2. Täglicher Cron

`scripts/ops/backup.sh` erstellt die Dumps und das Datei-Archiv **innerhalb der Container** über `docker compose exec -T` und schreibt sie über die Standardausgabe in ein Verzeichnis **außerhalb der Docker-Volumes** (Standard `/var/backups/vermieter-cockpit`). Es braucht kein Passwort: `pg_dump` verbindet sich im Container über den lokalen Socket (im offiziellen `postgres`-Image `trust` für lokale Verbindungen), MongoDB läuft im Compose-Netz ohne Authentifizierung und ist von außen nicht erreichbar.

Beispiel `/etc/cron.d/vermieter-cockpit` (der Benutzer `backup` ist Mitglied der Gruppe `docker`; die Installation liegt in `/opt/vermieter-cockpit`):

```cron
MAILTO=betrieb@example.org
# Täglich 03:17 Uhr: DE- und MRE-Dump, MRE-Dateien, Prüfung, Aufbewahrung, Verschlüsselung, Kopie an den zweiten Ort.
17 3 * * * backup cd /opt/vermieter-cockpit && BACKUP_DIR=/srv/backup/vermieter-cockpit BACKUP_ENCRYPT_CMD='age -R /etc/vermieter-cockpit/backup-recipients.txt' BACKUP_COPY_CMD='rclone copy --immutable "$BACKUP_OUTBOX" offsite:vc-backup' scripts/ops/backup.sh >>/var/log/vermieter-cockpit-backup.log 2>&1
# Täglich 09:47 Uhr: Überwachung (Abschnitt 2a).
47 9 * * * backup BACKUP_DIR=/srv/backup/vermieter-cockpit /opt/vermieter-cockpit/scripts/ops/backup-check.sh
```

Konfiguration über Umgebungsvariablen (alle optional; die vollständige Liste steht im Kopf des Skripts):

| Variable | Standard | Bedeutung |
|---|---|---|
| `BACKUP_DIR` | `/var/backups/vermieter-cockpit` | Zielverzeichnis, außerhalb der Docker-Volumes |
| `COMPOSE_DIR` | Wurzel des Repositorys | Verzeichnis von `docker-compose.yml` und `.env` |
| `COMPOSE_CMD` | `docker compose` | Compose-Aufruf |
| `BACKUP_TARGETS` | `de mre mre-files` | was gesichert wird |
| `DE_PG_SERVICE`, `DE_DB_USER`, `DE_DB_NAME` | `de-postgres`, aus `.env`, sonst `de` | DE-Datenbank |
| `MRE_MONGO_SERVICE`, `MRE_MONGO_DB` | `mongo`, `mredb` | MRE-Datenbank |
| `MRE_FILES_SERVICE`, `MRE_FILES_ROOT`, `MRE_FILES_DIRS` | `pdfgenerator`, `/usr/app/services/pdfgenerator`, `uploads pdf_documents` | MRE-Dateien |
| `KEEP_DAILY`, `KEEP_WEEKLY`, `KEEP_MONTHLY` | `14`, `8`, `12` | Aufbewahrung (Abschnitt 4); je mindestens `1` |
| `WEEKLY_DAY` | `7` (Sonntag) | Wochentag der Wochensicherung |
| `BACKUP_ENCRYPT_CMD`, `BACKUP_ENCRYPT_SUFFIX` | leer, `.age` | Verschlüsselung vor der Kopie (Abschnitt 3) |
| `BACKUP_COPY_CMD` | leer | Kopie an den zweiten Ort (Abschnitt 3); ohne Verschlüsselung verweigert |
| `BACKUP_COPY_ENCRYPTS` | `0` | `1` nur, wenn das Kopierwerkzeug selbst verschlüsselt (restic) |

Ablauf eines Laufs:

1. Sperre `BACKUP_DIR/.lock` (nur ein Lauf gleichzeitig; nach einem Absturz von Hand entfernen).
2. DE: `pg_dump -U <user> -d <db> -Fc --no-owner --no-privileges` in ein Arbeitsverzeichnis `BACKUP_DIR/.work-…`.
3. MRE: `mongodump --db=mredb --archive --gzip` in dasselbe Arbeitsverzeichnis.
4. MRE-Dateien: `tar -C /usr/app/services/pdfgenerator -cf - uploads pdf_documents` im Container, auf dem Host mit `gzip` gepackt.
5. Prüfung jeder Datei (Abschnitt 5), dann `MANIFEST` (Zeitpunkt, Rechner, Git-Commit, MRE-Version, Datei-Verzeichnisse) und `SHA256SUMS`.
6. Das Arbeitsverzeichnis wird in einem Schritt zu `daily/JJJJ-MM-TT` umbenannt: ein Verzeichnis unter `daily/` ist immer vollständig. Ein abgebrochener Lauf hinterlässt nichts außer seiner Meldung.
7. Wochen- und Monatskopie, Aufbewahrung.
8. Verschlüsselung des Laufs nach `outbox/`, dann Kopie an den zweiten Ort (Abschnitt 3).

Jeder Fehler beendet das Skript mit Status ungleich 0 und einer Meldung „FEHLER“ oder „abgebrochen“ auf stderr; Cron verschickt diese Ausgabe per Mail, wenn `MAILTO` gesetzt ist.

## 2a. Überwachung

Eine Sicherung, die still ausbleibt, ist der häufigste Ausfall; ein Fehler-Mail fehlt dann gerade, weil der Lauf nie startet. Deshalb meldet ein eigener Cron-Eintrag aktiv (Entscheidung des Projektinhabers, 2026-11-06): `scripts/ops/backup-check.sh` prüft die jüngste Sicherung unter `daily/` und schlägt Alarm, wenn

- keine Sicherung da ist (oder `daily/` fehlt),
- sie älter als `BACKUP_MAX_AGE_HOURS` ist (Standard **26 Stunden**, gemessen an `created_utc` im `MANIFEST`), oder
- ihre `SHA256SUMS` nicht stimmen.

Ein Alarm ist eine Zeile auf stderr und Status 1; Cron verschickt sie per Mail an `MAILTO` (Standardweg). Mit `BACKUP_ALERT_CMD` läuft zusätzlich ein Befehl (`sh -c`, die Meldung in `BACKUP_ALERT_MESSAGE` und auf stdin), z. B. `curl -fsS -d @- https://ntfy.example/vc-backup`. Ohne Befund schreibt das Skript nichts und endet mit 0, Cron schickt dann keine Mail. Der Check liest keine Secrets und braucht kein Docker; er sollte einige Stunden nach der Sicherung laufen (im Beispiel 09:47 Uhr).

**Mac mini: monatlich statt täglich (Entscheidung des Projektinhabers, 2026-12-20):** „Außerdem möchte ich keine täglichen Back Ups, es reicht vollkommen, wenn wir das 1 mal im Monat machen, da es aktuell mit nur einem Objekt und ohne Mieter echt noch nichts zum sichern gibt.“ Auf dem Mac mini startet launchd `scripts/ops/backup.sh` seitdem am 1. jedes Monats um 03:17 Uhr; zusätzlich läuft die Sicherung vor jedem Update (`UPDATE_BACKUP_CMD`, Abschnitt 9.6.2). `backup-check.sh` läuft weiter täglich um 09:47 Uhr, dort mit `BACKUP_MAX_AGE_HOURS=768` (32 Tage). Folge: Zwischen zwei Läufen kann bis zu ein Monat an Eingaben verloren gehen. Die Verzeichnisse heißen weiter `daily/`; `KEEP_DAILY` zählt dort Läufe, nicht Tage. Der tägliche Cron oben bleibt der Standardweg dieser Anleitung; sobald regelmäßig gebucht wird, steht der Rhythmus wieder zur Entscheidung.

**Zurück auf täglich am Go-live-Tag (Entscheidung des Projektinhabers, 2026-12-20, Ergänzung zu #534):** Die monatliche Sicherung gilt nur, solange keine echten Mieter- oder Bankdaten vorliegen. Mit dem ersten echten Import (Go-live-Tag, #281) wechselt der Mac mini zurück auf die tägliche Sicherung, und `BACKUP_MAX_AGE_HOURS` fällt auf den Standard (26 Stunden).

## 3. Kopie an einen zweiten Ort

Eine Sicherung auf demselben Rechner schützt nicht gegen Plattenausfall, Diebstahl oder Verschlüsselungstrojaner. Den Anbieter des zweiten Orts wählt der Projektinhaber; diese Anleitung beschreibt nur den Weg dorthin (Entscheidung des Projektinhabers, 2026-11-06).

**Pflichtschritt: verschlüsseln vor dem Kopieren.** Die Dumps enthalten personenbezogene Daten (Mieter, Kontoverbindungen) und verlassen den Rechner nur verschlüsselt. `backup.sh` verweigert `BACKUP_COPY_CMD`, solange weder `BACKUP_ENCRYPT_CMD` gesetzt ist noch `BACKUP_COPY_ENCRYPTS=1` (für ein Kopierwerkzeug, das selbst verschlüsselt).

- **age (Standardweg):** einmalig auf einem anderen Gerät `age-keygen -o backup-key.txt`; den **privaten** Schlüssel nur im Passwortmanager oder offline aufbewahren, nie auf dem Server und nie im Repository. Auf den Server kommt nur der öffentliche Schlüssel (`age-keygen -y backup-key.txt`) in `/etc/vermieter-cockpit/backup-recipients.txt`; mehrere Zeilen sind mehrere Empfänger (z. B. ein Ersatzschlüssel). Mit `BACKUP_ENCRYPT_CMD='age -R /etc/vermieter-cockpit/backup-recipients.txt'` packt das Skript jeden Lauf als ein `tar` und verschlüsselt ihn nach `BACKUP_DIR/outbox/vermieter-cockpit-<stempel>.tar.age`, daneben `….sha256` über die verschlüsselte Datei. Der Server selbst kann die Kopien nicht entschlüsseln.
- **restic:** verschlüsselt selbst (Repository-Passwort aus einer Datei außerhalb des Repositorys, `RESTIC_PASSWORD_FILE`); dann `BACKUP_COPY_ENCRYPTS=1` und z. B. `BACKUP_COPY_CMD='restic backup --exclude ".*" --exclude outbox "$BACKUP_DIR"'`.

**Kopie:** Nach Verschlüsselung führt das Skript `BACKUP_COPY_CMD` mit `sh -c` aus; `BACKUP_DIR` und `BACKUP_OUTBOX` sind gesetzt. Kopiert wird nur `BACKUP_OUTBOX`, und nur hinzu, nie mit Löschen:

- **rclone** zu einem Objektspeicher: `rclone copy --immutable "$BACKUP_OUTBOX" <remote>:<pfad>`.
- **rsync** auf ein NAS über SSH: `rsync -a --ignore-existing "$BACKUP_OUTBOX/" <ziel>:<pfad>/`.

**Anforderungen an das Ziel:** Versionierung oder Objektsperre (Object Lock, NAS-Snapshots), und der Zugang des Servers darf nur hinzufügen, nicht löschen oder überschreiben, damit ein kompromittierter Rechner die Kopien nicht zerstören kann. Die Aufbewahrung am Ziel regelt dessen Lebenszyklus-Regel (Abschnitt 4), nicht das Skript. Lokal behält `outbox/` die letzten `KEEP_DAILY` Läufe. Schlägt Verschlüsselung oder Kopie fehl, bleibt die lokale Sicherung vollständig; das Skript endet trotzdem mit Fehler, damit es auffällt.

**Mac mini: verschlüsselte externe Platte als zweiter Ort (Projektinhaber, 2026-12-20):** Der zweite Ort der ersten Installation ist eine externe USB-Platte (500 GB, APFS, mit FileVault verschlüsselt), die der Projektinhaber eingerichtet hat. Abweichungen vom Weg oben, mit ihren Folgen:

- **Verschlüsselung durch das Ziel, nicht durch age:** `BACKUP_COPY_ENCRYPTS=1` ohne `BACKUP_ENCRYPT_CMD`. Das Kopierskript des Betriebs prüft vor jedem Kopieren, dass das Volume eingehängt ist und `diskutil info` „FileVault: Yes“ meldet; sonst kopiert es nichts und endet mit Fehler. Kopiert wird `daily/` mit `rsync -a`, nur hinzu; gelöscht wird auf der Platte nur nach der Jahresgrenze (unten). Danach prüft das Skript die `SHA256SUMS` des neuesten Laufs auf der Platte.
- **Die Platte hängt dauerhaft am Rechner** (Projektinhaber, 2026-12-20: „hängt fest am Mac und wird dort nie entfernt“). Sie schützt damit gegen den Ausfall der internen Platte, **nicht** gegen Diebstahl, Brand, Überspannung oder einen Verschlüsselungstrojaner auf dem Rechner: Der Rechner kann auf der Platte auch löschen, die Anforderung „nur hinzufügen“ von oben ist nicht erfüllt. Ein Ort außer Haus bleibt offen.
- **Entsperren:** Das Passwort der Platte liegt im Schlüsselbund des Benutzers; nach Abziehen und Verbinden hat der Projektinhaber das Entsperren geprüft (2026-12-20). Ist die Platte bei einem Lauf nicht eingehängt, gibt es eine Mitteilung auf dem Rechner und einen Logeintrag; die lokale Sicherung gilt als gelungen, damit eine fehlende Platte kein Update blockiert. Das weicht von „Kopie an einen zweiten Ort“ oben ab (dort scheitert der Lauf ohne Kopie); damit die fehlende Kopie nicht still bleibt, meldet die tägliche Prüfung sie (unten, „Alarm bei veralteter Kopie“).
- **`.env` auf der Platte** (Entscheidung des Projektinhabers, 2026-12-20: „.env auf Platte legen“): Eine Kopie der `.env` liegt mit auf der verschlüsselten Platte, weil die Wiederherstellung sie braucht (Abschnitt 6); eine geänderte Fassung kommt beim nächsten Lauf mit Datum hinzu. Das weicht von Abschnitt 1 ab („nie neben den Dumps“): Die Kopie liegt in einem eigenen Verzeichnis, aber auf derselben Platte; wer die entsperrte Platte hat, hat Daten und Schlüssel. Eine weitere Kopie der `.env` im Passwortmanager bleibt der Weg aus Abschnitt 1. Die lokale CA aus `caddy-data` liegt nicht auf der Platte.
- **Jahresgrenze auf der Platte** (Entscheidung des Projektinhabers, 2026-12-20: Vorschlag angenommen): Das Kopierskript löscht auf der Platte Läufe, die älter als 365 Tage sind, dieselbe Grenze wie Abschnitt 4 und der zweite Ort laut Spezifikation. Grund: Löschung auf Antrag (VC-X-24, Abschnitt 12) und Pseudonymisierung müssen jeden Ort erreichen; eine Platte, die alles behält, wäre eine Kopie personenbezogener Daten ohne Ende und ohne Verfahren. Vorgaben für das Skript: Es löscht nur vollständige Läufe nach dem Datum im Verzeichnisnamen, nie den neuesten, und protokolliert jede Löschung mit Laufname und Datum. Die `.env`-Kopien auf der Platte unterliegen derselben Grenze; die aktuelle bleibt immer. Die Sicherungen mit erfundenen Daten auf der Platte gehen beim Leeren vor dem Go-live mit weg (Abschnitt 8, „Nach der Probe leeren“: auch am zweiten Ort). **Umgesetzt** (gemeldet vom Betrieb am 22.12.2026): ein eigenes Betriebsskript, das das Kopierskript nach gelungener Kopie und Prüfsummenkontrolle aufruft. Es löscht nur vollständige Läufe (mit `MANIFEST` und `SHA256SUMS`) und `.env`-Kopien, deren Datum im Namen älter als 365 Tage ist, nie den neuesten Lauf und nie die neueste `.env`-Kopie, protokolliert jede Löschung mit Name und Datum und lehnt jedes andere Ziel als die Platte ab. Geprüft in einem Testordner mit erfundenen alten Läufen und in einem echten Lauf (nichts zu löschen). Das Leeren der Probesicherungen vor dem Go-live (Abschnitt 8) bleibt offen, bis es fällig ist.
- **Alarm bei veralteter Kopie** (Entscheidung des Projektinhabers, 2026-12-20: Vorschlag angenommen): Die lokale Sicherung gilt weiter als gelungen, damit kein Update hängt. `backup-check.sh` meldet zusätzlich einen Fehler, wenn der neueste Lauf auf der Platte älter ist als der neueste lokale Lauf oder die Platte nicht eingehängt ist. Der Alarm läuft über denselben Weg wie die übrigen Fehler der täglichen Prüfung (Abschnitt 2a), nicht nur als Mitteilung auf dem Rechner. **Umgesetzt** (gemeldet vom Betrieb am 22.12.2026) im Betriebs-Wrapper der täglichen Prüfung auf dem Rechner, nicht in `scripts/ops/backup-check.sh`; ein PR im Repository war deshalb nicht nötig. Der Alarm meldet außerdem, wenn auf der Platte keine Sicherung liegt. Geprüft: in Ordnung (still), Platte fehlt, Kopie veraltet und Platte leer (die beiden letzten simuliert).

## 4. Aufbewahrung

| Art | Wann | Behalten | Verzeichnis |
|---|---|---|---|
| täglich | jeder Lauf | die letzten **14** | `daily/JJJJ-MM-TT` |
| wöchentlich | Lauf am Sonntag (`WEEKLY_DAY`) | die letzten **8** | `weekly/JJJJ-Www` (ISO-Woche) |
| monatlich | Lauf am 1. des Monats | die letzten **12** | `monthly/JJJJ-MM` |

Wochen- und Monatskopien sind harte Links auf die Tagessicherung und belegen keinen zusätzlichen Platz, solange die Tagessicherung existiert. Damit reicht die Sicherung rund ein Jahr zurück; am zweiten Ort gilt dieselbe Grenze über dessen Lebenszyklus-Regel (Löschen nach 365 Tagen, wo die Objektsperre es erlaubt). Gelöscht wird nach Name, also nach Datum: je Art bleiben die neuesten N Verzeichnisse. Ein zweiter Lauf am selben Tag erhält das Verzeichnis `daily/JJJJ-MM-TT-<Zeitstempel>` und zählt als eigene Tagessicherung. Die Zahlen 14/8/12 sind bestätigt (Entscheidung des Projektinhabers, 2026-11-06). VC-X-24 (Pseudonymisierung im Audit, Abschnitt 12) betrifft die Live-Daten: Ein Dump hält die Werte so, wie sie an seinem Tag standen; ein ersetzter Wert hat damit spätestens rund ein Jahr nach dem Lauf jede Kopie verlassen (365 Tage am zweiten Ort). Sicherungen älter als ein Jahr sind gelöscht, das ist mit beidem vereinbar. Ein Restore einer älteren Kopie bringt lesbare fällige Werte zurück; der Lauf beim Start ersetzt sie vor der ersten Antwort (Abschnitt 7). Wer die Zahlen ändert, setzt die drei Variablen und trägt das hier ein. Jede muss mindestens 1 sein: bei 0 bricht `backup.sh` mit „FEHLER“ ab, bevor es etwas schreibt, denn `KEEP_DAILY=0` löschte die eben geschriebene Sicherung und ihre Datei in `outbox/` gleich wieder.

## 5. Prüfung jeder Sicherung

Das Skript prüft jeden Dump, bevor er veröffentlicht wird:

- **DE:** Datei nicht leer; `pg_restore --list` liest das Inhaltsverzeichnis des Archivs vollständig, und es enthält die Daten von `public.kysely_migration` (den Migrationsstand).
- **MRE:** Datei nicht leer; `gzip -t`; `mongorestore --archive --gzip --dryRun` liest das ganze Archiv, ohne etwas zu schreiben.
- **MRE-Dateien:** `tar -tzf` listet das Archiv vollständig, und jedes Verzeichnis aus `MRE_FILES_DIRS` steht darin.
- **Alle:** `SHA256SUMS` über Dumps, Datei-Archiv und `MANIFEST`, direkt nach dem Schreiben gegengeprüft. Am zweiten Ort und vor jedem Restore: `cd <sicherung> && sha256sum -c SHA256SUMS`.

Diese Prüfungen zeigen, dass ein Dump lesbar ist, nicht, dass er sich vollständig wiederherstellen lässt. Das zeigt nur ein Restore (Abschnitte 6 bis 8). Zusätzlich läuft in CI im Job `compose-smoke` das Skript `.github/scripts/compose-backup-smoke.sh`: Sicherung des Compose-Stacks nach dem Auth-Smoke, Restore beider Dumps in Nebendatenbanken derselben Container (`de_restore_check`, `mredb_restore_check`), Vergleich der Zeilenzahlen jeder DE-Tabelle und der Dokumentzahlen jeder MRE-Sammlung; eine synthetische Datei im Upload-Volume wird gesichert, gelöscht und aus dem `tar` zurückgeholt; `backup-check.sh` schweigt bei der frischen Sicherung und meldet bei einer Grenze von 0 Stunden; `backup.sh` verweigert `KEEP_DAILY=0`, ohne etwas anzulegen. Das ersetzt den Restore auf einem frischen Rechner nicht.

## 6. Wiederherstellung auf einem frischen Rechner

Voraussetzungen: Docker mit Compose v2, Git, Zugriff auf den zweiten Ort und auf die gesicherte `.env`.

1. **Code holen:** Repository nach `/opt/vermieter-cockpit` klonen und den Commit aus `MANIFEST` (`git_commit=`) auschecken, oder einen neueren.
2. **Secrets einspielen:** die gesicherte `.env` nach `/opt/vermieter-cockpit/.env` kopieren, Rechte `600`. Ohne die alten `CIPHER_KEY`/`CIPHER_IV_KEY` sind MRE-Daten nicht lesbar; ohne die alten Token-Secrets melden sich alle neu an (unschädlich).
3. **Sicherung holen, entschlüsseln und prüfen:** den gewünschten Lauf (in der Regel den jüngsten) vom zweiten Ort holen, z. B. nach `/srv/restore/`, dann

   ```sh
   cd /srv/restore && sha256sum -c vermieter-cockpit-<stempel>.tar.age.sha256
   age -d -i backup-key.txt vermieter-cockpit-<stempel>.tar.age | tar -xf -
   cd <datum> && sha256sum -c SHA256SUMS
   ```

   Den privaten Schlüssel nur für diesen Schritt auf den Rechner holen und danach löschen. Mit restic entsprechend `restic restore latest --target /srv/restore`.
4. **Nur die Datenbanken starten:** `docker compose up -d --wait de-postgres mongo`. `de-postgres` legt dabei die leere Datenbank `${DE_DB_NAME:-de}` an. `de-migrate`, `de-backend` und die MRE-Dienste laufen noch **nicht**, damit niemand schreibt und `de-migrate` nicht vorab migriert.
5. **DE wiederherstellen:** `scripts/ops/restore-de.sh /srv/restore/<datum>/de-<stempel>.dump`. Das Skript prüft die Prüfsumme, verweigert eine Datenbank, die schon Tabellen enthält, kopiert den Dump in den Container und spielt ihn mit `pg_restore --exit-on-error --single-transaction --no-owner --no-privileges` ein; bei einem Fehler wird alles zurückgerollt. Zum Schluss nennt es die Zahl der Migrationen und die Zeilenzahl jeder Tabelle. Von Hand entspricht das:

   ```sh
   docker compose cp de-<stempel>.dump de-postgres:/tmp/de.dump
   docker compose exec -T de-postgres pg_restore -U de -d de --exit-on-error --single-transaction --no-owner --no-privileges /tmp/de.dump
   docker compose exec -T de-postgres rm /tmp/de.dump
   ```

6. **MRE wiederherstellen:**

   ```sh
   docker compose exec -T mongo mongorestore --archive --gzip --drop --nsInclude='mredb.*' < /srv/restore/<datum>/mre-<stempel>.archive.gz
   ```

   `--drop` ersetzt vorhandene Sammlungen; auf dem frischen Rechner ist `mredb` ohnehin leer.
7. **MRE-Dateien wiederherstellen:** `pdfgenerator` allein starten, das Archiv in seine Volumes entpacken:

   ```sh
   docker compose up -d --no-deps pdfgenerator
   gunzip -c /srv/restore/<datum>/mre-files-<stempel>.tar.gz | docker compose exec -T pdfgenerator tar -C /usr/app/services/pdfgenerator -xf -
   ```

   Das `tar` läuft im Container als UID 1000, also mit dem Eigentümer, unter dem der Dienst die Dateien liest.
8. **Alles starten:** `docker compose up -d --build --wait`. Zuerst läuft der Schritt `de-migrate` als Eigentümer und endet (api-design §58Z): Er meldet `database migrations applied: none pending` (gleicher Commit) oder die Namen der nachgezogenen Migrationen (neuerer Commit), dann `service role de_app: created` oder `updated` und `grants applied: …`. Der Dump enthält keine Rollen und keine Rechte; erst dieser Schritt gibt der Dienstrolle ihre Rechte. Danach startet `de-backend` als `de_app`.
9. **Prüfen** (Abschnitt 7), dann Sicherung und Überwachung (Abschnitte 2 und 2a) auf dem neuen Rechner einrichten und den Eintrag in Abschnitt 8 ergänzen.

## 7. Prüfung nach dem Restore

- **Zeilenzahlen DE:** die Ausgabe von `restore-de.sh` mit der Quelle vergleichen. Ist die Quelle nicht mehr erreichbar, gegen die Zahlen der letzten Prüfung oder das Inhaltsverzeichnis des Dumps (`pg_restore --list`). Mindestens `kysely_migration` (Zahl und letzte Migration gleich), `ledger_transaction`, `transaction_split`, `audit_record`, `property_reference`, `party`, `ownership`, `loan`, `security_deposit`.
- **Dokumente MRE:** `docker compose exec -T mongo mongosh --quiet mredb --eval 'db.getCollectionNames().sort().forEach((n) => print(n, db.getCollection(n).countDocuments()))'` und mit der Quelle vergleichen; jede Sammlung gleich, mindestens `realms` (Organisationen), Objekte und Mieter.
- **MRE-Dateien:** `docker compose exec -T pdfgenerator find /usr/app/services/pdfgenerator/uploads -type f | wc -l` gleich der Zahl der Upload-Dateien im Archiv (`tar -tzf mre-files-….tar.gz | grep '^uploads/' | grep -vc '/$'`); ein hochgeladenes Dokument in MRE öffnen.
- **Gesundheit:** `curl -fsS http://localhost:8090/health/live`, `curl -fsS http://localhost:8090/health/ready` (beide `{"status":"ok"}`), `curl -fsS http://localhost:8080/health` (MRE-Gateway).
- **Ein Lesezugriff je Bereich**, angemeldet als ein Nutzer der Installation (über die Oberfläche oder mit Token und `organizationid`): Kassenbuch (`GET /api/v1/transactions`), Objekte (`GET /api/v1/property-references`), Darlehen, Kaution, WEG, Steuerjahr-Ansicht eines Objekts, Mietabgleich eines Monats; in MRE die Mieterliste. Jede Antwort `200` mit den erwarteten Einträgen, keine `500`.
- **Unveränderlichkeit greift:** eine bestätigte Buchung lässt sich weiterhin nicht ändern (die Trigger aus ADR-037 sind Teil des Dumps).
- **Rechte der Dienstrolle (api-design §58Z):** `docker compose exec -T de-postgres psql -U de -d de -tAc "SELECT has_table_privilege('de_app','audit_record','DELETE')"` antwortet `f`; `docker compose ps -a de-migrate` zeigt `exited (0)`.
- **Pseudonymisierung gelaufen (VC-X-24):** im Log des ersten Starts nach dem Restore steht vor `de-backend listening` die Zeile `audit pseudonymisation: <n> record(s) pseudonymised (retention 10 years, created before <Datum>)`; bei `audit pseudonymisation failed` den Fehler beheben und neu starten. Danach jede Löschung auf Antrag aus den Unterlagen des Betreibers wiederholen, die jünger ist als die Kopie (Abschnitt 12). Die Wächter auf `audit_record` (Migration 0076) sind Teil des Dumps und entstehen erst nach den Daten (Abschnitt „post-data“), daher weist der Restore pseudonymisierte Datensätze nicht ab.
- `DEPRECIATION_RECORDING_ENABLED` ist nach dem Restore so gesetzt wie vorher (für den Go-live: ungesetzt, also aus).

## 8. Restore geübt

| Datum | Umgebung | Umfang | Dauer | Ergebnis | Durchgeführt von |
|---|---|---|---|---|---|
| 2026-11-06 | **Container-Probe**, kein frischer Rechner: PostgreSQL 16.15 im Entwicklungscontainer, ohne Docker; die Skripte liefen mit einem Ersatz für `docker compose`, der die Befehle gegen die lokale Datenbank ausführt | nur DE; synthetische Daten | Sicherung 0,5 s, Restore 2,5 s (Dump 4,9 MB) | Zeilenzahlen aller 224 Tabellen gleich, `kysely_migration` gleich, Start auf der wiederhergestellten Datenbank ohne ausstehende Migration | Claude Code (für #281) |
| 2026-12-09 | **Produktivrechner** (Mac mini, macOS 27.2.1, Colima mit Docker 29.5.2), kein frischer Rechner: zweites, leeres Compose-Projekt `restore-probe` neben der angehaltenen Installation, die schon das erste Konto trug | DE, MRE und MRE-Dateien (Datei-Archiv leer); echte, fast leere Daten | Sicherung 1 s, Restore 9 s, Start des Stacks 23 s (Dump 0,6 MB) | Zeilenzahlen aller 56 DE-Tabellen gleich (103 Zeilen, `kysely_migration` 79), Dokumentzahlen aller 8 MRE-Sammlungen gleich (1 Konto, 1 Bestand), Start ohne ausstehende Migration, `/health/live`, `/health/ready` und Gateway-`/health` `200` | Claude Code im Auftrag des Projektinhabers |
| 2026-12-15 | **Produktivrechner** (Mac mini, Colima mit Rosetta), kein frischer Rechner: Sicherung mit Verschlüsselung und Kopie an einen **lokalen Ersatzordner** statt eines zweiten Orts, Restore aus der zurückgeholten Kopie in ein zweites, leeres Compose-Projekt `restore-probe` | DE, MRE und MRE-Dateien (Datei-Archiv leer); echte, fast leere Daten | Rückholen bis Restore 52 s, Start des Stacks 14 s | Prüfsummen OK, Zeilenzahlen aller 56 DE-Tabellen gleich (111 Zeilen, `kysely_migration` 79), Dokumentzahlen aller 8 MRE-Sammlungen gleich, Start ohne ausstehende Migration, DE `/health/ready` und Gateway-`/health` `200`; einen zweiten Ort zeigt die Probe nicht (unten) | Claude Code im Auftrag des Projektinhabers |
| 2026-12-20 | **Produktivrechner** (Mac mini, Colima mit Rosetta), kein frischer Rechner: frische Sicherung mit Kopie auf die **verschlüsselte externe Platte** (Abschnitt 3), Restore **nur aus der Kopie auf der Platte** in ein zweites, leeres Compose-Projekt `restore-probe` | DE, MRE und MRE-Dateien (Datei-Archiv leer); fast leere Daten mit einem geschlossenen Konto und zwei Buchungen aus einem Durchlauf mit erfundenen Daten | Restore 53 s, Start des Stacks 14 s | Prüfsummen auf der Platte OK, Zeilenzahlen aller 56 DE-Tabellen gleich (123 Zeilen, `kysely_migration` 80), Dokumentzahlen aller 8 MRE-Sammlungen gleich, `de-migrate` meldet `none pending` und `service role de_app: created`, `de-backend` verbindet sich als `de_app`, DE `/health/ready` und Gateway-`/health` `200`; die `.env` auf der Platte ist gleich der laufenden | Claude Code im Auftrag des Projektinhabers |
| entfällt | **Frischer Rechner** (der Produktivrechner, bevor er Daten trägt), Docker Compose | DE, MRE und MRE-Dateien | | Nicht durchgeführt. Die Probe vom 2026-12-09 gilt als Abnahme des Rechners (Entscheidung des Projektinhabers, 2026-12-09, unten) | Projektinhaber |

**Restore auf dem frischen Rechner:** Den führt der Projektinhaber selbst auf dem Produktivrechner durch, bevor dieser Daten trägt, in derselben Reihenfolge wie Abschnitt 6: VPN einrichten (Abschnitt 9.2), `.env` anlegen (Abschnitt 9.5), **nur die Datenbanken starten** (Abschnitt 6 Schritt 4: `docker compose up -d --wait de-postgres mongo`), die Probe-Dumps einspielen (Abschnitt 6 Schritte 5 bis 7), **dann alles starten** (Abschnitt 6 Schritt 8, auf dem Produktivrechner mit beiden Compose-Dateien wie in Abschnitt 9.6), DE und MRE prüfen (Abschnitt 7), Eintrag in die leere Zeile oben. Wer den ganzen Stack zuerst startet, bekommt von `restore-de.sh` „Datenbank de enthält schon … Tabellen; Restore nur in eine leere Datenbank“, denn der Start legt die Tabellen an (#388; Generalprobe 2026-11-17; seit VC-X-63 der Schritt `de-migrate` vor `de-backend`). Damit ist die Probe zugleich die Abnahme des Rechners (Entscheidung des Projektinhabers, 2026-11-06). Aus der Entwicklungsumgebung geht das nicht: dort gibt es keinen Docker-Daemon.

**Woher die Probe-Dumps kommen:** aus einem Lauf von `scripts/ops/backup.sh` auf einer Testinstallation mit erfundenen Daten; er legt unter `BACKUP_DIR/daily/<datum>/` die drei Dateien `de-<stempel>.dump`, `mre-<stempel>.archive.gz` und `mre-files-<stempel>.tar.gz` mit `MANIFEST` und `SHA256SUMS` ab. Fertige Dateien aus #286 gibt es nicht: Die Probedatenbanken jener Probe wurden danach gelöscht (unten). So hat es auch die Generalprobe vom 2026-11-17 gemacht (#388).

**Nach der Probe leeren** (#388; Generalprobe 2026-11-17): Nach der Probe trägt der Produktivrechner die Probedaten; der Go-live beginnt mit leerer Datenbank (Issue #281, Punkt 6). Dazu den Stack anhalten, genau die vier Daten-Volumes aus `docker-compose.yml` löschen und neu starten:

```sh
docker compose -f docker-compose.yml -f docker-compose.proxy.yml down
docker volume rm <projekt>_de-postgres-data <projekt>_mre-mongo-data <projekt>_mre-pdf-uploads <projekt>_mre-pdf-data
docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait
```

`<projekt>` ist der Name des Compose-Projekts: ohne `COMPOSE_PROJECT_NAME` oder `-p` der Name des Projektverzeichnisses, bei `/opt/vermieter-cockpit` also `vermieter-cockpit`. `docker compose ls` zeigt ihn, `docker volume ls --filter label=com.docker.compose.project=<projekt>` die Volumes des Projekts. **Nie `docker compose down -v`:** Das löscht auch `caddy-data` und `caddy-config` und mit `caddy-data` die lokale CA; jedes Gerät müsste dann die neue Wurzel installieren (Abschnitt 9.3). Diese beiden Volumes bleiben. Danach sind DE und MRE leer, `de-backend` wendet beim Start alle Migrationen neu an, der SHA-256-Fingerprint der CA ist unverändert, und die Geräte vertrauen dem Zertifikat weiter. Die `.env` bleibt dieselbe; das neue Postgres-Volume übernimmt `DE_DB_PASSWORD` daraus beim ersten Initialisieren (Abschnitt 9.5). Das erste Konto entsteht danach nach Abschnitt 9.4. Lief der tägliche Cron (Abschnitt 2) schon während der Probe, auch die Sicherungen mit Probedaten löschen, in `BACKUP_DIR` und am zweiten Ort (Abschnitt 3): Sie enthalten nur erfundene Daten, sollen aber nicht für Sicherungen der produktiven Installation gehalten werden (#388, Review zu #389).

**Probe vom 2026-12-20 im Einzelnen** (Auftrag des Projektinhabers, 2026-12-20: „Rücksicherung proben“):

- **Quelle:** die Installation im Stand `83f8a4c` auf dem Mac mini, Dienstrolle `de_app` (Abschnitt 9.5).
- **Ablauf:** `scripts/ops/backup.sh` mit Kopie auf die Platte; `sha256sum -c SHA256SUMS` im neuesten Lauf **auf der Platte**; Installation angehalten; `restore-de.sh`, `mongorestore` und das Datei-Archiv aus dem Verzeichnis auf der Platte in das Projekt `restore-probe`; ganzer Stack gestartet; Vergleich mit den Zahlen der Quelle; Projekt `restore-probe` mit seinen Volumes gelöscht; Installation wieder gestartet (`update.sh --status`: alles in Ordnung).
- **Zum ersten Mal gezeigt:** ein Restore mit Buchungen im Dump (Original `CORRECTED`, Gegenbuchung `CONFIRMED`) und der Schritt `de-migrate` nach dem Restore, der die Dienstrolle neu anlegt und ihre Rechte setzt.
- **Nicht gezeigt:** ein Restore auf einem anderen Rechner; das Lesen der Platte an einem anderen Mac (Passwort außerhalb des Schlüsselbunds); das Zurückspielen tatsächlicher Upload-Dateien (das Archiv war leer); eine Anmeldung auf der wiederhergestellten Kopie.

**Probe vom 2026-12-15 im Einzelnen** (Weg über Verschlüsselung und Kopie, Abschnitt 3):

- **Quelle:** die Installation im Stand `e83703e` auf dem Mac mini (macOS mit Colima und Rosetta, nur im Heimnetz erreichbar), fast leere Daten.
- **Werkzeuge:** age 1.4.0 und rclone 1.76.1.
- **Sicherung:** `scripts/ops/backup.sh` mit `BACKUP_ENCRYPT_CMD` (age, mit einem **Wegwerf-Schlüssel** nur für die Probe, nicht dem Schlüssel des Projektinhabers) und `BACKUP_COPY_CMD` (`rclone copy --immutable "$BACKUP_OUTBOX"` in einen lokalen Ersatzordner, der für den zweiten Ort steht).
- **Rückholen und Restore:** die lokale Sicherung gelöscht, die Kopie aus dem Ersatzordner zurückgeholt, Prüfsummen geprüft, mit dem Wegwerf-Schlüssel entschlüsselt, entpackt und wie am 2026-12-09 in ein leeres Compose-Projekt `restore-probe` zurückgespielt.
- **Vergleich und Ergebnis:** alle Prüfsummen OK; Zeilenzahlen aller 56 DE-Tabellen (zusammen 111 Zeilen) und Dokumentzahlen aller 8 MRE-Sammlungen gleich der Quelle; 79 Migrationen, `de-backend` meldet `none pending`; DE `/health/ready` und Gateway-`/health` antworten `200`. Vom Rückholen bis zum fertigen Restore 52 s, Start des Stacks 14 s.
- **Nicht gezeigt:** ein echter zweiter Ort (Netzweg, Zugangsdaten, nur anhängender Schreibzugang, Versionierung oder Objektsperre); das Zurückspielen tatsächlicher Upload-Dateien (das Archiv war leer); eine Anmeldung auf der wiederhergestellten Kopie.
- **Stand danach:** Die tägliche Sicherung (launchd, 03:17 Uhr) läuft weiter nur lokal und unverschlüsselt. Für den Weg aus Abschnitt 3 fehlen das Ziel des zweiten Orts und der öffentliche age-Schlüssel des Projektinhabers; beides legt der Projektinhaber fest. Empfehlung des Projektinhabers, 2026-12-16, keine Bedingung für die Freigabe: „Empfehlung dazu, keine Bedingung: zweiter Ort vor dem ersten echten Bankimport.“

**Probe vom 2026-12-09 im Einzelnen** (Auftrag des Projektinhabers, 2026-12-09: „Mach jetzt die Restore-Probe“):

- **Abweichung von der Reihenfolge oben:** Der Produktivrechner trug schon das erste Konto und einen Bestand. Die Probe lief deshalb nicht in die Installation selbst, sondern in ein zweites Compose-Projekt auf demselben Rechner (`docker compose -p restore-probe -f docker-compose.yml`), mit eigenen, leeren Volumes und derselben `.env`. Die Installation war währenddessen angehalten (`docker compose … stop`), weil beide Projekte die Ports `127.0.0.1:8080` und `127.0.0.1:8090` veröffentlichen. Ein Restore auf einem frischen Rechner fand damit nicht statt.
- **Abnahme:** Entscheidung des Projektinhabers, 2026-12-09: „Mir reicht die Probe auf dem Mac Mini als Abnahme“. Die Probe gilt damit als Abnahme des Rechners an Stelle des Restores auf dem frischen Rechner; was sie nicht zeigt, steht unter „Nicht geübt“.
- **Quelle:** die Installation im Stand `0be912e` (79 Migrationen), ein Konto, ein Bestand, keine Buchungen, Objekte oder Dokumente.
- **Sicherung:** `scripts/ops/backup.sh` mit allen drei Zielen, danach `sha256sum -c SHA256SUMS`. Auf macOS braucht das Skript `sha256sum` aus den GNU coreutils im `PATH` (Homebrew: `/opt/homebrew/opt/coreutils/libexec/gnubin`).
- **Restore:** Abschnitt 6 Schritte 4 bis 8 im Projekt `restore-probe`: nur `de-postgres` und `mongo` gestartet, `scripts/ops/restore-de.sh` mit `COMPOSE_CMD` auf das Probe-Projekt, `mongorestore --archive --gzip --drop --nsInclude='mredb.*'`, das Datei-Archiv in `pdfgenerator` entpackt, dann der ganze Basis-Stack ohne Proxy.
- **Vergleich:** exakte Zeilenzahl jeder der 56 Tabellen in `public` gleich (zusammen 103 Zeilen, davon `kysely_migration` 79, `financial_category` 23); Dokumentzahl jeder der 8 MRE-Sammlungen gleich (`accounts` 1, `realms` 1, sonst 0); Datei-Archiv und Volumes je 0 Dateien.
- **Danach:** `de-backend` meldet `database migrations applied: none pending`, `audit pseudonymisation: 0 record(s) pseudonymised` und `depreciation schedule recording: disabled, released stage 1`; `/health/live`, `/health/ready` und das Gateway-`/health` antworten `200`.
- **Nicht geübt:** ein zweiter Rechner; das Zurückspielen tatsächlicher Upload-Dateien (das Archiv war leer); Entschlüsselung und Rückholen vom zweiten Ort (den gibt es auf dieser Installation noch nicht, Abschnitt 3); eine Anmeldung und die Lesezugriffe je Bereich aus Abschnitt 7 auf der wiederhergestellten Kopie; der Proxy im Probe-Projekt.
- Das Probe-Projekt und seine Volumes wurden danach gelöscht (`docker compose -p restore-probe down -v`, das betrifft nur die Volumes dieses Projekts); die Installation lief danach wieder mit Konto und Bestand.

**Probe vom 2026-11-06 im Einzelnen:**

- **Quelle:** Datenbank `de_backup_src`, mit den Migrationen des Repositorys auf den Stand von `main` (23e313e, 72 Migrationen) gebracht; darin vier synthetische Zeilen im Schema `public` (ein Objekt, eine Person, ein Konto, eine Buchung) und die Daten dreier Abnahmetests (`phase-3`, `phase-5`, `phase-8-acceptance.e2e.test.ts`) in ihren eigenen Schemas, die für die Probe nicht gelöscht wurden. Zusammen 224 Tabellen in vier Schemas, 1 096 Zeilen in 73 nicht leeren Tabellen, darunter bestätigte und korrigierte Buchungen mit Splits, Darlehen, Kautionen, Anschaffungen und AuditRecords.
- **Sicherung:** `scripts/ops/backup.sh` mit `BACKUP_TARGETS=de`, also `pg_dump -Fc --no-owner --no-privileges` über die Standardausgabe; Prüfung mit `pg_restore --list`, `SHA256SUMS`, Kopie an einen zweiten Ort mit rsync.
- **Restore:** `scripts/ops/restore-de.sh` vom zweiten Ort in die leere Datenbank `de_backup_dst`.
- **Vergleich:** exakte Zeilenzahl (`count(*)`) jeder der 224 Tabellen: gleich. `kysely_migration` in allen vier Schemas je 72 Zeilen, Prüfsumme über Name und Zeitpunkt gleich. Zahl der Trigger (616), Constraints (2 820) und Indizes (792) gleich; MD5 über den vollständigen Inhalt einer `ledger_transaction`- und einer `audit_record`-Tabelle gleich.
- **Danach:** `migrateToLatest` auf `de_backup_dst` wendet nichts an; `de-backend` startet auf der wiederhergestellten Datenbank mit `database migrations applied: none pending`, `/health/live` und `/health/ready` antworten `200`; eine Änderung einer bestätigten Buchung wird vom Trigger abgewiesen („is immutable (ADR-037)“). Wiederherstellungsreihenfolge: Daten vor Triggern und Fremdschlüsseln (Abschnitt „post-data“ von `pg_dump`), daher feuern die Einfüge-Trigger beim Restore nicht.
- **Nicht geübt:** MongoDB läuft in diesem Container nicht; der MRE-Teil (`mongodump`, `mongorestore`) ist hier nicht ausgeführt worden. Er läuft in CI gegen den Compose-Stack (Abschnitt 5) und beim Restore auf dem frischen Rechner (zweite Zeile). Ebenso nicht geübt: `docker compose exec` und `docker compose cp` selbst.
- Die Probedatenbanken wurden danach gelöscht.

**Nach jedem Restore (api-design §58Z, Entscheidung des Projektinhabers, 2026-12-17):** Backup und Restore laufen als Eigentümer (`DE_DB_USER`); die Sicherung enthält keine Rollen und keine Rechte. Nach dem Restore reicht `docker compose up -d --wait` (auf dem Produktivrechner mit beiden Compose-Dateien wie in Abschnitt 9.6): Der Schritt `de-migrate` legt die Dienstrolle `de_app` aus der `.env` an, falls sie fehlt, und stellt ihre Rechte wieder her. Ohne ihn hat `de_app` auf der wiederhergestellten Datenbank keine Rechte, und `de-backend` startet nicht. Für die Restore-Probe im eigenen Compose-Projekt `restore-probe` gilt dasselbe: `de-migrate` läuft dort aus der `.env` der Probe.

## 9. Reverse-Proxy, VPN und Secrets

**Geltung:** erste produktive Installation (Issue #281, Punkt 4). Backup und Wiederherstellung stehen in den Abschnitten 1 bis 8 (Issue #281, Punkt 1).
**Dateien:** `deploy/caddy/Caddyfile`, `docker-compose.proxy.yml`, `.env.example`, für den Dienst der Oberfläche `webapps/cockpit/Dockerfile` und `webapps/cockpit/Caddyfile`. `docker-compose.yml` ist weiterhin der Stack, den CI startet; seit VC-X-80 gehört die Vermieteroberfläche von MRE (Dienst `landlord-frontend`, Abschnitt 9.1.2) zu ihm.

### 9.1 Überblick

Eine einzige Origin für MRE, DE und die Oberfläche, wie in `docs/architecture/mre-integration.md` §47.2 festgelegt. Der Refresh-Token von MRE ist ein Cookie mit `httpOnly` und `sameSite: strict`; nur eine Seite auf derselben Origin kann die Sitzung erneuern. CORS ist deshalb nicht nötig, und DE bietet es nicht an.

| Pfad | Ziel | Präfix |
|---|---|---|
| `/api/v1`, `/api/v1/*` | DE-Backend (`de-backend:8090`) | bleibt; DE hängt seine API selbst unter `/api/v1` ein (`services/de-backend/src/api/app.ts`, `app.use('/api/v1', api)`) |
| `/cockpit`, `/cockpit/*` | Oberfläche, Dienst `cockpit-ui` (`cockpit-ui:80`; `webapps/cockpit`, `ui-guide.md` §7.1) | bleibt; die Oberfläche wird mit dem Basispfad `/cockpit` gebaut |
| `/api/v2/*` und alles andere (`/landlord`, `/`, `/tenantapi`, `/health`) | MRE-Gateway (`gateway:8080`); unter `/landlord` die Vermieteroberfläche von MRE (Dienst `landlord-frontend`, Abschnitt 9.1.2) | bleibt |

Zum MRE-Gateway: Es erwartet die vollen Pfade und entfernt seine Präfixe selbst. Im gepinnten Stand `479d0ad` (`services/gateway/src/index.ts`, `exposeServices`) leitet es `/api/v2/authenticator` an den Authenticator (Präfix entfernt), `/api/v2/documents` und `/api/v2/templates` an den PDF-Generator, `/api/v2` an die API und `/tenantapi` an die Mieter-API. Das DE-Backend ruft das Gateway intern genauso auf (`MRE_API_URL: http://gateway:8080/api/v2`). Der Proxy reicht den Pfad deshalb unverändert durch.

Weitere Punkte:

- `/health/live` und `/health/ready` von DE werden nicht über den Proxy geroutet. Sie bleiben auf dem Loopback-Port `127.0.0.1:8090` des Hosts, wie in `docker-compose.yml`. `/health` über den Proxy ist der Health-Check des MRE-Gateways.
- Caddy schreibt kein Zugriffsprotokoll (`deploy/caddy/Caddyfile` hat keine `log`-Direktive); wer eines einschaltet, muss Query-Strings ausnehmen oder maskieren, weil Anfragen an `/api/v1` Beträge als Parameter tragen (etwa der einsetzbare Erlös beim Vorschlag zur Zinsquote) und jede API-Antwort personenbezogene Daten enthält.
- `/api/reset` des Gateways gibt es nur außerhalb von `NODE_ENV=production`. Der Stack setzt `production`, die Route existiert also nicht.
- Das Gateway läuft mit `EXPOSE_FRONTENDS: 'true'` und liefert unter `/landlord` die Vermieteroberfläche von MRE aus (Abschnitt 9.1.2). Unter `/` und `/tenant` antwortet weiter nur das Gateway selbst mit `404`: Eine Mieteroberfläche gibt es im Stack nicht.
- Die Oberfläche läuft als Dienst `cockpit-ui` in `docker-compose.proxy.yml` (Entscheidung des Projektinhabers, 2026-11-10, zu #319 F3 (a): „`cockpit-ui`-Dienst in `docker-compose.proxy.yml` mit gepinntem Caddy-Image, eigenem Dockerfile und Dependabot-Docker-Eintrag. Ohne ihn antwortet `/cockpit` produktiv weiter 502, der Dienst ist also sowieso Go-live-Voraussetzung.“). Abschnitt 9.1.1.

#### 9.1.1 Dienst `cockpit-ui`

- **Image:** `webapps/cockpit/Dockerfile`, Build-Kontext die Wurzel des Repositorys, zwei Stufen. Die erste baut die Oberfläche mit dem Node-Image des Backends (`node:24-bookworm-slim`, derselbe Digest wie in `services/de-backend/Dockerfile`): `yarn install --immutable`, dann `yarn workspace @vermieter-cockpit/cockpit build`. Die zweite ist das Caddy-Image des Proxys (`caddy:2.11.9`, derselbe Digest wie in `docker-compose.proxy.yml`) und enthält nur das gebaute `dist` unter `/srv/cockpit` und `webapps/cockpit/Caddyfile`; im laufenden Image ist kein Node. Der Caddyfile wird schon beim Bauen mit `caddy validate` geprüft. Das Dockerfile liegt bei der Oberfläche, wie `services/de-backend/Dockerfile` beim Backend. `.dockerignore` lässt aus `docs/` nur `docs/development/design-tokens.css` in den Build-Kontext, weil `webapps/cockpit/src/index.css` die Design-Tokens von dort importiert.
- **Erreichbar:** nur für den Proxy über das Compose-Netz als `cockpit-ui:80`, unverschlüsselt im Netz `net`; TLS endet am Proxy. Kein veröffentlichter Port. Der Proxy reicht `/cockpit` mit Präfix weiter; die Dateien liegen deshalb unter `/srv/cockpit`, Pfad für Pfad wie im Browser. `COCKPIT_UI_UPSTREAM` bleibt als Override, der Default `cockpit-ui:80` trifft den Dienst. Caddy startet erst, wenn `cockpit-ui` gesund ist (Health-Check `GET /cockpit/` im Container).
- **SPA-Fallback:** Ein Deep Link wie `/cockpit/r/<realm>/buchungen/<id>` ist eine Route der Oberfläche, keine Datei; er bekommt die Startseite (`index.html`), und der Router der Oberfläche liest den Pfad. `/cockpit` ohne Schrägstrich leitet mit `308` auf `/cockpit/` um. Eine fehlende Datei unter `/cockpit/assets/` bleibt `404` und wird nicht durch die Startseite ersetzt: Ein HTML-Dokument unter dem Namen eines Skripts scheiterte im Browser mit einem MIME-Fehler statt mit einem klaren `404`.
- **Cache:** `Cache-Control: no-store` auf `index.html`, auch als Antwort des SPA-Fallbacks, und auf jeder anderen Datei außerhalb von `/cockpit/assets/` (Entscheidung des Projektinhabers, 2026-11-10, zu #322 F3: „Back-Forward-Cache: beides. Das Neuladen im Client bleibt, dazu `Cache-Control: no-store` auf `index.html` im `cockpit-ui`-Dienst aus #319 F3.“). Das Neuladen im Client (`reloadWhenRestoredFromCache`, `webapps/cockpit/src/navigation.ts`) bleibt. Die Dateien unter `/cockpit/assets/` tragen einen Inhalts-Hash im Namen, ein neuer Build heißt neue Namen; sie bekommen `Cache-Control: public, max-age=31536000, immutable`. So lädt jeder Aufruf die aktuelle Startseite, und diese nennt die aktuellen Assets.
- **Aktualisieren:** Nach einem Update des Repositorys baut `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait` (Abschnitt 9.6) das Image neu. Die Source Maps (`*.js.map`) liegen mit im Image; erreichbar sind sie wie alles andere nur im VPN.

#### 9.1.2 Dienst `landlord-frontend`: die Vermieteroberfläche von MRE unter `/landlord`

Objekte, Mieter und Mietverhältnisse entstehen in MRE, nicht im Cockpit. Dafür läuft die Vermieteroberfläche von MRE im Stack, unter `/landlord` derselben Origin; das Cockpit verlinkt sie als „MicroRealEstate öffnen“ (neuer Tab). Backlog VC-X-80, **Voraussetzung des Go-live** (Entscheidung des Projektinhabers, 2026-11-17: „VC-X-80 vor Go-live: Eigener Betriebs-PR: Dienst landlord-frontend mit gepinntem Image, EXPOSE_FRONTENDS=true, LANDLORD_BASE_PATH=/landlord, betrieb.md, compose-smoke-Prüfung; danach der Link „MicroRealEstate öffnen“ auf /landlord. Dann läuft #281 wie geschrieben.“).

- **Image:** `ghcr.io/microrealestate/microrealestate/landlord-frontend`, gepinnt wie die anderen MRE-Images auf den Commit `479d0ad` und seinen Digest im Default von `MRE_VERSION` (Abschnitt 11.2). Das Label `org.opencontainers.image.revision` des Images nennt denselben Commit. Next.js im distroless-Image von Node 20, Benutzer `1000`.
- **Erreichbar:** nur über das Gateway, als `landlord-frontend:8180` im Netz `net`; kein veröffentlichter Port, auch nicht auf `127.0.0.1`. Caddy reicht `/landlord` unverändert ans Gateway (Abschnitt 9.1), das Gateway mit Präfix an den Dienst (`LANDLORD_FRONTEND_URL`, `LANDLORD_BASE_PATH: /landlord`; gepinntes Gateway, `services/gateway/src/index.ts`, `exposeFrontends`).
- **Einstellungen** wie im `docker-compose.yml` von MRE im Stand `479d0ad`: `BASE_PATH: /landlord` (das Image schreibt den Basispfad beim Start in den Build), `GATEWAY_URL` ist die Origin, auf der der Browser `/api/v2` aufruft, `DOCKER_GATEWAY_URL: http://gateway:8080` die, die der Server der Oberfläche im Compose-Netz nimmt (Refresh-Token beim Laden einer Seite). Hinter dem Proxy setzt `docker-compose.proxy.yml` `GATEWAY_URL` auf `https://COCKPIT_HOSTNAME` und `CORS_ENABLED` auf `'false'` (Abschnitt 9.4). `DEMO_MODE: 'false'`.
- **Mieteroberfläche nicht im Stack:** Mit `EXPOSE_FRONTENDS: 'true'` hängt das gepinnte Gateway einen Proxy für die Vermieter- **und** die Mieteroberfläche ein, bricht ohne `TENANT_BASE_PATH` den Start ab und fragt in `/health` beide ab. Ein Dienst `tenant-frontend` gehört nicht zum Auftrag; `TENANT_FRONTEND_URL` und `TENANT_BASE_PATH` nennen deshalb ebenfalls `landlord-frontend` unter `/landlord`. Der zweite Proxy ist derselbe wie der erste und wird nie erreicht, `/health` fragt die Vermieteroberfläche zweimal ab, und `/tenant` bleibt `404`. Mit den Werten aus MRE (`http://tenant-frontend:8190`, `/tenant`) ohne den Dienst bliebe das Gateway ungesund und der Stack startete nicht.
- **Health-Check:** `GET /landlord/health` im Container (eine Seite der Oberfläche, `200`). Der Server von Next.js lauscht auf dem Containernamen (`HOSTNAME`), nicht auf `127.0.0.1`; der Check fragt deshalb den Containernamen. Das Gateway wartet auf den gesunden Dienst, denn sein eigenes `/health` fragt die Oberfläche ab.
- **Sprache:** Die Oberfläche kennt `en`, `fr-FR`, `pt-BR`, `de-DE` und `es-CO`. Ein deutscher Browser bekommt auf `/landlord` zuerst `307` nach `/landlord/de-DE`.
- **Objekte der Art „Haus“** (api-design §37.11, VC-X-91, VC-X-98): Art, Name, Beschreibung, Fläche und Adresse eines Objekts lassen sich auch im Cockpit bearbeiten; das Cockpit schreibt über das DE-Backend in MRE und kennt die Art „Haus“. In der MRE-Oberfläche nicht speichern: Sie kennt die Art „Haus“ nicht und setzt sie zurück. Ein so zurückgesetztes Objekt ohne Art erscheint wieder in der Übersicht unter „Offene Aufgaben“ („Art der Immobilie wählen“).
- **Mietverträge im Cockpit ändern** (api-design §37.13, VC-X-103): Eine Änderung des Vertrags im Cockpit (Kündigung, Verlängerung, Miete oder Nebenkosten ab einem Monat) und eine im MRE-Formular nicht zur selben Zeit vornehmen. Das DE-Backend liest den Mieter und schreibt ihn danach ganz zurück; was in dieser Zeit im MRE-Formular gespeichert wurde, kann dabei verloren gehen. Umgekehrt setzt ein danach im MRE-Formular gespeicherter, vorher geöffneter Stand die Änderung aus dem Cockpit wieder zurück. Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen, weder im Cockpit noch im MRE-Formular.
- **Registrierung:** Die Seite zur Registrierung zeigt die Oberfläche nur, solange `MRE_SIGNUP=true` gilt (`SIGNUP` der Oberfläche, Abschnitt 9.4). Ob eine Registrierung geht, entscheidet allein der Authenticator.
- **Aktualisieren:** entfällt: `479d0ad` bleibt dauerhaft die Basis aller MRE-Images (Abschnitt 11.7, „Basis bleibt“); Dependabot schlägt es nicht vor (Abschnitt 11.6).

### 9.2 Zugriff nur über VPN

Die Installation ist nur über ein VPN erreichbar. Es gibt keine öffentlichen Ports, keine Portweiterleitung am Router und keinen Eintrag im öffentlichen DNS.

- **VPN:** WireGuard oder Tailscale (ein auf WireGuard aufbauender Dienst), allgemein beschrieben: Der Host bekommt eine feste Adresse im VPN, zum Beispiel `10.8.0.1` bei WireGuard oder eine `100.x.y.z` bei Tailscale. Jedes Gerät, das die Oberfläche benutzt, ist Peer im selben VPN. Wer nicht im VPN ist, erreicht den Host nicht.
- **Bindung:** `docker-compose.proxy.yml` veröffentlicht nur Port `443`, und nur auf `PROXY_BIND_ADDRESS`, der VPN-Adresse des Hosts. Ohne Angabe gilt `127.0.0.1`, dann ist der Proxy nur vom Host selbst erreichbar. Nie `0.0.0.0` und nie eine öffentliche Adresse eintragen. Die Bindung ist der eigentliche Schutz: Docker umgeht Host-Firewalls wie `ufw` bei veröffentlichten Ports.
- **Startreihenfolge:** Die VPN-Schnittstelle muss vor Docker existieren, sonst kann Docker nicht an die Adresse binden und der Caddy-Container startet nicht. Den VPN-Dienst also vor Docker starten (bei systemd zum Beispiel `After=` und `Wants=` für den VPN-Dienst in einem Drop-in für `docker.service`).
- **Port 80:** wird nicht veröffentlicht. Caddy leitet HTTP intern auf HTTPS um, aber von außen ist nur `443` erreichbar.
- **Loopback-Ports:** Die Ports `127.0.0.1:8080` (Gateway) und `127.0.0.1:8090` (DE) aus `docker-compose.yml` bleiben für Prüfungen auf dem Host selbst. Sie sind nicht über das Netz erreichbar. `landlord-frontend` und `cockpit-ui` veröffentlichen keinen Port.
- **Name:** `COCKPIT_HOSTNAME` (Default `cockpit.internal`) ist ein interner Name, der nur im VPN aufgelöst wird: über den DNS des VPN (bei Tailscale MagicDNS oder Split-DNS) oder über einen Eintrag in der `hosts`-Datei jedes Geräts. Der Browser muss genau diesen Namen aufrufen, denn er ist auch die Cookie-Domain des Refresh-Tokens (Abschnitt 9.4).

#### 9.2.1 Variante: nur im Heimnetz, ohne VPN

**Entscheidung des Projektinhabers, 2026-12-09:** „Es soll nur lokal laufen und lokal erreichbar sein“, auf Nachfrage „Im Heimnetzwerk“. Die erste produktive Installation (Mac mini, macOS, Colima) läuft deshalb ohne VPN: erreichbar von den Geräten im eigenen Heimnetz, von außen nicht. Abschnitt 9.2 bleibt die Regel für jede Installation, die nicht ausschließlich in einem privaten Heimnetz steht.

- **Was an die Stelle des VPN tritt:** der Router. Keine Portweiterleitung auf den Host, keine Freigabe über einen Fernzugriffsdienst des Routers, kein Eintrag im öffentlichen DNS. Wer im Heimnetz ist, erreicht die Anmeldeseite; Gäste gehören deshalb in das Gastnetz des Routers, das vom Heimnetz getrennt ist. Das ist schwächer als das VPN: Dort entscheidet ein Schlüssel je Gerät, hier die Zugehörigkeit zum Netz.
- **Bindung:** `PROXY_BIND_ADDRESS` ist die Adresse des Hosts im Heimnetz. Auf dem Mac mini steht stattdessen `0.0.0.0`, abweichend von „Nie `0.0.0.0`“ in Abschnitt 9.2 und in `.env.example`: Mit Colima läuft der Docker-Daemon in einer VM, die die Heimnetz-Adresse des Macs nicht besitzt; ob Colima einen Port nur an diese eine Adresse des Macs weiterreichen kann, ist nicht ausprobiert. Vertretbar ist die Wildcard nur, weil alle Netzschnittstellen dieses Rechners (Kabel und WLAN) im selben Heimnetz hängen und er keine öffentliche Adresse hat. Auf einem Rechner mit einer weiteren Schnittstelle, etwa einer öffentlichen Adresse oder einem zweiten Netz, gilt Abschnitt 9.2 unverändert. Die Prüfung in CI (`compose-proxy-check.sh`) betrifft den Default `127.0.0.1` und bleibt, wie sie ist.
- **Ports:** wie in Abschnitt 9.2. Geprüft am 2026-12-09 mit `lsof -nP -iTCP -sTCP:LISTEN` (macOS hat kein `ss`): `443` auf allen Schnittstellen, `8080` und `8090` nur auf `127.0.0.1`, sonst kein Port der Installation.
- **Name:** `COCKPIT_HOSTNAME` ist der Name, unter dem der Router den Host im Heimnetz auflöst. So braucht kein Gerät einen Eintrag in der `hosts`-Datei, auch iPhone und iPad nicht, die keine haben. Der Name muss klein geschrieben sein und genau der sein, den der Browser aufruft (Cookie-Domain, Abschnitt 9.4). Der Host bekommt eine feste Adresse per Reservierung im Router des Heimnetzes; `COCKPIT_HOSTNAME` zeigt darauf. **Mac mini:** so eingerichtet seit 2026-12-20 (vom Projektinhaber gemeldet). Adresse, Netzname und Gerätemodell stehen nicht im Repository.
- **TLS:** wie Abschnitt 9.3, die lokale CA auf jedem Gerät (Abschnitt 9.3.1). Caddy stellt das Zertifikat für `COCKPIT_HOSTNAME` aus. Auf einem iPhone im Heimnetz getestet (Projektinhaber, 2026-12-09).
- **Startreihenfolge:** entfällt, es gibt keine VPN-Schnittstelle. Auf macOS startet Colima als launchd-Dienst des Benutzers (`brew services start colima`, Label `sh.brew.colima`), also erst nach der Anmeldung am Gerät; mit eingeschaltetem FileVault gibt es keine automatische Anmeldung. Nach einem Neustart oder Stromausfall läuft die Installation deshalb erst, wenn sich jemand am Gerät angemeldet hat (Neustart geprüft am 2026-12-09 unter QEMU und am 2026-12-20 unter Rosetta, Issue #281 Punkt 7; Abschnitt 9.9).
- **Prüfung von außen:** Probe des Projektinhabers, 2026-12-09: Mit eingeschaltetem VPN-Dienst auf dem iPhone war die Installation nicht erreichbar, nach dem Ausschalten wieder. Das zeigt, dass ein Gerät, dessen Verkehr nicht über das Heimnetz läuft, die Installation unter ihrem Namen nicht erreicht. Zweite Probe am selben Tag: Aufruf der öffentlichen IPv4-Adresse des Routers über `https` vom iPhone über Mobilfunk, WLAN aus; es kam nur ein Verbindungsfehler, keine Seite und keine Zertifikatswarnung. Von außen antwortet Port `443` also nicht (Abschnitt 9.6). Nicht geprüft: andere Ports und IPv6.

### 9.3 TLS

Der Caddyfile nutzt `tls internal` mit dem Namen `cockpit.internal` (Entscheidung des Projektinhabers, 2026-11-06). Caddy stellt das Zertifikat aus seiner eigenen lokalen CA aus, ohne ACME und ohne öffentliche CA, denn der Name ist von außen nicht erreichbar.

- Das Volume `caddy-data` bleibt erhalten. Ein neues Volume bedeutet eine neue CA, und jedes Gerät müsste die neue Wurzel wieder installieren. `docker compose down -v` löscht es.
- HTTPS ist Pflicht, nicht Zierde: Der Authenticator setzt den Refresh-Token nur mit `secure`, wenn `APP_PROTOCOL=https` ist (Abschnitt 9.4).
- **Tailscale-Zertifikat:** ein `*.ts.net`-Name mit einem Zertifikat aus `tailscale cert` statt der lokalen CA ist als VC-X-58 geplant, nicht jetzt (Entscheidung des Projektinhabers, 2026-11-06). Dann würde im Caddyfile `tls internal` durch `tls <cert> <key>` ersetzt.

#### 9.3.1 Die lokale CA auf jedem Gerät installieren

Die Entscheidung des Projektinhabers vom 2026-11-06 legt fest: Die lokale CA von Caddy wird auf jedem Gerät installiert, das die Oberfläche benutzt. Ohne sie zeigt der Browser eine Zertifikatswarnung, und Apps verweigern die Verbindung. Installiert wird nur das Root-Zertifikat, nie der private Schlüssel daneben (`root.key`).

- **Wo es liegt:** im Volume `caddy-data` unter `/data/caddy/pki/authorities/local/root.crt`. Caddy legt die CA beim ersten Start an. Sie gilt rund zehn Jahre (3600 Tage); das Zwischenzertifikat und die Serverzertifikate erneuert Caddy selbst, die Geräte merken davon nichts.
- **Exportieren** (auf dem Host, im Projektverzeichnis):

  ```sh
  docker compose -f docker-compose.yml -f docker-compose.proxy.yml cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
  openssl x509 -in caddy-root.crt -noout -subject -fingerprint -sha256   # Fingerprint notieren
  ```

  Die Datei über einen vertrauenswürdigen Weg auf die Geräte bringen, zum Beispiel per USB-Stick oder per `scp` im VPN. Vor dem Installieren den SHA-256-Fingerprint auf dem Gerät mit dem notierten vergleichen.
- **Windows:** Doppelklick auf `caddy-root.crt`, dann „Zertifikat installieren“, „Lokaler Computer“, Speicher „Vertrauenswürdige Stammzertifizierungsstellen“. Alternativ als Administrator: `certutil -addstore -f Root caddy-root.crt`. Chrome und Edge nutzen diesen Speicher; Firefox nur, wenn `security.enterprise_roots.enabled` an ist, sonst das Zertifikat in Firefox unter Einstellungen, Zertifikate, Importieren eintragen.
- **macOS:** `sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain caddy-root.crt`. Alternativ in der Schlüsselbundverwaltung importieren und bei „Vertrauen“ „Immer vertrauen“ wählen.
- **iOS und iPadOS:** die Datei per AirDrop oder Mail öffnen; dann Einstellungen, „Profil geladen“, Installieren. Danach unter Einstellungen, Allgemein, Info, Zertifikatsvertrauenseinstellungen das volle Vertrauen für das Root-Zertifikat einschalten. Ohne diesen zweiten Schritt vertraut Safari ihm nicht.
- **Android:** Einstellungen, Sicherheit (je nach Hersteller unter „Weitere Sicherheitseinstellungen“ oder „Verschlüsselung und Anmeldedaten“), „Zertifikat installieren“, „CA-Zertifikat“. Chrome vertraut Nutzer-CAs; viele andere Apps tun das seit Android 7 nicht, für die Oberfläche im Browser reicht es.
- **Linux:** Debian und Ubuntu: `sudo cp caddy-root.crt /usr/local/share/ca-certificates/caddy-root.crt && sudo update-ca-certificates`. Fedora: nach `/etc/pki/ca-trust/source/anchors/` kopieren, dann `sudo update-ca-trust`. Chrome und Firefox haben unter Linux oft einen eigenen Speicher: dort zusätzlich importieren (Einstellungen, Zertifikate).
- **Prüfen:** `https://cockpit.internal/health` öffnet sich ohne Warnung.
- **Neue CA:** Wird das Volume `caddy-data` gelöscht, entsteht beim nächsten Start eine neue CA. Dann die alte Wurzel auf allen Geräten entfernen und die neue wie oben installieren.

### 9.4 MRE-Sitzung hinter dem Proxy

`docker-compose.proxy.yml` überschreibt dazu Umgebungsvariablen der MRE-Dienste, ohne `docker-compose.yml` zu ändern:

- **Authenticator:** `APP_DOMAIN` wird `COCKPIT_HOSTNAME` und `APP_PROTOCOL` wird `https`. Im gepinnten Stand (`services/authenticator/src/index.js`) setzt der Authenticator das Cookie `refreshToken` mit `domain: APP_DOMAIN` und `secure: APP_PROTOCOL === 'https'`. Mit dem Entwicklungswert `localhost` würde der Browser das Cookie auf `cockpit.internal` verwerfen, und der Refresh nach 30 s schlüge fehl.
- **Authenticator:** `SIGNUP` kommt aus `MRE_SIGNUP`, Default `false`; die Selbstregistrierung ist zu (Entscheidung des Projektinhabers, 2026-11-06). Für das erste Vermieterkonto gilt dieser Ablauf:
  1. In `.env` einmalig `MRE_SIGNUP=true` setzen.
  2. Den Authenticator und die Vermieteroberfläche neu erstellen: `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --wait authenticator landlord-frontend` (beide Dienste; der Befehl im Text von #391 nannte nur `authenticator`, damit folgt die Oberfläche der Einstellung nicht). Compose erkennt die geänderte Umgebung und erstellt die Container neu. Ein `restart` reicht nicht, er übernimmt keine neuen Variablen. Die Oberfläche zeigt dann ihre Seite zur Registrierung (Abschnitt 9.1.2).
  3. **Konto und Bestand in der Vermieteroberfläche anlegen** (#391; Probe 2026-11-17). Das ist der Hauptweg (Entscheidung des Projektinhabers, 2026-11-17: „Ja, aber erst nach dem Handtest. Sobald Daniel die Anmeldung und das erste Konto einmal über /landlord durchgespielt hat, wird §9.4 umgestellt: Oberfläche als Hauptweg, die API-Aufrufe als Ersatz.“). Abgenommen auf der Produktivinstallation (Entscheidung des Projektinhabers, 2026-12-20: „Teil 1 von #391 ist erledigt.“): Schritte 1 bis 5 liefen auf dem Mac mini am 2026-12-09, Schritt 6 im Browser am 2026-12-20, ohne Abweichung vom Wortlaut der Oberfläche. Zwei Befunde aus diesem Durchlauf stehen in dieser Anleitung: der Befehl aus Schritt 2 mit beiden Diensten, und der Zugriff lief im Heimnetz statt im VPN (Abschnitt 9.2.1). Davor gab es eine Probe auf einem Entwicklungsrechner (2026-11-17), in der alle Schritte bestanden. Das Cockpit hat keine Registrierung. Ein neues Konto hat außerdem noch keinen Bestand (MRE-Realm): `GET /api/v2/realms` liefert `[]`, das Cockpit meldet „Zu Ihrem Konto gibt es keinen Bestand.“, und DE antwortet `403`. Konto und Bestand entstehen deshalb beide in MRE. Im Browser eines Geräts im VPN (in der Variante ohne VPN aus Abschnitt 9.2.1: eines Geräts im Heimnetz), das `cockpit.internal` (den Namen aus `COCKPIT_HOSTNAME`) auflöst und die Wurzel der lokalen CA installiert hat (Abschnitt 9.3.1), `https://cockpit.internal/landlord` öffnen; ein deutscher Browser landet auf `/landlord/de-DE` (Abschnitt 9.1.2).
     - **Anmeldeseite:** Unter der Anmeldung steht „Neu bei MicroRealEstate? Ein Konto erstellen“. Den Link „Ein Konto erstellen“ zeigt die Oberfläche nur, solange `MRE_SIGNUP=true` gilt und `landlord-frontend` nach Schritt 2 neu erstellt ist.
     - **Registrieren:** Die Seite „Registrieren und Ihre Grundstücke online verwalten“ fragt Vorname, Nachname, E-Mail-Adresse und Passwort ab; der Knopf heißt „Zustimmen & beitreten“. Danach steht man wieder auf der Anmeldeseite, **ohne** Bestätigung: Die Oberfläche meldet keinen Erfolg und meldet nicht selbst an. Das Konto ist trotzdem angelegt.
     - **Anmelden:** mit dem neuen Konto. Es folgt die Seite der ersten Anmeldung (`/landlord/de-DE/firstaccess`) mit der Überschrift „Wilkommen …! Ein letzter Schritt, sagen Sie uns wer die Grundstücke mieten wird“.
     - **Bestand anlegen:** Was das Cockpit Bestand nennt, heißt in MRE Organisation; das Wort „Bestand“ kommt in der Oberfläche nicht vor. Auszufüllen sind Name, Sprache „Deutsch (Deutschland)“ und Währung „Euro (€)“, dazu die Wahl „Einem privatem Konto“ oder „Einem Unternehmen oder einer Institution“. Sprache und Währung sind nicht vorbelegt, und „Euro (€)“ steht in der langen Währungsliste nicht oben. Der Name ist der, den das Cockpit später unter „Bestand wählen“ zeigt. „Speichern“ führt zum Dashboard des Bestands.

     In MRE liegen danach ein Konto und ein Bestand wie nach dem Ersatz unten: `locale: de-DE`, `currency: EUR`, das Konto als Mitglied `administrator` mit `registered: true`. Die Texte der gepinnten Oberfläche haben Tippfehler („Wilkommen“, „E-Mail-Addresse“, „enth‰lt“); das ist MRE im Stand `479d0ad`, nicht unser Code. Den Link „Passwort vergessen?“ auf der Anmeldeseite gibt es, er braucht aber den Mailversand, und der ist im Stack aus (`ALLOW_SENDING_EMAILS: 'false'`, siehe Emailer unten).

     **Ersatz für eine Installation ohne Browser: Konto und Bestand per API anlegen** (#388; Generalprobe 2026-11-17). Der Weg über die API ist der, den CI prüft (`.github/scripts/compose-cockpit-gate.sh`). Zwei Aufrufe für Konto und Bestand, mit genau den Feldern, die `.github/scripts/compose-cockpit-gate.sh` verwendet, über Caddy wie Schritt 5, dazu Anmeldung und Prüfung. Auszuführen auf dem Host oder einem Gerät im VPN (oder im Heimnetz, Abschnitt 9.2.1), das `cockpit.internal` auflöst und die Wurzel der lokalen CA installiert hat (Abschnitt 9.3.1); ohne installierte Wurzel jedem `curl` `--cacert caddy-root.crt` anhängen. Gebraucht werden `curl` und `jq`. Die Platzhalter `<…>` durch eigene Werte ersetzen.

     ```sh
     base=https://cockpit.internal
     email='<E-Mail>'
     read -rs -p 'Passwort: ' pw; echo   # read ist ein Shell-Befehl: das Passwort landet weder in der Historie noch in der Prozessliste
     export pw email

     # a) Konto anlegen (nur solange MRE_SIGNUP=true): 201
     jq -n '{firstname: "<vorname>", lastname: "<nachname>", email: env.email, password: env.pw}' |
       curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'content-type: application/json' --data @- "$base/api/v2/authenticator/landlord/signup"

     # b) Anmelden und den Access-Token aus der Antwort nehmen: 200
     token=$(jq -n '{email: env.email, password: env.pw}' |
       curl -fsS -X POST -H 'content-type: application/json' --data @- "$base/api/v2/authenticator/landlord/signin" | jq -r '.accessToken')
     unset pw

     # c) Bestand anlegen, authentifiziert mit dem Token als Bearer (ohne organizationid): 200, die Antwort trägt die _id des Bestands
     jq -n '{name: "<Name des Bestands>", currency: "EUR", locale: "de-DE",
             members: [{name: "<vorname> <nachname>", email: env.email, role: "administrator", registered: true}]}' |
       curl -fsS -X POST -H 'content-type: application/json' -H "authorization: Bearer $token" --data @- "$base/api/v2/realms" | jq -r '._id'

     # d) Prüfen: die Liste nennt jetzt den Bestand
     curl -fsS -H "authorization: Bearer $token" "$base/api/v2/realms" | jq -r '.[].name'
     unset token
     ```

     Die JSON-Körper baut `jq` aus Umgebungsvariablen (`env.pw`) und reicht sie über die Standardeingabe an `curl` (`--data @-`); das Passwort steht so in keinem Befehlsargument.

     Auf beiden Wegen gilt: Objekte, Mieter und Mietverhältnisse legt man in MRE an, nicht im Cockpit: in der Vermieteroberfläche von MRE unter `/landlord` (Abschnitt 9.1.2; im Cockpit der Link „MicroRealEstate öffnen“; VC-X-80, Entscheidung des Projektinhabers, 2026-11-17: VC-X-80 kommt vor den Go-live). Ohne sie bleiben „Objekte verknüpfen“ und der Mietabgleich leer; Konto, Import und Kassenbuch gehen auch so.
  4. `MRE_SIGNUP=false` zurücksetzen und Authenticator und Vermieteroberfläche mit demselben Befehl erneut neu erstellen.
  5. Prüfen: `curl -s -o /dev/null -w '%{http_code}\n' -X POST https://cockpit.internal/api/v2/authenticator/landlord/signup` antwortet `404`. Ohne `SIGNUP` legt der gepinnte Authenticator die Route gar nicht an (`services/authenticator/src/routes/landlord.js`, `if (SIGNUP)`). Bei offener Registrierung antwortet derselbe leere `POST` `500` (Route vorhanden, Körper fehlt); die Prüfung unterscheidet die beiden Zustände also. Ein `curl` auf die Seite `/landlord/<sprache>/signup` taugt dafür nicht: Sie antwortet immer `200`, die 404-Ansicht der verborgenen Registrierung entsteht erst im Browser (#391; Vorprobe 2026-11-17).
  6. Im Cockpit unter `https://cockpit.internal/cockpit/` mit dem Konto anmelden und unter „Bestand wählen“ den Bestand aus Schritt 3 wählen; die Übersicht zeigt „Zugriff bestätigt für diesen Bestand“. Im selben Browser, in dem man unter `/landlord` angemeldet ist, ist man auch im Cockpit schon angemeldet und landet direkt bei „Bestand wählen“, und umgekehrt. Das ist so gewollt: eine Origin, ein Refresh-Cookie (Abschnitt 9.1). In der Probe zeigte die Übersicht dasselbe auch nach „Abmelden“ und neuer Anmeldung im Cockpit (#391; Probe 2026-11-17).

  **Vor dem ersten echten Import: Neustart mit leeren Datenbanken** (Entscheidung des Projektinhabers, 2026-12-20). Auf dem Mac mini liegen seit dem Durchlauf vom 2026-12-20 erfundene Daten: in MRE Mieter, Wohnung, Vertrag und Rechnung (die Dummy-Daten und das PDF wurden danach in MRE gelöscht), in DE ein geschlossenes Konto, eine Buchung mit Storno und die Audit-Einträge dazu. DE kennt kein Löschen, und die Go-live-Checkliste verlangt den Start mit leerer Datenbank (#281, Punkt 6). Deshalb startet der Mac mini am Go-live-Tag, vor dem ersten echten Import, mit leeren Daten-Volumes nach Abschnitt 9.5 und 9.6: zuerst eine Sicherung wie bei jedem Eingriff (`scripts/ops/backup.sh`, Abschnitt 1), dann genau das Verfahren „Nach der Probe leeren“ in Abschnitt 8 mit allen vier Daten-Volumes aus `docker-compose.yml` (`de-postgres-data`, `mre-mongo-data`, `mre-pdf-uploads`, `mre-pdf-data`), nie `docker compose down -v`. „Leer beim Start“ heißt alle Daten-Volumes, auch wenn die Dummy-Rechnung schon gelöscht ist; ein zweites Verfahren neben Abschnitt 8 gibt es nicht (Entscheidung des Projektinhabers, 2026-12-20). Secrets, `.env` und `CIPHER_KEY` bleiben, ebenso `caddy-data` und `caddy-config` mit der lokalen CA. Das Vermieterkonto und der Bestand entstehen danach erneut über diesen Abschnitt, Schritte 1 bis 6; das prüft den Weg über die Oberfläche ein zweites Mal. Noch nicht ausgeführt; der Termin ist der Go-live-Tag.
- **Gateway:** `CORS_ENABLED: 'false'`, denn es gibt nur eine Origin (§47.2). `APP_DOMAIN` wird `COCKPIT_HOSTNAME`; das Gateway braucht den Wert nur für CORS.
- **Vermieteroberfläche** (`landlord-frontend`, Abschnitt 9.1.2): `GATEWAY_URL` wird `https://COCKPIT_HOSTNAME`, damit der Browser `/api/v2` auf derselben Origin aufruft und der Refresh-Cookie mitgeht; `CORS_ENABLED: 'false'`; `SIGNUP` kommt wie beim Authenticator aus `MRE_SIGNUP`, Default `false`.
- **Emailer:** `LANDLORD_APP_URL` und `TENANT_APP_URL` zeigen auf den internen Namen; `LANDLORD_APP_URL` (`https://COCKPIT_HOSTNAME/landlord`) führt seit VC-X-80 auf die Vermieteroberfläche, `TENANT_APP_URL` weiter ins Leere (keine Mieteroberfläche). **Versand nur mit dem Schalter (VC-X-100, Abschnitt 11.10):** Der Emailer bei `479d0ad` versendete, sobald `NODE_ENV` `production` ist, gleich was `ALLOW_SENDING_EMAILS` sagt, und das Image setzt `NODE_ENV` selbst. Seit dem Overlay `deploy/mre-emailer` ist `ALLOW_SENDING_EMAILS` der einzige Schalter: Nur der Wert `'true'` schaltet den Versand ein; jeder andere Wert und ein fehlender lassen ihn aus. Der Stack setzt `ALLOW_SENDING_EMAILS: 'false'`. Ist er aus, geht keine E-Mail hinaus, auch nicht mit einem E-Mail-Konto in den MRE-Einstellungen; der Emailer meldet dann `<devid>` und schreibt keinen Versandeintrag. Ein E-Mail-Konto in den MRE-Einstellungen trägt nur der Projektinhaber ein, und beide Versandschalter (dieser und `DE_ALLOW_SENDING_EMAILS` des Cockpits, Abschnitt 9.10) schaltet nur er ein. Mit `NODE_ENV: production` setzt MRE bei jeder Sendung die registrierten Mitglieder des Bestands in Blindkopie (Abschnitt 9.10).
- **Ein Administrator je Bestand** (Entscheidung des Projektinhabers, 2026-12-11, zu #400 Punkt 7): Jeder Bestand (MRE-Realm) hat genau ein Mitglied mit der Rolle `administrator`, das Vermieterkonto selbst. Im gepinnten Stand darf jeder Administrator alle Einstellungen des Bestands ändern, auch die Mitglieder und den SMTP-Zugang; einen Eigentümer mit mehr Rechten gibt es nicht. Deshalb keine weiteren Administratoren eintragen. Braucht ein Bestand doch einen zweiten, wird der Punkt in #400 wieder aufgemacht (Abschnitt 11.8).

### 9.5 Secrets

`docker-compose.yml` setzt für jedes Secret einen bekannten Entwicklungs-Default ein, wenn die Variable fehlt. Alle sind schon heute über `${VAR:-default}` überschreibbar; `docker-compose.yml` musste dafür nicht geändert werden.

```sh
cp .env.example .env && chmod 600 .env
# jeden Platzhalter CHANGE_ME_… durch einen eigenen Wert ersetzen, z. B.:
openssl rand -hex 32
```

Überschrieben werden müssen in der produktiven Installation ausnahmslos: `DE_DB_PASSWORD`, `DE_DB_APP_PASSWORD`, `REDIS_PASSWORD`, `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`, `RESET_TOKEN_SECRET`, `APPCREDZ_TOKEN_SECRET`, `CIPHER_KEY`, `CIPHER_IV_KEY`. `.env.example` erklärt jede Variable. `.env` steht in `.gitignore` und wird nie committet.

Regeln:

- **Vor dem ersten Start setzen.** Postgres übernimmt `DE_DB_PASSWORD` nur beim ersten Initialisieren des Volumes. `CIPHER_KEY` und `CIPHER_IV_KEY` dürfen sich nicht mehr ändern, sobald MRE Daten verschlüsselt hat; sie gehören zum Backup (Abschnitt 1). Eine Änderung von `ACCESS_TOKEN_SECRET` oder `REFRESH_TOKEN_SECRET` beendet alle Sitzungen.
- **Hex-Werte verwenden.** `DE_DB_PASSWORD` und `DE_DB_APP_PASSWORD` stehen ungeschützt in einer Datenbank-URL; Zeichen wie `@`, `:` oder `/` brechen sie. `DE_DB_APP_PASSWORD` wie die anderen acht mit `openssl rand -hex 32` erzeugen.
- **Kontrolle:** `docker compose -f docker-compose.yml -f docker-compose.proxy.yml config | grep -E '_secret|_password|cipher_'` darf keinen der Entwicklungs-Defaults mehr zeigen; sie prüft damit die neun Werte oben (mit `de_app_dev_password` seit VC-X-63).
- **Zwei Datenbankrollen (api-design §58Z, VC-X-63).** `DE_DB_USER`/`DE_DB_PASSWORD` sind der **Eigentümer** der DE-Datenbank: Er führt die Migrationen im Schritt `de-migrate` aus und wird von `backup.sh`, `restore-de.sh` und für `psql` von Hand benutzt; er steht nicht in der Umgebung von `de-backend`. `DE_DB_APP_USER` (Standard `de_app`) und `DE_DB_APP_PASSWORD` sind die **Dienstrolle**, mit der sich `de-backend` verbindet: kein Superuser, kein Eigentümer, kein `DELETE` und nur das Spaltenrecht der Pseudonymisierung als `UPDATE` auf `audit_record`, keine Trigger, keine temporären Tabellen. `de-migrate` legt sie bei jedem Start an und setzt Passwort und Rechte neu; eine Änderung von `DE_DB_APP_PASSWORD` wirkt also beim nächsten `docker compose up`. Startet `de-backend` als Superuser oder Eigentümer, verweigert es den Start mit `database role … must not be a superuser or own the schema (api-design §58Z); start refused` und der Abhilfe `DE_DB_APP_USER setzen, siehe betrieb.md §9.5`: Dann fehlen die zwei Zeilen in `.env`, oder `DATABASE_URL` wurde von Hand überschrieben.
- `MONGO_URL` enthält keine Zugangsdaten, denn MongoDB läuft im gepinnten Stack ohne Authentifizierung. Erreichbar ist es nur im internen Docker-Netz `net`, ohne veröffentlichten Port. Als VC-X-59 im Backlog; keine Go-live-Voraussetzung, solange das Netz intern und nur per VPN erreichbar ist (Entscheidung des Projektinhabers, 2026-11-06).

#### Umstellung einer laufenden Installation auf die Dienstrolle (einmalig, VC-X-63)

Für eine Installation, die vor VC-X-63 lief und deren `de-backend` sich noch als Eigentümer verbindet (api-design §58Z, Entscheidung des Projektinhabers, 2026-12-17: „mit Backup zuerst“). An einem Tag ohne Importe, in dieser Reihenfolge:

1. **Backup zuerst:** `scripts/ops/backup.sh` von Hand, dann die Prüfung aus Abschnitt 5 auf dem neuen Lauf.
2. **`.env`:** `DE_DB_APP_USER=de_app` und `DE_DB_APP_PASSWORD=` mit dem Ergebnis von `openssl rand -hex 32` ergänzen; `chmod 600` bleibt. Die Kopie der `.env` am zweiten Ort erneuert die nächste Sicherung.
3. **Code:** `git pull` auf den Commit mit VC-X-63.
4. **Start:** `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait`. Im Log von `de-migrate`: `database migrations applied: none pending`, `service role de_app: created`, `grants applied: …`; danach startet `de-backend` als `de_app`.
5. **Prüfen, in dieser Reihenfolge:** (a) Abschnitt 9.6; (b) `scripts/ops/backup-check.sh` (still bei der Sicherung aus Schritt 1); (c) einmal eine Buchung im Cockpit bestätigen („Buchung bestätigen“), damit der Schreibpfad unter der neuen Rolle belegt ist. Zusätzlich: `docker compose exec -T de-postgres psql -U de -d de -tAc "SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = 'de' AND backend_type = 'client backend' AND pid <> pg_backend_pid()"` zeigt nur `de_app`; die Prüfung der Rechte aus Abschnitt 7 antwortet `f`; am nächsten Tag steht `audit pseudonymisation: …` ohne `failed` im Log.
6. **Eintragen:** die Umstellung mit Datum unten in diese Liste.

**Weg zurück** (wenn Schritt 4 oder 5 scheitert): den vorigen Commit auschecken und `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait`; dessen `de-backend` verbindet sich wieder als Eigentümer und migriert beim Start wie vorher. Die Rolle `de_app` bleibt und schadet nicht. Die Umstellung selbst ändert keine Daten: keine Migration, nur Rolle und Rechte. **Das gilt nur, wenn `de-migrate` in Schritt 4 `none pending` meldet.** Kam die Installation von einem älteren Stand und hat `de-migrate` Migrationen angewendet (ihre Namen statt `none pending` im Log), kennt der vorige Commit diese nicht, und sein Migrator bricht ab. Der Weg zurück ist dann die Sicherung aus Schritt 1, nach dem Verfahren aus Abschnitt 6, Schritte 4 bis 8, in dieser Reihenfolge:

1. den Commit der Sicherung auschecken (`git_commit=` in ihrem `MANIFEST`);
2. den Stack anhalten: `docker compose -f docker-compose.yml -f docker-compose.proxy.yml down` (die Volumes bleiben);
3. nur die DE-Datenbank starten: `docker compose up -d --wait de-postgres`;
4. die DE-Datenbank leeren, als Eigentümer: `docker compose exec -T de-postgres psql -U de -d postgres -c 'DROP DATABASE de' -c 'CREATE DATABASE de'`. **Alles, was seit der Sicherung aus Schritt 1 in DE geschrieben wurde (Buchungen, Importe, Protokolleinträge), geht dabei verloren.** MongoDB bleibt unberührt; die Migrationen betreffen nur DE;
5. einspielen: `scripts/ops/restore-de.sh` mit dem DE-Dump der Sicherung aus Schritt 1 (Abschnitt 6, Schritt 5); ohne das Leeren davor verweigert das Skript eine Datenbank mit Tabellen;
6. den ganzen Stack starten: `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait`;
7. Abschnitt 7 prüfen.

Umstellungen:

- **2026-12-17, Mac mini** (Stand `b7e3323`, #516; vom Projektinhaber gemeldet): Sicherung vorher um 06:29 UTC, Prüfsummen bestätigt. `de-migrate` wendete zusätzlich `0080_shorter_life_first_open_year` an, weil die Installation von einem älteren Stand kam; danach `service role de_app: created`, `grants applied: 56 tables, 0 sequences`, Exit 0. Der erste Startversuch scheiterte, die Ursache ist nicht festgehalten; der zweite lief durch. Geprüft: Abschnitt 9.6 bestanden; `backup-check.sh` still; an der Datenbank `de` nur `de_app` verbunden; `de_app` kein Superuser, Eigentümer keiner Tabelle, kein `DELETE` auf `audit_record`; keine Entwicklungs-Defaults in der gerenderten Konfiguration; `de-migrate` `exited (0)`; eine Sicherung nach der Umstellung lief als Eigentümer durch. Weg zurück wegen der angewendeten Migration nur über die Sicherung von 06:29 UTC. **Bestätigt am 2026-12-20** (vom Projektinhaber gemeldet): (c) eine Buchung unter `de_app` bestätigt, in einem Durchlauf mit erfundenen Daten über die Schnittstellen hinter Caddy (nicht über die Oberfläche): Konto angelegt, Buchung aufgeteilt und bestätigt, storniert, Konto geschlossen; im Log von `de-backend` keine Zeile mit `error` oder `permission denied`. Das geschlossene Konto „DUMMY Konto“ mit der Buchung und ihrem Storno (Summe null) bleibt im Kassenbuch. `audit pseudonymisation: …` ohne `failed` am 2026-12-18, 2026-12-19 und 2026-12-20; im ganzen Log des Containers seit der Umstellung kein `failed`.

### 9.6 Start und Prüfung

```sh
docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait
```

Prüfung von einem Gerät im VPN (Root-Zertifikat installiert):

```sh
curl -fsS https://cockpit.internal/health                     # MRE-Gateway: OK
curl -s -o /dev/null -w '%{http_code}\n' https://cockpit.internal/api/v1/health   # DE ohne Token: 401
curl -sS -D - -o /dev/null https://cockpit.internal/cockpit/ | grep -iE '^HTTP|^cache-control'   # 200, no-store
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://cockpit.internal/landlord   # Vermieteroberfläche von MRE: 200 text/html
```

`docker compose -f docker-compose.yml -f docker-compose.proxy.yml ps` zeigt `landlord-frontend` wie `gateway` als `healthy`; `ps -a` zeigt den einmaligen Schritt `de-migrate` als `exited (0)` (api-design §58Z). Im Browser führt `https://cockpit.internal/landlord` zur Anmeldung von MRE (ein deutscher Browser über `/landlord/de-DE`).

Von außerhalb des VPN darf weder `443` noch ein anderer Port der Installation antworten.

#### 9.6.1 Apple Silicon (arm64): wie die Installation auf dem Mac mini läuft

Stand 2026-12-09, auf dem Rechner abgelesen (Issue #422); umgestellt auf Rosetta am 2026-12-11 (Rollout von VC-X-93). Der Mac mini hat einen Apple M2 (arm64); die sieben MRE-Images gibt es nur für `linux/amd64` (Abschnitt 11.1). Die Installation läuft ohne Override-Datei, mit genau dem Aufruf aus Abschnitt 9.6.

- **Laufzeit:** Colima 0.10.3 aus Homebrew, Docker 29.5.2 in einer arm64-VM (Ubuntu 24.04, `vmType: vz`, also das Virtualization.Framework von macOS, `mountType: virtiofs`), 4 CPU, 5 GB Speicher, 60 GB Platte. Als Dienst mit `brew services start colima`. Die Einstellungen stehen in `~/.colima/default/colima.yaml`.
- **Die Einstellung, auf die es ankommt:** `rosetta: true` (seit 2026-12-11). Die amd64-Programme laufen damit über Apples Rosetta (`/mnt/lima-rosetta/rosetta`), nicht über QEMU. `binfmt: true` bleibt der Standard. **Unter QEMU (`rosetta: false`, Stand 2026-12-09 bis 2026-12-11) startet Chromium im `pdfgenerator` nicht** („something went wrong when starting chromium … qemu: unknown option 'type=gpu-process'“). Der Dienst meldet sich trotzdem bereit, und jede PDF-Anfrage scheitert mit „chromium has not been started“. Weil der `pdfgenerator` keinen Healthcheck hat, fiel das bei der Einrichtung nicht auf. Die Aussage vom 2026-12-09, die Installation laufe mit QEMU, gilt also nur ohne PDFs. Mit Rosetta läuft Chromium (`/mnt/lima-rosetta/rosetta /usr/lib/chromium/chromium`), eine Rechnung als PDF ist am 2026-12-11 über Caddy und Gateway geprüft (`200`, gültiges PDF; mit einem Dummy-Mieter, danach gelöscht).
- **Was emuliert läuft:** `gateway`, `landlord-frontend`, `authenticator` und die vier Overlays `api`, `tenantapi`, `pdfgenerator`, `emailer` (Image-Architektur `amd64`; im Container meldet Node `process.arch` `x64`). Nativ arm64 laufen `de-postgres`, `mongo`, `redis`, `caddy`, `de-backend` und `cockpit-ui`.
- **Warum `pull` und `up` ohne `platform` durchgehen:** nicht untersucht. Naheliegend ist, dass die Digests in `docker-compose.yml` und in `deploy/mre-*/Dockerfile` unmittelbar das amd64-Image benennen und Docker es dann ohne Plattformwahl holt; der Fehler „no matching manifest for linux/arm64“ aus Issue #422 trat hier nicht auf, weder beim Holen noch beim Bau der drei Overlays.
- **Neu aufsetzen:** Rosetta auf macOS installieren (`softwareupdate --install-rosetta --agree-to-license`; es fehlte auf dem Mac mini), dann `colima start --vm-type vz --vz-rosetta --mount-type virtiofs --cpu 4 --memory 5 --disk 60` und als Dienst `brew services start colima`. Ohne `binfmt` und ohne Rosetta starten die sieben MRE-Container nicht („exec format error“ ist zu erwarten; nicht ausprobiert).
- **Umstellen einer bestehenden Installation auf Rosetta** (so am 2026-12-11, ohne `colima delete`): Sicherung (`scripts/ops/backup.sh`), Stack anhalten, `brew services stop colima`, `colima stop`, `colima start` mit den Optionen oben, `colima stop`, `brew services start colima`, Stack starten. Alle Volumes blieben erhalten (Zeilenzahlen von DE und MRE gleich, Fingerprint der Caddy-CA gleich). Nach `brew services restart colima` kamen alle 13 Dienste ohne weiteren Befehl wieder hoch. Die VM lief dabei allerdings noch aus dem Handstart weiter und wurde nicht neu gestartet; erst seit 2026-12-15 hält der Dienst sie selbst (Abschnitt 9.9).
- **Echter Neustart unter Rosetta (2026-12-20, vom Projektinhaber vor Ort):** Colima kam über den launchd-Dienst mit `rosetta: true` wieder hoch; Chromium im `pdfgenerator` startete ohne Fehler im Log. Einzelheiten in Abschnitt 9.9.
- **Nach jedem Update prüfen**, bis das erste Update auf dem Mac mini mit dem Healthcheck des `pdfgenerator` durchgelaufen ist (Entscheidung des Projektinhabers, 2026-12-26, Frage 5 von [api-design §93C](../architecture/api-design.md#93c-a-healthcheck-of-the-pdfgenerator-that-covers-chromium-vc-x-95-implemented-no-migration); Folgeaufgabe VC-X-132): `docker compose -f docker-compose.yml -f docker-compose.proxy.yml logs pdfgenerator | grep -i chromium` zeigt keinen Startfehler. **Seit VC-X-95 hat der `pdfgenerator` einen Healthcheck:** `healthy` nur, wenn sein `/health` antwortet und der Browserprozess läuft, den der Dienst gestartet hat. Startet Chromium nicht oder endet es später, wird der Dienst nach höchstens etwa 160 s `unhealthy`; neu gestartet wird er dadurch nicht. Der Healthcheck zeigt, dass der Browser läuft, nicht, dass er ein PDF erzeugen kann.
- **Folgen:** Die emulierten Dienste starten langsamer; der erste Start des ganzen Stacks dauerte hier mit Bau einige Minuten, ein Wiederanlauf rund eine Minute. `scripts/ops/backup.sh` braucht keinen anderen `COMPOSE_CMD`, weil es keine dritte Compose-Datei gibt; es braucht auf macOS `sha256sum` aus Homebrew `coreutils` im `PATH` (`/opt/homebrew/opt/coreutils/libexec/gnubin`). Die tägliche Sicherung läuft auf dem Mac mini als launchd-Job um 03:17 Uhr, nicht über cron wie im Beispiel in Abschnitt 2.

CI prüft im Job `compose-smoke` mit `.github/scripts/compose-proxy-check.sh` (Entscheidung des Projektinhabers, 2026-11-06), dass:

- das Override zusammen mit `docker-compose.yml` rendert;
- Caddy auf keiner Wildcard-Adresse veröffentlicht;
- `SIGNUP` standardmäßig `false` ist, am Authenticator und an der Vermieteroberfläche;
- `landlord-frontend` keinen Port veröffentlicht und das Gateway ihn unter `/landlord` ausliefert (`EXPOSE_FRONTENDS`, `LANDLORD_BASE_PATH`, `LANDLORD_FRONTEND_URL`);
- der Caddyfile im Caddy-Image des Overrides gültig ist (`caddy validate`);
- Caddy seit VC-X-130 aus `deploy/caddy` gebaut wird, das Image das Modul `http.handlers.rate_limit` enthält, die Anmeldegrenze standardmäßig `on` mit 10 ist, der Caddyfile auch mit `off` gültig ist und mit einem unbekannten Wert nicht, und die Grenze nach der Adresse schlüsselt, die Caddy sieht (Abschnitt 9.8).

Als letzten Schritt desselben Jobs prüft `.github/scripts/compose-cockpit-gate.sh` das Integrations-Gate der Oberfläche mit `curl` über Caddy (Entscheidung des Projektinhabers, 2026-11-10, zu #319 Frage 3 (b)): `/cockpit/` liefert die Startseite, Anmeldung über den MRE-Authenticator, Refresh-Cookie mit `HttpOnly`, `Secure`, `SameSite=Strict` und `Domain` (am `Set-Cookie`-Header, Groß-/Kleinschreibung egal; dazu ein Refresh mit dem Cookie), `/api/v1/health` über Caddy (`401` ohne Token, `200` mit Token und eigenem Realm). Das Skript startet zusätzlich `docker-compose.proxy.yml` mit dem unveränderten Caddyfile und dem echten Dienst `cockpit-ui` (Abschnitt 9.1.1), öffnet die Registrierung dafür mit `MRE_SIGNUP=true` (nur synthetische Konten `gate-*@example.com`) und prüft das TLS-Zertifikat gegen die Wurzel der lokalen CA aus `caddy-data`. Das Image von `cockpit-ui` baut der Schritt davor aus dem Checkout (`docker compose -f docker-compose.yml -f docker-compose.proxy.yml build cockpit-ui`). Für den Dienst prüft das Gate außerdem (Entscheidung des Projektinhabers, 2026-11-10, zu #322 F3): `Cache-Control: no-store` auf `/cockpit/` und auf einem Deep Link (`/cockpit/r/gate-realm/buchungen/gate-transaction`); der Deep Link liefert dieselbe `index.html` wie `/cockpit/`, nämlich genau die Datei im Image; das von der Startseite genannte Skript antwortet `200` mit `immutable`; ein fehlendes Asset antwortet `404`. Dazu zwei Prüfungen zu #332 F2 und F3 (Entscheidung des Projektinhabers, 2026-11-11: „`Domain=<COCKPIT_HOSTNAME>` am Refresh-Cookie verlangen; zum Schluss prüfen, dass Signup mit produktivem Default 404 antwortet.“):

- **`Domain` am Refresh-Cookie:** Beide `Set-Cookie` für `refreshToken`, nach der Anmeldung und nach dem Refresh, tragen genau ein Attribut `Domain`, und sein Wert ist genau der Hostname, den das Gate anspricht (`COCKPIT_HOSTNAME`, Default `cockpit.internal`). Der Attributname ist egal in Groß-/Kleinschreibung, der Wert nicht, denn der Authenticator gibt `APP_DOMAIN` unverändert zurück. Ein führender Punkt wird ignoriert, wie ihn auch der Browser ignoriert (RFC 6265 §5.2.3): `.cockpit.internal` besteht. Kein `Domain`, ein anderer Name (etwa `localhost`, der Entwicklungswert), eine Eltern- oder Unterdomain, ein Punkt am Ende oder zwei `Domain`-Attribute machen das Gate rot.
- **Registrierung zum Schluss zu:** Als letzten Schritt erstellt das Gate nur den Authenticator neu, mit ungesetztem `MRE_SIGNUP` (also dem Default `false` aus `docker-compose.proxy.yml`, wie Abschnitt 9.4 Schritt 4 und 5) und `--no-deps`; der übrige Stack bleibt, wie er ist. Dann muss die Anmeldung über Caddy wieder `200` antworten (der Authenticator läuft) und `POST /api/v2/authenticator/landlord/signup` über Caddy `404`. Jede andere Antwort, auch `201`, macht das Gate rot; die Logs von Caddy, `cockpit-ui` und Authenticator druckt das Skript dann selbst.

- **Vermieteroberfläche unter `/landlord`** (VC-X-80; Entscheidung des Projektinhabers, 2026-11-17, mit `curl`, ohne Browser): `GET /landlord` über Caddy antwortet `200` mit HTML von `landlord-frontend` (mit `<title>` und den Seitendaten von Next.js), ein von der Seite genanntes Skript unter `/landlord/_next/static/` lädt mit `200`, `/landlord/signin` antwortet `200`, ein deutscher Browser bekommt `307` nach `/landlord/de-DE` und dort `200`. Die Laufzeit-Einstellungen der Oberfläche (`/landlord/__ENV.js`) nennen als `GATEWAY_URL` genau die Origin des Gates und als Basispfad `/landlord`. Mit dem Refresh-Cookie eines angemeldeten Kontos nennt die Seite den Bestand des Kontos (der Server der Oberfläche hat den Token über das Compose-Netz erneuert). `/tenant` und `/` antworten `404`. Zum Schluss erstellt das Gate mit dem Authenticator auch `landlord-frontend` mit ungesetztem `MRE_SIGNUP` neu, und die Oberfläche zeigt `SIGNUP` `false`.

Der frühere CI-Platzhalter `.github/compose/cockpit-gate.yml` (#332) ist entfernt. Den Browser-Durchlauf mit Playwright macht der eigene CI-Job `browser-e2e` (VC-X-70), nicht `compose-smoke` (Entscheidungen des Projektinhabers, 2026-11-10 zu #319 Frage 3 (b), und 2026-11-11, V1 Punkt 4). Er baut `de-backend` und `cockpit-ui` aus dem Checkout und startet mit `.github/scripts/compose-browser-e2e.sh` denselben Stack wie das Gate (beide Compose-Dateien, `MRE_SIGNUP=true` nur für synthetische Konten `e2e-*@example.com`). Dann steuert er Chromium headless (Playwright in der in `webapps/cockpit/package.json` exakt gepinnten Version) über Caddy unter `https://cockpit.internal`; das Zertifikat wird gegen die Wurzel der lokalen CA aus `caddy-data` geprüft, die nur in einem Wegwerf-Zertifikatsspeicher des Laufs liegt. Geprüft werden Anmeldung, Refresh, Realm-Wahl, `403` ohne Wechsel, Abmelden, Deep Link und `no-store` sowie ein verkürzter Durchstich gegen das echte Backend: CSV-Import, beide Klärfall-Entscheidungen, Aufteilung aus dem MRE-Vorschlag, „Buchung bestätigen“, Mietvorschlag bestätigen und an MRE übertragen; dazu folgt er dem Link „MicroRealEstate öffnen“ auf „Objekte verknüpfen“ in einen neuen Tab, der eine Seite der Vermieteroberfläche unter `/landlord` mit `200` als HTML lädt (VC-X-80), während der Tab des Cockpits bleibt; zuletzt setzt er im Objekteditor die Art eines Objekts auf „Haus“, und die Objektliste von MRE liest danach `house` (VC-X-98). Bei einem Fehler lädt der Job den Playwright-Bericht mit Bildschirmfotos als Artefakt `playwright-report` hoch.

#### 9.6.2 Update mit `scripts/ops/update.sh`

Auf den neuesten Stand von `main` bringt eine Installation `scripts/ops/update.sh` (übernommen vom Betriebsskript des Mac mini, Stand 2026-12-17; Entscheidung des Projektinhabers, 2026-12-17: „Ja“). Es arbeitet im Checkout auf dem Zweig `main`, ohne lokale Änderungen, und hält beim ersten Fehler an:

1. **Prüfen:** Docker läuft, Zweig `main`, keine lokalen Änderungen, `.env` vorhanden. Zweig und lokale Änderungen prüft `--status` nicht: Sie gehören zum Update, nicht zum Lesen des Zustands (Entscheidung des Projektinhabers, 2026-12-17).
2. **Neuen Stand suchen:** `git fetch`; zeigt die Commits, die betroffenen Bereiche, eine Warnung bei Datenbank-Migrationen und die Änderungen an `.env.example`. Ist der installierte Stand kein Vorgänger von `main`, bricht es ab.
3. **Backup:** vorher `scripts/ops/backup.sh` (oder `UPDATE_BACKUP_CMD`); scheitert es, beginnt kein Update. Davor zählt es Konten und Bestände in MRE und Buchungen in DE.
4. **Übernehmen:** `git merge --ff-only`.
5. **Bauen und starten:** `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait`, bei einem Fehler ein zweiter Versuch (gegen Netzabbrüche beim Bau). Die Ausgabe des ersten Versuchs bleibt als `update-start.log.1`.
6. **Prüfen:** die Aufrufe aus Abschnitt 9.6 über `https://<COCKPIT_HOSTNAME>`, dazu Registrierung geschlossen (`404`), `/tenantapi` gesperrt (`404`), `/health/ready` des DE-Backends auf `127.0.0.1:8090`, alle Dienste `running` (mit Healthcheck `healthy`) und `de-migrate` `exited` mit Exit-Code 0; die Log-Zeilen von `de-migrate` (Migrationen, Rolle, Rechte) und `de-backend` (Pseudonymisierung, AfA-Erfassung); die Zählung aus Schritt 3 muss gleich bleiben.

Aufrufe: ohne Option fragt es vor Schritt 3 nach; `--pruefen` zeigt nur Schritt 1 und 2; `--ja` ohne Rückfrage; `--status` nur die Prüfungen aus Schritt 6 und die Zählung, ohne etwas zu ändern; lässt sich eine Zählung nicht lesen (`?`, Mongo oder Postgres antwortet nicht), ist das ein Fehler und es erscheint nicht „ZUSTAND IN ORDNUNG“ (Entscheidung des Projektinhabers, 2026-12-18). Dieselben acht Prüfungen laufen in der CI am Ende des Jobs `compose-smoke` gegen den Stack mit beiden Compose-Dateien; schlägt eine fehl, ist der Pull Request rot (VC-X-107, `ci-checks.md`). Protokoll: `update.log` im Ordner `UPDATE_LOG_DIR` (Standard `~/cockpit-betrieb`). Einstellungen stehen im Kopf des Skripts; die Adresse kommt aus `COCKPIT_HOSTNAME` der `.env`.

**Wenn Schritt 5 oder 6 scheitert,** steht der Checkout schon auf dem neuen Stand (Schritt 4 ist gelaufen). Das Skript nennt dann diesen Zustand, ob das Update Datenbank-Migrationen enthielt (aus Schritt 2), und den passenden Weg zurück:

- **Mit Migrationen:** nur über das Backup aus Schritt 3, das Skript nennt seinen Ordner; Ablauf wie im „Weg zurück“ in Abschnitt 9.5 (Abschnitt 6, Schritte 4 bis 8). `de-migrate` kann die Migrationen schon angewendet haben, und der vorige Commit kennt sie nicht: Ihn einfach auszuchecken und zu starten, bricht im Migrator ab.
- **Ohne Migrationen:** `git reset --hard <voriger Stand>` und `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d --build --wait`; das Skript gibt den Befehl mit dem Commit aus. Der Checkout bleibt so auf dem Zweig `main` (ein `git checkout <Commit>` verlässt ihn, und `update.sh` verweigert danach jeden Lauf); ein späterer Lauf bietet den neuen Stand wieder an.

Seit VC-X-95 sieht das Skript auch, ob Chromium im `pdfgenerator` läuft: Wird der Dienst `unhealthy`, scheitert `up --wait` in Schritt 5 („Start nach dem Update fehlgeschlagen“, mit dem Weg zurück), und Schritt 6 sowie `--status` melden ihn als nicht in Ordnung. Die Prüfung im Log aus Abschnitt 9.6.1 bleibt trotzdem nach jedem Update, bis das erste Update auf dem Mac mini mit dem Healthcheck durchgelaufen ist (VC-X-132).

**Mac mini (2026-12-17, vom Projektinhaber gemeldet):** Seit dem Update von `b7e3323` auf `83f8a4c` (keine Migration) läuft das Update dort mit `scripts/ops/update.sh`. Das erste Mal lief eine Kopie aus `git show origin/main:scripts/ops/update.sh`, weil der Checkout das Skript noch nicht enthielt; seitdem die Datei aus dem Checkout. `~/cockpit-betrieb/update.sh` setzt nur noch `PATH`, `UPDATE_BACKUP_CMD='bash ~/cockpit-betrieb/backup-taeglich.sh'`, `BACKUP_DIR` und `UPDATE_LOG_DIR=~/cockpit-betrieb` und ruft `scripts/ops/update.sh "$@"`; der Starter „Cockpit aktualisieren“ ruft weiter diese Datei, die alte Fassung liegt daneben als `update.sh.bis-2026-12-17`. Ergebnis mit `--ja`: Backup über `UPDATE_BACKUP_CMD` erfolgreich, Start im ersten Versuch, alle 8 Prüfungen in Ordnung, `de-migrate` mit `none pending`, `service role de_app: updated` und `grants applied`, Daten unverändert; danach `--status` „ZUSTAND IN ORDNUNG“ (auch mit der Bash 3.2 von macOS) und `--pruefen` „Kein Update vorhanden“. `de-backend` wurde nicht neu erstellt (Image unverändert), deshalb keine neue Zeile `audit pseudonymisation`. **Nicht geprüft:** der Modus mit Rückfrage (so startet ihn der Starter), ein Update, das das Skript selbst ändert, und der Fehlerpfad mit dem Weg zurück. Stand 2026-12-20: Seit dem 2026-12-17 ist kein weiteres Update gelaufen; alle drei Pfade bleiben nicht getestet.

#### 9.6.3 Update ohne falsche Entwarnung und ohne Datenverlust auf dem Rückweg (VC-X-135, spezifiziert, offene Fragen)

**Status:** spezifiziert, offene Fragen 1 bis 6 beim Projektinhaber. Kein Code, bis er entschieden und den Start freigegeben hat (Anweisung des Projektinhabers, 2026-12-26, Grundsatz 2). Go-live-Blocker. Gemeldet in #617.

**Was es ändert:** `scripts/ops/update.sh` (Abschnitt 9.6.2), ein Stück Proxy-Konfiguration für den Schreibstopp (Frage 1) und CI. **Unverändert:** Sicherung und Restore selbst (`backup.sh`, `restore-de.sh`, Abschnitt 1 und 6), die acht Prüfungen von `--status` (VC-X-107), die Optionen `--pruefen`, `--ja`, `--status` und die Rückfrage, der Zweig `main` und die saubere Arbeitskopie als Voraussetzung, kein Zugriff von außen.

**Die Vorgabe (wörtlich):** „B1. #617 update.sh (Go-live-Blocker). Vorgaben: zuletzt erfolgreich geprüfter Commit in einer Datei, Vergleich damit statt mit HEAD; Reihenfolge bauen, Schreibzugriffe stoppen, zählen, sichern, starten; vor jedem Zurückspielen zusätzliche Sicherung des aktuellen Stands; Rückweg einmal mit absichtlich kaputter Migration proben, als Gate oder als dokumentierter Handtest. Offene Fragen: wie Schreibzugriffe gestoppt werden (Proxy, Cockpit-UI oder Backend-Wartungsmodus), wie lange, und was der Nutzer sieht.“ (Anweisung des Projektinhabers, 2026-12-26)

**Nachgestellt (Grundsatz 1):** `.github/scripts/update-sh-check.sh` ruft das echte `update.sh` mit Attrappen für `docker` und `curl` in einem Wegwerf-Repository auf. Beide Fälle sind auf `main` rot:

- **Fall 1:** Der Bau scheitert in beiden Versuchen, danach wird das Skript nach der Reparatur erneut gestartet. Es antwortet „Kein Update vorhanden, das Cockpit ist auf dem neuesten Stand.“, endet mit 0 und baut nicht. Die alten Container laufen weiter.
- **Fall 2:** Ein Update mit Migration, und zwischen Zählung und Neustart kommt eine Buchung dazu (5 → 6). Das Skript meldet „FALSCH Daten“ und rät „Weg zurueck NUR ueber das Backup“. Gesichert wurde aber nur einmal, vor dem Bau, also ohne die neue Buchung.

Das Skript läuft noch nicht in der CI; der Code-PR schließt es an (Test 1 unten).

**So steht es im Code** (`main` `8f15712`, `scripts/ops/update.sh`): Schritt 2 vergleicht `git rev-parse HEAD` mit `origin/main`. Vor dem Backup zählt `zaehle` Konten und Bestände in MRE und Buchungen in DE (`VORHER`). Schritt 3 sichert, Schritt 4 übernimmt den neuen Stand mit `git merge --ff-only`, Schritt 5 baut und startet in einem Befehl (`up -d --build --wait`, ein zweiter Versuch), Schritt 6 prüft und zählt erneut (`NACHHER`). Während Schritt 3 bis 5 nehmen Cockpit und MRE weiter Eingaben an; ein Stopp der Schreibzugriffe gibt es nicht. Nach einem Fehler nennt `weg_zurueck` das Backup von vor dem Update, ohne eine zweite Sicherung.

**Die Regel (Vorschlag):**

1. **Stand in einer Datei.** Nach einem Lauf, dessen Prüfungen alle bestanden sind, schreibt das Skript den Commit in `$UPDATE_LOG_DIR/geprueft` (eine Zeile, der volle Hash; Frage 4). Schritt 2 vergleicht `origin/main` mit diesem Commit, nicht mit `HEAD`. Fehlt die Datei, gilt `HEAD` als geprüft, wenn `--status` in Ordnung ist (Übergang für bestehende Installationen); sonst bricht das Skript mit einem Satz ab, der `--status` nennt.
2. **Der Fall „Checkout neuer als geprüft“.** Ist `HEAD` neuer als der geprüfte Commit (Fall 1), sagt das Skript das und bietet Bau, Start und Prüfung von `HEAD` an, ohne `git merge`. Ein `--ja` holt das ohne Rückfrage nach.
3. **Reihenfolge:** (a) neuen Stand übernehmen und **nur bauen** (`build`, mit dem zweiten Versuch gegen Netzabbrüche); scheitert das, laufen die alten Container unverändert weiter, und der geprüfte Commit bleibt der alte. (b) **Schreibzugriffe stoppen** (Frage 1). (c) **zählen** (`VORHER`). (d) **sichern** (`UPDATE_BACKUP_CMD`); scheitert das, Schreibstopp aufheben, Abbruch, die alten Container laufen. (e) **starten** (`up -d --wait`, ohne `--build`). (f) prüfen und zählen (`NACHHER`). (g) Schreibstopp aufheben, auch nach einem Fehler in (e) oder (f) nur, wenn der Nutzer den Weg zurück nicht gehen will (Frage 3).
4. **Zusätzliche Sicherung vor jedem Zurückspielen.** Bevor `weg_zurueck` ein Backup zum Zurückspielen nennt, sichert das Skript den aktuellen Stand noch einmal (`UPDATE_BACKUP_CMD`, eigener Ordner mit dem Wort `vor-rueckweg`) und nennt beide Ordner. Scheitert diese Sicherung, rät es vom Zurückspielen ab und sagt, was fehlt.
5. **Probe des Rückwegs:** einmal mit einer absichtlich kaputten Migration (Frage 5), bevor echte Daten im System sind.

**Randfälle (Vorschlag):**

- Zwei Läufe zugleich: ein Lock in `$UPDATE_LOG_DIR` (`mkdir`), der zweite bricht ab.
- Abbruch mit Strg-C nach (b): eine `trap` hebt den Schreibstopp auf und sagt, auf welchem Stand die Container laufen.
- `--pruefen` und `--status` lesen die Datei, schreiben sie nie.
- Ein Update ohne Änderung an Images: (e) startet nichts neu; die Zählung muss trotzdem gleich bleiben.

**Tests, die die Umsetzung braucht:**

1. `.github/scripts/update-sh-check.sh` grün, als eigener CI-Schritt (Skill `add-ci-check`, Zeile in `ci-checks.md`), blockierend.
2. Neue Fälle dort: Bau scheitert → geprüfter Commit unverändert und nichts gestoppt; Backup scheitert → Schreibstopp aufgehoben; Start scheitert mit Migration → zwei Sicherungen, beide genannt; Abbruch nach (b) → Schreibstopp aufgehoben; zweiter Lauf zugleich → Abbruch.
3. Der Schreibstopp selbst (Frage 1) mit einem Test gegen den echten Proxy in `compose-smoke`: während des Stopps wird ein Schreibzugriff abgelehnt, ein Lesezugriff beantwortet.

**Mutationen (je allein, je ein Test rot):** Vergleich wieder mit `HEAD`; Datei auch nach gescheiterter Prüfung geschrieben; Reihenfolge Sichern vor Stoppen; zusätzliche Sicherung weggelassen; `trap` weggelassen.

**Migration:** keine.

**Hinweis für den Betrieb:** Bis zur Umsetzung gilt der Satz in Abschnitt 9.6.2: nach einem Fehler nicht `update.sh` wiederholen, sondern den Startbefehl.

**Offene Fragen:**

1. **Wie werden Schreibzugriffe gestoppt?** **Vorschlag:** am Proxy. Caddy antwortet während des Stopps auf jede Anfrage außer `GET` und `HEAD` mit `503` und `Retry-After`, für DE und MRE zugleich. Das Skript schaltet den Stopp über eine Datei in einem eigenen, nur lesbar eingehängten Ordner, die Caddy je Anfrage prüft (Matcher `file`); kein Neustart des Proxys. Ausgenommen sind Anmeldung und Erneuerung der Sitzung, damit niemand abgemeldet wird. **Alternativen:** (a) Wartungsmodus im DE-Backend: deckt MRE nicht ab, dort ändern sich Konten und Bestände, die das Skript zählt. (b) Nur ein Hinweis im Cockpit: hält keinen Schreibzugriff auf, löst Fall 2 nicht.
2. **Wie lange?** **Vorschlag:** von nach dem Bau bis nach den Prüfungen, also Zählung, Sicherung, Neustart und Prüfung, typischerweise wenige Minuten. Bei einem Fehler bleibt er bis zur Entscheidung über den Weg zurück (Frage 3). **Alternative:** schon ab dem Bau, einfacher, aber deutlich länger.
3. **Was der Nutzer sieht, und was nach einem Fehler gilt.** **Vorschlag:** Das Cockpit zeigt bei `503` schon heute einen Text mit „später erneut versuchen“; dazu kommt kein eigener Bildschirm. Nach einem Fehler hält das Skript den Stopp und fragt, ob der Weg zurück gegangen wird; mit „nein“ hebt es ihn auf. **Alternative:** ein eigener Text „Wartung, Eingaben sind gleich wieder möglich“ für `503` mit einem Kennzeichen des Proxys; braucht eine Zeile in ui-guide.
4. **Wo die Datei liegt.** **Vorschlag:** `$UPDATE_LOG_DIR/geprueft`, neben `update.log`, nicht im Checkout (sonst ist die Arbeitskopie nicht sauber). **Alternative:** ein Git-Tag im Checkout; widerspricht „nur der Projektinhaber taggt“.
5. **Probe des Rückwegs: Gate oder Handtest?** **Vorschlag:** als Gate in `compose-smoke`: ein Wegwerf-Commit mit einer Migration, die mit einem Fehler abbricht, `update.sh --ja`, dann der Rückweg nach Regel 4 und die Zählung wie vorher. **Alternative:** ein dokumentierter Handtest auf dem Mac mini vor dem Go-live, mit Eintrag hier; billiger, aber nur einmal.
6. **Abbruch nach dem Bau, wenn die Sicherung scheitert:** Soll das Skript die neu gebauten Images behalten? **Vorschlag:** ja; die alten Container laufen weiter, der nächste Lauf baut nur neu, was sich geändert hat. **Alternative:** Images verwerfen; spart Platz, aber der nächste Lauf baut alles neu.

### 9.7 AfA-Erfassung: `DEPRECIATION_RECORDING_ENABLED` bleibt ungesetzt

Die produktive Installation läuft mit ausgeschaltetem Erfassungsschalter. `DEPRECIATION_RECORDING_ENABLED` wird nicht gesetzt, weder in `.env` noch in einer Compose-Datei. `docker-compose.yml` reicht die Variable nicht an den Container `de-backend` durch; ein Eintrag in `.env` allein hätte deshalb keine Wirkung.

So liest das Backend den Schalter (`services/de-backend/src/config.ts`, `configSchema`): `z.enum(['true', 'false']).default('false')`, einmal beim Start. Ungesetzt heißt aus. Jeder andere Wert, auch `""`, `TRUE`, `1` oder `yes`, bricht den Start mit `Invalid configuration: DEPRECIATION_RECORDING_ENABLED` ab (`config.test.ts`). `main.ts` gibt den Wert an den Plan und an das Erfassen weiter und protokolliert beim Start `depreciation schedule recording: disabled`.

Wäre er auf `true` gesetzt (und an den Container durchgereicht):

- `POST /api/v1/depreciation-assets/{id}/schedule-versions` würde Planversionen tatsächlich erfassen. Heute wirft `recordScheduleVersion` vor jedem Datenzugriff `RecordingNotEnabledError` (`services/de-backend/src/application/depreciation-schedule-versions.ts`, `if (!deps.recordingEnabled)`), also `409 CONFLICT` mit `details.reason: "RECORDING_NOT_ENABLED"` (api-design §60 „The recording switch“). Eingeschränkt bliebe es nur durch die freigegebene Stufe `DEPRECIATION_RECORDING_STAGE` (Default `1`, §60A; Jahre darüber `409 STAGE_NOT_RELEASED`).
- Der Planabruf meldete `recordingEnabled: true`.
- **Das erste produktive Einschalten ist der verbindliche Freeze-Punkt der AfA-Regelversionen** (`config.ts`; api-design §60, entschieden am 2026-10-31, dritter Satz). Ein späteres Ausschalten hebt ihn nicht auf.

Einschalten darf man ihn nur nach api-design §60 „Turning it on“ und dem Freigabeprotokoll `docs/development/freigabe-afa-erfassung.md`: Antworten des Steuerberaters eingearbeitet, offene Tests von VC-X-35, dokumentierte Entscheidung des Projektinhabers. Der Go-live (Issue #281) setzt das ausdrücklich nicht voraus. CI prüft den ausgeschalteten Default gegen den echten Stack (`.github/scripts/compose-auth-smoke.sh`, Abschnitt VC-8-04: `409 RECORDING_NOT_ENABLED`).

### 9.8 Bewusst offen

- **VC-X-09 (Images per Digest):** umgesetzt. `caddy:2.11.9` ist wie alle anderen Images per `tag@sha256:…` gepinnt (Abschnitt 11); vorher `caddy:2.8`, hochgezogen nach der Entscheidung des Projektinhabers, 2026-11-07, zu #291 Frage 2.
- **VC-X-10 (Logging, Rate-Limit):** **umgesetzt** (Code-PR #599): api-design [§93A](../architecture/api-design.md#93a-request-logging-and-a-rate-limit-for-apiv1-vc-x-10-implemented-no-migration), Entscheidung des Projektinhabers, 2026-12-25 (Punkt 4 und die Fragen 1–8 am selben Tag). Das Backend schreibt je Anfrage eine JSON-Zeile auf stdout, jede Antwort trägt `X-Request-Id`, und zwei Limits stehen im Backend vor der Anmeldeprüfung: (a) 10 fehlgeschlagene Anmeldungen (`401` und `403` bei fremdem Bestand) je Adresse in 5 Minuten sperren die Adresse bis zum Ende des Fensters; (b) 600 Anfragen je Adresse und Minute unter `/api/v1`. Darüber antwortet es `429` mit `Retry-After`. `/health/live` und `/health/ready` werden protokolliert, nicht begrenzt.
  - **Wo die Zeilen liegen:** `docker compose logs de-backend`. Eine Zeile je Anfrage (`"msg":"request"`, mit `requestId`, Methode, Pfad ohne Query, Status, Dauer, `realmId`, `clientKey`), eine Zeile `"msg":"unhandled error"` zu jedem `500` (nur Fehlername, Code und Stack-Frames), dazu Start-, Job- und Shutdown-Zeilen als `{ts, level, msg}`. Die `requestId` einer Antwort steht in ihrem Header `X-Request-Id`; mit ihr findet man die Zeile.
  - **Keine personenbezogenen Werte in den Zeilen:** Die Zeilen nach §93A Regel 2 tragen weder Inhalte noch Query-Parameter, Header, Anmeldedaten, Namen, Anschriften oder die Adresse des Geräts; das Gerät erscheint nur als nicht umkehrbare Kennung `clientKey`, die bei jedem Start neu gebildet wird.
  - **Aufbewahrung:** Das Backend schreibt keine Protokolldatei. `docker-compose.yml` setzt für `de-backend` den Log-Treiber `json-file` mit `max-size 10m` und `max-file 5` (etwa 50 MB); Docker rotiert und löscht die ältesten Dateien selbst.
  - **Adresse hinter Caddy:** `docker-compose.yml` gibt dem Netz `net` ein festes privates Subnetz, `docker-compose.proxy.yml` gibt Caddy darin eine feste Adresse und setzt `DE_TRUSTED_PROXY` des Backends auf genau diese Adresse. Nur von dort liest das Backend den letzten Eintrag von `X-Forwarded-For`; von jeder anderen Adresse gilt die Adresse der Verbindung. Ein bestehendes Netz `net` bekommt das Subnetz erst nach einmal `docker compose -f docker-compose.yml -f docker-compose.proxy.yml down` und danach `up -d --wait` (die Volumes bleiben). Kollidiert das Subnetz mit einem anderen Netz auf dem Host, startet der Stack nicht; dann im Issue melden, nicht im Heimnetz umstellen. Die Startzeile `rate limit: client address from …` sagt, welcher Weg gilt, und nennt beide Einstellungen und die Zahl, nie eine Adresse.
  - **Die Einstellungen:** `DE_RATE_LIMIT_SIGNIN` und `DE_RATE_LIMIT_REQUESTS` (je `on` oder `log-only`, Default `on`) und `DE_RATE_LIMIT_REQUESTS_PER_MINUTE` (ganze Zahl 1 bis 100 000, Default 600), im Proxy-Stack aus `.env` (`.env.example`). Ein ungültiger Wert bricht den Start mit `Invalid configuration: <Name>` ab. In `log-only` zählt ein Limit weiter, antwortet aber nie `429` und schreibt stattdessen `rate limit: would block` mit `requestId` und dem Limit (`signin` oder `requests`). Eine Änderung wirkt nach dem Neuerstellen von `de-backend`; ein Neustart leert beide Limits.
  - **Prüfung am Go-live-Tag (führt der Projektinhaber selbst durch):** Zwei Geräte öffnen das Cockpit; in `docker compose logs de-backend` haben ihre Zeilen zwei verschiedene `clientKey`, dann sind beide Limits an (`DE_RATE_LIMIT_SIGNIN=on`, `DE_RATE_LIMIT_REQUESTS=on`, 600 je Minute). Hinter Caddy sieht das Backend die Adresse des Geräts nur, wenn sie bis zu Caddy durchkommt; unter einer VM mit Port-Weiterleitung (Abschnitt 9.6.1) kann für alle Geräte dieselbe Adresse ankommen.
  - **Wenn alle Geräte dieselbe Kennung haben:** Das ist kein Hindernis für den Go-live. Dann gilt `DE_RATE_LIMIT_REQUESTS=on` mit `DE_RATE_LIMIT_REQUESTS_PER_MINUTE=1800` und `DE_RATE_LIMIT_SIGNIN=log-only` (in `.env`, danach `de-backend` neu erstellen): Das Anfrage-Limit gilt für den ganzen Haushalt gemeinsam, das Anmelde-Limit schreibt nur `rate limit: would block`, damit ein einzelnes Gerät nicht alle aussperrt. Wege zur Adresse des Geräts, auf der Installation auszuprobieren und hier mit dem Ergebnis festzuhalten: die Ports so veröffentlichen, dass die Quelladresse erhalten bleibt (die Port-Weiterleitung der VM statt `docker-proxy`, im Docker-Daemon `userland-proxy: false`), Caddy mit dem Netz des Hosts der VM betreiben, oder die VM im Bridge-Modus mit eigener Adresse im Netz. Gelingt einer, wird die Prüfung wiederholt und beide Limits gehen auf `on`, das Anfrage-Limit zurück auf 600. Ergebnis der Prüfung: noch nicht durchgeführt.
  - **Die MRE-Anmeldung hinter Caddy** ist seit VC-X-130 begrenzt, siehe den nächsten Punkt.
- **VC-X-130 (Anmeldegrenze der MRE-Anmeldung in Caddy):** **umgesetzt**: api-design [§93B](../architecture/api-design.md#93b-a-rate-limit-for-the-mre-sign-in-in-caddy-vc-x-130-implemented-no-migration), Entscheidung des Projektinhabers, 2026-12-26 („alle neun wie vorgeschlagen“). Kein Go-live-Blocker; vor jeder Freigabe der Installation außerhalb des Heimnetzes muss sie laufen.
  - **Was begrenzt ist:** je Adresse, die Caddy sieht, höchstens 10 Anfragen in 5 Minuten auf die Anmeldung (`POST /api/v2/authenticator/landlord/signin`), „Passwort vergessen“ (`POST …/landlord/forgotpassword`) und das Setzen eines neuen Passworts (`PATCH …/landlord/resetpassword`), die drei Wege des gepinnten Authenticators. Jeder Versuch zählt, auch ein erfolgreicher, denn Caddy entscheidet, bevor die Anfrage MRE erreicht. Darüber antwortet Caddy `429` ohne Inhalt, mit `Retry-After` (Sekunden) und `Cache-Control: no-store`; die Anfrage erreicht MRE nicht. Das Cockpit zeigt dann seinen Text „Die Anmeldung von MicroRealEstate ist nicht erreichbar. Bitte später erneut versuchen.“ und versucht es nicht von selbst erneut.
  - **Nicht begrenzt:** das Erneuern der Sitzung (`refreshtoken`, etwa alle 25 s je offenem Cockpit) und das Abmelden, der Rest von `/api/v2`, `/landlord`, `/cockpit` und `/api/v1` (dort gelten die Grenzen des Backends, oben).
  - **Eigenes Caddy-Image:** `docker-compose.proxy.yml` baut Caddy aus `deploy/caddy` (`Dockerfile`, `main.go`, `go.mod`, `go.sum`): die offizielle Builder-Stufe derselben Caddy-Version kompiliert Caddy mit dem Modul `github.com/mholt/caddy-ratelimit` (Apache-2.0), die letzte Stufe ist dasselbe gepinnte `caddy:2.11.9` wie vorher, nur `/usr/bin/caddy` ersetzt. Das Image wird nie in eine Registry geschoben. Das erste `update.sh` danach baut es einmal (Go-Build, einige Minuten, unter Rosetta länger); danach kommt es aus dem Cache.
  - **Die Einstellungen** in `.env` (`.env.example`): `MRE_SIGNIN_RATE_LIMIT_EVENTS` (ganze Zahl ab 1, Default 10) und `MRE_SIGNIN_RATE_LIMIT` (`on`, Default, oder `off`). `off` ist der Notschalter des Projektinhabers: Die Wege verhalten sich dann wie vor VC-X-130. Ein anderer Wert verhindert den Start von Caddy, nie ein stiller Default. Eine Änderung wirkt nach `docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d caddy`; jeder Neustart von Caddy leert die Zähler.
  - **Gemeinsame Adresse:** Zeigt die Prüfung am Go-live-Tag (oben) eine Adresse für alle Geräte, bleibt die Grenze `on`; die 10 Anmeldungen in 5 Minuten gelten dann für den Haushalt gemeinsam. Das Erneuern der Sitzung zählt nicht mit.
  - **Wo die Zeilen liegen:** `docker compose -f docker-compose.yml -f docker-compose.proxy.yml logs caddy`. Je Anfrage auf einen der drei Wege eine JSON-Zeile (`"logger":"http.log.access.mre_signin"`) mit Zeit, Methode, Pfad ohne Query, Status und Dauer; eine abgewiesene Anfrage hat `"status":429`. Gelöscht sind die Adresse des Geräts, jeder Header (auch `Cookie`, `Set-Cookie`, `Authorization`), die Query, der Hostname und die TLS-Angaben; einen Inhalt schreibt Caddy nie. Die eigene Zeile des Moduls zu einer abgewiesenen Anfrage, die die Adresse nennt, ist aus dem Protokoll ausgeschlossen. Aufbewahrung wie beim Backend: `json-file` mit `max-size 10m` und `max-file 5`.

### 9.9 Automatischer Wiederanlauf (Issue #398)

**Auftrag des Projektinhabers (2026-11-18):** „Bei mehreren Kerndiensten fehlen Restart-Policies. Bitte den vollständigen automatischen Wiederanlauf gewährleisten und durch einen echten Host-Neustart prüfen: Datenbanken, MRE, DE-Backend und beide Oberflächen müssen anschließend funktionieren.“

- **Restart-Policy:** Jeder Dienst von `docker-compose.yml` und `docker-compose.proxy.yml` trägt `restart: unless-stopped` (vorher fehlte sie bei `de-postgres`, `mongo`, `redis`, `gateway`, `authenticator`, `api`, `tenantapi`, `pdfgenerator` und `emailer`). Docker startet diese Container nach einem Absturz und beim Start des Docker-Daemons neu, also auch nach einem Neustart des Hosts. Ein Container, den jemand mit `docker compose stop` angehalten hat, bleibt angehalten.
- **Docker beim Booten:** Auf dem Host muss der Docker-Dienst beim Booten starten (`sudo systemctl enable docker containerd`; `systemctl is-enabled docker` zeigt `enabled`). Sonst startet nach einem Neustart gar nichts.
- **CI:** `compose-proxy-check.sh` prüft, dass jeder Dienst die Policy hat, im Basis-Stack und mit dem Override. `.github/scripts/compose-restart-check.sh` startet im Job `compose-smoke` als letzter Schritt den Docker-Daemon des Runners neu (`sudo systemctl restart docker`) und ruft danach kein `docker compose up` auf: Alle Dienste müssen von selbst im selben Container wieder laufen (gesund, wo es einen Healthcheck gibt), danach antworten DE `/health/ready`, Gateway `/health`, über Caddy `/cockpit/` und `/landlord/signin`, die MRE-Anmeldung eines vor dem Neustart angelegten Kontos, sein Realm und `/api/v1/health` des DE-Backends mit dieser Sitzung.
- **Echter Host-Neustart (Go-live, #281):** Der Neustart des Daemons in CI entspricht für die Container dem Booten, ersetzt aber nicht die Probe auf dem Produktivserver. Dort nach der Installation einmal: `sudo reboot`, nach dem Hochfahren ohne weiteren Befehl `docker compose -f docker-compose.yml -f docker-compose.proxy.yml ps` (alle Dienste `running`, mit Healthcheck `healthy`) und die Prüfung aus Abschnitt 9.6, dazu Anmeldung im Cockpit und unter `/landlord` von einem Gerät im VPN.
- **Mac mini mit Colima (Abschnitt 9.6.1): Docker beim Booten heißt dort `brew services start colima`.** Der launchd-Dienst `sh.brew.colima` übernimmt eine VM **nicht**, die jemand von Hand mit `colima start` gestartet hat: Er ruft dann alle 10 s `colima start -f` auf, das mit „already running“ endet, und `brew services list` zeigt `stopped`. So stand es auf dem Mac mini bis 2026-12-15; der am 2026-12-11 gemeldete Wiederanlauf nach `brew services restart colima` (Abschnitt 9.6.1) hat die VM also nicht neu gestartet. Abhilfe (2026-12-15): `colima stop`; danach startet der Dienst die VM selbst und hält sie im Vordergrund, `brew services list` zeigt `started`. **Prüfen nach jedem Handgriff an Colima:** `brew services list` zeigt bei `colima` `started`.
- **Wiederanlauf ohne Reboot, Mac mini (2026-12-15):** Neustart des Colima-Dienstes, danach kein `docker compose up`. Das Cockpit war nach 36 s wieder erreichbar, alle 13 Dienste liefen danach wieder im selben Container (nicht neu erzeugt), alle 8 Prüfungen des Statusaufrufs `update.sh --status` OK (damals ein Skript nur auf dem Mac mini, seit 2026-12-17 `scripts/ops/update.sh`, Abschnitt 9.6.2), Chromium im `pdfgenerator` unter Rosetta.
- **Echter Reboot unter Rosetta, Mac mini (2026-12-20, Stand `83f8a4c`; Neustart durch den Projektinhaber vor Ort):** Nach der Anmeldung am Gerät (FileVault, wie am 2026-12-09) startete der launchd-Dienst `sh.brew.colima` die VM selbst (`brew services list`: `started`, `rosetta: true`). Ohne weiteren Befehl liefen alle 13 Dienste wieder in denselben Containern, mit Healthcheck `healthy`; `de-migrate` unverändert `exited (0)`. `scripts/ops/update.sh --status`: alle 8 Prüfungen in Ordnung. Chromium im `pdfgenerator` startete unter Rosetta ohne Fehler im Log. Die Anmeldung im Browser nach dem Neustart ist nicht eigens bestätigt. Der vorige echte Reboot war am 2026-12-09, noch unter QEMU.

### 9.10 Versand aus dem Cockpit: `DE_ALLOW_SENDING_EMAILS` bleibt ungesetzt (VC-X-100)

Das Cockpit kann seit Code-PR (4) von api-design §37.12 eine Zahlungsaufforderung, Mahnung, letzte Mahnung oder Rechnung eines Termins über MRE senden (Regeln 4 und 5). Dafür gibt es **zwei Schalter, und beide müssen an sein**, damit eine E-Mail hinausgeht:

1. **`DE_ALLOW_SENDING_EMAILS` des DE-Backends** (dieser Abschnitt). Aus heißt: Das Cockpit zeigt statt „Senden …“ den Text „Senden ist in dieser Installation ausgeschaltet“, und `POST /api/v1/mre-rent-notices/send` antwortet `409 SENDING_DISABLED`, ohne MRE zu fragen.
2. **`ALLOW_SENDING_EMAILS` des MRE-Emailers** (Abschnitt 11.10). Ist nur der DE-Schalter an, meldet das Cockpit „Nicht gesendet: der Versand ist in MRE ausgeschaltet.“

**Beide Schalter schaltet nur der Projektinhaber ein** (Entscheidung des Projektinhabers, 2026-12-14: „Beide Schalter schaltet nur Daniel ein“), und nur er trägt in den MRE-Einstellungen ein E-Mail-Konto ein.

Die produktive Installation läuft mit ausgeschaltetem Schalter. `docker-compose.yml` reicht `DE_ALLOW_SENDING_EMAILS` nicht an den Container `de-backend` durch, wie `DEPRECIATION_RECORDING_ENABLED` (Abschnitt 9.7); ein Eintrag in `.env` allein hat keine Wirkung. So liest das Backend den Schalter (`services/de-backend/src/config.ts`): `z.enum(['true', 'false']).default('false')`, einmal beim Start. Ungesetzt heißt aus. Jeder andere Wert, auch `""`, `TRUE`, `1` oder `yes`, bricht den Start mit `Invalid configuration: DE_ALLOW_SENDING_EMAILS` ab (`config.test.ts`). `main.ts` protokolliert beim Start `sending rent notices: disabled`.

**Wann eingeschaltet wird (Entscheidung des Projektinhabers, 2026-12-15):** „**Versand einschalten:** Das ist an das Go-live gekoppelt, nicht an einen Termin. Bedingungen: die Abnahme aus #391 ist durch, inklusive echtem PDF auf dem Mac mini; der Gate-Fall zum Emailer-Overlay ist grün; und Daniel hat mit dem SMTP-Fänger in der Testumgebung einmal eine Mahnung an sich selbst geschickt und das Ergebnis gesehen. Erst dann setzt Daniel beide Schalter, `ALLOW_SENDING_EMAILS` und `DE_ALLOW_SENDING_EMAILS`, mit einem Eintrag in betrieb.md unter dem Datum. Bis dahin bleibt beides aus.“

Die Bedingungen, Stand 15.12.2026:

- [ ] Abnahme aus #391 durch, inklusive echtem PDF auf dem Mac mini.
- [ ] Gate-Fall zum Emailer-Overlay grün (Abschnitt 11.10).
- [ ] Eine Mahnung an den Projektinhaber selbst über den SMTP-Fänger der Testumgebung gesendet und das Ergebnis gesehen.

Einträge zum Einschalten (Datum, beide Schalter, durch den Projektinhaber): keine.

**Einschalten (nur der Projektinhaber):** eine eigene Compose-Datei neben den beiden des Stacks, zum Beispiel `docker-compose.sending.yml`, mit

```yaml
services:
  de-backend:
    environment:
      DE_ALLOW_SENDING_EMAILS: 'true'
```

und `docker compose -f docker-compose.yml -f docker-compose.proxy.yml -f docker-compose.sending.yml up -d de-backend`. Danach protokolliert das Backend `sending rent notices: enabled`, und `GET /api/v1/mre-rent-notices/sending` antwortet `{ "enabled": true }`. Ausschalten: dieselbe Zeile ohne die dritte Datei.

**Was beim Senden geschieht** (api-design §37.12 Regel 4): Das DE-Backend sendet je Klick genau eine E-Mail-Vorlage für einen Mieter und einen Termin über MRE (`POST /api/v2/emails`) und schreibt einen AuditRecord (`MreRentNotice`, `SEND`, mit MRE-IDs, Termin, Vorlage und Ergebnis, ohne Namen und Adressen). MRE schickt die E-Mail an **jede** E-Mail-Adresse der Kontakte des Mieters (je Adresse eine E-Mail). **Mit `NODE_ENV: production`, dem Wert des Emailer-Images, setzt MRE jedes registrierte Mitglied des Bestands außer der Absenderadresse des E-Mail-Kontos in Blindkopie** (`emailparts/recipients/invoice`); die Vermieter sehen jede gesendete Mitteilung so in ihrem Postfach. Das Cockpit zeigt die Empfänger vor dem Senden, die Blindkopien nicht einzeln; hat der Bestand mehr als ein registriertes Mitglied, steht im Dialog „Kopie an die weiteren Mitglieder des Bestands“ (Entscheidung des Projektinhabers, 2026-12-16). Die Absenderadresse des E-Mail-Kontos in MRE in genau derselben Schreibweise (Groß- und Kleinschreibung) eintragen wie die Adresse des Mitglieds, sonst bekommt der Absender seine eigene Mail als Blindkopie; MRE vergleicht die beiden Adressen genau (api-design §37.12, „As implemented“, Punkt 6).

**Ein Senden ist nicht rückholbar.** Ist das Ergebnis unklar („Ob die E-Mail gesendet wurde, ist unklar. Bitte in MRE prüfen.“), steht in MREs Vermieteroberfläche auf der Seite des Monats, ob MRE den Versand verbucht hat. Ein zweiter Versuch mit demselben Dialog sendet nie ein zweites Mal; ein neuer Dialog ist eine neue Sendung (Frage 8: erlaubt, mit dem Datum der letzten im Bestätigungstext).

## 10. Entscheidungen

Die Fragen aus #286, entschieden am 2026-11-06 (Entscheidung des Projektinhabers, 2026-11-06):

1. **Zweiter Ort:** vor dem Kopieren verschlüsseln (`age` oder `restic`), weil die Dumps personenbezogene Daten enthalten; Ziel mit Versionierung oder Objektsperre, Schreibzugang nur anhängend. Den Anbieter wählt der Projektinhaber; die Anleitung bleibt bei `BACKUP_COPY_CMD` und beschreibt die Verschlüsselung als Pflichtschritt davor. Umgesetzt in Abschnitt 3.
2. **MRE-Dateien:** ja, zwei Volumes am `pdfgenerator`, `mre-pdf-uploads` und `mre-pdf-data`, gesichert als `tar` mit in `MANIFEST` und `SHA256SUMS`, mit Restore-Schritt; Backlog-Zeile VC-X-60 mit dem Hinweis, dass Upstream dieselbe Lücke hat. Umgesetzt in den Abschnitten 1, 2, 5 und 6, mit der Abweichung `pdf_documents/` statt `data/` (Abschnitt 1, zur Bestätigung).
3. **Aufbewahrung 14/8/12:** bestätigt; VC-X-24 betrifft die Live-Daten, Sicherungen älter als ein Jahr sind weg (Abschnitt 4); die Pseudonymisierung und die Löschung auf Antrag stehen in Abschnitt 12.
4. **Überwachung:** aktiv melden, Cron-Check gegen 26 Stunden über `BACKUP_ALERT_CMD`, Standard Cron-Mail (Abschnitt 2a).
5. **Restore auf frischem Rechner:** beim Projektinhaber, auf dem Produktivrechner vor dem ersten Datenbestand (Abschnitt 8).

## 11. Images und Actions: Pinning und Aktualisierung (VC-X-09)

### 11.1 Was gepinnt ist

Jedes Container-Image steht als `tag@sha256:…`, jede GitHub Action als `owner/action@<Commit-SHA> # vX.Y.Z`. Das Tag und der Versionskommentar dienen nur der Lesbarkeit: Docker zieht bei `tag@sha256:…` ausschließlich den Digest und ignoriert das Tag, GitHub führt genau den genannten Commit aus. Ein neu veröffentlichtes `postgres:16` oder ein verschobenes `v7`-Tag ändert damit nichts, bis der Pin bewusst geändert wird.

| Stelle | Image / Action |
| --- | --- |
| `docker-compose.yml` | `postgres:16`, `redis:7.4-bookworm`, `mongo:7`, drei MRE-Images (`gateway`, `authenticator`, seit VC-X-80 `landlord-frontend`) |
| `deploy/mre-emailer/Dockerfile` | MRE-Image `emailer` als Basis seines Overlays (Abschnitt 11.10, VC-X-100): derselbe Commit `479d0ad`, Digest `sha256:00df04b1…` |
| `docker-compose.mail-test.yml` (nur CI) | `axllent/mailpit:v1.35.1` als SMTP-Fänger der Vertragstests (Abschnitt 11.10) |
| `deploy/mre-pdfgenerator/Dockerfile` | MRE-Image `pdfgenerator` als Basis des Overlays mit dem Realm-Fix (Abschnitte 11.7 und 11.8, VC-X-82, VC-X-83): derselbe Commit `479d0ad`, Digest `sha256:05e614a8…` |
| `deploy/mre-api/Dockerfile`, `deploy/mre-tenantapi/Dockerfile` | MRE-Images `api` und `tenantapi` als Basis ihrer Overlays (Abschnitt 11.8, VC-X-83): derselbe Commit `479d0ad`, Digests `sha256:e764969e…` und `sha256:cb41ee6f…` |
| `deploy/caddy/Dockerfile` (gebaut von `docker-compose.proxy.yml`, VC-X-130) | `caddy:2.11.9-builder` (Build-Stufe) und `caddy:2.11.9` (letzte Stufe); `deploy/caddy/go.mod` und `go.sum` pinnen Caddy `v2.11.9` und `github.com/mholt/caddy-ratelimit` nach Version und Prüfsumme |
| `services/de-backend/Dockerfile` | `node:24-bookworm-slim` (beide Stufen, derselbe Digest) |
| `webapps/cockpit/Dockerfile` | `node:24-bookworm-slim` (Build-Stufe, derselbe Digest wie im Backend), `caddy:2.11.9` (derselbe Digest wie die letzte Stufe von `deploy/caddy/Dockerfile`) |
| `.github/workflows/ci.yml` | Service-Container `postgres:16` (derselbe Digest wie in `docker-compose.yml`), `actions/checkout`, `actions/setup-node`, `actions/cache` und `actions/upload-artifact` (Job `browser-e2e`, VC-X-70) |
| `.github/workflows/codeql.yml` | `actions/checkout`, `github/codeql-action/init` und `github/codeql-action/analyze` (VC-X-84 Teil 1) |
| `.github/workflows/dependency-review.yml` | `actions/checkout` und `actions/dependency-review-action` (VC-X-84 Teil 2) |
| `.github/workflows/shellcheck.yml` | `actions/checkout`; ShellCheck selbst als `shellcheck-py` in fester Version aus PyPI (`SHELLCHECK_PY`, von Hand anzuheben, VC-X-84 Teil 5) |
| `.github/workflows/pages.yml` | `actions/checkout`, `actions/upload-pages-artifact` und `actions/deploy-pages`; der Prüfer `.github/scripts/site-check.py` braucht nur Python aus dem Runner (VC-X-85, `docs/development/projektseite.md`) |
| `.github/workflows/image-scan.yml` | `actions/checkout`, `aquasecurity/trivy-action` und `github/codeql-action/upload-sarif`; Trivy selbst in fester Version (`TRIVY_VERSION`, von Hand anzuheben, VC-X-84 Teil 3, ADR-045) |
| `.github/workflows/markdown-links.yml` | `actions/checkout`; der Prüfer `.github/scripts/markdown-links.py` braucht nur Python aus dem Runner (VC-X-84 Teil 6) |
| `.github/workflows/workflow-lint.yml` | `actions/checkout`; actionlint, zizmor und ShellCheck in fester Version aus PyPI (`ACTIONLINT_PY`, `ZIZMOR`, `SHELLCHECK_PY`, von Hand anzuheben, VC-X-84 Teil 4) |

**Offen (Folgepunkt aus dem Review von VC-X-84, Entscheidung des Projektinhabers, 2026-12-10):** Die PyPI-Werkzeuge (`shellcheck-py`, `actionlint-py`, `zizmor`) sind in `shellcheck.yml` und `workflow-lint.yml` auf eine Version gepinnt, aber ohne Hash (`pip install --require-hashes`). Eine neu hochgeladene Datei zur selben Version würde unbemerkt installiert; die Actions und Images sind dagegen per Commit-SHA bzw. Digest gepinnt. Nachziehen, wenn diese Workflows das nächste Mal geändert werden: je Werkzeug die Hashes der Wheels in eine `requirements`-Datei mit `--require-hashes`.

Gepinnt wird der Digest des **Multi-Arch-Index** (`application/vnd.oci.image.index.v1+json`), nicht der einer einzelnen Plattform; so passt derselbe Pin auf amd64 und arm64. Die MRE-Images veröffentlicht Upstream nur für eine Plattform: Ihr Digest ist der des einzigen Manifests (`application/vnd.docker.distribution.manifest.v2+json`).

CI prüft im Job `build-test` mit `.github/scripts/image-pin-check.sh`, dass jede `image:`-Zeile der Compose-Dateien und Workflows und jede `FROM`-Zeile eines Dockerfiles einen Digest trägt und jede Action per Commit-SHA mit Versionskommentar eingebunden ist. Ein neues Image oder eine neue Action ohne Pin macht CI rot. Außerdem: `postgres` in `ci.yml` wie in `docker-compose.yml`, `caddy` in `webapps/cockpit/Dockerfile` wie in `docker-compose.proxy.yml`, `node` in allen `FROM`-Zeilen beider Dockerfiles gleich, und derselbe MRE-Commit im Default von `docker-compose.yml` und im `FROM` von `deploy/mre-pdfgenerator/Dockerfile` (Abschnitt 11.7).

### 11.2 MRE-Images und `MRE_VERSION`

Die MRE-Images tragen als Tag den gepinnten Commit aus ADR-036 (`mre-integration.md` §55). Damit `MRE_VERSION` als Override erhalten bleibt, steckt der Digest **im Default** der Variablen:

```yaml
image: ghcr.io/microrealestate/microrealestate/gateway:${MRE_VERSION:-479d0ad…@sha256:1f48…}
```

- **`MRE_VERSION` ungesetzt** (Normalfall, auch in CI): Commit-Tag und Digest, je Dienst ein eigener Digest.
- **`MRE_VERSION` gesetzt:** nur dieses Tag, ohne Digest. Das ist gewollt: Ein fremdes Tag mit dem alten Digest würde Docker stillschweigend auf den alten Digest auflösen, also den alten Stand starten. Ein gesetztes `MRE_VERSION` dient deshalb nur zum Ausprobieren eines anderen MRE-Stands (Abschnitt 11.3), nie für die Releases 1.x (Abschnitt 11.7, „Basis bleibt“); die produktive Installation lässt es ungesetzt.

Verworfen: sechs eigene Digest-Variablen neben `MRE_VERSION` (vergisst man eine, läuft ein Dienst auf dem alten Stand) und das Entfernen von `MRE_VERSION` (bricht den dokumentierten Override und `scripts/ops/backup.sh`, das den Wert ins `MANIFEST` schreibt).

### 11.3 Neuen Digest nachschlagen

Mit Docker (Buildx), ohne das Image zu ziehen:

```sh
docker buildx imagetools inspect postgres:16 --format '{{json .Manifest}}' | jq -r '.mediaType + " " + .digest'
docker buildx imagetools inspect ghcr.io/microrealestate/microrealestate/gateway:<MRE-Commit> --format '{{json .Manifest}}' | jq -r '.mediaType + " " + .digest'
```

Ohne Docker über die Registry-API (anonymes Token, `HEAD` auf das Manifest, Header `Docker-Content-Digest`):

```sh
accept='application/vnd.oci.image.index.v1+json,application/vnd.docker.distribution.manifest.list.v2+json,application/vnd.oci.image.manifest.v1+json,application/vnd.docker.distribution.manifest.v2+json'
# Docker Hub (offizielle Images liegen unter library/)
token=$(curl -fsS "https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/postgres:pull" | jq -r .token)
curl -fsSI -H "Authorization: Bearer $token" -H "Accept: $accept" https://registry-1.docker.io/v2/library/postgres/manifests/16 | grep -i docker-content-digest
# ghcr.io
token=$(curl -fsS "https://ghcr.io/token?scope=repository:microrealestate/microrealestate/gateway:pull" | jq -r .token)
curl -fsSI -H "Authorization: Bearer $token" -H "Accept: $accept" https://ghcr.io/v2/microrealestate/microrealestate/gateway/manifests/<MRE-Commit> | grep -i docker-content-digest
```

Ist `mediaType` ein einzelnes Manifest, obwohl das Image mehrere Plattformen hat, war der `Accept`-Header unvollständig: Den Digest eines Plattform-Manifests nicht übernehmen.

Für eine Action den Commit des Release-Tags:

```sh
git ls-remote --tags https://github.com/actions/checkout | grep -E 'refs/tags/v7\.[0-9]+\.[0-9]+(\^\{\})?$' | sort -V -k2
```

Bei einem annotierten Tag zählt die Zeile mit `^{}` (der Commit), nicht das Tag-Objekt. Vor einem Wechsel der Hauptversion die Release-Notes (README „What's new“ / „Breaking changes“, `CHANGELOG.md`) gegen die im Workflow benutzten Eingaben prüfen.

Für einen anderen MRE-Stand zuerst ohne Digest ausprobieren: `MRE_VERSION=<neuer Commit>` in `.env`, `docker compose up -d --wait`, dann der MRE-Contract-Test (`mre-integration.md` §21.1, §55). Der `pdfgenerator` bleibt dabei das Overlay auf `479d0ad` (Abschnitt 11.7); um den neuen Stand auch dort zu prüfen, beim Dienst vorübergehend `build:` durch das `image:` des neuen Stands ersetzen.

### 11.4 Pin ändern

- **Basis-Images** (`postgres`, `redis`, `mongo`, `caddy`, `node`): Digest an jeder Stelle aus 11.1 ersetzen, das Tag nur ändern, wenn bewusst eine andere Version gewählt wird. `postgres:16` steht in `docker-compose.yml` und in `ci.yml` und bekommt an beiden Stellen denselben Digest; `node:24-bookworm-slim` in beiden Stufen von `services/de-backend/Dockerfile` und in der Build-Stufe von `webapps/cockpit/Dockerfile`; `caddy:2.11.9` in beiden Stufen von `deploy/caddy/Dockerfile` (die Build-Stufe als `caddy:2.11.9-builder`) und in `webapps/cockpit/Dockerfile`, dazu Caddy `v2.11.9` in `deploy/caddy/go.mod` (mit `go get github.com/caddyserver/caddy/v2@v<neu>` und `go mod tidy` in `deploy/caddy`, VC-X-130); `image-pin-check.sh` verlangt dieselbe Version an allen vier Stellen. Eine neue Hauptversion von Postgres oder MongoDB ist kein Digest-Update, sondern eine Datenmigration (Dump und Restore, Abschnitte 1 und 6).
- **MRE:** Der Commit `479d0ad` bleibt dauerhaft die Basis; MRE 1.x ist ausgeschlossen (Entscheidung des Projektinhabers, 2026-12-10, Abschnitt 11.7, „Basis bleibt“). Geändert wird hier höchstens ein Digest desselben Commits, etwa wenn die Registry ein Image neu signiert: die drei Digests im Default von `docker-compose.yml` und das `FROM` der vier Overlays (`deploy/mre-pdfgenerator`, `deploy/mre-api`, `deploy/mre-tenantapi`, `deploy/mre-emailer`) gemeinsam, dazu `.env.example`; `image-pin-check.sh` bleibt rot, solange ein Overlay und Compose verschiedene Commits nennen. Sicherheitslücken in MRE werden nicht durch einen neuen MRE-Stand behoben, sondern mit eigenen Overlays (Abschnitt 11.7, „Backport-Pfad“).
- **Actions:** SHA und Versionskommentar gemeinsam ändern, an jeder `uses:`-Zeile derselben Action.
- Ein Pin-Update ist ein eigener PR, im Titel „Pin“ oder „Bump“, im Text altes und neues Digest bzw. alte und neue SHA.

### 11.5 Prüfung

Lokal:

```sh
.github/scripts/image-pin-check.sh
docker compose config -q
docker compose -f docker-compose.yml -f docker-compose.proxy.yml config -q
docker compose pull            # zieht genau die gepinnten Digests; ein falscher Digest scheitert hier
docker compose build pdfgenerator   # das Overlay (Abschnitt 11.7): zieht sein Basis-Image per Digest und prüft die Originale
```

In CI: `build-test` (Pin-Prüfung, Tests gegen den Postgres-Service-Container), `browser-e2e` (Chromium über Caddy gegen denselben Stack, VC-X-70) und `compose-smoke` (zieht alle gepinnten Images, startet den Stack, MRE-Contract-Test, Auth-, Backup- und Proxy-Prüfung inklusive `caddy validate` im gebauten Caddy-Image (`deploy/caddy`, VC-X-130), die Realm-Prüfung der PDF-Route über Caddy (Abschnitt 11.7), zuletzt das Cockpit-Gate über Caddy). Erst wenn alle drei grün sind, ist der neue Pin geprüft. Auf dem Produktivrechner danach `docker compose -f docker-compose.yml -f docker-compose.proxy.yml pull` und `up -d --build --wait`, vorher eine Sicherung (Abschnitt 2). `pull` überspringt den `pdfgenerator` („No image to be pulled“), denn er wird gebaut; `--build` baut ihn neu, wenn sich `deploy/mre-pdfgenerator` geändert hat (Abschnitt 11.7).

### 11.6 Dependabot

Pin-Updates schlägt Dependabot vor, nicht Renovate (Entscheidung des Projektinhabers, 2026-11-07, zu #291 Frage 1): eingebaut, keine weitere App. Konfiguration in `.github/dependabot.yml`: wöchentlich (montags), je Ökosystem ein gebündelter PR für npm (Yarn, Wurzel mit den Workspaces), die Dockerfiles (`services/de-backend` und `webapps/cockpit` in einem Eintrag mit `directories` und einer Gruppe mit `group-by: dependency-name`, damit `node` in beiden Dockerfiles in einem PR wandert; ohne `group-by` käme je Verzeichnis ein eigener PR, jeder allein rot, weil `image-pin-check.sh` ein einziges Node-Image verlangt; der Eintrag für `webapps/cockpit` ist die Entscheidung des Projektinhabers, 2026-11-10, zu #319 F3 (a)), die Compose-Dateien (`docker-compose.yml`, `docker-compose.proxy.yml`), seit VC-X-130 das Caddy-Image des Proxys (`deploy/caddy`: ein `docker`-Eintrag für sein `Dockerfile` und ein `gomod`-Eintrag für sein `go.mod`) und die GitHub Actions. prettier und typescript-eslint bilden eine eigene wöchentliche Gruppe `lint-format`, weil ihre Minor-Versionen umformatieren und neue Lint-Regeln bringen; für deren PRs gilt: Umformatierungen in einem eigenen Commit, neue Lint-Funde im zweiten, kein Verhalten geändert (Entscheidung des Projektinhabers, 2026-11-09: „So bleibt das npm-Bündel grün, und die Lint-Woche ist in fünf Minuten geprüft.“). `@playwright/test` bildet die eigene wöchentliche Gruppe `browser` (Minor und Patch, vor `npm` eingeordnet wie `lint-format`), weil jede ihrer Nebenversionen ein neues Chromium bringt, das `browser-e2e` rot machen kann; das soll das Wochenbündel nicht aufhalten (Entscheidung des Projektinhabers, 2026-11-11, zu #347 Frage 2: „Ein neues Chromium darf das Wochenbündel nicht rot machen.“). `playwright` und `playwright-core` wandern mit; `browser-run.test.ts` prüft weiter genau eine Version im Lockfile. Das npm-Bündel enthält nur Minor- und Patch-Updates; jede andere Hauptversion kommt als eigener PR, damit ein rotes Upgrade das Bündel nicht blockiert (Entscheidung des Projektinhabers, 2026-11-09, zu #303). Die Hauptversionen von TypeScript, Zod, Express (mit `@types/express`), Vitest und ESLint (mit `@eslint/js`) schlägt Dependabot nicht vor; sie sind geplante Arbeit mit eigener Backlog-Zeile (VC-X-07, VC-X-65, VC-X-66, VC-X-67, VC-X-68; ESLint 10 Entscheidung des Projektinhabers, 2026-11-09, zu #306/#307). Zod 4 ist umgestellt (VC-X-65); der Eintrag hält jetzt die nächste Hauptversion (Zod 5) zurück, die wieder geplante Arbeit ist. Express 5 ist umgestellt (VC-X-66, mit `@types/express` 5); die beiden Einträge halten jetzt die nächste Hauptversion (Express 6) zurück, ebenfalls geplante Arbeit. Vitest 5 ist umgestellt (VC-X-67, Backend und Oberfläche in derselben Version); der Eintrag hält jetzt die nächste Hauptversion (Vitest 6) zurück, ebenfalls geplante Arbeit. ESLint 10 ist umgestellt (VC-X-68, mit `@eslint/js` 10 und `typescript-eslint` 8.72); die beiden Einträge halten jetzt die nächste Hauptversion (ESLint 11) zurück, ebenfalls geplante Arbeit: zuerst ein `typescript-eslint` mit ihrer Unterstützung, dann die Konfiguration gegen die Migrationshinweise prüfen, keine Regel still verlieren, neue Funde aus `eslint:recommended` in einem eigenen Commit. Kysely ist 0.x: Nebenversionen sind ausgenommen, Patch-Updates kommen im Bündel (VC-X-07). Die Oberfläche (`webapps/cockpit`) liegt im selben npm-Eintrag, eine `yarn.lock` heißt ein Eintrag (Entscheidung des Projektinhabers, 2026-11-09: Dependabot-Eintrag für den Workspace); ihre Minor- und Patch-Updates kommen im Bündel. Hauptversionen von `react`, `react-dom`, `@types/react`, `@types/react-dom`, `tailwindcss` und `@tanstack/react-query` schlägt Dependabot nicht vor, weil der Stack dem gepinnten MRE-Landlord-Frontend folgt (`ui-guide.md` §7.1, `technology.md` §7.1); `vite` ist seit Vitest 5 eine Peer-Abhängigkeit von Vitest, Backend und Oberfläche pinnen dieselbe Version (Vite 8 seit VC-X-67); der Eintrag hält jetzt Vite 9 zurück, das mit einer Vitest-Hauptversion oder als eigene geplante Arbeit kommt. Jeder Eintrag hat eine Wartezeit (`cooldown: default-days: 4`, einheitlich für alle Gruppen): Dependabot schlägt eine Version erst vier Tage nach ihrem Erscheinen vor (Entscheidung des Projektinhabers, 2026-12-12, VC-X-84 Teil 4: „Das Projekt hat eine Installation, Lockfile-Pins und grüne CI als Netz; die Wartezeit schützt nur vor dem seltenen Fall einer binnen Tagen zurückgezogenen Version, und dafür reichen vier.“). Eine Version, die eine Sicherheitslücke schließt, hat keine Wartezeit: GitHub wendet die Wartezeit auf Sicherheitsupdates nicht an, und sie wird gemergt, sobald die CI grün ist (wie `cross-spawn`, #449). zizmor prüft die Wartezeit (`dependabot-cooldown` in `.github/zizmor.yml` mit `days: 4`): Ein Eintrag ohne oder mit kürzerer Wartezeit macht `workflow-lint` rot. Kein Automerge: Ein Dependabot-PR läuft durch dieselbe CI wie jeder andere PR (`build-test` mit `image-pin-check.sh`, `browser-e2e` mit Chromium über Caddy gegen den Stack (VC-X-70; für die Gruppe `browser` der entscheidende Job), `compose-smoke` mit `caddy validate` im neuen Caddy-Image, das Direktiven-Änderungen fängt) und wird von Hand gemergt, wenn alle drei Jobs grün sind. Dependabot behält die Form der Pins bei (`tag@sha256:…` bekommt Tag und Digest neu, eine Action SHA und Versionskommentar); verliert ein Vorschlag einen Pin, macht `image-pin-check.sh` ihn rot, und er wird nicht gemergt. Ausgenommen sind die MRE-Images (Verfahren nach §55, Abschnitt 11.4; die Basis-Images der Overlays in `deploy/mre-pdfgenerator`, `deploy/mre-api` und `deploy/mre-tenantapi` ebenso, deren Verzeichnisse in keinem Eintrag stehen, Abschnitte 11.7 und 11.8) sowie Hauptversionen von `postgres`, `mongo` und `node` (Datenmigration bzw. `engines.node`) und Haupt- und Nebenversionen von `redis` (Teil des MRE-Stacks, das Tag `7.4-bookworm` zielt genau auf 7.4; Patch- und Digest-Updates kommen weiter). `caddy` ist im Dockerfile-Eintrag von `webapps/cockpit` ausgenommen: Den Caddy-Pin schlägt seit VC-X-130 der Eintrag für `deploy/caddy` vor, und derselbe PR zieht von Hand nach, was Dependabot getrennt vorschlägt: das `FROM caddy:…` in `webapps/cockpit/Dockerfile` und Caddy in `deploy/caddy/go.mod`; `image-pin-check.sh` bleibt rot, bis alle gleich sind, und nennt die nachzuziehende Datei (getrennte Caddy-PRs wären jeder für sich rot). Ein `gomod`-Vorschlag für `github.com/mholt/caddy-ratelimit` läuft durch Dependency Review (Lizenz) und `compose-smoke` (das Gate der Anmeldegrenze). Den Service-Container `postgres:16` in `ci.yml` aktualisiert Dependabot nicht: Ändert ein PR den Digest in `docker-compose.yml`, im selben PR auch in `ci.yml` nachziehen (Abschnitt 11.4). `image-pin-check.sh` vergleicht beide Referenzen und wird rot, wenn sie abweichen; die Fehlermeldung nennt `ci.yml` als nachzuziehende Datei (Entscheidung des Projektinhabers, 2026-11-09, zu #299 Frage 2: „Sonst testet CI stillschweigend gegen eine andere PostgreSQL-Version als die, die produktiv läuft, und genau diese Drift soll der Check verhindern.“). Dockerfile und Compose bleiben zwei getrennte Dependabot-PRs; beide laufen montags, kommen also zusammen an und werden zusammen gemergt (Entscheidung des Projektinhabers, 2026-11-09, zu #299 Frage 1: „Zwei PRs für Dockerfile und Compose sind die ehrlichere Darstellung: Das Basisimage des Backends und die Dienst-Images des Stacks sind verschiedene Dinge mit verschiedenen Testwegen.“).

### 11.7 `pdfgenerator` als Overlay mit Realm-Fix (Issue #396, VC-X-82)

Seit Issue #398 trägt dasselbe Overlay einen zweiten Patch (`realm-398.patch`, Abschnitt 11.8), und `api` und `tenantapi` sind ebenso gebaut. Das Folgende beschreibt den Stand von #396.

**Befund (#396):** Im gepinnten Stand `479d0ad` liest der PDF-Generator für `GET /api/v2/documents/:document/:id/:term` den Mieter nur über seine ID (`services/pdfgenerator/data/index.js`, `getRentsData()`); die Route reicht den von `checkOrganization()` geprüften Realm (`req.realm`) nicht weiter. Ein angemeldeter Vermieter erhielt mit der Mieter-ID eines fremden Realms dessen Rechnung oder Mietaufforderung als PDF, über Caddy und das Gateway erreichbar. Fundstelle upstream: microrealestate/microrealestate#273.

**Entscheidung des Projektinhabers (2026-11-17):** „Overlay-Backport: Eigenes kleines Image in unserem Repo: FROM dem gepinnten pdfgenerator-Image per Digest, darüber nur die gepatchten Dateien (Realm von der Route bis zur Mieterabfrage, wie upstream v1.0.0). Gebaut im Compose wie de-backend, ohne fremde Registry. Dazu ein Zwei-Realm-Test über Gateway und Caddy in compose-smoke, der auf dem alten Stand nachweislich rot ist, und betrieb.md mit Abweichung und Upgradepfad (VC-X-06).“

- **Version und Basis:** MRE-Commit `479d0ad703436071b64dfdf4e48321c121d8efb5`, Image `ghcr.io/microrealestate/microrealestate/pdfgenerator`, Digest `sha256:05e614a8b5c534cae360e20df59e93a99a80afb0fb6afef127db388c08ef1c15` (dasselbe Image, das bis dahin direkt lief), im `FROM` von `deploy/mre-pdfgenerator/Dockerfile`.
- **Fix:** zwei Dateien des Images werden ersetzt, alles andere bleibt (Node, Chromium, `node_modules`, Vorlagen, Benutzer `1000`, `WORKDIR /usr/app`, `CMD`). `src/routes/documents.js`: Die PDF-Route übergibt den von `checkOrganization()` geprüften Realm (`req.realm ? req.realm._id : undefined`) als `realmId` zusammen mit den Pfadparametern. `data/index.js`: `getRentsData()` liest `Collections.Tenant.findOne({ _id: tenantId, realmId: params.realmId })`. Alle vier Dokumentarten (`invoice`, `rentcall`, `rentcall_reminder`, `rentcall_last_reminder`) gehen durch diese Funktion. Ohne Realm (Mietersitzung per Cookie, für die das gepinnte `checkOrganization()` keinen Realm setzt) findet die Abfrage keinen Mieter: Der MongoDB-Treiber sendet `realmId: undefined` als `null`.
- **Herkunft (Entscheidung des Projektinhabers, 2026-12-10, VC-X-92):** Die Overlays sind eigene Änderungen gegen die MIT-lizenzierte Basis `479d0ad`. Eine Upstream-Issue wird nur als Fundstelle genannt; Code aus MRE 1.x wird nicht übernommen, weil er unter der Sustainable Use License steht. Die beiden Zeilen von #396 lauteten bis dahin wörtlich wie in MRE 1.0.0 (`realmId` aus den Parametern ausgepackt, `realmId: req.realm?._id`); sie sind seit VC-X-92 unabhängig formuliert, mit gleichem Verhalten (`compose-pdf-realm-gate.sh` prüft es). Ebenso `update()` aus #401 (`deploy/mre-api`): Die frühere Fassung war in Aufbau und Bezeichnern dem `update()` von MRE 1.0.0 nachgebaut (eine Variable `updatedLease` und je Feld ein `if`-Block); seit VC-X-92 wählt eine Liste der erlaubten Felder aus, was aus dem Request übernommen wird, mit gleichem Verhalten (`compose-mre-security-gate.sh`, Teil L, prüft es). Beide früheren Fassungen von #396 und #401 wurden mit Blick auf 1.0.0 geschrieben und stehen nur noch in der Git-Historie. Jede Datei trägt oben einen Kommentar mit Quelle, Grund und Herkunft.
- **Gegen Drift geprüft:** `deploy/mre-pdfgenerator/realm-396.patch` enthält die Änderung, `originals.sha256` die SHA-256 der beiden Originaldateien aus `479d0ad`. `.github/scripts/mre-overlay-check.sh` (CI-Job `build-test`) prüft dreierlei. (1) Patch und `originals.sha256` nennen dieselben Dateien. (2) Das Dockerfile ist als Ganzes festgelegt: Nach dem Zusammenfügen der `\`-Fortsetzungen und ohne Kommentare und Leerzeilen enthält es genau ein `FROM ghcr.io/microrealestate/microrealestate/pdfgenerator:…` (Commit und Digest prüft `image-pin-check.sh`), genau die Zeile `RUN --mount=type=bind,source=originals.sha256,target=/tmp/originals.sha256 sha256sum -c /tmp/originals.sha256` und je Datei des Patches genau ein `COPY [--chown=…] [--chmod=…] <Datei> <Datei>` mit gleicher Quelle und gleichem Ziel. Jede andere Anweisung (`RUN`, `ADD`, ein weiteres `COPY`, `COPY --from`, `ENV`, `ARG`, `USER`, `WORKDIR`, `CMD`, `ENTRYPOINT`, `LABEL` …) und jede Parser-Direktive (`# syntax=`, `# escape=`, `# check=`) macht CI rot. (3) Der Patch, aus den Kopien zurückgenommen, ergibt genau die Originale; eine Kopie mit einer Änderung außerhalb des Patches oder ein Patch ohne passende Kopie macht CI rot. Beim Bauen prüft das Dockerfile mit `sha256sum -c`, dass das Basis-Image genau diese Originale enthält. `image-pin-check.sh` verlangt denselben MRE-Commit im `FROM` des Overlays wie im Default von `docker-compose.yml`.
- **Bauen:** `docker compose up -d --build --wait` (wie `de-backend`), Build-Kontext `deploy/mre-pdfgenerator`. Es wird nichts installiert und kein Paket geladen; das Image wird in keine Registry geschoben. `MRE_VERSION` wirkt auf den `pdfgenerator` nicht: Der Patch passt nur zu `479d0ad`.
- **Regressionstest:** `.github/scripts/compose-pdf-realm-gate.sh` im Job `compose-smoke`, über Caddy und das Gateway: zwei Konten mit je einem Realm, Mietvertrag, Objekt und Mieter; Vermieter A erhält das PDF seines Mieters (`200`, `%PDF-`), Vermieter B das seines Mieters, A mit Realm A für den Mieter von B in allen vier Dokumentarten `404` ohne PDF und ohne Namen aus Realm B, A mit Realm B `404`, eine Mietersitzung ohne Realm `404`. Auf dem gepinnten Image ohne Overlay antwortet derselbe Test für den fremden Mieter in allen vier Dokumentarten mit `200` und dem PDF (Titel „Mieter b …“) und für die Mietersitzung mit `200` (PR #397).
- **Rücksprungpunkt:** das unveränderte gepinnte Image. In `docker-compose.yml` beim Dienst `pdfgenerator` `build:` durch `image: ghcr.io/microrealestate/microrealestate/pdfgenerator:${MRE_VERSION:-479d0ad703436071b64dfdf4e48321c121d8efb5@sha256:05e614a8b5c534cae360e20df59e93a99a80afb0fb6afef127db388c08ef1c15}` ersetzen und `docker compose up -d --wait pdfgenerator`. Daten sind nicht betroffen (die Volumes `mre-pdf-uploads` und `mre-pdf-data` bleiben), aber die Lücke ist dann wieder offen: nur als Notfall und nur mit gesperrter Route (im Caddyfile vor dem Gateway-Block ein Matcher `path_regexp ^/api/v2/documents/[^/]+/[^/]+/[^/]+$` mit `respond 403`).
- **Basis bleibt (VC-X-06, Entscheidung des Projektinhabers, 2026-12-10):** Bis Commit `479d0ad` (2025-12-09) steht MRE unter der MIT-Lizenz, ab Commit `a95d44d` (2026-02-11), also für alle Releases 1.x, unter der „Sustainable Use License v2.0“ (nur privat und nicht kommerziell, höchstens fünf Mieteinheiten, kein Hosting und keine Verwaltung für Dritte). MRE 1.x ist deshalb grundsätzlich ausgeschlossen; `479d0ad` bleibt dauerhaft die Basis, und die Overlays bleiben, solange sie es ist. Dependabot schlägt das Basis-Image nicht vor: Das Verzeichnis `deploy/mre-pdfgenerator` steht in keinem Eintrag von `.github/dependabot.yml`, wie die übrigen MRE-Images.
- **Backport-Pfad für neue Lücken (Entscheidung des Projektinhabers, 2026-12-10):** Eine Sicherheitslücke in MRE wird wie #396 mit einem eigenen, minimalen Overlay behoben:
  1. Meldung lesen (Upstream-Issue, Advisory, eigener Befund) und am gepinnten Stand `479d0ad` prüfen, ob er betroffen ist; wenn ja, ein Issue und eine Backlog-Zeile.
  2. Den Fix **selbst schreiben**, gegen die Dateien von `479d0ad`, ohne Code aus MRE 1.x zu lesen oder zu übernehmen; die Upstream-Meldung nur als Fundstelle im Kommentar nennen.
  3. Als Patch `deploy/mre-<dienst>/<name>.patch` ablegen (mehrere Patches einer Datei in Namensreihenfolge), die Kopie der Datei daneben, `originals.sha256` und das `COPY` im Dockerfile ergänzen; für einen Dienst ohne Overlay ein neues Verzeichnis wie hier. `mre-overlay-check.sh` muss grün sein.
  4. Einen Compose-Test, der den Angriff auf dem gepinnten Image ohne Overlay nachweislich erfolgreich zeigt und mit dem Overlay abgewiesen, dazu die berechtigte Nutzung (wie `compose-pdf-realm-gate.sh` und `compose-mre-security-gate.sh`).
  5. Diesen Abschnitt oder 11.8 ergänzen: Befund, Fix, Nachweis, Rücksprungpunkt.

### 11.8 MRE-Härtung: Overlays für `api` und `tenantapi`, Erweiterung des `pdfgenerator` und Sperre am Proxy (Issue #398)

**Auftrag des Projektinhabers (2026-11-18)**, wörtlich im Issue #398 und in der Entscheidungsliste; Kern: Mieter-Endpunkte am Proxy sperren und Dokument-/Vorlagenrouten serverseitig absichern, E-Mail in der Mieter-API exakt vergleichen, `realmId` aus Änderungsrequests nicht übernehmen, Dateizugriffe auf Uploads auf den eigenen Bestand begrenzen; pro Fix Angriff vorher erfolgreich, nachher abgewiesen, berechtigte Nutzung weiter möglich.

Gebaut wie das Overlay aus Abschnitt 11.7: je Dienst ein Verzeichnis `deploy/mre-<dienst>/` mit `Dockerfile` (`FROM` dem gepinnten Image desselben Commits und Digests, eine Prüfsummenzeile, je gepatchter Datei ein `COPY`), `originals.sha256` und dem Patch `realm-398.patch`. `mre-overlay-check.sh` prüft jetzt alle Verzeichnisse `deploy/mre-*` gleich (bei mehreren Patches in Namensreihenfolge; zurückgenommen in umgekehrter Reihenfolge), `image-pin-check.sh` verlangt für alle drei Overlays denselben MRE-Commit wie die übrigen Images. `tenantapi` ist distroless (keine Shell, kein `sha256sum`): Die Prüfsummenzeile ruft dort das `node` des Images mit einem festen Einzeiler auf, den `mre-overlay-check.sh` ebenso wörtlich festlegt. `api` und `tenantapi` folgen `MRE_VERSION` nicht mehr (wie der `pdfgenerator`, Abschnitt 11.2).

| Befund | Dienst, Datei | Fix |
| --- | --- | --- |
| 1 Mietersitzung bei Vorlagen und Dokumenten | `pdfgenerator` `src/routes/index.js`, `templates.js`, `documents.js` | Nur Anfragen mit einem von `checkOrganization()` geprüften Realm (`req.realm`; eine Mietersitzung hat keinen) und nicht in der Rolle `tenant` (`404` bzw. `403`); Liste, Anlegen, Ändern und Löschen nehmen den Realm aus `req.realm` statt aus dem Header `organizationid`. Dazu am Proxy: `/tenantapi`, `/tenantapi/*`, `/api/v2/authenticator/tenant`, `/api/v2/authenticator/tenant/*` antworten `404` (`deploy/caddy/Caddyfile`). |
| 2 E-Mail als regulärer Ausdruck | `tenantapi` `dist/controllers/tenants.js` | Die Adresse der Sitzung wird exakt verglichen (Groß-/Kleinschreibung egal, als maskiertes und verankertes Muster); eine Anfrage mit Realm (Konto mit Rolle `tenant` in einem Realm) sieht nur Mieter dieses Realms. Die Mietersitzung der OTP-Anmeldung sieht wie upstream alle Mieter mit genau ihrer Adresse. |
| 3 `realmId` im Body | `api` `src/routes.js` | Vor jedem Manager: `realmId` wird aus dem JSON-Body entfernt, ein Body mit einem Update-Operator (Schlüssel mit `$` auf oberster Ebene) wird mit `422` abgewiesen. Gilt für alle Routen der API (Objekte, Verträge, Mieter, Mieten, Realms, E-Mails). |
| 4 Dokumentpfad aus `url` | `pdfgenerator` `src/routes/documents.js` | `url` eines Dateidokuments muss im Upload-Ordner des eigenen Realms liegen (`<Name>-<Realm-ID>/…`: relativ, ohne leere, `.`- oder `..`-Segmente, ohne Backslash und NUL, erster Ordner endet auf `-<Realm-ID>`). Sonst: Anlegen `422`, Lesen `404`, beim Löschen bleibt die Datei liegen (der eigene Datensatz wird gelöscht). |
| #401 Vertrag in Benutzung ändern (kein Sicherheitsbefund) | `api` `src/managers/leasemanager.js` (`realm-401.patch`) | Im gepinnten Stand antwortete `PATCH /api/v2/leases/:id` mit `500`, sobald ein Mieter den Vertrag nutzt (`dbLease` wurde in seiner eigenen Deklaration gelesen). Die Änderung eines genutzten Vertrags entsteht jetzt nur aus dem Request: Name, dazu Beschreibung, `active` und `stepperMode`, wo gesendet; alle übrigen Felder bleiben, wie sie gespeichert sind (Entscheidung des Projektinhabers, 2026-11-19: „Weg 2, vor dem Go-live“). Fehlt `active` im Request, leitet MRE es wie bisher aus `numberOfTerms` und `timeRange` des Requests ab; ein PATCH nur mit dem Namen setzt es also auf `false` (die Oberfläche schickt immer das ganze Formular). Eine leere Beschreibung wird übernommen. `usedByTenants` vergleicht jetzt `String(_id)`: Vorher war es immer `false`, und `/landlord` sperrte Laufzeit und Rhythmus eines genutzten Vertrags nie. Die Auswahl der Felder ist seit VC-X-92 unabhängig formuliert; die frühere Fassung war dem `update()` von MRE 1.0.0 nachgebaut (§11.7, „Herkunft“). |
| VC-X-93 Eingaben der PDF-Route (Härtung nach Codelektüre) | `pdfgenerator` `src/routes/documents.js`, `data/index.js`, `src/engine/chromeheadless.js` (`vcx93-pdf-route.patch`) | `GET /api/v2/documents/:document/:id/:term` nimmt nur die vier Dokumentarten der gepinnten Vorlagen (`invoice`, `rentcall`, `rentcall_reminder`, `rentcall_last_reminder`), eine Mieter-ID als ObjectId und einen Term aus 4 bis 10 Ziffern (die Oberfläche fragt 10 Ziffern `YYYYMMDDHH` an, die Buchhaltungsseite ein Jahr); alles andere `404`, bevor Vorlage, Datenmodul oder Dateiname daraus entstehen. Der Dateiname behält nur Buchstaben `A–Z`/`a–z`, Ziffern, `.`, `_`, `-` und Leerzeichen, `..` wird `_`; HTML- und PDF-Datei müssen nach dem Auflösen in `tmp/` bzw. `pdf_documents/` liegen; das ist die zweite Linie hinter der Bereinigung des Dateinamens und wird im Gate nicht eigens ausgelöst. Sichtbar: Umlaute im Mieternamen werden im Download-Namen der Vermieteroberfläche zu `_`. Eigene Änderung gegen die MIT-Basis `479d0ad` (Entscheidung des Projektinhabers, 2026-12-11). |

- **Nachweis:** `.github/scripts/compose-mre-security-gate.sh` (Teil L für #401: der genutzte Vertrag A wird umbenannt, `200`, `numberOfTerms` bleibt, `usedByTenants` ist `true`; auf dem gepinnten `api` `500`. Teil M für VC-X-93: unbekannte Dokumentart, Mieter-ID ohne ObjectId-Form und Terme, die nicht aus 4 bis 10 Ziffern bestehen, antworten `404` und schreiben keine Datei; der gepinnte `pdfgenerator` antwortet auf einen Term, der keine Zahl ist, mit `200`. Kontrolle: ein gültiger Aufruf liefert `200` mit einer PDF und legt genau eine Datei in `pdf_documents/` an (dazu ihr HTML in `tmp/`), sonst keine unter `/usr/app`; ein Jahr als Term liefert ebenfalls `200`; ein Mieter mit Schrägstrich, zwei Punkten und Umlaut im Namen bekommt `200` und genau eine PDF mit einfachem Namen, der gepinnte `pdfgenerator` kein `200`) im Job `compose-smoke`, nach dem PDF-Gate, über Caddy (die Mieter-API über das Gateway selbst, `127.0.0.1:8080`, weil Caddy sie sperrt). Zwei Konten mit je Realm, Vertrag, Objekt und Mieter mit Mieten, eine Mietersitzung wie nach der OTP-Anmeldung. Auf den gepinnten Images ohne Overlays und ohne Proxy-Sperre gehen alle Angriffe durch (Lauf vom 2026-11-18: 46 Treffer in allen fünf Teilen, darunter Befund 4 als HTTP-Angriff bestätigt: A legt ein Dokument mit Bs Pfad an, liest Bs Datei und löscht sie); mit den Overlays werden alle abgewiesen, und die Kontrollfälle (eigene Vorlagen, eigene Uploads lesen und löschen, Mietersitzung sieht den eigenen Mieter, Umbenennen per PATCH) funktionieren. Je Fix einzeln zurückgenommen wird das Gate genau bei diesem Befund rot (Tabelle im PR zu #398). `compose-pdf-realm-gate.sh` (#396) bleibt grün.
- **Rücksprungpunkt:** je Dienst das unveränderte gepinnte Image (`image:` mit dem Digest aus dem `FROM` des Overlays statt `build:`), die Proxy-Sperre bleibt. Die Lücke des Dienstes ist dann wieder offen; nur als Notfall.
- **Basis bleibt (VC-X-06, Entscheidung des Projektinhabers, 2026-12-10):** Die Overlays bleiben, solange `479d0ad` die Basis ist, also dauerhaft (Abschnitt 11.7, „Basis bleibt“); sie sind eigene Änderungen gegen diese MIT-Basis, ohne Code aus MRE 1.x (VC-X-92). Neue Lücken folgen dem Backport-Pfad aus Abschnitt 11.7. Die Proxy-Sperre bleibt, solange keine Mieteroberfläche im Stack läuft.
- **Offene niedrige Punkte (#400):** nach dem Go-live, je mit Overlay und Gate-Fall. Dazu kamen mit der Sichtung von VC-X-90 (Abschnitt 11.9) zwei Punkte der Einstellungen: Punkt 6, das SMTP-Passwort (Fix im `api`-Overlay nach dem Go-live, niedrig), und Punkt 7, die Rechte der Administratoren (kein Code-Fix; Regel „ein Administrator je Realm“, Abschnitt 9.4; Entscheidung des Projektinhabers, 2026-12-11, zu #400 Punkt 7).

### 11.9 Kein Upgrade auf MRE 1.x: Begründung und Sicherheitslage (VC-X-90)

**Entscheidung des Projektinhabers (2026-12-10):** „MRE 1.x ist grundsätzlich ausgeschlossen. … VC-X-90 ändert den Inhalt: nicht „Upgrade bewerten“, sondern dokumentieren, dass es keines gibt und warum“. Inhalt dieses Abschnitts nach der Entscheidung vom 2026-12-11.

**Lizenz.** Die README von MicroRealEstate (Zweig `main`, Abschnitt „License“) sagt wörtlich: „Commits up to `479d0ad7` (December 9, 2025) remain under the MIT License; commits from `a95d44d` (February 11, 2026) onward are under the SUL.“ Die SUL ist die „Sustainable Use License v2.0“: frei nur für private Vermieter mit höchstens fünf Mieteinheiten außerhalb jeder beruflichen oder gewerblichen Tätigkeit; gehostete Bereitstellung, Nutzung für Dritte und mehr als fünf Einheiten brauchen eine kommerzielle Lizenz (README, Abschnitt „License“, und `LICENSE.md`). Das ist keine rechtliche Bewertung. Für dieses Repository heißt es:

- `479d0ad` (2025-12-09) ist der letzte Commit unter MIT und bleibt dauerhaft die Basis (Abschnitt 11.7, „Basis bleibt“; VC-X-06).
- Alle Releases 1.x (`v1.0.0` bis `v1.3.0`, 2026-09-01 bis 2026-12-05) liegen auf dem neuen Zweig `main`, der mit `a95d44d` (2026-02-11) ohne gemeinsamen Vorgänger mit `479d0ad` beginnt. Keiner enthält `479d0ad`; ein Upgrade wäre ein Wechsel auf ein anderes Produkt unter anderer Lizenz.
- Dieses Repository steht unter MIT und nimmt PRs von Forks an. Code unter der SUL darf deshalb nicht hinein, auch nicht in die Overlays: Sie sind eigene Änderungen gegen `479d0ad` (Abschnitt 11.7, „Herkunft“ und „Backport-Pfad“).
- Auch technisch wäre 1.x kein Ersatz (Code von 1.x gelesen am 2026-12-10, vor dem Ausschluss, nicht gestartet): nur eine Organisation je Installation und eine einzige Registrierung, mindestens sechs der elf MRE-Aufrufe von DE ändern sich (Form von `GET /realms`, Header `organizationid`, Kautionsfelder, Datumsformat, `GET /rents/:year/:month` fällt in v1.3.0 weg, Zahlungsdaten beim Lesen und Zurückschreiben), und beim ersten Start migriert 1.x die MongoDB-Daten ohne Weg zurück.

**Sichtung der Sicherheitslage.** Methode: alle Upstream-Commits seit `479d0ad` auf Sicherheitsbezug gesichtet, Stand v1.3.0 (`0c56381`, 2026-12-05) plus die Commits auf `main` bis 2026-12-06 (`f96808f`). Weil `main` eine neue Geschichte ist, sind das alle 26 Commits dieses Zweigs; ihre Texte nennen meist keine Issue, deshalb wurden die Änderungen der Dateien gelesen. Gelesen wurde nur, um Befunde am Stand `479d0ad` zu prüfen; Fixes entstehen nach dem Backport-Pfad ohne Code aus 1.x (Abschnitt 11.7). Ergebnis für die schon abgedeckten Lücken:

| Lücke am Stand `479d0ad` | bei uns | in MRE 1.x |
| --- | --- | --- |
| #396 PDF-Route liest den Mieter ohne Realm | behoben, Overlay `pdfgenerator` (`realm-396.patch`, Abschnitt 11.7) | behoben ab v1.0.0 |
| #398 Befund 1: Mietersitzung bei Vorlagen und Dokumenten | behoben, Overlay `pdfgenerator` (`realm-398.patch`, Abschnitt 11.8) | behoben ab v1.0.0, anders gebaut |
| #398 Befund 2: E-Mail als regulärer Ausdruck | behoben, Overlay `tenantapi` | behoben ab v1.0.0 |
| #398 Befund 3: `realmId` im Body | behoben, Overlay `api` | nur für Objekte ab v1.2.0; Verträge und Mieter offen |
| #398 Befund 4: Dokumentpfad aus `url` | behoben, Overlay `pdfgenerator` | offen (v1.3.0 und `main`) |
| VC-X-93 PDF-Route: Dokumentart, Term und Dateiname ([GHSA-654p-4qvr-24w4](https://github.com/DanielUtsch85/vermieter-cockpit/security/advisories/GHSA-654p-4qvr-24w4), veröffentlicht 2026-12-11) | behoben, Overlay `pdfgenerator` (`vcx93-pdf-route.patch`, Abschnitt 11.8); auf der produktiven Installation eingespielt am 2026-12-11 | nicht einzeln geprüft |
| #401 Vertrag in Benutzung ändern (kein Sicherheitsbefund) | behoben, Overlay `api` (`realm-401.patch`) | behoben ab v1.0.0 |
| #400 Punkte 1 bis 5 (niedrig, eigene Befunde aus dem Audit zu #396) | geplant nach dem Go-live, je Overlay und Gate-Fall | nicht einzeln geprüft |

Zwei weitere Punkte betreffen nur die Einstellungen eines Bestands und sind nach v1.3.0 upstream geändert worden (`d22f39c` und `f96808f`, 2026-12-06, in keinem Release):

- **SMTP-Passwort (#400 Punkt 6, niedrig):** Ändert ein Administrator SMTP-Server oder -Benutzer, bleibt das gespeicherte Passwort erhalten und wird mit den neuen Angaben verwendet. Fix im `api`-Overlay nach dem Go-live: Bei einer Änderung von Server oder Benutzer wird das gespeicherte Passwort verworfen und muss neu eingegeben werden. Seit VC-X-100 ist der Versand im Stack sicher aus, solange `ALLOW_SENDING_EMAILS` nicht `'true'` ist (Abschnitt 11.10); ein E-Mail-Konto trägt nur der Projektinhaber ein.
- **Rechte der Administratoren (#400 Punkt 7):** Jeder Administrator darf alle Einstellungen ändern. Kein Code-Fix; es gilt die Regel „ein Administrator je Realm“ (Abschnitt 9.4).

**Stand:** Sichtung abgeschlossen. Der Punkt, der in Bearbeitung war (VC-X-93), ist behoben, auf der produktiven Installation eingespielt und als Advisory veröffentlicht (Zeile oben, 2026-12-11).

### 11.10 `emailer` als Overlay: `ALLOW_SENDING_EMAILS` als einziger Schalter (VC-X-100)

**Befund:** Im gepinnten Stand `479d0ad` gilt im Emailer (`services/emailer/src/index.js`) `ALLOW_SENDING_EMAILS = NODE_ENV === 'production' || ALLOW_SENDING_EMAILS === 'true'`. Das Image setzt `NODE_ENV production` selbst; der Schalter `'false'` des Stacks wirkte deshalb nie. Ob eine E-Mail hinausging, hing nur davon ab, ob in den MRE-Einstellungen ein E-Mail-Konto eingetragen ist.

**Entscheidung des Projektinhabers (2026-12-14), zu den zehn Fragen von api-design §37.12:** „alle wie vorgeschlagen“, also Regel 1 (ein `emailer`-Overlay, das `ALLOW_SENDING_EMAILS` zum einzigen Schalter macht), und „Die Reihenfolge aus 1 gilt: (1) Vertragstest PDF-Route, (3) Lesen, (2) Emailer-Overlay mit Gate-Fall, (4) Senden zuletzt.“ Dazu: „Beide Schalter schaltet nur Daniel ein“.

- **Version und Basis:** MRE-Commit `479d0ad703436071b64dfdf4e48321c121d8efb5`, Image `ghcr.io/microrealestate/microrealestate/emailer`, Digest `sha256:00df04b1171b44226e2ea03c0fe373e4a819fc09a5859a40edcf274d6a930a63` (dasselbe Image, das bis dahin direkt lief), im `FROM` von `deploy/mre-emailer/Dockerfile`.
- **Fix:** eine Datei des Images wird ersetzt, `services/emailer/src/index.js`; die Zeile lautet danach `ALLOW_SENDING_EMAILS: process.env.ALLOW_SENDING_EMAILS === 'true'`. Alles andere bleibt (Node, `node_modules`, Vorlagen, Benutzer, `CMD`). Patch `vcx100-sending-switch.patch`, Prüfsumme des Originals in `originals.sha256`; `mre-overlay-check.sh` und `image-pin-check.sh` prüfen das Overlay wie die drei anderen.
- **Gesundheitsprüfung:** Der Dienst hat seit VC-X-100 einen Healthcheck auf `http://127.0.0.1:8400/health`; `docker compose up --wait` wartet damit auch auf den Emailer.
- **Nachweis:** `services/de-backend/src/integrations/mre/mre-emails.contract.test.ts` im Job `compose-smoke` gegen den laufenden Stack, mit dem SMTP-Fänger aus `docker-compose.mail-test.yml` (nur CI, nie in Betrieb). Schalter aus: Ein Realm **mit** E-Mail-Konto, das auf den Fänger zeigt, versendet nichts; der Fänger bleibt leer, die Antwort trägt `<devid>`, es entsteht kein Versandeintrag. Schalter an (`MRE_TEST_ALLOW_SENDING_EMAILS=true`, nur im Testlauf): genau eine E-Mail mit PDF-Anhang beim Fänger und ein Versandeintrag, den das DE-Backend als `notices` liest. Danach startet der Job den Emailer wieder mit `'false'`. Der Fänger lauscht auf Port 587, weil der Emailer bei `479d0ad` den eingetragenen Port nicht weitergibt (`config.ports`) und nodemailer dann 587 nimmt.
- **Rücksprungpunkt:** das unveränderte gepinnte Image. In `docker-compose.yml` beim Dienst `emailer` `build:` durch `image: ghcr.io/microrealestate/microrealestate/emailer:${MRE_VERSION:-479d0ad703436071b64dfdf4e48321c121d8efb5@sha256:00df04b1171b44226e2ea03c0fe373e4a819fc09a5859a40edcf274d6a930a63}` ersetzen und `docker compose up -d --wait emailer`. **Achtung:** Damit ist der Versand wieder an, sobald ein E-Mail-Konto eingetragen ist; vorher das Konto in den MRE-Einstellungen entfernen. Daten sind nicht betroffen.
- **Upgrade:** wie Abschnitt 11.9: Die Basis bleibt `479d0ad`; ändert sich die Basis, muss `originals.sha256` neu erzeugt und der Patch neu geprüft werden, sonst bricht der Build.

## 12. Personenbezogene Daten im Audit: Pseudonymisierung und Löschung auf Antrag (VC-X-24)

Grundlage: `api-design.md` §58U; Entscheidung des Projektinhabers, 2026-11-06.

### 12.1 Was der Dienst selbst tut

- **Zehn Jahre lesbar:** Ein `AMENDED`-AuditRecord hält die alten und neuen Werte einer Änderung. Zehn Jahre ab dem Ende seines Entstehungsjahres (Kalenderjahr in Europe/Berlin, § 147 Abs. 4 AO) bleiben sie, wie sie geschrieben wurden.
- **Danach ersetzt, nie gelöscht:** Ab dem 1. Januar des Jahres `Entstehungsjahr + 11`, 00:00 Uhr Berlin, ersetzt `de-backend` in diesen Datensätzen die sieben Felder der Partei (`displayName`, `firstName`, `lastName`, `legalName`, `registrationNumber`, `email`, `phone`, jeweils `from` und `to`) durch den festen Marker `[entfernt:v1]`; `null` bleibt `null`. Der Datensatz bleibt, mit Feldnamen und Zeitpunkt; er sagt weiter, welches Feld wann geändert wurde. Im Dokument heißt das „pseudonymisiert“; **es gibt keinen Schlüssel**, aus dem Marker lässt sich nichts zurückrechnen, der Personenbezug endet. Je ersetztem Datensatz schreibt der Dienst einen `AUDIT_PSEUDONYMISED`-Datensatz an derselben Partei (Pfade, Grundlage, Ende der Aufbewahrung; kein Wert).
- **Wann:** einmal beim Start, bevor der Dienst Anfragen annimmt, und einmal täglich. Je Lauf eine Log-Zeile `audit pseudonymisation: <n> record(s) pseudonymised (retention 10 years, created before <Datum>)`. Ein Fehler steht als `audit pseudonymisation failed: …` im Log, hält den Start nicht auf; der nächste Lauf versucht es wieder. Kein Cron, kein Secret, keine Einstellung.
- **Außerhalb:** die aktuellen Werte einer Partei (auch einer deaktivierten), Freitexte (`description`, `notes`, `sourceReferences`, `contractNumber`, Nachweise), andere Aktionen (`reason` von `VOIDED`/`DEACTIVATED`/`CORRECTED`, Notizen in `CREATED`) und `actor_id`. Wer in Freitexte Namen schreibt, tut es gegen die Anleitung.
- **Datenbank:** `audit_record` ist seit Migration 0076 unveränderlich: `DELETE` und `TRUNCATE` werden abgewiesen, `UPDATE` nur als diese Ersetzung. Der Wächter schützt vor einem Fehler im Dienst, nicht vor dem Datenbankeigentümer, der einen Trigger abschalten kann; eine eigene Datenbankrolle ohne `UPDATE`/`DELETE` ist eine eigene Backlog-Zeile (Betriebshärtung).

### 12.2 Löschung auf Antrag (Art. 17 DSGVO)

1. **Antrag ablegen:** wer, wann, was, und wie die Person identifiziert wurde, in den Unterlagen des Betreibers, **nicht** im Repository und nicht in der DE-Datenbank.
2. **Partei bestimmen:** die `partyId` in DE und den Realm (`mreRealmId`) mit der antragstellenden Person klären.
3. **Probelauf** (Standard, schreibt nichts):

   ```sh
   scripts/ops/audit-erasure.sh <mreRealmId> <partyId>
   ```

   Eine Zeile je `AMENDED`-Datensatz der Partei: Id, Zeitpunkt, Entstehungsjahr, Ende der Aufbewahrung, `pseudonymised_at`, Zustand und die Pfade, die ersetzt würden; am Ende eine Zusammenfassung mit dem spätesten Fristende. Nur Ids und Daten, kein Wert. Eine Partei eines anderen Realms wird nicht gefunden (Status 1).
4. **Aufbewahrungspflicht prüfen:** Innerhalb der zehn Jahre wird **nichts geändert**. Der Betreiber antwortet mit dem Fristende (`31.12.` des Entstehungsjahres + 10) unter Verweis auf § 147 AO und Art. 17 Abs. 3 lit. b DSGVO und schränkt die Verarbeitung ein (Art. 18 DSGVO): Version 1 hat keine Audit-Lesung, nichts zeigt die Historie an. Ob die Historie von E-Mail und Telefon überhaupt unter § 147 AO fällt oder auf Antrag früher entfernt werden darf, ist eine offene Frage an die Beratung (`docs/germany/beratungsfragen.md`, Frage 7); bis zur Antwort gilt diese vorsichtige Lesart.
5. **Anwenden:**

   ```sh
   scripts/ops/audit-erasure.sh <mreRealmId> <partyId> --apply
   ```

   Ersetzt die Werte der Datensätze, deren Aufbewahrung abgelaufen ist, mit demselben Code wie der tägliche Lauf (`basis: "ERASURE_REQUEST"`); mit dem täglichen Lauf ist das normalerweise nichts. Die aktuellen Werte der Partei ändert das Skript nicht; deckt der Antrag sie ab, ändert oder deaktiviert der Betreiber die Partei über die API.
6. **Ergebnis vermerken:** in den Unterlagen des Betreibers (Ids und Daten), damit es nach einem Restore wiederholt werden kann (Abschnitt 7).

Das Skript läuft gegen den laufenden Container (`docker compose exec -T de-backend node dist/audit-erasure.js …`, liest dort `DATABASE_URL`); `COMPOSE_DIR`, `COMPOSE_CMD` und `DE_BACKEND_SERVICE` wie in den anderen Skripten. Eine offene Festsetzungsfrist verlängert die zehn Jahre bis zur Antwort der Beratung nicht (`beratungsfragen.md`, Frage 6); eine Sperrflagge gibt es nicht.

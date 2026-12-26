# Schreibstopp während eines Updates

`scripts/ops/update.sh` legt hier die Datei `aktiv` an, solange ein Update Schreibzugriffe stoppt (VC-X-135,
[betrieb.md §9.6.3](../../docs/development/betrieb.md)). `docker-compose.proxy.yml` hängt diesen Ordner nur lesbar in
den Proxy ein; Caddy antwortet dann auf alles außer `GET`, `HEAD`, Anmeldung und Sitzungserneuerung mit `503`.

Die Datei nicht von Hand anlegen. Aufheben: `scripts/ops/update.sh --schreiben-freigeben`.

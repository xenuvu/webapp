# Klangatlas

Interaktive Karte für unsere Projektpräsentation zu Irish Folk, Irland und der Auswanderung nach Nordamerika.

Die Karte zeigt vier Orte mit Fotos, kurzen Texten und Hörbeispielen.

[Zum Klangatlas](https://atlas.srjakob.com/)

## Aufbau

- `dist/` enthält die Karte, die Stationsansichten und das Bild- und Tonmaterial. Die Bildnachweise stehen in der Karte.
- `worker/` enthält die Anmeldung, den E-Mail-Versand und die Verwaltung.
- `drizzle/` enthält die Datenbankmigrationen für Codes und Anmeldungen.

Der Build läuft mit `node worker/build.mjs` und erzeugt `dist/server/index.js`. Die gehostete Version verwendet eine D1-Datenbank und Resend. Mail-Schlüssel und Zugangscode werden als Server-Secrets gesetzt.


## Betrieb auf Cloudflare

Cloudflare Workers führt die Anwendung unter `atlas.srjakob.com` aus. Die Datenbank `klangatlas` ist als `DB` angebunden. GitHub enthält den Quellcode, die Build-Dateien und die Migrationen.

Der Ordner `drizzle/` enthält das Schema für eine neue Datenbank. Die Migrationen werden in Dateinamen-Reihenfolge eingespielt.

Die Verwaltung unter `/admin` verwendet `ATLAS_ADMIN_CODE`, einen separaten Verwaltungscode mit mindestens 20 Zeichen. `ATLAS_OWNER_CODE` ist der optionale vierstellige Zugang zur Karte. `RESEND_API_KEY` ist für den Versand der Klassencodes erforderlich. Alle drei Werte gehören in die Worker-Secrets.

Für ein manuelles Deployment mit einem Cloudflare-API-Token mit Schreibzugriff auf Workers `CLOUDFLARE_ACCOUNT_ID` und `CLOUDFLARE_API_TOKEN` in der Umgebung setzen und im Repository `node worker/deploy.mjs` ausführen. Das Skript baut die App und aktualisiert den Worker `klangatlas`.

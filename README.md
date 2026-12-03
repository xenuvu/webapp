# Klangatlas

Interaktive Karte für unsere Projektpräsentation zu Irish Folk, Irland und der Auswanderung nach Nordamerika.

Die Karte zeigt vier Orte mit Fotos, kurzen Texten und Hörbeispielen. Im Unterricht öffnen wir sie per QR-Code am iPad.

[Zum Klangatlas](https://atlas.srjakob.com/)

## Aufbau

- `dist/` enthält die Karte, die Stationsansichten und das Bild- und Tonmaterial. Die Bildnachweise stehen in der Karte.
- `worker/` enthält die Anmeldung, den E-Mail-Versand und die Verwaltung.
- `drizzle/` enthält die Datenbankmigrationen für Codes und Anmeldungen.

Der Build läuft mit `node worker/build.mjs` und erzeugt `dist/server/index.js`. Die gehostete Version verwendet eine D1-Datenbank und Resend. Mail-Schlüssel und Zugangscode werden als Server-Secrets gesetzt.

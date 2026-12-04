# Klangatlas

Interaktive Karte für unsere Projektpräsentation zu Irish Folk, Irland und der Auswanderung nach Nordamerika.

Die Karte zeigt vier Orte mit Fotos, kurzen Texten und Hörbeispielen.

[Zum Klangatlas](https://pr1.srjakob.com/)

## Aufbau

- `dist/` enthält die Karte, die Stationsansichten und das Bild- und Tonmaterial. Die Bildnachweise stehen in der Karte.
- `worker/` enthält die Anmeldung, den E-Mail-Versand und die Verwaltung.
- `drizzle/` enthält die Datenbankmigrationen für Codes und Anmeldungen.

Der Build läuft mit `node worker/build.mjs` und erzeugt `dist/server/index.js`. Die gehostete Version verwendet eine D1-Datenbank und Resend. Mail-Schlüssel und Zugangscode werden als Server-Secrets gesetzt.

Cloudflare Workers ist der Zielhost. Der Admin-E-Mail-Code ist sechsstellig, zehn Minuten gültig und nach fünf Fehlversuchen gesperrt. Empfängeradressen, Absender, API-Schlüssel und HMAC-Schlüssel werden als Worker-Secrets gesetzt (`ATLAS_ADMIN_EMAIL`, `ATLAS_CLASS_EMAIL`, `ATLAS_MAIL_FROM`, `RESEND_API_KEY`, `ATLAS_OTP_SECRET`).

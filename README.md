# Klangatlas

Interaktive Karte für unsere Projektpräsentation zu Irish Folk, Irland und der Auswanderung nach Nordamerika.

Die Karte zeigt vier Orte mit Fotos, kurzen Texten und Hörbeispielen.

[Zum Klangatlas](https://atlas.srjakob.com/)

## Aufbau

- `dist/` enthält die Karte, die Stationsansichten und das Bild- und Tonmaterial. Die Bildnachweise stehen in der Karte.
- `worker/` enthält die Anmeldung, den E-Mail-Versand und die Verwaltung.
- `drizzle/` enthält die Datenbankmigrationen für Codes und Anmeldungen.

Der Build läuft mit `node worker/build.mjs` und erzeugt `dist/server/index.js`. Die gehostete Version verwendet eine D1-Datenbank und Resend. Mail-Schlüssel und Zugangscode werden als Server-Secrets gesetzt.

Cloudflare Workers ist der Zielhost. Der Admin-E-Mail-Code ist sechsstellig, zehn Minuten gültig und nach fünf Fehlversuchen gesperrt. Empfängeradressen, Absender, API-Schlüssel und HMAC-Schlüssel werden als Worker-Secrets gesetzt (`ATLAS_ADMIN_EMAIL`, `ATLAS_CLASS_EMAIL`, `ATLAS_MAIL_FROM`, `RESEND_API_KEY`, `ATLAS_OTP_SECRET`).

Admin sign-in: the reserved owner alias is `admin`; delegated admins use their assigned alias. Only the owner can grant or remove admin access. Session records are displayed for 24 hours and cleaned up every 15 minutes. IP-derived location and device information are approximate. Apply migration `0005_admin_accounts.sql` before deploying this version.

Public legal pages: `/datenschutz`, `/impressum`, `/hinweise`. Set `LEGAL_OPERATOR`, `LEGAL_ADDRESS`, and `LEGAL_EMAIL` in Worker variables (values are public on legal pages, never commit personal details). Confirm responsible operator, lawful basis, applicable school rules, processor agreements and retention before use. The footer follows the page theme and uses centered links; legal pages retain a black theme.

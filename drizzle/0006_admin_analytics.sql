-- Store coarse IP-derived regions only; no GPS data.
ALTER TABLE atlas_logins ADD COLUMN geo_lat REAL;
--> statement-breakpoint
ALTER TABLE atlas_logins ADD COLUMN geo_lon REAL;
--> statement-breakpoint
ALTER TABLE atlas_admin_sessions_v2 ADD COLUMN geo_lat REAL;
--> statement-breakpoint
ALTER TABLE atlas_admin_sessions_v2 ADD COLUMN geo_lon REAL;

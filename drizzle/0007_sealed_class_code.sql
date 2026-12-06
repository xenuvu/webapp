-- Optional display value, encrypted using a key derived from the Worker secret.
ALTER TABLE class_access ADD COLUMN sealed_code TEXT;

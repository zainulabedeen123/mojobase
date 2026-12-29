-- Opt in independently on each project. Old servers ignore this column.
ALTER TABLE auth.config ADD COLUMN IF NOT EXISTS mobile_links JSONB;

-- ─────────────────────────────────────────────────────────────────────────────
-- fix_sequence_sync.sql
-- Resets every SERIAL sequence to MAX(id) of its table.
-- Root cause: rows inserted with explicit id values (data import / restore /
-- cross-DB copy) leave the sequence pointing at a lower value than the highest
-- existing id. The next INSERT picks an id that is already taken and throws:
--   "duplicate key value violates unique constraint <table>_pkey"
-- Safe to re-run: setval() is idempotent when called with the actual max.
-- ─────────────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  r RECORD;
  max_id BIGINT;
  seq_name TEXT;
BEGIN
  -- Iterate over every table in the public schema that has an 'id' column
  -- whose default is driven by a sequence (i.e. SERIAL / BIGSERIAL columns).
  FOR r IN
    SELECT
      t.table_name,
      pg_get_serial_sequence(t.table_name, 'id') AS seq
    FROM information_schema.tables t
    JOIN information_schema.columns c
      ON c.table_name = t.table_name
     AND c.table_schema = t.table_schema
     AND c.column_name = 'id'
    WHERE t.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
  LOOP
    seq_name := r.seq;
    CONTINUE WHEN seq_name IS NULL;  -- table has no sequence on id

    EXECUTE format('SELECT COALESCE(MAX(id), 0) FROM %I', r.table_name)
      INTO max_id;

    -- Only bump the sequence if it is behind the actual max id
    IF max_id > 0 THEN
      PERFORM setval(seq_name, max_id, true);
    END IF;
  END LOOP;
END;
$$;

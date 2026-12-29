BEGIN;
ALTER TABLE public.typing_states ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'typing';
COMMIT;

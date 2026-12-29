-- Additive only. Server-owned, separate from ordinary chat and not exposed via Supabase Data API.
BEGIN;
CREATE TABLE IF NOT EXISTS public.chat_assistant_quota (
 scope_key text NOT NULL, day_utc date NOT NULL, used integer NOT NULL,
 PRIMARY KEY(scope_key,day_utc)
);
ALTER TABLE public.chat_assistant_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chat_assistant_quota FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS public.chat_assistant_thread (
 owner_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
 id uuid NOT NULL,
 turns jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(turns)='array' AND jsonb_array_length(turns)<=20),
 revision integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,id)
);
ALTER TABLE public.chat_assistant_thread ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chat_assistant_thread FROM PUBLIC, anon, authenticated;
COMMIT;

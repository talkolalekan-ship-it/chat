-- Durable operation identifiers + bounded leases, additive only.
BEGIN;
ALTER TABLE public.chat_assistant_thread ADD COLUMN IF NOT EXISTS active_operation uuid;
CREATE TABLE IF NOT EXISTS public.chat_assistant_operation (
 owner_id text NOT NULL,
 thread_id uuid NOT NULL,
 operation_id uuid NOT NULL,
 revision integer NOT NULL,
 lease_until timestamptz NOT NULL DEFAULT now() + interval '90 seconds',
 finished_at timestamptz,
 PRIMARY KEY(owner_id,thread_id,operation_id),
 FOREIGN KEY(owner_id,thread_id) REFERENCES public.chat_assistant_thread(owner_id,id) ON DELETE CASCADE
);
ALTER TABLE public.chat_assistant_operation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chat_assistant_operation FROM PUBLIC, anon, authenticated;
COMMIT;

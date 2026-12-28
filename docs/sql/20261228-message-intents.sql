-- Additive migration. Apply before deploying the intent-aware code.
-- Old clients keep using NULL clientIntentId and existing records stay unchanged.
-- Roll back the application first; retain these columns to preserve retry history.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS "clientIntentId" uuid,
  ADD COLUMN IF NOT EXISTS "clientIntentHash" text;
CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_intent_unique
  ON public.messages ("senderId","clientIntentId");
COMMIT;

BEGIN;
CREATE TABLE IF NOT EXISTS public.contact_chat_preferences (
 "userId" text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
 "partnerId" text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
 muted boolean NOT NULL DEFAULT false,
 favorite boolean NOT NULL DEFAULT false,
 PRIMARY KEY ("userId","partnerId"),
 CHECK ("userId"<>"partnerId")
);
ALTER TABLE public.contact_chat_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_chat_preferences FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON public.contact_chat_preferences FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON public.contact_chat_preferences FROM authenticated; END IF;
END $$;
COMMIT;

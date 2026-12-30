BEGIN;
CREATE TABLE IF NOT EXISTS public.chat_business_settings (
 "userId" text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 name text NOT NULL DEFAULT '' CHECK (char_length(name)<=80),
 category text NOT NULL DEFAULT '' CHECK (char_length(category)<=60),
 description text NOT NULL DEFAULT '' CHECK (char_length(description)<=500),
 hours text NOT NULL DEFAULT '' CHECK (char_length(hours)<=120),
 replies jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(replies)='array' AND jsonb_array_length(replies)<=20)
);
CREATE TABLE IF NOT EXISTS public.chat_business_labels (
 "userId" text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
 "partnerId" text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
 label text NOT NULL CHECK(label IN ('new','follow-up','waiting','resolved')),
 PRIMARY KEY ("userId","partnerId"),
 CHECK ("userId"<>"partnerId")
);
ALTER TABLE public.chat_business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_business_labels ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chat_business_settings,public.chat_business_labels FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON public.chat_business_settings,public.chat_business_labels FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON public.chat_business_settings,public.chat_business_labels FROM authenticated; END IF;
END $$;
COMMIT;

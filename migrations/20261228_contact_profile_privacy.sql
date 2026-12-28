-- Additive, idempotent migration. Default is private for both old and new users.
BEGIN;
CREATE TABLE IF NOT EXISTS public.contact_profile_privacy (
 "userId" text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
 "sharePhone" boolean NOT NULL DEFAULT false
);
ALTER TABLE public.contact_profile_privacy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_profile_privacy FROM PUBLIC;
DO $$
BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
   REVOKE ALL ON public.contact_profile_privacy FROM anon;
 END IF;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
   REVOKE ALL ON public.contact_profile_privacy FROM authenticated;
 END IF;
END $$;
COMMIT;

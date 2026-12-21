-- M1-T11: publish messages and outbox to Supabase Realtime (file only, not applied).
-- RLS from 20261225_rls_policies.sql still filters every event per tenant member.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'outbox') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.outbox;
    END IF;
  END IF;
END $$;

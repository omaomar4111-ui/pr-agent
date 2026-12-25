-- A team invite is an offer: the invited person accepts or declines it. Additive and idempotent.

-- The oldest invite waiting for this person, with the shop's name. No row for someone who owns a shop or is
-- already active in one. Same order as join_invited_team, so what is shown is what gets joined.
CREATE OR REPLACE FUNCTION public.pending_invite(p_user_id UUID, p_email TEXT)
RETURNS TABLE (member_id UUID, shop TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.id, t.name::TEXT
    FROM team_members m
    JOIN tenants t ON t.id = m.tenant_id
   WHERE m.email = lower(btrim(p_email)) AND m.status = 'pending' AND m.user_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM tenants o WHERE o.owner_user_id = p_user_id)
     AND NOT EXISTS (SELECT 1 FROM team_members a WHERE a.user_id = p_user_id AND a.status = 'active')
   ORDER BY m.created_at
   LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.pending_invite(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pending_invite(UUID, TEXT) TO service_role;

-- Turns down one pending invite addressed to this email. p_user_id is the signed-in person who decided.
CREATE OR REPLACE FUNCTION public.decline_invite(p_user_id UUID, p_email TEXT, p_member_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE team_members SET status = 'revoked'
   WHERE id = p_member_id AND email = lower(btrim(p_email)) AND status = 'pending' AND user_id IS NULL
     AND p_user_id IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.decline_invite(UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decline_invite(UUID, TEXT, UUID) TO service_role;

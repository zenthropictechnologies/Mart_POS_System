-- ============================================================================
-- Zenthropic MartPOS — IGRC Security Hardening SQL (Supabase PRD & UAT)
-- Run in Supabase SQL Editor when ready to enforce strict JWT/RLS isolation.
-- ============================================================================

-- 1. Ensure RLS is enabled on all multi-tenant tables
ALTER TABLE IF EXISTS public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.org_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.active_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.complaints ENABLE ROW LEVEL SECURITY;

-- 2. Prevent unauthenticated cross-tenant reads of staff passcodes
--    (Note: Subuser login should be served via a SECURITY DEFINER RPC
--     verify_staff_login(p_org_name, p_username, p_passcode_hash) before
--     revoking direct anon SELECT on org_staff.)
CREATE OR REPLACE FUNCTION public.verify_staff_login(
  p_org_name TEXT,
  p_username TEXT
)
RETURNS TABLE (
  org_id UUID,
  org_name TEXT,
  org_status TEXT,
  staff_id UUID,
  username TEXT,
  full_name TEXT,
  role TEXT,
  passcode TEXT,
  allowed_modules JSONB,
  assigned_counter TEXT,
  is_active BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    o.id AS org_id,
    o.name AS org_name,
    o.status AS org_status,
    s.id AS staff_id,
    s.username,
    s.full_name,
    s.role,
    s.passcode,
    to_jsonb(s.allowed_modules) AS allowed_modules,
    s.assigned_counter,
    s.is_active
  FROM public.organizations o
  JOIN public.org_staff s ON s.org_id = o.id
  WHERE lower(o.name) = lower(trim(p_org_name))
    AND lower(s.username) = lower(trim(p_username))
  LIMIT 1;
$$;

import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';

const SESSION_TOKEN_KEY = 'martpos_active_session_token';
const STALE_MINUTES = 15;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ClaimSessionParams {
  orgId: string;
  username: string;
  role: string;
  counterCode?: string;
  maxCounters?: number;
}

export interface ClaimSessionResult {
  allowed: boolean;
  error?: string;
  sessionToken?: string;
}

function getOrCreateSessionToken(): string {
  try {
    const existing = localStorage.getItem(SESSION_TOKEN_KEY);
    if (existing) return existing;
    const token = `sess_web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(SESSION_TOKEN_KEY, token);
    return token;
  } catch {
    return `sess_web_${Date.now()}`;
  }
}

export async function claimOrgSession(params: ClaimSessionParams): Promise<ClaimSessionResult> {
  const sb = getSupabase();
  if (!sb || !isSupabaseConfigured || !UUID_REGEX.test(params.orgId)) {
    return { allowed: true };
  }

  const sessionToken = getOrCreateSessionToken();
  const staleCutoff = new Date(Date.now() - STALE_MINUTES * 60_000).toISOString();

  try {
    // Clean up stale sessions for this org
    await sb
      .from('active_sessions')
      .delete()
      .eq('org_id', params.orgId)
      .lt('last_seen', staleCutoff);

    // Resolve max_counters from subscriptions
    const { data: sub } = await sb
      .from('subscriptions')
      .select('max_counters, plan')
      .eq('org_id', params.orgId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const effectiveMax = Math.max(
      1,
      Number(sub?.max_counters ?? params.maxCounters ?? 1),
    );

    const { data: activeRows } = await sb
      .from('active_sessions')
      .select('session_token, username, role, client_type')
      .eq('org_id', params.orgId);

    const others = (activeRows ?? []).filter((r) => r.session_token !== sessionToken);
    const sameUserElsewhere = others.find(
      (r) => String(r.username || '').toLowerCase() === params.username.toLowerCase(),
    );
    if (sameUserElsewhere) {
      return {
        allowed: false,
        error: `User "${params.username}" is already logged in on another ${
          sameUserElsewhere.client_type === 'desktop' ? 'Desktop App' : 'browser/device'
        }. Please log out from that session first.`,
      };
    }

    if (others.length >= effectiveMax) {
      const holder = others[0]!;
      return {
        allowed: false,
        error: `Active session limit reached (${effectiveMax} counter${effectiveMax === 1 ? '' : 's'}). "${holder.username}" (${holder.role}) is already logged in on ${holder.client_type}. Please log out from the other device/browser first.`,
      };
    }

    await sb.from('active_sessions').upsert(
      {
        org_id: params.orgId,
        session_token: sessionToken,
        username: params.username.toLowerCase(),
        role: params.role,
        client_type: 'web',
        counter_code: params.counterCode || 'counter-1',
        last_seen: new Date().toISOString(),
      },
      { onConflict: 'session_token' },
    );

    return { allowed: true, sessionToken };
  } catch {
    // Allow login if network/table temporarily unreachable
    return { allowed: true };
  }
}

export async function heartbeatOrgSession(orgId: string): Promise<void> {
  const sb = getSupabase();
  if (!sb || !isSupabaseConfigured || !UUID_REGEX.test(orgId)) return;
  try {
    const token = localStorage.getItem(SESSION_TOKEN_KEY);
    if (!token) return;
    await sb
      .from('active_sessions')
      .update({ last_seen: new Date().toISOString() })
      .eq('session_token', token);
  } catch {
    // ignore
  }
}

export async function releaseOrgSession(): Promise<void> {
  const sb = getSupabase();
  try {
    const token = localStorage.getItem(SESSION_TOKEN_KEY);
    if (sb && isSupabaseConfigured && token) {
      await sb.from('active_sessions').delete().eq('session_token', token);
    }
    localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

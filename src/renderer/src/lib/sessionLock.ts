const SB_URL = 'https://qgjlslimzuwhltuyjdya.supabase.co';
const SB_ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4';

const SESSION_TOKEN_KEY = 'martpos_desktop_session_token';
const STALE_MINUTES = 15;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SB_ANON,
    Authorization: `Bearer ${SB_ANON}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function getOrCreateToken(): string {
  try {
    const existing = localStorage.getItem(SESSION_TOKEN_KEY);
    if (existing) return existing;
    const token = `sess_desk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(SESSION_TOKEN_KEY, token);
    return token;
  } catch {
    return `sess_desk_${Date.now()}`;
  }
}

export async function claimDesktopOrgSession(params: {
  orgId: string;
  username: string;
  role: string;
  counterCode?: string;
}): Promise<{ allowed: boolean; error?: string }> {
  if (!UUID_REGEX.test(params.orgId)) {
    return { allowed: true };
  }

  const sessionToken = getOrCreateToken();
  const staleCutoff = new Date(Date.now() - STALE_MINUTES * 60_000).toISOString();

  try {
    await fetch(
      `${SB_URL}/rest/v1/active_sessions?org_id=eq.${encodeURIComponent(params.orgId)}&last_seen=lt.${encodeURIComponent(staleCutoff)}`,
      { method: 'DELETE', headers: getHeaders() },
    );

    const subRes = await fetch(
      `${SB_URL}/rest/v1/subscriptions?select=max_counters,plan&org_id=eq.${encodeURIComponent(params.orgId)}&order=created_at.desc&limit=1`,
      { headers: getHeaders() },
    );
    let effectiveMax = 1;
    if (subRes.ok) {
      const subs = (await subRes.json()) as Array<{ max_counters?: number }>;
      if (subs[0]?.max_counters) {
        effectiveMax = Math.max(1, Number(subs[0].max_counters));
      }
    }

    const activeRes = await fetch(
      `${SB_URL}/rest/v1/active_sessions?select=session_token,username,role,client_type&org_id=eq.${encodeURIComponent(params.orgId)}`,
      { headers: getHeaders() },
    );
    if (activeRes.ok) {
      const activeRows = (await activeRes.json()) as Array<{
        session_token: string;
        username: string;
        role: string;
        client_type: string;
      }>;
      const others = activeRows.filter((r) => r.session_token !== sessionToken);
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
    }

    await fetch(`${SB_URL}/rest/v1/active_sessions?on_conflict=session_token`, {
      method: 'POST',
      headers: getHeaders({ Prefer: 'resolution=merge-duplicates' }),
      body: JSON.stringify({
        org_id: params.orgId,
        session_token: sessionToken,
        username: params.username.toLowerCase(),
        role: params.role,
        client_type: 'desktop',
        counter_code: params.counterCode || 'counter-1',
        last_seen: new Date().toISOString(),
      }),
    });

    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export async function releaseDesktopOrgSession(): Promise<void> {
  try {
    const token = localStorage.getItem(SESSION_TOKEN_KEY);
    if (token) {
      await fetch(
        `${SB_URL}/rest/v1/active_sessions?session_token=eq.${encodeURIComponent(token)}`,
        { method: 'DELETE', headers: getHeaders() },
      );
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

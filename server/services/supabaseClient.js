/**
 * Lightweight Supabase PostgREST Client (zero external dependencies).
 * Uses SUPABASE_URL + SUPABASE_SERVICE_KEY (or SUPABASE_ANON_KEY) when configured.
 */

export function isSupabaseConfigured() {
  return Boolean(
    process.env.SUPABASE_URL &&
      (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY)
  );
}

function getHeaders(extra = {}) {
  const key = String(process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  return {
    apikey: key,
    ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
    'Content-Type': 'application/json',
    ...extra,
  };
}

export function getSupabaseBaseUrl() {
  return String(process.env.SUPABASE_URL || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function restUrl(table, query = '') {
  const base = getSupabaseBaseUrl();
  return `${base}/rest/v1/${table}${query ? `?${query}` : ''}`;
}

export async function broadcastRealtime(topic, event, payload) {
  if (!isSupabaseConfigured()) return;
  const base = getSupabaseBaseUrl();
  const key = String(process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  try {
    await fetch(`${base}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: key,
        ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [{ topic, event, payload }],
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Non-fatal: local SSE still works if in single-node mode
  }
}

export async function supabaseRequest(table, { method = 'GET', query = '', body = null, prefer = '' } = {}) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured');
  }
  const headers = getHeaders(prefer ? { Prefer: prefer } : {});
  const res = await fetch(restUrl(table, query), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase ${method} ${table} failed (${res.status}): ${text.slice(0, 200)}`);
  }

  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export const supabaseClient = {
  isConfigured: isSupabaseConfigured,
  select: (table, query = '') => supabaseRequest(table, { method: 'GET', query }),
  insert: (table, rows) =>
    supabaseRequest(table, { method: 'POST', body: rows, prefer: 'return=representation' }),
  upsert: (table, rows, onConflict = '') =>
    supabaseRequest(table, {
      method: 'POST',
      query: onConflict ? `on_conflict=${encodeURIComponent(onConflict)}` : '',
      body: rows,
      prefer: 'resolution=merge-duplicates,return=representation',
    }),
  update: (table, query, patch) =>
    supabaseRequest(table, { method: 'PATCH', query, body: patch, prefer: 'return=representation' }),
  remove: (table, query) => supabaseRequest(table, { method: 'DELETE', query }),
};

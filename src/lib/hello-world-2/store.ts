// Where the dog trial's counts live. This checkout cannot create tables (exec_sql is
// SELECT-only), so the trial is an append-only log in the old shared app-data table
// wtaf_zero_admin_collaborative: one row per visit and one per tap, with
//   app_id = 'hello-world-2:<experiment>', participant_id = arm, action_type = 'visit' | 'tap'.
// A tally is four exact counts. Rows are only ever added, so two taps at once cannot
// lose each other.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ARMS, type Arm, type Tally, type TrialEvent } from './trial';

const TABLE = 'wtaf_zero_admin_collaborative';
export const appId = (exp: string) => `hello-world-2:${exp}`;

let _client: SupabaseClient | null = null;
function db(): SupabaseClient {
  if (_client) return _client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL or SUPABASE_SERVICE_KEY is not set');
  _client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return _client;
}

async function count(exp: string, arm: Arm, kind: 'visit' | 'tap'): Promise<number> {
  const { count, error } = await db()
    .from(TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('app_id', appId(exp))
    .eq('participant_id', arm)
    .eq('action_type', kind);
  if (error) throw new Error(`hw2 trial count: ${error.message}`);
  return count ?? 0;
}

export async function readTally(exp: string): Promise<Tally> {
  const [dv, dt, pv, pt] = await Promise.all([
    count(exp, 'dog', 'visit'),
    count(exp, 'dog', 'tap'),
    count(exp, 'plain', 'visit'),
    count(exp, 'plain', 'tap'),
  ]);
  return { dog: { visits: dv, taps: dt }, plain: { visits: pv, taps: pt } };
}

export async function record(e: TrialEvent): Promise<void> {
  const row = (kind: 'visit' | 'tap') => ({ app_id: appId(e.exp), participant_id: e.arm, action_type: kind, content_data: {} });
  const rows = [...Array.from({ length: e.visits }, () => row('visit')), ...Array.from({ length: e.taps }, () => row('tap'))];
  const { error } = await db().from(TABLE).insert(rows);
  if (error) throw new Error(`hw2 trial insert: ${error.message}`);
}

// For the check only: empty the check experiment.
export async function clearExperiment(exp: string): Promise<void> {
  const { error } = await db().from(TABLE).delete().eq('app_id', appId(exp));
  if (error) throw new Error(`hw2 trial clear: ${error.message}`);
}

export { ARMS };

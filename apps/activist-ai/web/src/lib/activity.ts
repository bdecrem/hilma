// The project's activity (OLA-102): the front desk's audit log for this workspace
// (GET /api/activity, frontdesk/server.mjs), said as sentences and grouped by day.
// The log keeps no file names: the front desk matches them back from the files still there,
// so a row about a deleted file says "a file that is no longer here".

export interface ActivityRow {
  at: string
  action: string
  /** The person's display name; 'Bart' for an admin action; null for the system or a run. */
  by: string | null
  /** The row is the project's computer's own report (a run said it read a file). */
  viaRun: boolean
  file: string | null
  size: number | null
  sha256: string | null
  ok: boolean
}

export interface ActivityLine {
  at: Date
  who: string
  what: string
  file: string | null
  /** The file's size, on an upload. */
  size: number | null
  /** The file is no longer in the project, so no name could be matched. */
  gone: boolean
  /** Reported by Ola's computer, not by the front desk itself. */
  reported: boolean
  refused: boolean
}

const VERBS: Record<string, string> = {
  file_uploaded: 'uploaded',
  file_downloaded: 'downloaded',
  file_deleted: 'deleted',
  page_opened: 'opened',
  run_started: 'sent Ola a request',
  file_read_by_run: 'read',
  shown_to_cloud_agent: 'handed a request to Claude',
  compare_sent: 'compared an answer with Claude',
  compare_real_once: 'compared an answer with Claude',
  job_resumed: 'resumed a job',
  site_published: 'published',
  site_updated: 'published again',
  site_unpublished: 'took down',
  site_refused: 'tried to publish',
  workspace_created: 'made this project',
  member_added: 'added someone to the project',
  member_removed: 'removed someone from the project',
  role_changed: 'changed what someone may do in the project',
  link_added: 'added a link to the project',
  link_removed: 'removed a link from the project',
  websearch: 'searched the web',
  webfetch: 'downloaded a page from the web',
}

/** Actions that are about a file, so the line names it (or says it is gone). */
const ABOUT_A_FILE = new Set(['file_uploaded', 'file_downloaded', 'file_deleted', 'page_opened', 'file_read_by_run', 'site_published', 'site_updated', 'site_unpublished', 'site_refused'])

export function line(r: ActivityRow, me?: string): ActivityLine {
  const reported = r.viaRun || r.action === 'file_read_by_run'
  const who = reported ? 'Ola' : r.by == null ? 'Ola’s computer' : me && r.by === me ? 'You' : r.by
  const aboutFile = ABOUT_A_FILE.has(r.action)
  // A deleted file's name is never kept, so the line says what happened, not what is missing.
  const deletedUnnamed = r.action === 'file_deleted' && !r.file
  const verb = deletedUnnamed ? 'deleted a file' : (VERBS[r.action] ?? r.action.replace(/_/g, ' '))
  return {
    at: new Date(r.at),
    who,
    what: verb,
    file: aboutFile ? r.file : null,
    size: r.action === 'file_uploaded' && r.size ? r.size : null,
    gone: aboutFile && !r.file && !deletedUnnamed,
    reported,
    refused: !r.ok || r.action === 'site_refused',
  }
}

/** "Today", "Yesterday", "Thursday, Nov 26", "Nov 3, 2025". */
export function dayLabel(d: Date, now = new Date()): string {
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(now) - start(d)) / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  const opts: Intl.DateTimeFormatOptions =
    d.getFullYear() === now.getFullYear() ? { weekday: 'long', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }
  return d.toLocaleDateString('en-US', opts)
}

/** Newest first, one group per calendar day (in the reader's time zone). */
export function byDay(rows: ActivityRow[], me?: string, now = new Date()): { day: string; lines: ActivityLine[] }[] {
  const lines = rows.map((r) => line(r, me)).filter((l) => !Number.isNaN(l.at.getTime()))
  lines.sort((a, b) => b.at.getTime() - a.at.getTime())
  const out: { day: string; lines: ActivityLine[] }[] = []
  for (const l of lines) {
    const day = dayLabel(l.at, now)
    if (out.at(-1)?.day === day) out.at(-1)!.lines.push(l)
    else out.push({ day, lines: [l] })
  }
  return out
}

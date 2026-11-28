import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byDay, dayLabel, line, type ActivityRow } from '../src/lib/activity.ts'

const row = (o: Partial<ActivityRow>): ActivityRow => ({ at: '2026-11-28T15:00:00Z', action: 'file_uploaded', by: 'Dana', viaRun: false, file: 'survey.csv', size: 1200, sha256: null, ok: true, ...o })

test('a person upload names the person and the file', () => {
  const l = line(row({}))
  assert.equal(l.who, 'Dana')
  assert.equal(l.what, 'uploaded')
  assert.equal(l.file, 'survey.csv')
  assert.equal(l.reported, false)
})

test('the signed-in person is You', () => {
  assert.equal(line(row({ by: 'Bart' }), 'Bart').who, 'You')
})

test('a run row is Ola, marked as reported by its computer', () => {
  const l = line(row({ action: 'file_read_by_run', by: null, viaRun: true }))
  assert.equal(l.who, 'Ola')
  assert.equal(l.what, 'read')
  assert.equal(l.reported, true)
})

test('a deleted file has no name: the line says a file was deleted', () => {
  const l = line(row({ action: 'file_deleted', file: null }))
  assert.equal(l.what, 'deleted a file')
  assert.equal(l.file, null)
  assert.equal(l.gone, false)
})

test('a file opened and since deleted says it is no longer here', () => {
  const l = line(row({ action: 'page_opened', file: null }))
  assert.equal(l.gone, true)
})

test('a request started names no file', () => {
  const l = line(row({ action: 'run_started', file: null }))
  assert.equal(l.what, 'sent Ola a request')
  assert.equal(l.gone, false)
})

test('an unknown action reads as words, not an id', () => {
  assert.equal(line(row({ action: 'something_new' })).what, 'something new')
})

test('grouped by day, newest first', () => {
  const now = new Date(2026, 10, 28, 12)
  const g = byDay(
    [row({ at: new Date(2026, 10, 27, 9).toISOString() }), row({ at: new Date(2026, 10, 28, 8).toISOString() }), row({ at: new Date(2026, 10, 28, 11).toISOString(), action: 'file_downloaded' })],
    undefined,
    now,
  )
  assert.deepEqual(g.map((x) => x.day), ['Today', 'Yesterday'])
  assert.equal(g[0].lines[0].what, 'downloaded')
  assert.equal(g[0].lines.length, 2)
})

test('day labels', () => {
  const now = new Date(2026, 10, 28, 12)
  assert.equal(dayLabel(new Date(2026, 10, 26, 9), now), 'Thursday, Nov 26')
  assert.equal(dayLabel(new Date(2025, 10, 3, 9), now), 'Nov 3, 2025')
})

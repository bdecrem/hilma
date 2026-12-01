// The big build's yes card (OLA-575): the describer names the build, so the card can read and show its plan
// (ApprovalSheet.tsx BuildAsk, GET /api/build-plan); nothing else carries a build id.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeApproval } from '../src/lib/steps.ts'

test('the yes card for ola-build start carries the build id; other commands do not', () => {
  assert.equal(describeApproval('shell', ['ola-build start 0123456789ab'], undefined, null).build, '0123456789ab')
  assert.equal(describeApproval('bash', ['/opt/ola/bin/ola-build start 0123456789ab'], undefined, null).build, '0123456789ab')
  assert.equal(describeApproval('shell', ['ola-build status'], undefined, null).build, undefined)
  assert.equal(describeApproval('shell', ['ls'], undefined, null).build, undefined)
})

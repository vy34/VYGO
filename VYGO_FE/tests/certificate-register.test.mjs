import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  certificateState,
  certificateHistory,
  canSubmitCertificate,
} from '../src/features/suppliers/model/certificateRegister.ts'

const now = Date.parse('2026-11-12T00:00:00Z')
const certificate = {
  id: 'one',
  name: 'VietGAP',
  number: '123',
  issuer: 'Issuer',
  scope: 'Rice',
  expiry: '2027-01-01',
  file: { id: 'owner/file' },
}
const submission = (status, overrides = {}) => ({
  id: 'case',
  requestedLevel: 2,
  status,
  createdAt: '2026-11-01',
  snapshot: { certificates: [certificate] },
  ...overrides,
})

test('unsubmitted documents and new versions can be selected without inheriting old approval', () => {
  assert.equal(certificateState(certificate, [], now), 'draft')
  assert.equal(certificateState({ ...certificate, id: 'new-version' }, [submission('Approved')], now), 'draft')
  assert.equal(canSubmitCertificate('draft'), true)
})
test('pending and approved identities cannot be unlocked by local edits', () => {
  for (const [status, expected] of [
    ['Submitted', 'pending'],
    ['Approved', 'approved'],
  ]) {
    const state = certificateState({ ...certificate, number: 'edited' }, [submission(status)], now)
    assert.equal(state, expected)
    assert.equal(canSubmitCertificate(state), false)
  }
})
test('latest request for changes takes precedence and editing it produces a draft', () => {
  const cases = [submission('Submitted', { createdAt: '2026-10-01' }), submission('ChangesRequested')]
  assert.equal(certificateState(certificate, cases, now), 'changes')
  assert.equal(certificateState({ ...certificate, number: 'corrected' }, cases, now), 'draft')
})
test('all terminal review states remain distinct', () => {
  for (const [status, expected] of [
    ['Approved', 'approved'],
    ['Rejected', 'rejected'],
    ['Revoked', 'revoked'],
    ['Expired', 'expired'],
    ['Superseded', 'superseded'],
    ['Withdrawn', 'withdrawn'],
  ]) {
    assert.equal(certificateState(certificate, [submission(status)], now), expected)
  }
})
test('expired issuer verification prevents an approved badge even with a future declared expiry', () => {
  assert.equal(
    certificateState(
      certificate,
      [submission('Approved', { certificateStatuses: [{ certificateId: 'one', validUntil: '2026-11-10' }] })],
      now,
    ),
    'expired',
  )
})
test('expired declared certificate needs a new version', () => {
  const expired = { ...certificate, expiry: '2025-01-01' }
  assert.equal(
    certificateState(expired, [submission('Approved', { snapshot: { certificates: [expired] } })], now),
    'expired',
  )
  assert.equal(canSubmitCertificate('expired'), false)
})
test('history excludes legal-only and unrelated reviews, and preserves earlier submissions', () => {
  const cases = [
    submission('Rejected', { createdAt: '2026-10-01' }),
    submission('Submitted'),
    submission('Approved', { requestedLevel: 1 }),
    submission('Approved', { snapshot: { certificates: [{ ...certificate, id: 'other' }] } }),
  ]
  assert.deepEqual(
    certificateHistory(certificate, cases).map((c) => c.status),
    ['Submitted', 'Rejected'],
  )
})
test('only drafts, changes, rejections and replaced submissions can be resent', () => {
  for (const state of ['draft', 'changes', 'rejected', 'superseded']) assert.equal(canSubmitCertificate(state), true)
  for (const state of ['pending', 'approved', 'expired', 'revoked']) assert.equal(canSubmitCertificate(state), false)
})

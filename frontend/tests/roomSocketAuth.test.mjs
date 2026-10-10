import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/services/roomSocketAuth.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { resolveRoomSocketToken } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('a logged-in account takes precedence over a leftover guest ticket', () => {
  assert.equal(resolveRoomSocketToken('account-token', 'old-guest-ticket'), 'account-token')
})

test('anonymous room sessions continue to use their room guest ticket', () => {
  assert.equal(resolveRoomSocketToken(null, 'guest-ticket'), 'guest-ticket')
})

test('a room without either credential has no socket token', () => {
  assert.equal(resolveRoomSocketToken(null, null), null)
})

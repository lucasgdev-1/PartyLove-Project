import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/components/playbackEvent.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { isPlaybackEventFromViewer } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('same display name does not hide another participant playback event', () => {
  assert.equal(isPlaybackEventFromViewer({ actorId: 'user:1', username: 'Lucas' }, 'user:2', 'Lucas'), false)
})

test('an echoed event is recognized by the server-verified participant id', () => {
  assert.equal(isPlaybackEventFromViewer({ actorId: 'guest:abc', username: 'Convidado' }, 'guest:abc', 'Other'), true)
})

test('events from older servers retain the username fallback', () => {
  assert.equal(isPlaybackEventFromViewer({ username: 'Lucas' }, 'user:2', 'Lucas'), true)
})

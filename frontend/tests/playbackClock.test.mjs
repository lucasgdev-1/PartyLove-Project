import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/utils/playbackClock.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText
const { playbackClock, playbackClockFromEvent, clockPosition } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
)

test('a guest pause freezes the shared reference clock at the pause position', () => {
  const prior = playbackClock({ position: 540, playing: true, role: 'host' }, 1000)
  const paused = playbackClockFromEvent({ type: 'player_pause', position: 545, role: 'guest' }, prior, 2000)

  assert.equal(paused.playing, false)
  assert.equal(paused.role, 'guest')
  assert.equal(clockPosition(paused, 12_000), 545)
})

test('the shared reference clock advances while a guest playback event is playing', () => {
  const playing = playbackClockFromEvent({ type: 'player_play', position: 120, role: 'guest' }, null, 5000)

  assert.equal(clockPosition(playing, 8000), 123)
})

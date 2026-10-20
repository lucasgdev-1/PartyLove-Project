import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/components/vimeoMedia.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
const { parseVimeoUrl, VimeoMedia } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('aceita vídeo público Vimeo e normaliza URL', () => {
  assert.deepEqual(parseVimeoUrl('https://www.vimeo.com/123456789'), {
    id: 123456789,
    canonicalUrl: 'https://vimeo.com/123456789',
  })
})

test('preserva hash de vídeo Vimeo não listado em link e URL de player', () => {
  assert.equal(parseVimeoUrl('https://vimeo.com/123456789/AbC123xy')?.canonicalUrl, 'https://vimeo.com/123456789/AbC123xy')
  assert.equal(parseVimeoUrl('https://player.vimeo.com/video/123456789?h=AbC123xy')?.canonicalUrl, 'https://vimeo.com/123456789/AbC123xy')
  assert.equal(parseVimeoUrl('https://vimeo.com/123456789?h=AbC123xy')?.hash, 'AbC123xy')
})

test('rejeita páginas, streams, domínios falsos e URLs com credenciais', () => {
  for (const url of [
    'https://vimeo.com/channels/staffpicks',
    'https://vimeo.com/live/123456789',
    'https://vimeo.com/123456789/event',
    'https://vimeo.com.evil.example/123456789',
    'https://user:pass@vimeo.com/123456789',
  ]) assert.equal(parseVimeoUrl(url), null, url)
})

test('adapta eventos e comandos do Vimeo ao contrato PlaybackMedia', async () => {
  const listeners = new Map()
  let seconds = 10
  let paused = true
  let volume = 0.5
  const player = {
    getCurrentTime: async () => seconds,
    getDuration: async () => 120,
    getPaused: async () => paused,
    getVolume: async () => volume,
    setCurrentTime: async (value) => { seconds = value; return { seconds } },
    setVolume: async (value) => { volume = value; return value },
    play: async () => { paused = false; listeners.get('play')?.() },
    pause: async () => { paused = true; listeners.get('pause')?.() },
    on: (name, callback) => listeners.set(name, callback),
    off: (name) => listeners.delete(name),
    destroy: async () => undefined,
  }
  const media = new VimeoMedia(player)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(media.readyState, 4)
  assert.equal(media.duration, 120)
  media.currentTime = 42
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(media.currentTime, 42)
  media.muted = true
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(volume, 0)
  await media.play()
  assert.equal(media.playing, true)
  assert.equal(media.paused, false)
  media.pause()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(media.paused, true)
  media.dispose()
  assert.equal(listeners.size, 0)
})

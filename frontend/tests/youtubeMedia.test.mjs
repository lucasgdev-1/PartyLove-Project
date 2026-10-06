import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

async function moduleFromFile(name) {
  const source = await readFile(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
}
const { YouTubeMedia } = await moduleFromFile('youtubeMedia')
const { createPlaybackFollower } = await moduleFromFile('playbackFollower')

class YouTube {
  time = 0
  state = 5
  duration = 120
  muted = true
  plays = 0
  pauses = 0
  cues = []
  getCurrentTime() { return this.time }
  getDuration() { return this.duration }
  getPlayerState() { return this.state }
  isMuted() { return this.muted }
  mute() { this.muted = true }
  unMute() { this.muted = false }
  seekTo(position) { this.time = position }
  playVideo() { this.plays++ }
  pauseVideo() { this.pauses++; this.state = 2 }
  cueVideoById(videoId) { this.cues.push(videoId); this.state = 5 }
}

function setup(t) {
  const player = new YouTube()
  const media = new YouTubeMedia(player)
  const blocked = []
  const echoes = []
  const follower = createPlaybackFollower(media, { suppress: kind => echoes.push(kind), onBlocked: value => blocked.push(value) })
  t.after(() => { follower.dispose(); media.dispose() })
  return { player, media, follower, blocked, echoes }
}

test('late YouTube readiness follows the latest room playhead', async t => {
  const { player, media, follower } = setup(t)
  follower.apply({ position: 32, playing: true })
  assert.ok(Math.abs(player.time - 32) < 0.1)
  assert.equal(player.plays, 1)
  player.state = 1
  media.onStateChange(1)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(media.paused, false)
})

test('seeking a cued or paused YouTube video preserves the room pause', t => {
  const { player, media, follower } = setup(t)
  let localPlays = 0
  media.addEventListener('play', () => localPlays++)
  follower.apply({ position: 30, playing: false })
  assert.equal(player.time, 30)
  assert.equal(player.state, 2)
  // YouTube may report an intermediate play while seeking from a cued state.
  player.state = 1
  media.onStateChange(1)
  assert.equal(player.state, 2)
  assert.equal(localPlays, 0)
})

test('a returning viewer waits for YouTube to be cued before restoring a paused playhead', t => {
  const { player, media, follower } = setup(t)
  player.duration = 400
  player.state = -1 // IFrame API onReady can precede a usable video state.
  follower.apply({ position: 245, playing: false })
  assert.equal(media.readyState, 0)
  assert.equal(player.time, 0)

  player.cueVideoById('video-123')
  media.onStateChange(5)
  assert.equal(media.readyState, 4)
  assert.equal(player.time, 245)
  assert.equal(player.state, 2)
  assert.equal(player.plays, 0)
})

test('YouTube autoplay denial can be recovered with a viewer gesture', async t => {
  const { player, media, follower, blocked } = setup(t)
  follower.apply({ position: 0, playing: true })
  media.onAutoplayBlocked()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(blocked.at(-1), true)
  follower.resume()
  player.state = 1
  media.onStateChange(1)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(blocked.at(-1), false)
  assert.equal(player.plays, 2)
})

test('a native YouTube seek is detected; a programmatic seek emits once', t => {
  const { player, media } = setup(t)
  let seeks = 0
  media.addEventListener('seeked', () => seeks++)
  player.time = 20
  media.sample()
  assert.equal(seeks, 1)
  media.currentTime = 45
  media.sample()
  assert.equal(seeks, 2)
})

test('disposing an old iframe prevents its late events from affecting the room', t => {
  const { media } = setup(t)
  let plays = 0
  media.addEventListener('play', () => plays++)
  media.dispose()
  media.onStateChange(1)
  media.sample()
  assert.equal(plays, 0)
})

test('room pause cancels an in-flight YouTube play and rejects a delayed start', async t => {
  const { player, media, follower } = setup(t)
  follower.apply({ position: 0, playing: true })
  // The API has not reported buffering yet, but the play request is in flight.
  follower.apply({ position: 0, playing: false })
  player.state = 1
  media.onStateChange(1)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(player.state, 2)
  assert.equal(player.plays, 1)
})

test('a local seek publishes the requested position before the iframe acknowledges it', t => {
  const { player, media } = setup(t)
  player.seekTo = () => {} // Real iframe commands are asynchronous.
  let reportedPosition = null
  media.addEventListener('seeked', () => { reportedPosition = media.currentTime })
  media.currentTime = 45
  assert.equal(reportedPosition, 45)
  player.time = 45
  assert.equal(media.currentTime, 45)
})

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/components/playbackFollower.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { createPlaybackFollower } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

class Video extends EventTarget {
  readyState = 0
  paused = true
  currentTime = 0
  duration = 120
  plays = 0
  playError = null
  play() {
    this.plays++
    if (this.playError) return Promise.reject(this.playError)
    this.paused = false
    return Promise.resolve()
  }
  pause() { this.paused = true }
  ready() {
    this.readyState = 4
    this.dispatchEvent(new Event('loadedmetadata'))
    this.dispatchEvent(new Event('canplay'))
  }
}

function setup(t) {
  const video = new Video()
  const blocked = []
  const follower = createPlaybackFollower(video, { suppress() {}, onBlocked: value => blocked.push(value) })
  t.after(() => follower.dispose())
  return { video, follower, blocked }
}

test('play followed by heartbeat before metadata still starts the guest', t => {
  const { video, follower } = setup(t)
  follower.apply({ position: 5, playing: true })
  follower.apply({ position: 7, playing: true })
  video.ready()
  assert.equal(video.paused, false)
  assert.ok(Math.abs(video.currentTime - 7) < 0.1)
})

test('heartbeat alone recovers a missed play', t => {
  const { video, follower } = setup(t)
  video.ready()
  follower.apply({ position: 12, playing: true })
  assert.equal(video.paused, false)
})

test('sender clock skew does not add seconds to the guest playhead', t => {
  const { video, follower } = setup(t)
  video.ready()
  follower.apply({ position: 40, playing: true, sentAt: Date.now() - 5000 })
  assert.equal(video.currentTime, 40)
})

test('pause supersedes a queued play while loading', t => {
  const { video, follower } = setup(t)
  follower.apply({ position: 5, playing: true })
  follower.apply({ position: 6, playing: false })
  video.ready()
  assert.equal(video.paused, true)
  assert.equal(video.plays, 0)
  assert.equal(video.currentTime, 6)
})

test('pause cancels a pending retry', async t => {
  const { video, follower } = setup(t)
  video.ready()
  video.playError = new DOMException('Loading', 'AbortError')
  follower.apply({ position: 5, playing: true })
  await new Promise(resolve => setImmediate(resolve))
  follower.apply({ position: 5, playing: false })
  await new Promise(resolve => setTimeout(resolve, 400))
  assert.equal(video.plays, 1)
  assert.equal(video.paused, true)
})

test('autoplay block is visible and a local gesture retries the latest room state', async t => {
  const { video, follower, blocked } = setup(t)
  video.ready()
  video.playError = new DOMException('Gesture required', 'NotAllowedError')
  follower.apply({ position: 5, playing: true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(blocked.at(-1), true)
  video.playError = null
  follower.resume()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(video.paused, false)
  assert.equal(blocked.at(-1), false)
})

test('disposed follower cannot play an old video when metadata arrives', t => {
  const { video, follower } = setup(t)
  follower.apply({ position: 5, playing: true })
  follower.dispose()
  video.ready()
  assert.equal(video.plays, 0)
})

test('joining a paused room keeps its position and does not start playback', t => {
  const { video, follower } = setup(t)
  follower.apply({ position: 30, playing: false })
  video.ready()
  follower.resume()
  assert.equal(video.paused, true)
  assert.equal(video.currentTime, 30)
})

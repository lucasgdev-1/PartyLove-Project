import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/services/recentRooms.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
const { getRecentRooms, recordRecentRoom, renameRecentRoomsAccount } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

const data = new Map()
globalThis.localStorage = {
  getItem: (key) => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: (key) => data.delete(key),
}

test.beforeEach(() => data.clear())

test('registra apenas código, nome e data, deduplica e mantém as seis visitas mais recentes', () => {
  const start = new Date('2026-10-19T12:00:00.000Z')
  for (let index = 0; index < 7; index++) {
    recordRecentRoom('Lucas', `ROOM${index}`, `Sala ${index}`, new Date(start.getTime() + index * 1000))
  }
  recordRecentRoom('Lucas', 'ROOM5', 'Sala atualizada', new Date(start.getTime() + 8000))

  const rooms = getRecentRooms('LUCAS')
  assert.equal(rooms.length, 6)
  assert.equal(rooms[0].code, 'ROOM5')
  assert.equal(rooms[0].name, 'Sala atualizada')
  assert.equal(rooms.some((room) => room.code === 'ROOM0'), false)
  assert.deepEqual(Object.keys(rooms[0]).sort(), ['code', 'name', 'visitedAt'])
})

test('separa histórico por conta e ignora dados inválidos', () => {
  recordRecentRoom('Lucas', 'ABC123', 'Sala pública', new Date('2026-10-19T12:00:00Z'))
  recordRecentRoom('Outra conta', 'DEF456', 'Outra sala', new Date('2026-10-19T12:01:00Z'))
  data.set('loveparty_recent_rooms:lucas', JSON.stringify([{ code: '???', name: 'inválida', visitedAt: 'ontem' }]))

  assert.deepEqual(getRecentRooms('Lucas'), [])
  assert.equal(getRecentRooms('Outra conta')[0].code, 'DEF456')
})

test('preserva salas ao renomear a conta, priorizando a visita mais recente', () => {
  recordRecentRoom('Lucas', 'ABC123', 'Sala antiga', new Date('2026-10-19T12:00:00Z'))
  recordRecentRoom('Lucas', 'DEF456', 'Sala do Lucas', new Date('2026-10-19T12:01:00Z'))
  recordRecentRoom('Lucas Novo', 'ABC123', 'Sala atualizada', new Date('2026-10-19T12:02:00Z'))

  renameRecentRoomsAccount('Lucas', 'Lucas Novo')
  const rooms = getRecentRooms('Lucas Novo')
  assert.deepEqual(rooms.map((room) => room.code), ['ABC123', 'DEF456'])
  assert.equal(rooms[0].name, 'Sala atualizada')
  assert.deepEqual(getRecentRooms('Lucas'), [])
})

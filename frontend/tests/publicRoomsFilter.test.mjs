import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/components/publicRoomsFilter.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
const { matchesMediaFilter, filterAndSortPublicRooms } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('filtro MP4 inclui vídeos carregados do Google Drive', () => {
  assert.equal(matchesMediaFilter('google_drive', 'mp4'), true)
})

test('filtro MP4 continua incluindo arquivos MP4 diretos e exclui YouTube', () => {
  assert.equal(matchesMediaFilter('mp4', 'mp4'), true)
  assert.equal(matchesMediaFilter('youtube', 'mp4'), false)
})

test('filtro Todas inclui salas sem mídia selecionada', () => {
  assert.equal(matchesMediaFilter(null, 'all'), true)
})

test('filtro Vimeo inclui salas Vimeo e exclui outros provedores', () => {
  assert.equal(matchesMediaFilter('vimeo', 'vimeo'), true)
  assert.equal(matchesMediaFilter('youtube', 'vimeo'), false)
  assert.equal(matchesMediaFilter('mp4', 'vimeo'), false)
})

test('busca por nome, mídia ou anfitrião, filtra tocando e ordena por atividade', () => {
  const rooms = [
    { code: 'A', name: 'Sessão calma', host_name: 'Ana', media_title: 'Filme 1', media_provider: 'youtube', online_count: 8, is_playing: false, created_at: '2026-10-18' },
    { code: 'B', name: 'Sessão ativa', host_name: 'Beto', media_title: 'Filme 2', media_provider: 'vimeo', online_count: 3, is_playing: true, created_at: '2026-10-16' },
    { code: 'C', name: 'Outra sala', host_name: 'Caio', media_title: 'Documentário', media_provider: 'mp4', online_count: 2, is_playing: true, created_at: '2026-10-17' },
  ]
  const activity = filterAndSortPublicRooms(rooms, { filter: 'all', query: '', onlyPlaying: true, order: 'activity' })
  assert.deepEqual(activity.map((room) => room.code), ['B', 'C'])
  const search = filterAndSortPublicRooms(rooms, { filter: 'all', query: 'ana', onlyPlaying: false, order: 'recent' })
  assert.deepEqual(search.map((room) => room.code), ['A'])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { schedule, scores, events, validate, parseImport } from '../src/domain.js'

const seed = parseImport(readFileSync(new URL('../importacao/exemplo.json', import.meta.url), 'utf8'))
test('placar do arquivo, datas sem escala e feriados', () => {
  assert.deepEqual(
    scores(seed).map((x) => [x.nome, x.sun, x.sat, x.hol, x.total]),
    [
      ['Hugo', 4, 0, 1, 5],
      ['Leonardo', 4, 0, 0, 4],
      ['Ana', 4, 0, 1, 5],
      ['Felipe', 3, 0, 0, 3],
    ],
  )
  assert.equal(schedule(seed).length, 54)
  assert.equal(schedule(seed).filter((x) => x.off).length, 15)
  assert.equal(seed.feriados.filter((x) => !x.pessoa).length, 9)
})
test('folgas de terça, sexta e quinta, feriados consecutivos e Jean', () => {
  const db = structuredClone(seed)
  const forDate = (d) => schedule(db).find((x) => x.data === d)
  assert.equal(forDate('2026-12-27').off, '2026-12-24')
  assert.equal(forDate('2027-01-03').off, '2026-12-29')
  db.feriados.push({ data: '2026-12-24' })
  assert.equal(forDate('2026-12-27').off, '2026-12-22')
  db.feriados.push({ data: '2026-12-22' })
  assert.equal(forDate('2026-12-27').note, 'Revisar')
  db.plantoes[1].p1 = 'Jean'
  assert.equal(forDate('2026-12-27').note, 'Sem plantão')
})
test('sábado, conflito e calendário com folga avulsa', () => {
  const db = structuredClone(seed)
  db.plantoes.push({ data: '2027-02-06', p1: 'Ana', p2: 'Hugo' })
  db.ferias.push({ pessoa: 'Hugo', inicio: '2027-02-01', fim: '2027-02-06' })
  db.folgas.push({ pessoa: 'Ana', tipo: 'Abono', data: '2027-02-08' })
  assert.equal(schedule(db).filter((x) => x.conflict).length, 2)
  assert.deepEqual(
    scores(db).map((x) => x.sat),
    [1, 0, 1, 0],
  )
  assert.ok(events(db).some(([d, t, s]) => d === '2027-02-08' && t === 1 && s.includes('Abono')))
})
test('regras de férias', () => {
  const db = { ferias: [{ id: 1, inicio: '2027-01-04', fim: '2027-01-06' }] }
  const row = { inicio: '2027-01-06', fim: '2027-01-14', vencimento: '2027-01-11' }
  assert.throws(() => validate('ferias', row, db), /Já há/)
  assert.throws(() => validate('ferias', { ...row, inicio: '2027-01-08' }, db), /segunda/)
  assert.throws(() => validate('ferias', { ...row, inicio: '2027-01-12' }, db), /vencimento/)
  validate('ferias', { ...row, id: 1 }, db)
})

import Papa from 'papaparse'

export const tables = [
  'colaboradores',
  'plantoes',
  'feriados',
  'csc',
  'rodizios',
  'funcoes',
  'ferias',
  'folgas',
  'historico',
]
export const types = ['Banco de Horas', 'Compensação', 'Abono']
export const periods = ['Dia Inteiro', 'Manhã', 'Tarde']
export const roles = ['visualizador', 'editor', 'administrador']
export const dateBR = (value) => (value ? value.split('-').reverse().join('/') : '—')
export const day = (date) => new Date(date + 'T12:00:00Z').getUTCDay()
export function today() {
  const parts = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  return parts.split('/').reverse().join('-')
}
export function add(date, days) {
  const value = new Date(date + 'T12:00:00Z')
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
export function schedule(db) {
  const holidays = new Set(db.feriados.map((x) => x.data))
  return db.plantoes
    .map((row) => {
      const rule = db.colaboradores.find((x) => x.nome === row.p1)?.regra
      const saturday = day(row.data) === 6
      let off = null,
        note = ''
      if (!saturday && row.p1) {
        if (rule === 'sem plantão') note = 'Sem plantão'
        else {
          const order = rule === 'terça' ? [5, 3, 2] : [2, 3, 5]
          off = order.map((n) => add(row.data, -n)).find((d) => !holidays.has(d))
          if (!off) note = 'Revisar'
        }
      }
      const conflict = db.ferias.some(
        (v) =>
          [row.p1, row.p2].includes(v.pessoa) &&
          [off, row.data].some((d) => d && v.inicio <= d && d <= v.fim),
      )
      return { ...row, saturday, off, note, conflict }
    })
    .sort((a, b) => a.data.localeCompare(b.data))
}
export function scores(db) {
  return db.colaboradores
    .filter((p) => p.regra !== 'sem plantão')
    .map(({ nome }) => {
      const sun = db.plantoes.filter((x) => day(x.data) === 0 && x.p1 === nome).length
      const sat = db.plantoes.filter((x) => day(x.data) === 6 && [x.p1, x.p2].includes(nome)).length
      const hol = db.feriados.filter((x) => x.pessoa === nome).length
      return { nome, sun, sat, hol, total: sun + sat + hol }
    })
}
export function events(db) {
  const entries = []
  for (const s of schedule(db)) {
    if (s.off) entries.push([s.off, 1, 'Folga: ' + s.p1])
    entries.push([
      s.data,
      s.saturday ? 2 : 0,
      (s.saturday ? 'Sábado: ' : 'Plantão: ') + ([s.p1, s.p2].filter(Boolean).join(' / ') || 'Definir'),
    ])
  }
  for (const f of db.folgas) entries.push([f.data, 1, 'Folga: ' + f.pessoa + ' (' + f.tipo + ')'])
  for (const h of db.feriados) entries.push([h.data, 3, h.nome + ' (' + (h.pessoa || 'Definir') + ')'])
  return entries
}
export function validate(table, row, db) {
  if (table === 'ferias') {
    if (![1, 2, 3, 4].includes(day(row.inicio)))
      throw Error('Comece as férias de segunda a quinta-feira.')
    if (row.inicio > row.fim) throw Error('O término deve ser igual ou posterior ao início.')
    if (row.inicio > row.vencimento) throw Error('O início ultrapassa o vencimento das férias.')
    if (db.ferias.some((v) => v.id !== row.id && v.inicio <= row.fim && row.inicio <= v.fim))
      throw Error('Já há férias nesse intervalo.')
  }
  if (table === 'plantoes') {
    if (![0, 6].includes(day(row.data))) throw Error('Selecione um sábado ou domingo.')
    if (row.p1 && row.p1 === row.p2) throw Error('Escolha dois plantonistas diferentes.')
    if (day(row.data) === 0 && row.p2) throw Error('O segundo plantonista é exclusivo de sábado.')
  }
  if (
    ['plantoes', 'csc', 'feriados'].includes(table) &&
    db[table].some((x) => x.id !== row.id && x.data === row.data)
  )
    throw Error('Data já cadastrada nesta tabela.')
}
function fromBR(text) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)
  if (!match) throw Error('Data inválida na planilha: ' + text)
  const date = [match[3], match[2].padStart(2, '0'), match[1].padStart(2, '0')].join('-')
  if (add(date, 0) !== date) throw Error('Data inválida: ' + text)
  return date
}
export function parseImport(text) {
  if (text.trimStart().startsWith('{')) {
    const data = JSON.parse(text)
    if (!tables.every((t) => Array.isArray(data[t])))
      throw Error('Use o arquivo planilha.json do projeto.')
    return Object.fromEntries(tables.map((t) => [t, data[t]]))
  }
  const { data, errors } = Papa.parse(text, { transform: (cell) => cell.trim() })
  if (errors.length || data[7]?.[3] !== 'Domingo' || data[7]?.[5] !== 'Colaborador')
    throw Error('Use o CSV da aba Escala 2026, com os cabeçalhos na linha 8.')
  const rows = { colaboradores: [], plantoes: [], feriados: [], csc: [] }
  const person = (name) => (name && name !== 'Definir' ? name : null)
  for (const [i, r] of data.entries()) {
    const n = i + 1
    if (n >= 9 && n <= 75 && r[3] && r[3] !== 'Domingo')
      rows.plantoes.push({ data: fromBR(r[3]), p1: person(r[2]), p2: null })
    if (n >= 77 && n <= 85 && r[1])
      rows.plantoes.push({ data: fromBR(r[1]), p1: person(r[2]), p2: person(r[3]) })
    if (n >= 9 && n <= 13 && r[5])
      rows.colaboradores.push({
        nome: r[5],
        jornada: r[6],
        fim_semana: r[7],
        regra: r[5] === 'Ana' ? 'terça' : r[5] === 'Jean' ? 'sem plantão' : 'sexta',
      })
    if (n >= 9 && n <= 21 && r[9])
      rows.feriados.push({ data: fromBR(r[9]), pessoa: person(r[10]), nome: r[11] })
    if (n >= 91 && r[1]) rows.csc.push({ data: fromBR(r[1]), nome: r[2] })
  }
  return rows
}

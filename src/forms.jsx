import React, { useState } from 'react'
import { X, Trash2, Upload } from 'lucide-react'
import { roles, types, periods, validate, parseImport, day } from './domain'
import { check, client, message, save } from './backend'

const person = ['pessoa', 'Colaborador', 'person']
const date = ['data', 'Data', 'date']
const name = ['nome', 'Nome']
const period = ['periodo', 'Período']
const schemas = {
  colaboradores: [
    'colaborador',
    name,
    ['jornada', 'Dias e jornada'],
    ['fim_semana', 'Sáb. / Dom.'],
    ['regra', 'Preferência de folga', ['sexta', 'terça', 'sem plantão']],
  ],
  plantoes: [
    'plantão',
    date,
    ['p1', 'Plantonista', 'person', true],
    ['p2', 'Segundo plantonista', 'person', true],
  ],
  feriados: ['feriado', date, ['nome', 'Feriado'], ['pessoa', 'Plantonista', 'person', true]],
  csc: ['plantão CSC', date, ['nome', 'Plantonista']],
  rodizios: [
    'rodízio',
    ['semana', 'Semana'],
    ['telegram1', 'Telegram 1', 'person'],
    ['portabilidade', 'Cargo / Portabilidade', 'person'],
    ['telegram2', 'Telegram 2', 'person'],
    ['redmine', 'Cargo / Redmine', 'person'],
  ],
  funcoes: ['função', ['nome', 'Função'], ['descricao', 'Descrição', 'area']],
  ferias: [
    'férias',
    person,
    period,
    ['inicio', 'Data de início', 'date'],
    ['fim', 'Data de fim', 'date'],
    ['vencimento', 'Vencimento das férias', 'date'],
    ['tarefa', 'Tarefa', 'text', true],
  ],
  folgas: [
    'folga',
    date,
    person,
    ['tipo', 'Tipo de folga', types],
    ['periodo', 'Período', periods],
    ['observacoes', 'Observações', 'area', true],
  ],
  perfis: [
    'usuário',
    name,
    ['email', 'E-mail', 'email'],
    ['papel', 'Perfil de acesso', roles],
    ['ativo', 'Conta ativa', 'checkbox'],
  ],
}
export function Modal({ title, children, close, busy }) {
  return (
    <dialog
      open
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) close()
      }}
    >
      <article>
        <header>
          <h2>{title}</h2>
          <button type="button" disabled={busy} aria-label="Fechar" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {children}
      </article>
    </dialog>
  )
}
export function Form({ table, row = {}, db, admin, close, done }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dateValue, setDate] = useState(row.data || '')
  const [title, ...fields] = schemas[table]
  const isUser = table === 'perfis'
  const visible = fields.filter(([k]) => {
    if (k === 'p2') return dateValue && day(dateValue) === 6
    if (k === 'ativo') return row.id
    return !(k === 'email' && row.id)
  })
  async function submit(e, remove = false) {
    e.preventDefault()
    if (busy) return
    if (remove && !confirm('Excluir este registro definitivamente?')) return
    setBusy(true)
    try {
      const values = { id: row.id }
      if (!remove) {
        const data = new FormData(e.currentTarget)
        for (const [k, label, kind, optional] of visible) {
          const value = data.get(k)?.trim()
          if (!optional && kind !== 'checkbox' && !value) throw Error('Preencha ' + label + '.')
          values[k] = kind === 'checkbox' ? data.has(k) : value || null
        }
        if (table === 'plantoes' && day(values.data) === 0) values.p2 = null
        validate(table, values, db)
      }
      await save(table, values, db, remove, row.versao)
      done(remove ? 'Registro excluído.' : isUser && !row.id ? 'Convite enviado.' : 'Alterações salvas.')
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }
  const create = isUser
    ? 'Convidar '
    : ['folgas', 'funcoes'].includes(table)
      ? 'Nova '
      : table === 'ferias'
        ? 'Cadastrar '
        : 'Novo '
  return (
    <Modal title={(row.id ? 'Editar ' : create) + title} close={close} busy={busy}>
      <form onSubmit={submit}>
        {visible.map(([key, label, kind = 'text', optional]) => {
          const options = kind === 'person' ? db.colaboradores.map((x) => x.nome) : kind
          const props = {
            name: key,
            required: !optional && kind !== 'checkbox',
            defaultValue: row[key] ?? '',
          }
          return (
            <label key={key}>
              {label}
              {optional && ' (opcional)'}
              {Array.isArray(options) ? (
                <select {...props}>
                  <option value="">{optional ? 'Definir' : 'Selecione'}</option>
                  {options.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : kind === 'area' ? (
                <textarea {...props} rows={4} />
              ) : kind === 'checkbox' ? (
                <input type="checkbox" name={key} defaultChecked={row.ativo} />
              ) : (
                <input
                  {...props}
                  type={kind}
                  onChange={key === 'data' ? (e) => setDate(e.target.value) : undefined}
                />
              )}
            </label>
          )
        })}
        {table === 'plantoes' && (
          <p>Selecione um domingo ou sábado. A folga de domingo é calculada automaticamente.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          {admin && row.id && !isUser && (
            <button type="button" disabled={busy} className="danger" onClick={(e) => submit(e, true)}>
              <Trash2 size={16} />
              Excluir
            </button>
          )}
          <button type="button" disabled={busy} onClick={close}>
            Cancelar
          </button>
          <button className="primary" disabled={busy}>
            {busy ? 'Salvando…' : isUser && !row.id ? 'Enviar convite' : 'Salvar'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
export function Import({ done, close }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function fileSelected(e) {
    setRows(null)
    setError('')
    const file = e.target.files[0]
    if (!file) return
    try {
      setRows(parseImport(await file.text()))
    } catch (err) {
      setError(message(err))
    }
  }
  async function run() {
    setBusy(true)
    try {
      const count = check(await client.rpc('importar_n2', { dados: rows }))
      done(count + ' registros importados.')
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }
  return (
    <Modal title="Importar planilha" close={close} busy={busy}>
      <p>
        Selecione o arquivo completo <b>importacao/planilha.json</b> ou o CSV da aba Escala 2026. Os
        registros existentes serão preservados.
      </p>
      <input type="file" disabled={busy} accept=".csv,.json" onChange={fileSelected} />
      {rows && (
        <ul>
          {Object.entries(rows).map(([key, list]) => (
            <li key={key}>
              {key} · {list.length}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button className="primary" disabled={!rows || busy} onClick={run}>
          <Upload size={16} />
          {busy ? 'Importando…' : 'Confirmar importação'}
        </button>
      </footer>
    </Modal>
  )
}

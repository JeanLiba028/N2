import { createClient } from '@supabase/supabase-js'
import { tables } from './domain'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const local = import.meta.env.DEV && !url && !key
export const preview = import.meta.env.MODE === 'pages' && !url && !key
export const client = url && key ? createClient(url, key) : null
export const demoUser = { id: 'demo', nome: 'Demonstração', papel: preview ? 'visualizador' : 'administrador', ativo: true }
export function check(result) {
  if (result.error) throw result.error
  return result.data
}
export function message(error) {
  const reasons = {
    23503: 'Há referências entre registros. Confira os colaboradores e os vínculos.',
    23505: 'Este registro já existe.',
    23514: 'Confira os valores e as datas informadas.',
    '23P01': 'Já há férias no intervalo indicado.',
    42501: 'Você não tem permissão para essa ação.',
    PGRST116: 'O registro foi alterado ou você perdeu o acesso. Confira a lista.',
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'Confirme o seu e-mail para entrar.',
    'Failed to fetch': 'Falha de conexão. Tente novamente.',
  }
  return (
    reasons[error.code] ||
    reasons[error.message] ||
    error.message ||
    'Não foi possível concluir a operação.'
  )
}
async function readTable(table) {
  const rows = []
  for (let start = 0; ; start += 500) {
    let query = client
      .from(table)
      .select('*')
      .order('id', { ascending: table !== 'auditoria' })
    const page = check(await query.range(start, start + (table === 'auditoria' ? 99 : 499)))
    rows.push(...page)
    if (page.length < 500) return rows
  }
}
function withIds(seed) {
  return Object.fromEntries(tables.map((t) => [t, seed[t].map((r, i) => ({ ...r, id: t + i }))]))
}

export async function load(userId) {
  if (preview) {
    const example = (await import('../importacao/exemplo.json')).default
    return { profile: demoUser, data: withIds(example) }
  }
  if (import.meta.env.DEV && local) {
    const files = import.meta.glob('../importacao/*.json')
    const readSeed = files['../importacao/planilha.json'] ?? files['../importacao/exemplo.json']
    const seed = (await readSeed()).default
    const data =
      JSON.parse(localStorage.getItem('n2-preview') || 'null') || withIds(seed)
    return { profile: demoUser, data }
  }
  const profile = check(await client.from('perfis').select('*').eq('id', userId).single())
  if (!profile.ativo) return { profile, data: null }
  const names = profile.papel === 'administrador' ? [...tables, 'perfis', 'auditoria'] : tables
  return {
    profile,
    data: Object.fromEntries(await Promise.all(names.map(async (t) => [t, await readTable(t)]))),
  }
}
export async function save(table, row, data, remove, version) {
  const { id, ...fields } = row
  if (local) {
    const copy = structuredClone(data)
    if (!id) copy[table].push({ ...fields, id: crypto.randomUUID() })
    else if (remove) copy[table] = copy[table].filter((x) => x.id !== id)
    else copy[table] = copy[table].map((x) => (x.id === id ? { ...x, ...fields } : x))
    if (table === 'colaboradores' && id) {
      const old = data.colaboradores.find((x) => x.id === id).nome
      for (const t of ['plantoes', 'feriados', 'rodizios', 'ferias', 'folgas']) {
        for (const r of copy[t])
          for (const k of ['p1', 'p2', 'pessoa', 'telegram1', 'telegram2', 'portabilidade', 'redmine']) {
            if (r[k] !== old) continue
            if (remove) throw Error('Colaborador com registros vinculados.')
            r[k] = fields.nome
          }
      }
    }
    localStorage.setItem('n2-preview', JSON.stringify(copy))
    return
  }
  if (table === 'perfis' && !id) {
    const { error } = await client.functions.invoke('convidar', { body: fields })
    if (error)
      throw Error(
        (await error.context?.json?.().catch(() => null))?.message ||
          'Confira a publicação da função de convite.',
      )
    return
  }
  const q = client.from(table)
  const mutation = remove
    ? q.delete().eq('id', id)
    : id
      ? q.update(fields).eq('id', id)
      : q.insert(fields)
  if (id) mutation.eq('versao',version)
  check(await mutation.select('id').single())
}

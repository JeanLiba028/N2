import { createClient } from 'npm:@supabase/supabase-js@2'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}
const reply = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), { status, headers })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply(405, 'Método inválido.')
  const authorization = req.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return reply(401, 'Entre novamente.')
  const url = Deno.env.get('SUPABASE_URL')!
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const {
    data: { user },
  } = await caller.auth.getUser(authorization.slice(7))
  if (!user) return reply(401, 'Sessão expirada.')
  const { data: profile } = await caller.from('perfis').select('ativo,papel').eq('id', user.id).single()
  if (!profile?.ativo || profile.papel !== 'administrador') return reply(403, 'Acesso restrito.')
  const { email, nome, papel } = await req.json().catch(() => ({}))
  if (
    typeof email !== 'string' ||
    !email.includes('@') ||
    typeof nome !== 'string' ||
    !nome.trim() ||
    !['visualizador', 'editor', 'administrador'].includes(papel)
  )
    return reply(400, 'Confira os dados do convite.')
  const server = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const { data, error } = await server.auth.admin.inviteUserByEmail(email.trim())
  if (error || !data.user)
    return reply(400, 'Falha no convite. Confira o e-mail, o SMTP e se a conta já existe.')
  const { error: failed } = await caller
    .from('perfis')
    .update({ nome: nome.trim(), papel, ativo: true })
    .eq('id', data.user.id)
    .select('id')
    .single()
  if (failed) return reply(409, 'Convite enviado. Verifique e ative o perfil em Usuários.')
  return reply(200, 'Convite enviado.')
})

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { CalendarRange, LogOut, Upload, Menu, X, CalendarDays } from 'lucide-react'
import { client, local, preview, load, check, message, demoUser } from './backend'
import { today, dateBR } from './domain'
import { View, pages } from './views'
import { Form, Import } from './forms'
import './styles.css'

function Brand() {
  return (
    <div className="brand">
      <CalendarRange size={24} />
      Gestão <b>N2</b>
    </div>
  )
}
const recovery = /type=(recovery|invite)(&|$)/.test(location.hash)
function Auth({ reset, onDone }) {
  const [forgot, setForgot] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    const { email, password } = Object.fromEntries(new FormData(e.currentTarget))
    setError('')
    setNotice('')
    setBusy(true)
    try {
      if (reset) {
        check(await client.auth.updateUser({ password }))
        onDone()
      } else if (forgot) {
        check(
          await client.auth.resetPasswordForEmail(email, {
            redirectTo: location.origin + location.pathname,
          }),
        )
        setNotice('Se o endereço estiver cadastrado, você receberá um link por e-mail.')
      } else check(await client.auth.signInWithPassword({ email, password }))
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <article>
        <Brand />
        <h1>{reset ? 'Definir senha' : forgot ? 'Recuperar senha' : 'Entrar na sua conta'}</h1>
        {!client ? (
          <p>Configure a URL e a chave pública do Supabase conforme o README e gere o site novamente.</p>
        ) : (
          <form onSubmit={submit}>
            {!reset && (
              <label>
                E-mail
                <input type="email" name="email" autoComplete="email" required />
              </label>
            )}
            {!forgot && (
              <label>
                {reset ? 'Nova senha' : 'Senha'}
                <input
                  name="password"
                  type="password"
                  autoComplete={reset ? 'new-password' : 'current-password'}
                  minLength={reset ? 8 : undefined}
                  required
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            {notice && <p>{notice}</p>}
            <button disabled={busy} className="primary">
              {busy ? 'Aguarde…' : reset ? 'Salvar senha' : forgot ? 'Enviar link' : 'Entrar'}
            </button>
            {!reset && (
              <button
                type="button"
                onClick={() => {
                  setForgot(!forgot)
                  setNotice('')
                  setError('')
                }}
              >
                {forgot ? 'Voltar ao login' : 'Esqueci minha senha'}
              </button>
            )}
          </form>
        )}
      </article>
    </main>
  )
}
function Workspace({ user }) {
  const [state, setState] = useState({})
  const [page, setPage] = useState(0)
  const [now, setNow] = useState(today)
  const [modal, setModal] = useState(null)
  const [menu, setMenu] = useState(false)
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const current = ++sequence.current
    try {
      const fresh = await load(user.id)
      if (current !== sequence.current) return
      setState(fresh)
      setError('')
    } catch (err) {
      if (current === sequence.current) setError(message(err))
    }
  }, [user.id])
  useEffect(() => {
    refresh()
    const sync = () => {
      if (!document.hidden) refresh()
    }
    const clock = setInterval(() => setNow(today()), 30000)
    const fallback = setInterval(sync, 60000)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('online', refresh)
    let timer
    const changed = () => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 180)
    }
    if (local) window.addEventListener('storage', changed)
    const channel = client
      ?.channel('n2-' + user.id)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sincronizacao' }, changed)
      .subscribe((status) => {
        setLive(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') refresh()
      })
    return () => {
      clearTimeout(timer)
      clearInterval(clock)
      clearInterval(fallback)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('online', refresh)
      window.removeEventListener('storage', changed)
      if (channel) client.removeChannel(channel)
    }
  }, [refresh, user.id])
  useEffect(() => {
    const timer = setTimeout(() => setToast(''), 3600)
    return () => clearTimeout(timer)
  }, [toast])
  const { profile, data: db } = state
  const admin = profile?.papel === 'administrador'
  const canWrite = admin || profile?.papel === 'editor'
  const manage = admin && !local
  useEffect(() => {
    setModal(null)
    setPage(0)
  }, [profile?.papel, profile?.ativo])
  const logout = () => client.auth.signOut({ scope: 'local' })
  if (!db)
    return (
      <main className="login">
        <article>
          <Brand />
          <p>
            {error ||
              (profile
                ? 'Seu acesso está desativado. Solicite a ativação ao administrador.'
                : 'Carregando…')}
          </p>
          {error && <button onClick={refresh}>Tentar novamente</button>}
          {client && <button onClick={logout}>Sair</button>}
        </article>
      </main>
    )
  const edit = canWrite ? (table, row) => setModal({ table, row }) : null
  const close = () => setModal(null)
  const done = (text) => {
    close()
    setToast(text)
    refresh()
  }
  const current = !manage && page >= 6 ? 0 : page
  const years = [...new Set(db.plantoes.map((x) => x.data.slice(0, 4)))].sort()
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Brand />
          <button className="menu" aria-label="Menu" onClick={() => setMenu(!menu)}>
            {menu ? <X /> : <Menu />}
          </button>
          <nav className={menu ? 'open' : ''}>
            {pages.slice(0, manage ? 8 : 6).map(([name, Icon], i) => (
              <button
                aria-current={i === current ? 'page' : undefined}
                key={name}
                onClick={() => {
                  setPage(i)
                  setMenu(false)
                }}
              >
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>
          <div className="account">
            <span className={'status ' + (live ? 'live' : '')}>
              {preview ? 'Demonstração' : local ? 'Modo local' : live ? 'Ao vivo' : 'Reconectando'}
            </span>
            {client && (
              <button
                title={profile.email + ' · ' + profile.papel + ' · Sair'}
                aria-label="Sair"
                onClick={logout}
              >
                {profile.nome || profile.email}
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="heading">
          <h1>
            {current === 0 ? 'Painel de plantão' : pages[current][0]}
            {current === 0 && years.length > 0 && (
              <span>
                Escala {years[0]}
                {years.length > 1 ? ' / ' + years.at(-1) : ''}
              </span>
            )}
          </h1>
          <div className="today">
            <CalendarDays size={16} />
            {dateBR(now)}
          </div>
          {manage && current === 0 && (
            <button className="primary" onClick={() => setModal({ import: true })}>
              <Upload size={16} />
              Importar
            </button>
          )}
        </div>
        {error && (
          <p role="alert">
            {error} <button onClick={refresh}>Tentar novamente</button>
          </p>
        )}
        <View {...{ db, edit, profile, now }} page={current} />
      </main>
      {modal &&
        canWrite &&
        (modal.import
          ? manage && <Import {...{ done, close }} />
          : (modal.table !== 'perfis' || manage) && <Form {...{ ...modal, db, admin, done, close }} />)}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
function App() {
  const [user, setUser] = useState(local || preview ? demoUser : client ? undefined : null)
  const [reset, setReset] = useState(recovery)
  useEffect(() => {
    if (!client) return
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setReset(true)
      if (!session) setReset(false)
      setUser(session?.user || null)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  if (user === undefined) return <main className="login">Carregando…</main>
  if (!user || reset) return <Auth reset={reset && !!user} onDone={() => setReset(false)} />
  return <Workspace key={user.id} user={user} />
}
createRoot(document.getElementById('root')).render(<App />)

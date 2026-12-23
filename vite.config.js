import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (Boolean(url) !== Boolean(key))
    throw Error('Preencha a URL e a chave pública juntas em .env.local.')
  if (key && !key.startsWith('sb_publishable_')) {
    let role
    try {
      role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role
    } catch {}
    if (role !== 'anon') throw Error('Use somente uma chave pública publishable ou anon.')
  }
  return {
    base: mode === 'pages' ? '/N2/' : '/',
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (key && id.includes('/node_modules/@supabase/')) return 'supabase'
          },
        },
      },
    },
  }
})

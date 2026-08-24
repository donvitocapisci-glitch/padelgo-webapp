// Crea un único cliente de Supabase compartido por toda la app.
const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.PADELGO_CONFIG;

window.sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

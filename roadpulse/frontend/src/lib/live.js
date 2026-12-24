import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const client = url && key ? createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}) : null;

export function watchHazards(refresh, setLive) {
  let connected = false;
  let stopped = false;
  let debounce;
  const update = () => {
    if (document.hidden || stopped) return;
    clearTimeout(debounce);
    debounce = setTimeout(refresh, 250);
  };
  const channel = client?.channel('map-hazards')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'hazards' }, update)
    .subscribe(status => {
      if (stopped) return;
      connected = status === 'SUBSCRIBED';
      setLive(connected);
      if (connected) update();
    });
  const timer = setInterval(() => { if (!connected) update(); }, 15000);
  document.addEventListener('visibilitychange', update);
  return () => {
    stopped = true;
    clearTimeout(debounce);
    clearInterval(timer);
    document.removeEventListener('visibilitychange', update);
    if (channel) client.removeChannel(channel);
  };
}

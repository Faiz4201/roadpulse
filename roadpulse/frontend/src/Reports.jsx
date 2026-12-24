import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {request} from './lib/api';

function Check({details}) {
  const [result,setResult]=useState('');
  async function check() {
    setResult('Checking photo…');
    try {
      const {classify} = await import('./lib/photo');
      setResult(await classify(details));
    } catch { setResult('Model unavailable. Review the original photo manually.'); }
  }
  return <div className="my-3 text-sm">
    <button className="text-sky-300 underline" disabled={result==='Checking photo…'} onClick={check}>Check photo on this device</button>
    <p className="mt-1 text-slate-300">{result || 'First use downloads a large model. Use Wi-Fi.'}</p>
  </div>;
}

function WorkerPanel() {
  const [status,setStatus]=useState(null), [key,setKey]=useState(''), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const load=()=>request('/admin/worker').then(setStatus).catch(e=>setError(e.message));
  useEffect(()=>{load();const timer=setInterval(load,30000);return ()=>clearInterval(timer)},[]);
  async function pair() {
    if(status?.enabled && !confirm('Generate a new key and disconnect the old worker?')) return;
    setBusy(true);setError('');
    try { const r=await request('/admin/worker/pair',{method:'POST'});setKey(r.key);await load(); }
    catch(e){setError(e.message)} finally{setBusy(false)}
  }
  async function revoke(){if(!confirm('Disconnect the worker? Pending reports will wait.'))return;setBusy(true);try{await request('/admin/worker/revoke',{method:'POST'});setKey('');await load()}catch(e){setError(e.message)}finally{setBusy(false)}}
  return <section className="rounded-2xl border border-sky-500/40 bg-slate-900 p-4 space-y-3">
    <h2 className="font-bold">Local Gemma worker <span className={'ml-2 text-sm '+(status?.online?'text-emerald-300':'text-amber-300')}>{status?.online?'Online':status?.enabled?'Waiting / offline':'Not paired'}</span></h2>
    <p className="text-sm text-slate-300">Your laptop screens live reports with Ollama. Reports wait if the worker is offline. Clear matches publish automatically; unrelated or uncertain photos need a retake.</p>
    {status?.last_seen && <p className="text-xs text-slate-400">Last check: {new Date(status.last_seen).toLocaleString()}</p>}
    <div className="flex flex-wrap gap-2"><button disabled={busy} className="rounded-xl bg-sky-400 text-slate-950 font-semibold px-4 py-3 text-sm" onClick={pair}>Generate worker key</button>{status?.enabled && <button disabled={busy} className="rounded-xl bg-slate-700 px-4 py-3 text-sm" onClick={revoke}>Revoke worker</button>}</div>
    {key && <div className="space-y-2 rounded-xl bg-slate-950 p-3"><p className="text-xs text-amber-200">Copy this key into Start-Worker.cmd. It is shown only once. Do not share it.</p><input readOnly aria-label="Worker pairing key" value={key} className="w-full font-mono text-sm" onFocus={e=>e.target.select()}/><button className="text-sky-300 underline" onClick={()=>navigator.clipboard?.writeText(key).catch(()=>{})}>Copy key</button><button className="ml-4 text-slate-400" onClick={()=>setKey('')}>Hide</button></div>}
    {error && <p role="alert" className="text-rose-300 text-sm">{error}</p>}
  </section>;
}

export default function Reports({admin,user}) {
  const [rows,setRows]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [filter,setFilter]=useState(admin?'pending':'all');
  const load=()=>request(admin?'/admin/queue':'/mine').then(setRows).catch(e=>setError(e.message));
  useEffect(()=>{load();const timer=setInterval(load,15000);return ()=>clearInterval(timer)},[admin]);
  async function review(id,points) {
    setBusy(true);
    try {
      await request('/admin/review/'+id+'?points='+points,{method:'POST'});
      location.reload();
    } catch(e){setError(e.message);setBusy(false)}
  }
  const selected=rows?.filter(r=>filter==='all'||filter===r.state);
  return <section className="max-w-4xl mx-auto p-4 space-y-4">
    <Link to="/" className="text-sky-300 text-sm">← Map</Link>
    <h1 className="font-bold text-2xl">{admin?'Report review':'My reports'}</h1>
    <p className="text-slate-400 text-sm">{user.name} · @{user.username}</p>
    {admin && <><WorkerPanel/><p className="text-sm leading-6 text-slate-300">Manual review is optional. The worker publishes valid photos automatically. Government exports remain limited to human-reviewed hazards.</p></>}
    <div className="flex gap-1 overflow-auto">{['pending','approved','rejected','all'].map(f=><button key={f} onClick={()=>setFilter(f)} className={'capitalize text-xs px-3 py-3 rounded-xl '+(filter===f?'bg-sky-400 text-black':'bg-slate-800')}>{f}</button>)}</div>
    {error && <p role="alert">{error}</p>}
    {selected?.length===0 && <p className="rounded-2xl bg-slate-900 p-6">No reports here yet.</p>}
    {selected?.map(({id,created_at,state,details:d,rp_users,hazard_id,verdict})=><article key={id} className="bg-slate-900 rounded-2xl p-4 space-y-2 break-words">
      <div className="flex justify-between capitalize font-bold">{d.hazard_type}<span className="text-sky-300">{state==='rejected' && verdict?.match!=='unlikely' && verdict ? 'Retake photo' : state}</span></div>
      <p className="text-xs text-slate-400">{new Date(created_at).toLocaleString()} {rp_users && ' · '+rp_users.name+' @'+rp_users.username}</p>
      <a className="block text-sky-300 underline" href={'https://maps.google.com/?q='+d.latitude+','+d.longitude} target="_blank" rel="noreferrer">{d.ward_or_area} {d.city} · {d.latitude.toFixed(5)}, {d.longitude.toFixed(5)}</a>
      <img loading="lazy" className="w-full max-h-80 object-contain bg-black rounded-xl" src={d.raw_image_url} alt={d.hazard_type}/>
      <p>{d.note}</p>
      {state==='pending' && <p className="text-xs text-slate-400">Queued for automatic screening.</p>}
      {verdict && <p className="text-sm text-slate-300">Gemma: {verdict.reason} {state==='rejected' && 'Please submit a new clear photo.'}</p>}
      {hazard_id && <Link className="text-sky-300" to={'/?focus='+hazard_id}>Show on map</Link>}
      {admin && state==='pending' && <><Check details={d}/><div className="grid grid-cols-2 gap-2">{[['Reject',-1],['Approve low',25],['Approve medium',55],['Approve high',85]].map(([label,n])=><button disabled={busy} className="rounded-xl p-3 bg-slate-700 text-sm font-semibold first:text-red-300" key={n} onClick={()=>{if(confirm(label+' for this report?')) review(id,n)}}>{label}</button>)}</div></>}
    </article>)}
  </section>
}

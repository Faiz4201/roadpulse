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

export default function Reports({admin,user}) {
  const [rows,setRows]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [filter,setFilter]=useState(admin?'pending':'all');
  const load=()=>request(admin?'/admin/queue':'/mine').then(setRows).catch(e=>setError(e.message));
  useEffect(()=>{load()},[admin]);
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
    {admin && <p className="text-sm leading-6 text-slate-300">Reject unrelated, unclear or misleading photos. Low means a minor defect, medium means drivers must manoeuvre, and high means an immediate danger or impassable lane. Approval publishes the pin and photo. Nearby matches update the existing priority.</p>}
    <div className="flex gap-1 overflow-auto">{['pending','approved','rejected','all'].map(f=><button key={f} onClick={()=>setFilter(f)} className={'capitalize text-xs px-3 py-3 rounded-xl '+(filter===f?'bg-sky-400 text-black':'bg-slate-800')}>{f}</button>)}</div>
    {error && <p role="alert">{error}</p>}
    {selected?.length===0 && <p className="rounded-2xl bg-slate-900 p-6">No reports here yet.</p>}
    {selected?.map(({id,created_at,state,details:d,rp_users,hazard_id})=><article key={id} className="bg-slate-900 rounded-2xl p-4 space-y-2 break-words">
      <div className="flex justify-between capitalize font-bold">{d.hazard_type}<span className="text-sky-300">{state}</span></div>
      <p className="text-xs text-slate-400">{new Date(created_at).toLocaleString()} {rp_users && ' · '+rp_users.name+' @'+rp_users.username}</p>
      <a className="block text-sky-300 underline" href={'https://maps.google.com/?q='+d.latitude+','+d.longitude} target="_blank" rel="noreferrer">{d.ward_or_area} {d.city} · {d.latitude.toFixed(5)}, {d.longitude.toFixed(5)}</a>
      <img loading="lazy" className="w-full max-h-80 object-contain bg-black rounded-xl" src={d.raw_image_url} alt={d.hazard_type}/>
      <p>{d.note}</p>
      {hazard_id && <Link className="text-sky-300" to={'/?focus='+hazard_id}>Show on map</Link>}
      {admin && state==='pending' && <><Check details={d}/><div className="grid grid-cols-2 gap-2">{[['Reject',-1],['Approve low',25],['Approve medium',55],['Approve high',85]].map(([label,n])=><button disabled={busy} className="rounded-xl p-3 bg-slate-700 text-sm font-semibold first:text-red-300" key={n} onClick={()=>{if(confirm(label+' for this report?')) review(id,n)}}>{label}</button>)}</div></>}
    </article>)}
  </section>
}

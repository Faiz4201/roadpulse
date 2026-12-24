import React, {useEffect, useState} from 'react';
import {BrowserRouter, Link, Navigate, Routes, Route} from 'react-router-dom';
import {MapPinned, LogOut, ArrowRight} from 'lucide-react';
import MapPage from './pages/MapPage';
import MunicipalPage from './pages/MunicipalPage';
import Reports from './Reports';
import {request} from './lib/api';

function Brand() {
  return <span className="inline-flex items-center gap-2 font-black tracking-tight text-xl"><MapPinned className="text-sky-400"/>RoadPulse</span>;
}

function Login({user, onLogin}) {
  const [mode, setMode] = useState(user?.must_change ? 'change' : 'login');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (user) data.username = user.username;
    try {
      onLogin(await request('/auth/'+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}));
    } catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="entry">
    <form className="w-full max-w-sm space-y-5" onSubmit={submit}>
      <Brand/>
      <div className="pt-6">
        <h1 className="text-3xl font-bold tracking-tight">{mode==='register'?'Create your account':mode==='login'?'Sign in':'Set a new password'}</h1>
        <p className="mt-2 text-sm text-slate-300">{mode==='change'?'Replace your temporary admin password to continue.':'See local hazards and report a road problem with a photo.'}</p>
      </div>
      {mode==='register' && <label>Your name<input name="name" required maxLength={60} autoComplete="name"/></label>}
      {mode!=='change' && <label>Username<input name="username" autoCapitalize="none" autoComplete="username" pattern="[A-Za-z0-9_]{3,28}" required placeholder="Letters, numbers or underscores"/></label>}
      <label>{mode==='change'?'New password':'Password'}<input name="password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={10} maxLength={128} placeholder="At least 10 characters"/></label>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      <button disabled={busy} className="flex w-full items-center justify-between rounded-2xl bg-sky-400 p-4 font-bold text-slate-950">{busy?'Please wait…':mode==='login'?'Sign in':mode==='register'?'Create account':'Save password'}<ArrowRight/></button>
      {mode!=='change' && <button type="button" className="w-full py-3 text-sm text-sky-200" onClick={()=>{setMode(mode==='register'?'login':'register');setError('')}}>{mode==='login'?'New here? Create an account':'Already registered? Sign in'}</button>}
    </form>
  </main>;
}

export default function App() {
  const [user,setUser]=useState(undefined);
  useEffect(()=>{request('/me').then(setUser).catch(()=>setUser(null))},[]);
  if(user===undefined) return <div className="entry"><Brand/></div>;
  if(!user || user.must_change) return <Login key={user?.username} user={user} onLogin={setUser}/>;
  return <BrowserRouter>
    <header className="flex h-14 items-center justify-between px-3 border-b border-slate-800 bg-slate-950">
      <Link to="/"><Brand/></Link>
      <div className="flex items-center gap-3 text-sm font-semibold text-sky-200">
        <Link to={user.is_admin?'/admin':'/mine'}>{user.is_admin?'Admin':'My reports'}</Link>
        <button className="p-2" aria-label="Sign out" onClick={async()=>{await request('/logout',{method:'POST'});location.replace('/')}}><LogOut size={19}/></button>
      </div>
    </header>
    <Routes>
      <Route path="/" element={<MapPage admin={user.is_admin}/>}/>
      <Route path="/mine" element={<Reports user={user}/>}/>
      {user.is_admin && <Route path="/admin" element={<><Reports user={user} admin/><MunicipalPage/></>}/>}
      <Route path="*" element={<Navigate to="/" replace/>}/>
    </Routes>
  </BrowserRouter>
}

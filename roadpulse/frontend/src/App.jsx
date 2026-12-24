import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import MapPage from './pages/MapPage';
import ReportPage from './pages/ReportPage';
import MunicipalPage from './pages/MunicipalPage';
import { fetchHealth } from './lib/api';

export default function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetchHealth()
      .then((data) => setHealth(data))
      .catch(() => setHealth({ status: 'offline' }));
  }, []);

  return (
    <BrowserRouter>
      <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
        <Navbar health={health} />
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<MapPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/municipal" element={<MunicipalPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

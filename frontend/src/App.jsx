import { Routes, Route, NavLink } from 'react-router-dom'
import { BedDouble, Activity } from 'lucide-react'
import ReservationPortal from './views/ReservationPortal'
import HealthMonitor from './views/HealthMonitor'

export default function App() {
  const navLinkClass = ({ isActive }) =>
    `flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-stone-800 text-stone-100'
        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900'
    }`

  return (
    <div className="min-h-screen flex flex-col bg-stone-950 text-stone-100 relative selection:bg-amber-500/20 selection:text-amber-300">
      {/* Subtle ambient dusk hotel lighting effect */}
      <div 
        className="fixed inset-0 pointer-events-none z-0" 
        style={{
          background: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(217, 119, 6, 0.07), transparent 70%), radial-gradient(ellipse 60% 40% at 85% 15%, rgba(180, 83, 9, 0.05), transparent 60%)'
        }}
      />
      <header className="border-b border-stone-800/80 bg-stone-950/85 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 bg-amber-500 rounded-md flex items-center justify-center">
              <BedDouble size={15} className="text-stone-950" />
            </div>
            <span className="font-medium text-stone-100 tracking-tight">BookMyStay</span>
          </div>
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              <BedDouble size={16} />
              Reservations
            </NavLink>
            <NavLink to="/monitor" className={navLinkClass}>
              <Activity size={16} />
              Service Health
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<ReservationPortal />} />
          <Route path="/monitor" element={<HealthMonitor />} />
        </Routes>
      </main>
    </div>
  )
}

import { lazy, Suspense, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { BASE, DEMO } from './lib/demo'
import { roleLabel } from './lib/format'
import { useSession, useSignedIn } from './lib/session'
import type { InboxItem, Role, Summary } from './lib/types'
import { useApi } from './lib/useApi'
import { Admin, Audit } from './pages/Admin'
import { CasePage, Database } from './pages/Database'
import { DailyBrief } from './pages/DailyBrief'
import { Dashboard } from './pages/Dashboard'
import { Inbox } from './pages/Inbox'
import { ChangePassword, Login } from './pages/Login'
import { Queue } from './pages/Queue'
import { MyReports, Report } from './pages/Report'
import { Icon } from './ui'

const SignIn = DEMO ? lazy(() => import('./demo/DemoLogin')) : Login
const IncidentMap = lazy(() => import('./map/IncidentMap'))

const home: Record<Role, string> = { GUARD: '/report', COMCEN: '/queue', SSD: '/dashboard', MANAGEMENT: '/dashboard', AUDITOR: '/dashboard', ADMIN: '/admin' }

export default function App() {
  const { user, ready } = useSession()
  if (!ready) return <div className="grid h-full place-items-center text-slate-600">Loading…</div>
  if (!user) return <Suspense><SignIn /></Suspense>
  if (user.mustChangePassword) return <ChangePassword />
  return <Workspace />
}

function Workspace() {
  const { user, reference, signOut } = useSignedIn()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [menu, setMenu] = useState(false)
  const role = user.role
  const leave = async () => {
    await signOut()
    if (DEMO) navigate('/') // Visitors switch roles often; each role starts on its own home screen.
  }
  const caseTeam = role === 'COMCEN' || role === 'SSD'
  const oversight = caseTeam || role === 'MANAGEMENT' || role === 'AUDITOR'
  const queue = useApi<Summary[]>(caseTeam ? '/api/incidents/queue' : null, 15_000)
  const inbox = useApi<InboxItem[]>(user.notificationGroup ? '/api/notifications' : null, 20_000)
  const unread = inbox.data?.filter((n) => !n.acknowledgedAt).length ?? 0

  const links: [string, string, string, boolean, number?][] = [
    ['/report', 'fa-file-circle-plus', role === 'COMCEN' ? 'Hotline intake' : 'New report', role === 'GUARD' || role === 'COMCEN'],
    ['/my-reports', 'fa-clipboard-list', 'My reports', role === 'GUARD'],
    ['/queue', 'fa-headset', 'ComCen queue', caseTeam, queue.data?.length],
    ['/map', 'fa-map-location-dot', 'Incident map', oversight && reference.mapEnabled],
    ['/database', 'fa-database', 'Database', user.caseAccess],
    ['/brief', 'fa-envelope-open-text', 'Daily brief', caseTeam],
    ['/dashboard', 'fa-chart-column', 'Dashboard', oversight],
    ['/inbox', 'fa-bell', 'Alerts', user.notificationGroup !== null, unread],
    ['/admin', 'fa-sliders', 'Administration', role === 'ADMIN' || role === 'SSD'],
    ['/audit', 'fa-list-check', 'Access log', role === 'ADMIN' || role === 'AUDITOR'],
  ]
  const allowed = links.filter((l) => l[3])
  const can = (path: string) => allowed.some(([p]) => p === path)

  return (
    <div className="flex h-dvh flex-col">
      <header className="relative z-[1500] flex h-14 shrink-0 items-center gap-4 bg-navy px-4 text-white no-print">
        <NavLink to={home[role]} className="flex items-center gap-2.5 font-bold"><img src={`${BASE}/icon.svg`} alt="" className="size-8" /><span className="hidden whitespace-nowrap sm:max-xl:block min-[1420px]:block">FAI-SSD Incident Reporting</span></NavLink>
        <button className="ml-auto grid size-10 place-items-center rounded-lg hover:bg-white/10 xl:hidden" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name={menu ? 'fa-xmark' : 'fa-bars'} className="text-lg" /></button>
        <div className={`${menu ? 'flex' : 'hidden'} flex-1 gap-1 max-xl:absolute max-xl:inset-x-0 max-xl:top-14 max-xl:flex-col max-xl:bg-navy max-xl:p-3 max-xl:shadow-xl xl:flex xl:items-center`}>
          <nav className="flex flex-1 gap-1 max-xl:flex-col" onClick={() => setMenu(false)}>
            {allowed.map(([path, icon, label, , count]) => (
              <NavLink key={path} to={path} className={({ isActive }) => `flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-white/15 text-white' : 'text-slate-300 hover:text-white'}`}>
                <Icon name={icon} />{label}{!!count && <span className="rounded-full bg-amber-400 px-1.5 text-xs font-bold tabular-nums text-navy">{count}</span>}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2 text-sm max-xl:border-t max-xl:border-white/15 max-xl:pt-3">
            <NavLink to="/password" onClick={() => setMenu(false)} title="Change password" className="rounded-lg px-2 py-1 text-right leading-tight hover:bg-white/10 max-xl:flex-1 max-xl:text-left"><b className="block whitespace-nowrap">{user.displayName}</b><span className="text-xs text-slate-300">{roleLabel[role]}</span></NavLink>
            <button onClick={leave} className="grid size-10 place-items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white" aria-label="Sign out" title="Sign out"><Icon name="fa-right-from-bracket" /></button>
          </div>
        </div>
      </header>
      {DEMO && <p className="shrink-0 bg-amber-200 px-4 py-1.5 text-center text-sm text-amber-950 no-print"><b>Public demo.</b> Fictional data, kept only in this tab. Do not enter real incidents.</p>}
      <main key={pathname.split('/')[1]} className="min-h-0 flex-1 overflow-y-auto">
        <Suspense fallback={<p className="p-8 text-center text-slate-600">Loading…</p>}>
          <Routes>
            {can('/report') && <Route path="/report" element={<Report />} />}
            {can('/my-reports') && <Route path="/my-reports" element={<MyReports />} />}
            {can('/queue') && <Route path="/queue" element={<Queue />} />}
            {can('/map') && <Route path="/map" element={<IncidentMap />} />}
            {can('/database') && <Route path="/database" element={<Database />} />}
            {(can('/database') || role === 'GUARD') && <Route path="/database/:icn" element={<CasePage />} />}
            {can('/brief') && <Route path="/brief" element={<DailyBrief />} />}
            {can('/dashboard') && <Route path="/dashboard" element={<Dashboard />} />}
            {can('/inbox') && <Route path="/inbox" element={<Inbox />} />}
            {can('/admin') && <Route path="/admin" element={<Admin />} />}
            {can('/audit') && <Route path="/audit" element={<Audit />} />}
            <Route path="/password" element={<ChangePassword />} />
            <Route path="*" element={<Navigate to={home[role]} replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  )
}

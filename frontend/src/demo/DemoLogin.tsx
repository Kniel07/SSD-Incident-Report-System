import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { BASE } from '../lib/demo'
import { roleLabel } from '../lib/format'
import { useSession } from '../lib/session'
import type { Role } from '../lib/types'
import { Icon } from '../ui'

const about: Record<string, string> = {
  guard: 'File a field report from a phone', comcen: 'Verify reports, set severity, take hotline calls', ssd: 'Work cases on the map, update and close them',
  manager: 'Receives alerts from Medium up', gm: 'Management with access to cases', executive: 'Dashboard and district-level map only', dpo: 'Access log and figures', admin: 'Accounts, categories, alert recipients',
}
const icons: Record<Role, string> = { GUARD: 'fa-person-walking', COMCEN: 'fa-headset', SSD: 'fa-shield-halved', MANAGEMENT: 'fa-chart-column', AUDITOR: 'fa-list-check', ADMIN: 'fa-sliders' }

/** The public demo asks for no credentials: visitors pick a role. */
export default function DemoLogin() {
  const { refresh } = useSession()
  const [accounts, setAccounts] = useState<{ username: string; displayName: string; role: Role }[]>([])
  useEffect(() => void api.get<typeof accounts>('/api/demo/accounts').then(setAccounts), [])
  const enter = async (username: string) => {
    await api.post('/api/auth/login', { username })
    await refresh()
  }
  return (
    <main className="min-h-full bg-navy p-4 py-10">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center gap-4 text-white"><img src={`${BASE}/icon.svg`} alt="" className="size-14" /><div><h1 className="text-xl font-bold">Security Incident Reporting</h1><p className="text-slate-300">Prototype demonstration. Choose a role to look around.</p></div></div>
        <ul className="mt-7 grid gap-3 sm:grid-cols-2">
          {accounts.map((a) => (
            <li key={a.username}><button onClick={() => enter(a.username)} className="flex h-full w-full items-center gap-4 rounded-2xl bg-white p-4 text-left hover:bg-teal-50">
              <Icon name={icons[a.role]} className="w-8 text-center text-xl text-teal-700" />
              <span><b className="block text-navy">{a.displayName}</b><span className="block text-sm text-slate-600">{about[a.username] ?? roleLabel[a.role]}</span></span>
            </button></li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-slate-300">All incidents, people and photos are fictional. The demo runs entirely in your browser: nothing is sent anywhere, and closing this tab clears it. Do not enter real incidents.</p>
      </div>
    </main>
  )
}

import { useState, type FormEvent, type ReactNode } from 'react'
import { api, errorText } from '../lib/api'
import { roleLabel, stamp } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Category, GuardCode, Role, User, Zone } from '../lib/types'
import { useApi } from '../lib/useApi'
import { Empty, ErrorNote, Field, Icon, Modal, PageHeader, useToast } from '../ui'

interface Account extends Omit<User, 'mustChangePassword'> { enabled: boolean }
interface Group { code: string; name: string; emails: string }
const ICONS = ['fa-mask', 'fa-car-burst', 'fa-person-walking-dashed-line-arrow-right', 'fa-fire', 'fa-kit-medical', 'fa-hammer', 'fa-users-slash', 'fa-triangle-exclamation', 'fa-dog', 'fa-box-open', 'fa-bolt', 'fa-water', 'fa-person-circle-question', 'fa-bomb', 'fa-shield-halved']

export function Admin() {
  const { user, reference, refresh } = useSignedIn()
  const isAdmin = user.role === 'ADMIN'
  const [tab, setTab] = useState(isAdmin ? 'Accounts' : 'Categories')
  const accounts = useApi<Account[]>(isAdmin ? '/api/admin/users' : null)
  const groups = useApi<Group[]>('/api/reference/notification-groups')
  const [edit, setEdit] = useState<{ kind: 'account'; item?: Account } | { kind: 'category'; item?: Category } | { kind: 'zone'; item?: Zone } | { kind: 'code'; item?: GuardCode } | { kind: 'group'; item: Group } | null>(null)
  const saved = () => { setEdit(null); refresh(); accounts.reload(); groups.reload() }
  const row = (key: string | number, title: ReactNode, detail: ReactNode, active: boolean, open: () => void) => (
    <li key={key}><button onClick={open} className="flex w-full items-center gap-4 px-5 py-3.5 text-left hover:bg-slate-50"><span className={`min-w-0 flex-1 ${active ? '' : 'opacity-50'}`}><b className="block text-navy">{title}</b><span className="block truncate text-sm text-slate-600">{detail}</span></span>{!active && <span className="text-sm text-slate-600">Inactive</span>}<Icon name="fa-pen" className="text-slate-400" /></button></li>
  )
  return (
    <div className="mx-auto max-w-4xl p-4">
      <PageHeader title="Administration">
        {tab === 'Accounts' && <button className="btn-primary" onClick={() => setEdit({ kind: 'account' })}><Icon name="fa-plus" />New account</button>}
        {tab === 'Categories' && <button className="btn-primary" onClick={() => setEdit({ kind: 'category' })}><Icon name="fa-plus" />New category</button>}
        {tab === 'Guard code names' && <button className="btn-primary" onClick={() => setEdit({ kind: 'code' })}><Icon name="fa-plus" />New code name</button>}
        {tab === 'Locations' && <button className="btn-primary" onClick={() => setEdit({ kind: 'zone' })}><Icon name="fa-plus" />New location</button>}
      </PageHeader>
      <div className="mb-3 flex gap-1 overflow-x-auto">{[...(isAdmin ? ['Accounts'] : []), 'Categories', 'Guard code names', 'Locations', 'Alert recipients'].map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold ${tab === t ? 'bg-navy text-white' : 'text-slate-700 hover:bg-slate-200'}`}>{t}</button>)}</div>
      <ErrorNote>{accounts.error ?? groups.error}</ErrorNote>
      <ul className="card divide-y divide-slate-100 overflow-hidden">
        {tab === 'Accounts' && accounts.data?.map((a) => row(a.id, a.displayName, `${a.username}, ${roleLabel[a.role]}${a.caseAccess ? ', case access' : ''}`, a.enabled, () => setEdit({ kind: 'account', item: a })))}
        {tab === 'Categories' && reference.categories.map((c) => row(c.id, <><Icon name={c.icon} className="mr-2" />{c.name}</>, c.subcategories.join(', ') || 'No subcategories', c.active, () => setEdit({ kind: 'category', item: c })))}
        {tab === 'Guard code names' && reference.guardCodes.map((g) => row(g.id, g.name, 'Roving guard', g.active, () => setEdit({ kind: 'code', item: g })))}
        {tab === 'Locations' && reference.zones.map((z) => row(z.id, z.name, `${z.latitude.toFixed(4)}, ${z.longitude.toFixed(4)}`, z.active, () => setEdit({ kind: 'zone', item: z })))}
        {tab === 'Alert recipients' && groups.data?.map((g) => row(g.code, g.name, g.emails, true, () => setEdit({ kind: 'group', item: g })))}
      </ul>
      {edit?.kind === 'account' && <Editor title={edit.item ? 'Edit account' : 'New account'} path="/api/admin/users" id={edit.item?.id} onClose={() => setEdit(null)} onSaved={saved}
        read={(f) => ({ username: f.get('username'), displayName: f.get('displayName'), role: f.get('role'), employer: f.get('employer'), notificationGroup: f.get('notificationGroup'), caseAccess: f.has('caseAccess'), enabled: f.has('enabled'), temporaryPassword: f.get('temporaryPassword') || null })}>
        <Field label="Username" required><input name="username" className="input" required readOnly={!!edit.item} defaultValue={edit.item?.username} pattern="[A-Za-z0-9._\-]{3,60}" /></Field>
        <Field label="Full name" required><input name="displayName" className="input" required defaultValue={edit.item?.displayName} /></Field>
        <Field label="Role" required><select name="role" className="input" defaultValue={edit.item?.role ?? 'GUARD'}>{(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}</select></Field>
        <Field label="Employer or agency" hint="Shown on the guard's reports, who cannot change it"><input name="employer" className="input" defaultValue={edit.item?.employer ?? ''} /></Field>
        <Field label="Receives alerts as"><select name="notificationGroup" className="input" defaultValue={edit.item?.notificationGroup ?? ''}><option value="">No alerts</option>{groups.data?.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}</select></Field>
        <Field label={edit.item ? 'Reset password' : 'Temporary password'} required={!edit.item} hint="At least 10 characters. The user must change it at the next sign-in."><input name="temporaryPassword" className="input" minLength={10} maxLength={72} required={!edit.item} autoComplete="off" /></Field>
        <Toggle name="caseAccess" on={edit.item?.caseAccess ?? false} label="May open case details and exact map locations (management and audit roles only)" />
        <Toggle name="enabled" on={edit.item?.enabled ?? true} label="Account is active" />
      </Editor>}
      {edit?.kind === 'category' && <Editor title={edit.item ? 'Edit category' : 'New category'} path="/api/reference/categories" id={edit.item?.id} onClose={() => setEdit(null)} onSaved={saved}
        read={(f) => ({ name: f.get('name'), icon: f.get('icon'), color: f.get('color'), active: f.has('active'), subcategories: String(f.get('subcategories')).split('\n').map((s) => s.trim()).filter(Boolean) })}>
        <Field label="Name" required><input name="name" className="input" required maxLength={80} defaultValue={edit.item?.name} /></Field>
        <fieldset><legend className="mb-1 text-sm font-semibold text-slate-700">Map icon</legend><div className="flex flex-wrap gap-2">{[...new Set([edit.item?.icon ?? ICONS[7], ...ICONS])].map((i, n) => <label key={i} className="grid size-11 cursor-pointer place-items-center rounded-xl border border-slate-300 has-checked:border-navy has-checked:bg-navy has-checked:text-white has-focus-visible:outline-2"><input type="radio" name="icon" value={i} defaultChecked={n === 0} className="sr-only" aria-label={i.slice(3).replaceAll('-', ' ')} /><Icon name={i} /></label>)}</div></fieldset>
        <Field label="Icon colour"><input name="color" type="color" className="h-10 w-20" defaultValue={edit.item?.color ?? '#0D9488'} /></Field>
        <Field label="Subcategories" hint="One per line"><textarea name="subcategories" rows={4} className="input" defaultValue={edit.item?.subcategories.join('\n')} /></Field>
        <Toggle name="active" on={edit.item?.active ?? true} label="Offer this category on new reports" />
      </Editor>}
      {edit?.kind === 'code' && <Editor title={edit.item ? 'Edit code name' : 'New code name'} path="/api/reference/guard-codes" id={edit.item?.id} onClose={() => setEdit(null)} onSaved={saved} read={(f) => ({ name: f.get('name'), active: f.has('active') })}>
        <Field label="Code name" required hint="As used on the radio. Reports already filed keep the old name"><input name="name" className="input" required maxLength={80} defaultValue={edit.item?.name} /></Field>
        <Toggle name="active" on={edit.item?.active ?? true} label="Offer this code name on new reports" />
      </Editor>}
      {edit?.kind === 'zone' && <Editor title={edit.item ? 'Edit location' : 'New location'} path="/api/reference/zones" id={edit.item?.id} onClose={() => setEdit(null)} onSaved={saved}
        read={(f) => ({ name: f.get('name'), latitude: Number(f.get('latitude')), longitude: Number(f.get('longitude')), active: f.has('active') })}>
        <Field label="Name" required><input name="name" className="input" required maxLength={80} defaultValue={edit.item?.name} /></Field>
        <div className="grid grid-cols-2 gap-4"><Field label="Latitude" required><input name="latitude" type="number" step="any" min={14.4} max={14.44} className="input" required defaultValue={edit.item?.latitude ?? 14.417} /></Field><Field label="Longitude" required><input name="longitude" type="number" step="any" min={121.02} max={121.06} className="input" required defaultValue={edit.item?.longitude ?? 121.0385} /></Field></div>
        <p className="text-sm text-slate-600">The point is used for incidents without a pin. District outlines come from the base map file.</p>
        <Toggle name="active" on={edit.item?.active ?? true} label="Offer this location on new reports" />
      </Editor>}
      {edit?.kind === 'group' && <Editor title={edit.item.name} path="/api/reference/notification-groups" id={edit.item.code} onClose={() => setEdit(null)} onSaved={saved} read={(f) => ({ emails: f.get('emails') })}>
        <Field label="Role mailboxes" required hint="Separate several addresses with commas"><textarea name="emails" className="input" rows={3} required defaultValue={edit.item.emails} /></Field>
      </Editor>}
    </div>
  )
}

const Toggle = ({ name, on, label }: { name: string; on: boolean; label: string }) => <label className="flex items-start gap-2 text-sm"><input type="checkbox" name={name} defaultChecked={on} className="mt-0.5 size-4 accent-teal-700" />{label}</label>

function Editor({ title, path, id, read, onClose, onSaved, children }: { title: string; path: string; id?: number | string; read: (f: FormData) => object; onClose: () => void; onSaved: () => void; children: ReactNode }) {
  const toast = useToast()
  const [error, setError] = useState('')
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    try {
      const body = read(new FormData(e.currentTarget))
      await (id === undefined ? api.post(path, body) : api.put(`${path}/${id}`, body))
      toast('Saved')
      onSaved()
    } catch (err) {
      setError(errorText(err))
    }
  }
  return <Modal title={title} onClose={onClose}><form onSubmit={submit} className="space-y-4">{children}<ErrorNote>{error}</ErrorNote><div className="flex justify-end gap-2"><button type="button" className="btn-plain" onClick={onClose}>Cancel</button><button className="btn-primary">Save</button></div></form></Modal>
}

export function Audit() {
  const [q, setQ] = useState('')
  const { data, error } = useApi<{ id: number; at: string; username: string; action: string; target: string | null; ip: string | null }[]>(`/api/audit/access-log?q=${encodeURIComponent(q)}`, 30_000)
  return (
    <div className="mx-auto max-w-5xl p-4">
      <PageHeader title="Access log"><input type="search" aria-label="Search the log" placeholder="Search user, action or ICN" className="input w-64" value={q} onChange={(e) => setQ(e.target.value)} /></PageHeader>
      <ErrorNote>{error}</ErrorNote>
      <div className="card overflow-x-auto"><table className="w-full min-w-[44rem] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{['Time', 'User', 'Action', 'Target', 'Address'].map((h) => <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{data?.map((e) => <tr key={e.id}><td className="whitespace-nowrap px-4 py-2 tabular-nums">{stamp(e.at)}</td><td className="px-4 py-2 font-semibold">{e.username}</td><td className="px-4 py-2">{e.action.replaceAll('_', ' ').toLowerCase()}</td><td className="px-4 py-2">{e.target}</td><td className="px-4 py-2 font-mono text-xs">{e.ip}</td></tr>)}</tbody></table>
        {data?.length === 0 && <Empty icon="fa-list">No entries match.</Empty>}</div>
      <p className="mt-2 text-sm text-slate-600">Showing the latest 300 matching entries.</p>
    </div>
  )
}

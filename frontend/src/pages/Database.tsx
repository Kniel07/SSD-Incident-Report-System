import { useDeferredValue, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { CaseDialog } from '../cases/CaseDialogs'
import CaseRecord from '../cases/CaseRecord'
import { query } from '../lib/api'
import { dateTime, SEVERITIES, severityLabel, STATUSES, statusLabel } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Case, Summary } from '../lib/types'
import { useApi } from '../lib/useApi'
import { Empty, ErrorNote, Icon, PageHeader, SeverityBadge, StatusBadge } from '../ui'

const none = { q: '', categoryId: '', severity: '', status: '', zoneId: '', from: '', to: '', overdue: false }
const SIZE = 25

export function Database() {
  const { reference } = useSignedIn()
  const navigate = useNavigate()
  const [filter, setFilter] = useState(none)
  const [page, setPage] = useState(0)
  const q = useDeferredValue(filter.q)
  const { data, error } = useApi<{ items: Summary[]; total: number }>(`/api/incidents${query({ ...filter, q, page, size: SIZE })}`, 30_000)
  const set = (change: Partial<typeof none>) => { setFilter((f) => ({ ...f, ...change })); setPage(0) }
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / SIZE))

  return (
    <div className="mx-auto max-w-7xl p-4">
      <PageHeader title="Incident database"><span className="text-sm text-slate-600">{data?.total ?? 0} verified records</span></PageHeader>
      <div className="card mb-3 grid grid-cols-2 gap-2 p-3 md:grid-cols-4 xl:grid-cols-8">
        <input type="search" aria-label="Search" placeholder="Search ICN, place, guard, text" className="input col-span-2" value={filter.q} onChange={(e) => set({ q: e.target.value })} />
        <select aria-label="Category" className="input" value={filter.categoryId} onChange={(e) => set({ categoryId: e.target.value })}><option value="">All categories</option>{reference.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select aria-label="Severity" className="input" value={filter.severity} onChange={(e) => set({ severity: e.target.value })}><option value="">All severities</option>{SEVERITIES.map((s) => <option key={s} value={s}>{severityLabel[s]}</option>)}</select>
        <select aria-label="Status" className="input" value={filter.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}</select>
        <select aria-label="District" className="input" value={filter.zoneId} onChange={(e) => set({ zoneId: e.target.value })}><option value="">All districts</option>{reference.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
        <input type="date" aria-label="From date" className="input" value={filter.from} onChange={(e) => set({ from: e.target.value })} />
        <input type="date" aria-label="To date" className="input" value={filter.to} onChange={(e) => set({ to: e.target.value })} />
        <div className="col-span-full flex items-center justify-between text-sm"><label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-teal-700" checked={filter.overdue} onChange={(e) => set({ overdue: e.target.checked })} />Overdue follow-up only</label>
          <button className="font-semibold text-teal-800 hover:underline" onClick={() => set(none)}>Clear filters</button></div>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[58rem] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600"><tr>{['ICN', 'Incident time', 'Category', 'Severity', 'Location', 'Duty guard', 'Status', 'Last update'].map((h) => <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((s) => (
              <tr key={s.icn} onClick={() => navigate(`/database/${s.icn}`)} className="cursor-pointer hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-3"><Link to={`/database/${s.icn}`} onClick={(e) => e.stopPropagation()} className="font-mono font-semibold text-navy underline-offset-2 hover:underline">{s.icn}</Link></td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{dateTime(s.occurredAt)}</td>
                <td className="px-4 py-3 font-semibold">{s.category.name}</td><td className="px-4 py-3"><SeverityBadge value={s.severity} /></td>
                <td className="max-w-60 px-4 py-3"><div className="font-medium">{s.zone}</div><div className="truncate text-slate-500">{s.locationText}</div></td>
                <td className="whitespace-nowrap px-4 py-3">{s.dutyGuardName}</td>
                <td className="px-4 py-3"><StatusBadge value={s.status} />{s.recordStatus === 'CLOSED' && <span className="mt-1 block text-xs text-slate-500">Record closed</span>}{s.overdue && <span className="mt-1 block text-xs font-semibold text-crimson">Overdue</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">{dateTime(s.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.items.length === 0 && <Empty icon="fa-folder-open">No records match these filters.</Empty>}
      </div>
      {pages > 1 && <nav aria-label="Pages" className="mt-3 flex items-center justify-end gap-3 text-sm"><button className="btn-plain" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span className="tabular-nums">Page {page + 1} of {pages}</span><button className="btn-plain" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></nav>}
    </div>
  )
}

export function CasePage() {
  const { icn } = useParams()
  const { user } = useSignedIn()
  const navigate = useNavigate()
  const { data, error, setData } = useApi<Case>(`/api/incidents/${icn}`)
  const [answering, setAnswering] = useState(false)
  return (
    <div className="mx-auto max-w-4xl p-4">
      <div className="mb-4 flex justify-between no-print"><button className="btn-plain" onClick={() => (history.length > 1 ? navigate(-1) : navigate(user.role === 'GUARD' ? '/my-reports' : '/database'))}><Icon name="fa-arrow-left" />Back</button>{user.role !== 'GUARD' && <button className="btn-plain" onClick={() => window.print()}><Icon name="fa-print" />Print</button>}</div>
      <ErrorNote>{error}</ErrorNote>
      {data && <div className="print-sheet"><CaseRecord data={data} onChange={setData}>
        {user.role === 'GUARD' && data.summary.recordStatus === 'PENDING_CLARIFICATION' && <button className="btn-teal w-full py-3" onClick={() => setAnswering(true)}>Answer ComCen</button>}
      </CaseRecord></div>}
      {answering && data && <CaseDialog action="answer" data={data} onClose={() => setAnswering(false)} onDone={(c) => { setAnswering(false); setData(c) }} />}
    </div>
  )
}

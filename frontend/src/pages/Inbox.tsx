import { Link } from 'react-router'
import { api, errorText } from '../lib/api'
import { ago, dateTime, triggerLabel } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { InboxItem } from '../lib/types'
import { useApi } from '../lib/useApi'
import { Empty, ErrorNote, Icon, PageHeader, SeverityBadge, useToast } from '../ui'

export function Inbox() {
  const { user } = useSignedIn()
  const toast = useToast()
  const { data, error, reload } = useApi<InboxItem[]>('/api/notifications', 20_000)
  const acknowledge = async (item: InboxItem) => {
    try {
      await api.post(`/api/notifications/${item.id}/acknowledge`)
      toast(`${item.icn} acknowledged`)
      reload()
    } catch (e) {
      toast(errorText(e))
    }
  }
  return (
    <div className="mx-auto max-w-3xl p-4">
      <PageHeader title="Alerts for your role" />
      <ErrorNote>{error}</ErrorNote>
      {data?.length === 0 && <div className="card"><Empty icon="fa-bell">No alerts have been sent to your role.</Empty></div>}
      <ul className="space-y-2">
        {data?.map((n) => (
          <li key={n.id} className={`card flex flex-wrap items-center gap-4 p-4 ${n.acknowledgedAt ? '' : 'border-l-4 border-l-amber-500'}`}>
            <Icon name={n.icon} className="w-8 text-center text-xl text-slate-500" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><b className="text-navy">{n.category}</b><SeverityBadge value={n.severity} /></div>
              <div className="text-sm text-slate-600">{user.caseAccess ? <Link className="font-mono font-semibold text-teal-800 underline" to={`/database/${n.icn}`}>{n.icn}</Link> : <span className="font-mono">{n.icn}</span>}, {n.zone}, {ago(n.createdAt)}</div>
              <div className="text-sm text-slate-600">{triggerLabel[n.trigger]}</div>
            </div>
            {n.acknowledgedAt ? <span className="text-sm text-slate-600"><Icon name="fa-check" className="mr-1 text-teal-700" />{n.acknowledgedBy}, {dateTime(n.acknowledgedAt)}</span>
              : <button className="btn-teal" onClick={() => acknowledge(n)}>Acknowledge</button>}
          </li>
        ))}
      </ul>
    </div>
  )
}

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { date, dateTime, duration, eventLabel, fileSize, readable, stamp, triggerLabel } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Case, CaseAlert, CaseEvent } from '../lib/types'
import { Icon, RecordBadge, SeverityBadge, StatusBadge } from '../ui'
import { CaseDialog, type CaseAction } from './CaseDialogs'
import { fileUrl, isImage } from './files'

/** The full case file: facts, evidence, alerts and audit trail, with the actions this role may take. */
export default function CaseRecord({ data: c, onChange, children }: { data: Case; onChange: (c: Case) => void; children?: ReactNode }) {
  const { user, reference } = useSignedIn()
  const [action, setAction] = useState<CaseAction | null>(null)
  const s = c.summary
  const caseTeam = user.role === 'COMCEN' || user.role === 'SSD'
  const verified = s.recordStatus === 'VERIFIED'
  const actions: [CaseAction, string, string, boolean][] = [
    ['status', 'fa-arrows-rotate', 'Update status', caseTeam && verified],
    ['followUp', 'fa-user-clock', 'Assign follow-up', caseTeam && verified],
    ['severity', 'fa-gauge-high', 'Revise severity', user.role === 'COMCEN' && verified],
    ['note', 'fa-comment-medical', 'Add note', caseTeam],
    ['correct', 'fa-pen', 'Correct record', caseTeam && s.recordStatus !== 'CLOSED' && s.recordStatus !== 'DUPLICATE'],
    ['close', 'fa-box-archive', 'Close', user.role === 'SSD' && verified && s.status !== 'OPEN' && s.status !== 'PENDING'],
    ['reopen', 'fa-rotate-left', 'Reopen', user.role === 'SSD' && s.recordStatus === 'CLOSED'],
  ]
  const available = actions.filter(([, , , allowed]) => allowed)

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-sm font-semibold text-slate-600">{s.icn}</div>
          <h2 className="text-lg font-bold text-navy"><Icon name={s.category.icon} className="mr-2 text-teal-700" />{s.category.name}{c.subcategory && <span className="font-medium text-slate-600">, {c.subcategory}</span>}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2"><SeverityBadge value={s.severity} /><StatusBadge value={s.status} /><RecordBadge value={s.recordStatus} /></div>
      </header>

      {c.lateEntryReason && <Banner icon="fa-clock-rotate-left">Late entry: {c.lateEntryReason}. The incident time and the actual entry time are both kept.</Banner>}
      {s.recordStatus === 'PENDING_CLARIFICATION' && <Banner icon="fa-circle-question">Waiting for clarification: {c.clarificationRequest}</Banner>}
      {c.duplicateOfIcn && <Banner icon="fa-link">Linked to the original report <Link className="font-semibold underline" to={`/database/${c.duplicateOfIcn}`}>{c.duplicateOfIcn}</Link></Banner>}
      {s.overdue && <Banner icon="fa-triangle-exclamation">Follow-up was due {s.dueDate && date(s.dueDate)}.</Banner>}

      {children}

      {available.length > 0 && (
        <div className="flex flex-wrap gap-2 no-print">
          {available.map(([id, icon, label], i) => <button key={id} className={i === 0 && id === 'status' ? 'btn-teal' : 'btn-plain'} onClick={() => setAction(id)}><Icon name={icon} />{label}</button>)}
        </div>
      )}

      <dl className="grid gap-x-6 gap-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <Fact label="Incident time">{dateTime(s.occurredAt)}{c.occurredApproximate && ' (approximate)'}</Fact>
        <Fact label="Reported by">{s.dutyGuardName}, {c.guardCode}{c.employer && <span className="block text-slate-600">{c.employer}</span>}</Fact>
        <Fact label="Location">{s.locationText}<span className="block text-slate-600">{s.zone}{c.latitude === null ? ', district only' : c.locationConfidence === 'APPROXIMATE' ? ', approximate pin' : ', pinned'}
          {c.latitude !== null && user.caseAccess && reference.mapEnabled && s.recordStatus !== 'DUPLICATE' && <> <Link className="font-semibold text-teal-800 underline" to={`/map?icn=${s.icn}`}>Show on map</Link></>}</span></Fact>
        <Fact label="Intake">{s.channel === 'COMCEN_HOTLINE' ? `ComCen hotline: ${c.callerName}${c.callerDepartment ? `, ${c.callerDepartment}` : ''}` : 'Field patrol'}</Fact>
        <Fact label="Description" wide>{c.description}</Fact>
        <Fact label="Suspect (as reported)">{c.suspect}</Fact>
        <Fact label="Victim (as reported)">{c.victim}</Fact>
        <Fact label="Witness (as reported)">{c.witness}</Fact>
        <Fact label="Responders">{c.responders}</Fact>
        <Fact label="Action taken" wide>{c.actionTaken}</Fact>
        {c.actionOwner && <Fact label="Follow-up owner">{c.actionOwner}{s.dueDate && `, due ${date(s.dueDate)}`}</Fact>}
        {(c.referralAgency || c.referralReference) && <Fact label="Referral">{[c.referralAgency, c.referralReference].filter(Boolean).join(', ')}</Fact>}
        {c.significant !== null && <Fact label="Significant report">{c.significant ? 'Yes' : 'No'}</Fact>}
        {c.reviewerRemarks && <Fact label="ComCen remarks">{c.reviewerRemarks}</Fact>}
        {c.closureBasis && <Fact label="Closure basis">{c.closureBasis}</Fact>}
      </dl>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stamp label="Submitted" at={s.submittedAt} />
        <Stamp label="Approved" at={c.approvedAt} extra={c.approvedAt ? `${duration(Math.round((+new Date(c.approvedAt) - +new Date(s.submittedAt)) / 1000))} to review, ${c.approvalShift === 'DAY' ? 'day' : 'night'} shift` : undefined} />
        <Stamp label="Last update" at={s.updatedAt} />
        <Stamp label="Closed" at={c.closedAt} />
      </div>

      {c.alerts.length > 0 && <Alerts alerts={c.alerts} />}

      <section>
        <h3 className="mb-3 font-bold text-navy">History and evidence</h3>
        <ol className="space-y-4 border-l-2 border-slate-200 pl-5">{c.events.map((e) => <Entry key={e.id} event={e} icn={s.icn} />)}</ol>
      </section>

      {action && <CaseDialog action={action} data={c} onClose={() => setAction(null)} onDone={(next) => { setAction(null); onChange(next) }} />}
    </div>
  )
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return <div className={wide ? 'sm:col-span-2' : ''}><dt className="text-sm text-slate-500">{label}</dt><dd className="whitespace-pre-line break-words text-sm font-medium text-slate-900">{children}</dd></div>
}
function Banner({ icon, children }: { icon: string; children: ReactNode }) {
  return <div className="flex gap-2.5 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-950 ring-1 ring-amber-200"><Icon name={icon} className="mt-0.5" /><div>{children}</div></div>
}
function Stamp({ label, at, extra }: { label: string; at: string | null; extra?: string }) {
  return <div className="rounded-xl bg-slate-100 px-3 py-2.5"><div className="text-xs text-slate-600">{label}</div><div className="text-sm font-semibold tabular-nums text-slate-900">{at ? stamp(at) : 'Not yet'}</div>{extra && <div className="text-xs text-slate-600">{extra}</div>}</div>
}

const delivery = { QUEUED: 'Queued', SENT: 'E-mail sent', FAILED: 'E-mail failed', MAIL_DISABLED: 'In-app only' }
function Alerts({ alerts }: { alerts: CaseAlert[] }) {
  return (
    <section>
      <h3 className="mb-3 font-bold text-navy">Alerts</h3>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-2 font-semibold">Role</th><th className="px-4 py-2 font-semibold">Reason</th><th className="px-4 py-2 font-semibold">Delivery</th><th className="px-4 py-2 font-semibold">Acknowledged</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {alerts.map((a) => (
              <tr key={a.id}><td className="px-4 py-2 font-semibold">{a.group}</td><td className="px-4 py-2">{triggerLabel[a.trigger]}</td>
                <td className={`px-4 py-2 ${a.delivery === 'FAILED' ? 'font-semibold text-crimson' : ''}`}>{delivery[a.delivery]}</td>
                <td className="px-4 py-2">{a.acknowledgedAt ? `${a.acknowledgedBy}, ${dateTime(a.acknowledgedAt)}` : <span className="text-amber-800">Not yet{a.ackDueAt && `, due ${dateTime(a.ackDueAt)}`}</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Entry({ event: e, icn }: { event: CaseEvent; icn: string }) {
  return (
    <li className="relative">
      <span className="absolute -left-[27px] top-1.5 size-3 rounded-full border-2 border-white bg-teal-600" />
      <div className="flex flex-wrap justify-between gap-x-4 text-sm"><b className="text-slate-900">{eventLabel[e.type]}{e.field && `: ${e.field}`}</b><time className="tabular-nums text-slate-600">{stamp(e.at)}</time></div>
      <div className="text-xs text-slate-500">{e.actor}{e.shift && `, ${e.shift === 'DAY' ? 'day' : 'night'} shift`}</div>
      {(e.from || (e.to && e.type !== 'SUBMITTED')) && <p className="mt-1 text-sm text-slate-700">{e.from && <><s className="text-slate-500">{readable(e.from)}</s> <Icon name="fa-arrow-right" className="mx-1 text-xs text-slate-400" /></>}{readable(e.to)}</p>}
      {e.note && <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{e.note}</p>}
      {e.files.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {e.files.map((f) => (
            <li key={f.id}>
              <a href={fileUrl(icn, f.id, isImage(f))} target={isImage(f) ? '_blank' : undefined} rel="noreferrer" title={`SHA-256 ${f.sha256}\nCustodian: ${f.custodian}`} className="block w-44 overflow-hidden rounded-xl border border-slate-200 bg-white text-xs hover:border-teal-600">
                {isImage(f) ? <img src={fileUrl(icn, f.id, true)} alt="" loading="lazy" className="h-24 w-full object-cover" /> : <span className="grid h-24 place-items-center bg-slate-50 text-2xl text-slate-400"><Icon name={f.contentType.startsWith('video') ? 'fa-film' : 'fa-file-lines'} /></span>}
                <span className="block truncate px-2 pt-1.5 font-semibold text-slate-800">{f.name}</span><span className="block px-2 pb-1.5 text-slate-500">{fileSize(f.sizeBytes)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

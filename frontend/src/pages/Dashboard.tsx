import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BriefTable, copyRich, loadRows, longDate, PrintLandscape, RestrictedTable, type Row } from '../cases/brief'
import { errorText, query } from '../lib/api'
import { dateTime, daysBefore, duration, manilaDate, SEVERITIES, severityColor, severityLabel } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Dashboard as Data, Severity } from '../lib/types'
import { useApi } from '../lib/useApi'
import { Empty, ErrorNote, Icon, Modal, PageHeader, SeverityBadge } from '../ui'

const PERIODS: [string, number][] = [['Today', 0], ['7 days', 6], ['30 days', 29], ['90 days', 89]]

export function Dashboard() {
  const { user, reference } = useSignedIn()
  const [period, setPeriod] = useState({ days: 29, from: daysBefore(29), to: manilaDate() })
  const [severity, setSeverity] = useState('')
  const [print, setPrint] = useState(false)
  const { data: d, error } = useApi<Data>(period.from && period.to ? `/api/dashboard${query({ from: period.from, to: period.to, severity })}` : null, 60_000)
  const finished = d ? d.turnedOver + d.resolved : 0

  return (
    <div className="mx-auto max-w-7xl p-4">
      <PageHeader title="Executive dashboard"><button className="btn-plain" disabled={!d} onClick={() => setPrint(true)}><Icon name="fa-print" />Management summary</button></PageHeader>
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3 text-sm">
        <div className="flex rounded-xl bg-slate-100 p-1">{PERIODS.map(([label, days]) => <button key={label} aria-pressed={period.days === days} onClick={() => setPeriod({ days, from: daysBefore(days), to: manilaDate() })} className={`rounded-lg px-3 py-1.5 font-semibold ${period.days === days ? 'bg-navy text-white' : 'text-slate-700'}`}>{label}</button>)}</div>
        <label className="flex items-center gap-2">From <input type="date" className="input w-auto" value={period.from} max={period.to} onChange={(e) => setPeriod((p) => ({ ...p, days: -1, from: e.target.value }))} /></label>
        <label className="flex items-center gap-2">to <input type="date" className="input w-auto" value={period.to} min={period.from} onChange={(e) => setPeriod((p) => ({ ...p, days: -1, to: e.target.value }))} /></label>
        <select aria-label="Severity" className="input w-auto" value={severity} onChange={(e) => setSeverity(e.target.value)}><option value="">All severities</option>{SEVERITIES.map((s) => <option key={s} value={s}>{severityLabel[s]}</option>)}</select>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {d && <>
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Tile label="Verified incidents" value={d.verified} note={`${d.awaitingReview} more awaiting review`} />
          <Tile label="Open or pending" value={d.open + d.pending} note={`${d.open} open, ${d.pending} pending`} />
          <Tile label="Overdue follow-up" value={d.overdue} note={d.overdue ? 'Past the due date' : 'Nothing overdue'} alert={d.overdue > 0} />
          <Tile label="Resolved or turned over" value={d.verified ? `${Math.round((finished / d.verified) * 100)}%` : '–'} note={`${d.resolved} resolved, ${d.turnedOver} turned over`} />
          <Tile label="Median time to verify" value={d.medianReviewSeconds === null ? '–' : duration(d.medianReviewSeconds)} note="Submission to approval" />
        </div>
        {d.verified === 0 ? <div className="card"><Empty icon="fa-chart-simple">No verified incidents in this period.</Empty></div> : (
          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <Panel title="Incidents by category and severity" className="lg:row-span-2"><CategoryBars data={d} /></Panel>
            <Panel title="Incidents by district"><Bars rows={Object.entries(d.byZone)} /></Panel>
            <Panel title="Verification time by severity and shift">
              <table className="w-full text-sm"><thead className="text-left text-slate-600"><tr><th className="pb-2 font-semibold">Severity</th><th className="pb-2 font-semibold">Shift</th><th className="pb-2 text-right font-semibold">Reports</th><th className="pb-2 text-right font-semibold">Median</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{d.reviewTimes.map((r) => <tr key={r.severity + r.shift}><td className="py-1.5"><SeverityBadge value={r.severity} /></td><td>{r.shift === 'DAY' ? 'Day' : 'Night'}</td><td className="text-right tabular-nums">{r.reports}</td><td className="text-right tabular-nums">{duration(r.medianSeconds)}</td></tr>)}</tbody></table>
            </Panel>
          </div>
        )}
        {reference.mapEnabled && <Link to="/map" className="mt-4 flex items-center justify-between rounded-2xl bg-navy px-6 py-5 text-white hover:bg-navy-soft"><span><b className="block">Interactive incident map</b><span className="text-sm text-slate-300">{user.caseAccess ? 'Pins, evidence, hotspots and patrol routes' : 'District-level view'}</span></span><Icon name="fa-map-location-dot" className="text-3xl text-teal-300" /></Link>}
      </>}
      {print && d && <Modal wide="sheet" title="Management summary" onClose={() => setPrint(false)}><Summary d={d} severity={severity} /></Modal>}
    </div>
  )
}

function Tile({ label, value, note, alert }: { label: string; value: ReactNode; note: string; alert?: boolean }) {
  return <div className="card p-4"><div className="text-sm text-slate-600">{label}</div><div className="mt-1 text-3xl font-bold text-navy">{value}</div><div className={`mt-1 text-sm ${alert ? 'font-semibold text-crimson' : 'text-slate-600'}`}>{alert && <Icon name="fa-triangle-exclamation" className="mr-1" />}{note}</div></div>
}
function Panel({ title, className = '', children }: { title: string; className?: string; children: ReactNode }) {
  return <section className={`card p-5 ${className}`}><h2 className="mb-4 font-bold text-navy">{title}</h2>{children}</section>
}

function CategoryBars({ data: d }: { data: Data }) {
  const max = Math.max(...d.byCategory.map((c) => c.total))
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-4 text-sm text-slate-700">{SEVERITIES.map((s) => <span key={s} className="flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: severityColor[s] }} />{severityLabel[s]} <span className="tabular-nums text-slate-500">{d.bySeverity[s]}</span></span>)}</div>
      <ul className="space-y-4">
        {d.byCategory.map((c) => (
          <li key={c.name}>
            <div className="mb-1 text-sm font-semibold text-slate-800"><Icon name={c.icon} className="mr-2 w-4 text-slate-500" />{c.name}</div>
            <div className="flex items-center gap-2">
              <div className="flex h-5 gap-0.5" style={{ width: `${(c.total / max) * 88}%` }}>
                {SEVERITIES.filter((s) => c.bySeverity[s]).map((s) => (
                  <span key={s} tabIndex={0} role="img" aria-label={`${c.name}, ${severityLabel[s]}: ${c.bySeverity[s]}`} className="group relative h-full last:rounded-r" style={{ flex: c.bySeverity[s], background: severityColor[s] }}>
                    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-navy px-2.5 py-1.5 text-xs text-white group-hover:block group-focus:block"><b>{c.bySeverity[s]}</b> {severityLabel[s]}</span>
                  </span>
                ))}
              </div>
              <span className="text-sm font-semibold tabular-nums">{c.total}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Bars({ rows }: { rows: [string, number][] }) {
  const max = Math.max(...rows.map((r) => r[1]))
  return <ul className="space-y-3">{rows.map(([name, n]) => <li key={name}><div className="mb-1 text-sm font-medium text-slate-800">{name}</div><div className="flex items-center gap-2"><div className="h-3.5 rounded-r bg-teal-700" style={{ width: `${(n / max) * 88}%` }} /><span className="text-sm font-semibold tabular-nums">{n}</span></div></li>)}</ul>
}

/** Above this, the pictures of a period would make the e-mail too large for most mailboxes. */
const PICTURE_LIMIT = 60
const TITLE = 'Security Incident Management Summary'

function Summary({ d, severity }: { d: Data; severity: string }) {
  const { user } = useSignedIn()
  const [copied, setCopied] = useState(false) // On the button: a toast would sit behind the dialog.
  const sheet = useRef<HTMLDivElement>(null)
  const [pictures, setPictures] = useState(d.verified <= PICTURE_LIMIT)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const { from, to } = d

  useEffect(() => {
    if (!user.caseAccess) return
    let live = true
    setRows(null)
    setCopied(false)
    setError('')
    loadRows({ from, to, severity }, pictures).then((r) => live && setRows(r)).catch((e) => live && setError(errorText(e)))
    return () => { live = false }
  }, [from, to, severity, pictures, user.caseAccess])

  const ready = !user.caseAccess || rows !== null
  const intro = <>
    {from === to ? longDate(from) : `${longDate(from)} to ${longDate(to)}`}, recorded/reported security events for perusal.{severity && ` ${severityLabel[severity as Severity]} severity only.`}<br />
    <b>{d.verified}</b> verified, <b>{d.open + d.pending}</b> open or pending, <b>{d.turnedOver}</b> turned over, <b>{d.resolved}</b> resolved, <b>{d.closed}</b> formally closed, <b>{d.overdue}</b> overdue. {d.awaitingReview} awaiting verification, not counted. Generated {dateTime(d.generatedAt)}.
  </>
  const copy = async () => {
    try {
      await copyRich(sheet.current!)
      setCopied(true)
    } catch {
      setError('The browser did not allow copying. Use Print or save as PDF instead.')
    }
  }
  return (
    <>
      <PrintLandscape />
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2 no-print">
        {user.caseAccess && <label className="mr-auto flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-teal-700" checked={pictures} onChange={(e) => setPictures(e.target.checked)} />Include pictures{d.verified > PICTURE_LIMIT && ' (may be too large for an e-mail)'}</label>}
        <button className="btn-teal" disabled={!ready} onClick={copy}><Icon name={copied ? 'fa-check' : 'fa-copy'} />{copied ? 'Copied, paste it into an e-mail' : 'Copy for e-mail'}</button>
        <button className="btn-plain" disabled={!ready} onClick={() => window.print()}><Icon name="fa-print" />Print or save as PDF</button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {!ready && !error && <p className="p-8 text-center text-slate-600">Preparing the summary…</p>}
      {ready && <div className="overflow-x-auto"><div ref={sheet} className="print-sheet brief-sheet bg-white">
        {rows ? <BriefTable dated title={TITLE} intro={intro} rows={rows} /> : <RestrictedTable title={TITLE} intro={intro} rows={d.rows} />}
        <p style={{ fontFamily: 'Arial, Helvetica, sans-serif', fontSize: '11px', color: '#444', margin: '10px 0 0' }}>Verification is an operational review, not a legal finding. Internal use only.</p>
      </div></div>}
    </>
  )
}

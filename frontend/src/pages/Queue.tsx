import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, errorText } from '../lib/api'
import CaseRecord from '../cases/CaseRecord'
import { ago, dateTime, SEVERITIES, severityColor, severityLabel, severityMeaning } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Case, Severity, Summary } from '../lib/types'
import { useApi } from '../lib/useApi'
import LocationPicker, { type Pin } from '../map/LocationPicker'
import { Empty, ErrorNote, Field, Icon, useToast } from '../ui'

export function Queue() {
  const { user } = useSignedIn()
  const [params, setParams] = useSearchParams()
  const { data: queue, error, reload } = useApi<Summary[]>('/api/incidents/queue', 10_000)
  const chosen = params.get('icn')
  // Follow the oldest waiting report until the operator picks one.
  const icn = chosen ?? queue?.[0]?.icn ?? null
  const { data: detail, error: detailError, setData } = useApi<Case>(icn ? `/api/incidents/${icn}` : null)
  const current = detail && detail.summary.icn === icn ? detail : null
  const pick = (next: string | null) => setParams(next ? { icn: next } : {}, { replace: true })

  return (
    <div className="mx-auto grid max-w-7xl gap-4 p-4 lg:grid-cols-[340px_1fr]">
      <section className="card self-start overflow-hidden lg:sticky lg:top-4">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h1 className="font-bold text-navy">Verification queue <span className="ml-1 rounded-full bg-amber-200 px-2 py-0.5 text-sm tabular-nums text-amber-950">{queue?.length ?? 0}</span></h1>
          {user.role === 'COMCEN' && <Link to="/report" className="text-sm font-semibold text-teal-800 hover:underline"><Icon name="fa-phone" className="mr-1.5" />Hotline intake</Link>}
        </div>
        {error && <div className="p-2"><ErrorNote>{error}</ErrorNote></div>}
        {queue?.length === 0 && <Empty icon="fa-circle-check">No reports are waiting.</Empty>}
        <ul className="max-h-[70dvh] overflow-y-auto">
          {queue?.map((s) => (
            <li key={s.icn}><button onClick={() => pick(s.icn)} aria-current={s.icn === icn} className={`w-full border-l-4 px-4 py-3 text-left hover:bg-slate-50 ${s.icn === icn ? 'border-teal-600 bg-teal-50' : 'border-transparent'}`}>
              <div className="flex justify-between text-sm"><span className="font-mono font-semibold text-slate-700">{s.icn}</span><span className="text-slate-600">{ago(s.submittedAt)}</span></div>
              <div className="font-semibold text-navy"><Icon name={s.category.icon} className="mr-1.5 text-slate-500" />{s.category.name}</div>
              <div className="truncate text-sm text-slate-600">{s.locationText}</div>
              {s.recordStatus === 'PENDING_CLARIFICATION' && <div className="mt-1 text-sm font-semibold text-amber-800">Waiting for clarification</div>}
            </button></li>
          ))}
        </ul>
      </section>
      <section className="min-w-0">
        <ErrorNote>{detailError}</ErrorNote>
        {current && <CaseRecord key={icn} data={current} onChange={(c) => { setData(c); reload() }}>
          {user.role === 'COMCEN' && (current.summary.recordStatus === 'REPORTED' || current.summary.recordStatus === 'PENDING_CLARIFICATION') &&
            <Review key={icn} data={current} onDone={(c, finished) => { setData(c); reload(); if (finished) pick(null) }} />}
        </CaseRecord>}
        {!icn && queue && <div className="card"><Empty icon="fa-inbox">New reports appear here automatically.</Empty></div>}
      </section>
    </div>
  )
}

function Review({ data: c, onDone }: { data: Case; onDone: (c: Case, finished: boolean) => void }) {
  const { reference } = useSignedIn()
  const toast = useToast()
  const [severity, setSeverity] = useState<Severity | null>(null)
  const [significant, setSignificant] = useState<boolean | null>(null)
  const [remarks, setRemarks] = useState('')
  const [duplicate, setDuplicate] = useState('')
  const [subcategory, setSubcategory] = useState(c.subcategory ?? '')
  const [zoneId, setZoneId] = useState(c.zoneId)
  const [pin, setPin] = useState<Pin | null>(c.latitude === null ? null : { latitude: c.latitude, longitude: c.longitude!, source: 'MAP_PIN' })
  const [approximate, setApproximate] = useState(c.locationConfidence === 'APPROXIMATE')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
    const alerted = c.events.some((e) => e.type === 'IMMEDIATE_ALERT')

  const act = async (path: string, body: object, message: string, finished: boolean) => {
    setBusy(true)
    setError('')
    try {
      const next = await api.post<Case>(`/api/incidents/${c.summary.icn}/${path}`, body)
      toast(message)
      onDone(next, finished)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const icn = c.summary.icn
  const details = { subcategory: subcategory || null, zoneId, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null, pinApproximate: approximate }
  return (
    <div className="space-y-4 rounded-2xl border-2 border-navy bg-white p-5">
      <h3 className="font-bold text-navy">Verify the report</h3>
      {c.possibleDuplicates.length > 0 && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm ring-1 ring-amber-200">
          <b className="text-amber-950">Possible duplicates: same category and district within two hours</b>
          <ul className="mt-1.5 space-y-1">{c.possibleDuplicates.map((d) => (
            <li key={d.icn} className="flex flex-wrap items-center justify-between gap-2"><span><span className="font-mono font-semibold">{d.icn}</span>, {d.locationText}, {dateTime(d.occurredAt)}</span>
              <button className="font-semibold text-teal-800 underline" onClick={() => setDuplicate(d.icn)}>Link to this one</button></li>
          ))}</ul>
        </div>
      )}
      <section className="space-y-3" aria-label="Complete the details">
        <h4 className="text-sm font-bold text-navy">1. Complete the details <span className="block text-xs font-normal text-slate-600">(Guards do not fill these in. Confirm with them by radio; saved when you approve)</span></h4>
        <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm"><Icon name="fa-location-dot" className="mr-2 text-teal-700" />Guard reported: <b>{c.summary.locationText}</b>, {c.summary.zone}</p>
        <LocationPicker start={reference.zones.find((z) => z.id === c.zoneId)} removable={c.latitude === null} pin={pin} onChange={(p, zone) => { setPin(p); if (zone) setZoneId(zone.id) }} />
        {pin && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-teal-700" checked={approximate} onChange={(e) => setApproximate(e.target.checked)} />The pin is approximate</label>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="District" hint="Follows the pin; change it if the guard says otherwise"><select className="input" value={zoneId} onChange={(e) => setZoneId(+e.target.value)}>{reference.zones.filter((z) => z.active || z.id === c.zoneId).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
          <Field label="Subcategory" hint={`More specific type of ${c.summary.category.name}`}><select className="input" value={subcategory} onChange={(e) => setSubcategory(e.target.value)}><option value="">Not sure</option>{reference.categories.find((x) => x.id === c.summary.category.id)?.subcategories.map((x) => <option key={x}>{x}</option>)}</select></Field>
        </div>
      </section>
      <h4 className="text-sm font-bold text-navy">2. Assign severity</h4>
      <fieldset>
        <legend className="sr-only">Severity</legend>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {SEVERITIES.map((s) => (
            <label key={s} className={`cursor-pointer rounded-xl border-2 p-3 has-focus-visible:outline-2 has-focus-visible:outline-teal ${severity === s ? 'border-navy bg-slate-100' : 'border-slate-200 hover:border-slate-400'}`}>
              <input type="radio" name="severity" className="sr-only" checked={severity === s} onChange={() => setSeverity(s)} />
              <span className="flex items-center gap-2 font-bold"><span className="size-3 rounded-full" style={{ background: severityColor[s] }} />{severityLabel[s]}</span>
              <span className="mt-1 block text-xs text-slate-600">{severityMeaning[s]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="min-h-5 text-sm text-slate-700">{severity ? <>Approval alerts <b>{reference.escalation[severity].join(', ')}</b>.</> : 'Choose a severity to see who will be alerted.'}</p>
      {(severity === 'HIGH' || severity === 'CRITICAL') && !alerted && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-950 ring-1 ring-red-200">
          <span>Call or radio first. If verification needs time, alert the call tree now.</span>
          <button className="btn-danger" disabled={busy} onClick={() => act('immediate-alert', { severity }, `Alert sent for ${icn}`, false)}><Icon name="fa-bell" />Alert now, unverified</button>
        </div>
      )}
      {alerted && <p className="text-sm font-semibold text-crimson"><Icon name="fa-bell" className="mr-1.5" />The call tree was alerted before verification.</p>}
      <fieldset>
        <legend className="mb-2 text-sm font-bold text-navy">3. Is the report significant?</legend>
        <div className="grid max-w-xs grid-cols-2 gap-2">
          {[true, false].map((answer) => (
            <label key={String(answer)} className={`cursor-pointer rounded-xl border-2 px-3 py-2.5 text-center font-bold has-focus-visible:outline-2 has-focus-visible:outline-teal ${significant === answer ? 'border-navy bg-slate-100' : 'border-slate-200 hover:border-slate-400'}`}>
              <input type="radio" name="significant" className="sr-only" checked={significant === answer} onChange={() => setSignificant(answer)} />{answer ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Remarks or question" hint="Required when you ask for clarification"><textarea className="input" rows={2} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-teal" disabled={busy || !severity || significant === null} onClick={() => act('approve', { severity, significant, remarks, ...details }, `${icn} verified and escalated`, true)}><Icon name="fa-check" />Approve and escalate</button>
        <button className="btn-plain" disabled={busy || !remarks.trim()} onClick={() => act('clarification', { reason: remarks }, `Clarification requested for ${icn}`, false)}>Ask for clarification</button>
        <span className="flex flex-1 items-center justify-end gap-2"><input aria-label="Original ICN" className="input max-w-44 font-mono" placeholder="ICN-2026-0001" value={duplicate} onChange={(e) => setDuplicate(e.target.value)} />
          <button className="btn-plain" disabled={busy || !duplicate.trim()} onClick={() => act('duplicate', { originalIcn: duplicate, remarks }, `${icn} linked as duplicate`, true)}>Link duplicate</button></span>
      </div>
    </div>
  )
}

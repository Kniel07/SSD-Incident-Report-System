import QRCode from 'qrcode'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, ApiError, errorText } from '../lib/api'
import { BASE } from '../lib/demo'
import { fromLocalInput, recordLabel, stamp, STATUSES, statusLabel, toLocalInput } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { IncidentStatus, Summary } from '../lib/types'
import { useApi } from '../lib/useApi'
import LocationPicker, { type Pin } from '../map/LocationPicker'
import { Empty, ErrorNote, Field, FilePicker, Icon, Modal, PageHeader, StatusBadge } from '../ui'

/** crypto.randomUUID is unavailable when a test phone opens the app over plain HTTP. */
function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('')
}

export function Report() {
  const { user, reference } = useSignedIn()
  const [params] = useSearchParams()
  const hotline = user.role === 'COMCEN'
  const start = (): Pin | null => {
    const [lat, lng] = [Number(params.get('lat')), Number(params.get('lng'))]
    return lat && lng ? { latitude: lat, longitude: lng, source: 'MAP_PIN' } : null
  }
  const [key, setKey] = useState(newKey)
  const [pin, setPin] = useState<Pin | null>(start)
  const [exact, setExact] = useState(false)
  const [zone, setZone] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState<IncidentStatus>('OPEN')
  const [late, setLate] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<ApiError | null>(null)
  const [receipt, setReceipt] = useState<{ icn: string; submittedAt: string } | null>(null)
  const [qr, setQr] = useState(false)
  const zones = reference.zones.filter((z) => z.active)
  const fields = error?.fields ?? {}

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    setBusy(true)
    setProgress(0)
    setError(null)
    try {
      setReceipt(await api.upload('/api/incidents', {
        ...form, submissionKey: key, channel: hotline ? 'COMCEN_HOTLINE' : 'FIELD_PATROL', status,
        occurredAt: fromLocalInput(form.occurredAt), occurredApproximate: form.occurredApproximate === 'on',
        latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null,
        locationConfidence: !pin ? 'DISTRICT_ONLY' : exact ? 'EXACT' : 'APPROXIMATE', locationSource: pin?.source ?? 'DISTRICT',
        lateEntryReason: late ? form.lateEntryReason : null,
      }, files, setProgress))
      window.scrollTo(0, 0)
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, errorText(err)))
    } finally {
      setBusy(false)
    }
  }
  const another = () => {
    setKey(newKey()); setPin(null); setExact(false); setZone(''); setCategory(''); setStatus('OPEN'); setLate(false); setFiles([]); setReceipt(null)
  }

  if (receipt) {
    return (
      <div className="mx-auto max-w-md p-4">
        <div className="card p-7 text-center" role="status">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-teal-100 text-2xl text-teal-800"><Icon name="fa-check" /></span>
          <h1 className="mt-4 text-lg font-bold text-navy">Report received by ComCen</h1>
          <p className="mt-3 font-mono text-2xl font-bold text-navy">{receipt.icn}</p>
          <p className="mt-1 text-sm tabular-nums text-slate-600">Submitted {stamp(receipt.submittedAt)}</p>
          <div className="mt-6 grid gap-2">
            <button className="btn-primary py-3" onClick={another}>File another report</button>
            <Link className="btn-plain py-3" to={hotline ? '/queue' : '/my-reports'}>{hotline ? 'Open the queue' : 'See my reports'}</Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl p-4 pb-10">
      <PageHeader title={hotline ? 'Hotline intake' : 'Field incident report'}>
        {!hotline && <button className="btn-plain" onClick={() => setQr(true)}><Icon name="fa-qrcode" />Homescreen shortcut</button>}
      </PageHeader>
      <p className="mb-4 flex gap-3 rounded-xl bg-navy px-4 py-3 text-sm text-white"><Icon name="fa-tower-broadcast" className="mt-1 text-teal-300" />
        {hotline ? 'Have ground security confirm the incident before you encode it.' : 'Respond first. Radio ComCen for anything urgent, then record it here when it is safe.'}</p>

      <form onSubmit={submit} className="space-y-5">
        {hotline && <Section title="Caller">
          <Field label="Caller name" hint="Full name of the person who called" required error={fields.callerName}><input name="callerName" className="input" required maxLength={120} /></Field>
          <Field label="Department" hint="Caller's office or unit, e.g. Facilities"><input name="callerDepartment" className="input" maxLength={120} /></Field>
        </Section>}
        <Section title={hotline ? 'Verifying guard' : 'Roving guard'}>
          <Field label="Code name" hint={hotline ? 'Radio code name of the guard who confirmed it' : 'Your radio code name for this shift'} required error={fields.guardCodeId}><select name="guardCodeId" className="input" required defaultValue=""><option value="">Choose…</option>{reference.guardCodes.filter((g) => g.active).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
          <Field label="Duty guard name" hint="Full name of the guard on duty" required error={fields.dutyGuardName}><input name="dutyGuardName" className="input" required maxLength={120} defaultValue={hotline ? '' : user.displayName} /></Field>
          {hotline
            ? <Field label="Agency" hint="Security agency of the guard"><input name="employer" className="input" maxLength={120} /></Field>
            : <Field label="Agency" hint="Set in your account"><input className="input bg-slate-100 text-slate-700" readOnly value={user.employer ?? 'Not set. Ask the administrator.'} /></Field>}
        </Section>

        <Section title="What happened">
          <Field label="Category" hint="Type of incident; choose the closest match" required error={fields.categoryId}><select name="categoryId" className="input" required value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Choose…</option>{reference.categories.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          {hotline && <Field label="Subcategory" hint="More specific type, if known"><select key={category} name="subcategory" className="input" disabled={!category}><option value="">Not sure</option>{reference.categories.find((c) => String(c.id) === category)?.subcategories.map((s) => <option key={s}>{s}</option>)}</select></Field>}
          <Field label="Date and time it happened" hint="When it happened, not when you report it" required error={fields.occurredAt}><input name="occurredAt" type="datetime-local" className="input" required defaultValue={toLocalInput(new Date())} max={toLocalInput(new Date(Date.now() + 300_000))} /></Field>
          <label className="-mt-2 sm:col-start-2 flex items-center gap-2 text-sm"><input type="checkbox" name="occurredApproximate" className="size-4 accent-teal-700" />Time is approximate</label>
          <div className="sm:col-span-2"><Field label="Description" required hint="What happened, in order. State facts; write “not known” instead of guessing" error={fields.description}><textarea name="description" className="input" rows={4} required maxLength={4000} /></Field></div>
        </Section>

        <Section title="Location Details">
          {hotline && <div className="sm:col-span-2"><LocationPicker resolveInitial pin={pin} onChange={(p, z) => { setPin(p); if (z) setZone(String(z.id)) }} />
            {pin && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-teal-700" checked={!exact} onChange={(e) => setExact(!e.target.checked)} />The pin is approximate</label>}</div>}
          <Field label="District" hint="Area of Filinvest City where it happened" required error={fields.zoneId}><select name="zoneId" className="input" required value={zone} onChange={(e) => setZone(e.target.value)}><option value="">Choose…</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
          <Field label="Landmark, gate or corner" hint="Nearest building, gate, corner or floor" required error={fields.locationText}><input name="locationText" className="input" required maxLength={300} /></Field>
        </Section>

        <Section title="People and response">
          {[['suspect', 'Suspect', 'Suspect name; if not available, suspect description'], ['victim', 'Victim', 'Victim name; if none, write not applicable'], ['witness', 'Witness', 'Witness name; if none, write none'], ['responders', 'Responders', 'Who responded, e.g. roving unit, medics, fire brigade']].map(([name, label, hint]) => (
            <Field key={name} label={label} hint={hint}><input name={name} className="input" maxLength={500} /></Field>
          ))}
          <div className="sm:col-span-2"><Field label="Action taken" hint="What you did at the scene, and who was informed" required error={fields.actionTaken}><textarea name="actionTaken" className="input" rows={2} required maxLength={2000} /></Field></div>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-semibold text-slate-700">Current status<span className="block text-xs font-normal text-slate-600">(Situation right now, as you leave the scene)</span></legend>
            <div className="flex flex-wrap gap-2">{STATUSES.map((s) => (
              <label key={s} className={`cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-teal ${status === s ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white text-slate-700'}`}><input type="radio" name="statusChoice" className="sr-only" checked={status === s} onChange={() => setStatus(s)} />{statusLabel[s]}</label>
            ))}</div>
          </fieldset>
        </Section>

        <Section title="Photos and files">
          <div className="sm:col-span-2 space-y-3">
            <p className="-mt-2 text-xs text-slate-600">(Clear photos or video of the scene, damage or items involved)</p>
            <FilePicker files={files} onChange={setFiles} maxBytes={reference.maxSubmissionBytes} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-teal-700" checked={late} onChange={(e) => setLate(e.target.checked)} />This is a late entry (system or signal was down)</label>
            {late && <Field label="Why was it entered late?" hint="Reason for the delay, e.g. no signal" required><input name="lateEntryReason" className="input" required maxLength={500} /></Field>}
          </div>
        </Section>

        <ErrorNote>{error?.message}</ErrorNote>
        <button className="btn-teal w-full py-3.5 text-base" disabled={busy}>{busy ? (files.length ? `Uploading ${Math.round(progress * 100)}%` : 'Submitting…') : 'Submit to ComCen'}</button>
        <p className="text-center text-xs text-slate-500">Personal data entered here is used only for incident response and record keeping, and is visible to authorized personnel only.</p>
      </form>
      {qr && <Shortcut url={`${reference.baseUrl.includes('localhost') ? location.origin + BASE : reference.baseUrl}/report`} onClose={() => setQr(false)} />}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card p-4 sm:p-5"><h2 className="mb-3 font-bold text-navy">{title}</h2><div className="grid gap-4 sm:grid-cols-2">{children}</div></section>
}

function Shortcut({ url, onClose }: { url: string; onClose: () => void }) {
  const [image, setImage] = useState('')
  useEffect(() => void QRCode.toDataURL(url, { width: 480, margin: 1, color: { dark: '#0F243E' } }).then(setImage), [url])
  return (
    <Modal title="Homescreen shortcut" onClose={onClose}>
      <div className="text-center">{image && <img src={image} alt={`QR code for ${url}`} className="mx-auto w-60" />}<p className="mt-2 break-all font-mono text-sm">{url}</p></div>
      <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-slate-700"><li>Scan the code with the authorized roving phone and sign in.</li><li>Android: browser menu, then Add to Home screen. iPhone: Share, then Add to Home Screen.</li><li>Open the shortcut to go straight to this form.</li></ol>
    </Modal>
  )
}

export function MyReports() {
  const { data, error } = useApi<Summary[]>('/api/incidents/mine', 30_000)
  return (
    <div className="mx-auto max-w-2xl p-4">
      <PageHeader title="My reports"><Link className="btn-teal" to="/report"><Icon name="fa-plus" />New report</Link></PageHeader>
      <ErrorNote>{error}</ErrorNote>
      {data?.length === 0 && <div className="card"><Empty icon="fa-clipboard-list">You have not filed any reports yet.</Empty></div>}
      <ul className="space-y-2">
        {data?.map((s) => (
          <li key={s.icn}><Link to={`/database/${s.icn}`} className={`card block p-4 hover:border-teal-600 ${s.recordStatus === 'PENDING_CLARIFICATION' ? 'border-amber-400 bg-amber-50' : ''}`}>
            <div className="flex justify-between gap-2 text-sm"><span className="font-mono font-semibold text-slate-600">{s.icn}</span><span className="tabular-nums text-slate-500">{stamp(s.submittedAt)}</span></div>
            <div className="mt-1 font-bold text-navy">{s.category.name}</div><div className="text-sm text-slate-600">{s.locationText}</div>
            <div className="mt-2 flex items-center gap-2 text-sm"><StatusBadge value={s.status} />{s.recordStatus === 'PENDING_CLARIFICATION' ? <b className="text-amber-900">ComCen has a question</b> : <span className="text-slate-600">{recordLabel[s.recordStatus]}</span>}</div>
          </Link></li>
        ))}
      </ul>
    </div>
  )
}

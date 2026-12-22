import { useState, type FormEvent } from 'react'
import { api, ApiError, errorText } from '../lib/api'
import { fromLocalInput, manilaDate, SEVERITIES, severityLabel, STATUSES, statusLabel, toLocalInput } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Case, IncidentStatus, Severity } from '../lib/types'
import LocationPicker, { type Pin } from '../map/LocationPicker'
import { ErrorNote, Field, FilePicker, Modal, useToast } from '../ui'

export type CaseAction = 'status' | 'followUp' | 'severity' | 'note' | 'correct' | 'close' | 'reopen' | 'answer'

const titles: Record<CaseAction, string> = {
  status: 'Update status', followUp: 'Assign follow-up', severity: 'Revise severity', note: 'Add note', correct: 'Correct record',
  close: 'Close record', reopen: 'Reopen record', answer: 'Answer ComCen',
}
const paths: Record<CaseAction, string> = {
  status: 'status', followUp: 'follow-up', severity: 'severity', note: 'notes', correct: 'correction', close: 'close', reopen: 'reopen', answer: 'clarification-answer',
}
const WITH_FILES: CaseAction[] = ['status', 'note', 'close', 'answer']
const EVIDENCE_REQUIRED: CaseAction[] = ['status', 'close']
/** Correctable text fields: form name, label, and how to read the current value. */
const TEXTS: [string, string, (c: Case) => string][] = [
  ['locationText', 'Location details', (c) => c.summary.locationText], ['description', 'Description', (c) => c.description],
  ['suspect', 'Suspect', (c) => c.suspect], ['victim', 'Victim', (c) => c.victim], ['witness', 'Witness', (c) => c.witness],
  ['responders', 'Responders', (c) => c.responders], ['actionTaken', 'Action taken', (c) => c.actionTaken],
]

export function CaseDialog({ action, data: c, onClose, onDone }: { action: CaseAction; data: Case; onClose: () => void; onDone: (c: Case) => void }) {
  const { reference } = useSignedIn()
  const toast = useToast()
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<ApiError | null>(null)
  const [status, setStatus] = useState<IncidentStatus>(c.summary.status === 'OPEN' ? 'RESOLVED' : c.summary.status)
  const [categoryId, setCategoryId] = useState(c.summary.category.id)
  const [zoneId, setZoneId] = useState(c.zoneId)
  const [pin, setPin] = useState<Pin | null>(c.latitude === null ? null : { latitude: c.latitude, longitude: c.longitude!, source: 'MAP_PIN' })
  const needsEvidence = EVIDENCE_REQUIRED.includes(action)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    let body: Record<string, unknown> = form
    if (action === 'correct') {
      body = { reason: form.reason }
      for (const [name, , current] of TEXTS) if (form[name] !== current(c)) body[name] = form[name]
      if (categoryId !== c.summary.category.id) body.categoryId = categoryId
      if (form.subcategory && form.subcategory !== c.subcategory) body.subcategory = form.subcategory
      if (form.occurredAt !== toLocalInput(c.summary.occurredAt)) body.occurredAt = fromLocalInput(form.occurredAt)
      if (form.significant && (form.significant === 'yes') !== c.significant) body.significant = form.significant === 'yes'
      if (zoneId !== c.zoneId) body.zoneId = zoneId
      if (pin && (pin.latitude !== c.latitude || pin.longitude !== c.longitude)) Object.assign(body, { latitude: pin.latitude, longitude: pin.longitude })
    }
    setBusy(true)
    setError(null)
    const path = `/api/incidents/${c.summary.icn}/${paths[action]}`
    try {
      const next = WITH_FILES.includes(action) ? await api.upload<Case>(path, body, files, setProgress) : await api.post<Case>(path, body)
      toast(`${c.summary.icn} updated`)
      onDone(next)
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, errorText(err)))
      setBusy(false)
    }
  }

  return (
    <Modal title={`${titles[action]}, ${c.summary.icn}`} onClose={onClose} wide={action === 'correct'}>
      <form onSubmit={submit} className="space-y-4">
        {action === 'status' && <>
          <Field label="New status" required><select name="status" className="input" value={status} onChange={(e) => setStatus(e.target.value as IncidentStatus)}>{STATUSES.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}</select></Field>
          {status.startsWith('TURNED') && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Agency / officer"><input name="referralAgency" className="input" maxLength={120} defaultValue={c.referralAgency ?? ''} /></Field>
            <Field label="Reference number" hint="Blotter or case number"><input name="referralReference" className="input" maxLength={120} defaultValue={c.referralReference ?? ''} /></Field>
          </div>}
          <Field label="Notes" required error={error?.fields.notes}><textarea name="notes" required maxLength={2000} rows={3} className="input" placeholder="What was done, and by whom" /></Field>
        </>}
        {action === 'followUp' && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Action owner" required><input name="actionOwner" required maxLength={120} className="input" defaultValue={c.actionOwner ?? ''} placeholder="Name, unit or department" /></Field>
          <Field label="Due date" required><input name="dueDate" type="date" required className="input" defaultValue={c.summary.dueDate ?? manilaDate(new Date(Date.now() + 3 * 86_400_000))} /></Field>
        </div>}
        {action === 'severity' && <>
          <Field label="Severity" required><select name="severity" className="input" defaultValue={c.summary.severity ?? 'LOW'}>{SEVERITIES.map((s) => <option key={s} value={s}>{severityLabel[s]}: alerts {reference.escalation[s as Severity].join(', ')}</option>)}</select></Field>
          <Reason />
        </>}
        {(action === 'note' || action === 'answer' || action === 'close') && <>
          {action === 'answer' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{c.clarificationRequest}</p>}
          <Field label={action === 'close' ? 'Closure basis' : action === 'answer' ? 'Your answer' : 'Note'} required hint={action === 'close' ? 'Outcome, and any outstanding action or external reference' : undefined}><textarea name="text" required maxLength={2000} rows={4} className="input" /></Field>
        </>}
        {action === 'reopen' && <Reason label="Reason for reopening" />}
        {action === 'correct' && <>
          <p className="text-sm text-slate-600">Earlier values stay in the history together with your reason.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category"><select className="input" value={categoryId} onChange={(e) => setCategoryId(+e.target.value)}>{reference.categories.filter((x) => x.active || x.id === categoryId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            <Field label="Subcategory"><select key={categoryId} name="subcategory" className="input" defaultValue={c.subcategory ?? ''}><option value="">Not set</option>{reference.categories.find((x) => x.id === categoryId)?.subcategories.map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Incident time"><input name="occurredAt" type="datetime-local" required className="input" defaultValue={toLocalInput(c.summary.occurredAt)} /></Field>
            <Field label="District"><select className="input" value={zoneId} onChange={(e) => setZoneId(+e.target.value)}>{reference.zones.filter((z) => z.active || z.id === zoneId).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
            {c.approvedAt && <Field label="Significant report"><select name="significant" className="input" defaultValue={c.significant === null ? '' : c.significant ? 'yes' : 'no'}>{c.significant === null && <option value="">Not set</option>}<option value="yes">Yes</option><option value="no">No</option></select></Field>}
          </div>
          <LocationPicker removable={false} pin={pin} onChange={(p, zone) => { if (p) setPin(p); if (zone) setZoneId(zone.id) }} />
          <div className="grid gap-4 sm:grid-cols-2">{TEXTS.map(([name, label, current]) => <Field key={name} label={label}><textarea name={name} rows={2} maxLength={name === 'description' ? 4000 : name === 'locationText' ? 300 : 500} className="input" defaultValue={current(c)} /></Field>)}</div>
          <Reason />
        </>}
        {WITH_FILES.includes(action) && <FilePicker files={files} onChange={setFiles} maxBytes={reference.maxSubmissionBytes} required={needsEvidence} />}
        <ErrorNote>{error?.message}</ErrorNote>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-plain" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || (needsEvidence && files.length === 0)}>{busy ? (files.length ? `Uploading ${Math.round(progress * 100)}%` : 'Saving…') : titles[action]}</button>
        </div>
      </form>
    </Modal>
  )
}

const Reason = ({ label = 'Reason for the change' }: { label?: string }) => <Field label={label} required><textarea name="reason" required maxLength={2000} rows={2} className="input" /></Field>

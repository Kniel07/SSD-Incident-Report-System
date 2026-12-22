import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorText } from '../lib/api'
import { BASE } from '../lib/demo'
import { ago, eventLabel, readable } from '../lib/format'
import { useSignedIn } from '../lib/session'
import type { Case } from '../lib/types'
import { useApi } from '../lib/useApi'
import { ErrorNote, FilePicker, Icon, SeverityBadge, useToast } from '../ui'
import { fileUrl, isImage } from '../cases/files'

/** The panel beside the map: evidence photos and notes as a feed, newest first. */
export default function CasePreview({ icn, reviewed, onReviewed, onChanged }: {
  icn: string; reviewed: boolean; onReviewed: (v: boolean) => void; onChanged: () => void
}) {
  const { user, reference } = useSignedIn()
  const toast = useToast()
  const { data: c, error, setData } = useApi<Case>(`/api/incidents/${icn}`)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const canNote = user.role === 'COMCEN' || user.role === 'SSD'

  if (error) return <div className="p-4"><ErrorNote>{error}</ErrorNote></div>
  if (!c) return <p className="p-8 text-center text-sm text-slate-400">Loading…</p>

  const s = c.summary
  const post = async () => {
    setBusy(true)
    setFailure('')
    try {
      setData(await api.upload<Case>(`/api/incidents/${icn}/notes`, { text }, files))
      setText('')
      setFiles([])
      onChanged()
    } catch (e) {
      setFailure(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}${BASE}/map?icn=${icn}`)
      toast('Link copied')
    } catch {
      toast('Copying is blocked in this browser')
    }
  }

  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-white/10 bg-[#1c232d] p-4">
        <Icon name={s.category.icon} className="text-2xl text-teal-300" />
        <div className="min-w-0 flex-1"><div className="truncate font-bold text-white">{s.category.name}</div><div className="font-mono text-xs text-slate-400">{icn}</div></div>
        <button onClick={copyLink} aria-label="Copy link to this incident" title="Copy link" className="grid size-9 place-items-center rounded-lg text-slate-300 hover:bg-white/10"><Icon name="fa-link" /></button>
        <button onClick={() => onReviewed(!reviewed)} className={`rounded-lg px-3 py-2 text-sm font-bold ${reviewed ? 'bg-white/10 text-white' : 'bg-[#0fd68f] text-[#06281c] hover:bg-[#35e3a5]'}`}>{reviewed ? 'Reviewed' : 'Mark reviewed'}</button>
      </div>
      <div className="space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><SeverityBadge value={s.severity} dark /><span className="font-semibold text-white">{readable(s.status)}</span>{s.overdue && <span className="font-semibold text-amber-300">Overdue</span>}</div>
        <p className="font-semibold text-white">{s.locationText}<span className="block font-normal text-slate-400">{s.zone}, {ago(s.occurredAt)}</span></p>
        <p className="leading-relaxed">{c.description}</p>
        <Link to={`/database/${icn}`} className="block rounded-lg bg-white/10 py-2.5 text-center font-bold text-white hover:bg-white/20">Open full record</Link>
      </div>

      {canNote && (
        <div className="space-y-2 border-t border-white/10 p-4">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} aria-label="Add a note" placeholder="Add a note for the case team" className="w-full rounded-xl bg-[#11171f] p-3 text-sm text-white placeholder:text-slate-500" />
          {(text || files.length > 0) && <>
            <FilePicker dark files={files} onChange={setFiles} maxBytes={reference.maxSubmissionBytes} />
            <ErrorNote>{failure}</ErrorNote>
            <button onClick={post} disabled={busy || !text.trim()} className="w-full rounded-lg bg-teal-500 py-2 text-sm font-bold text-[#0b1a26] disabled:opacity-50">{busy ? 'Saving…' : 'Add note'}</button>
          </>}
        </div>
      )}

      <ol className="space-y-5 border-t border-white/10 p-4">
        {[...c.events].reverse().map((e) => (
          <li key={e.id} className="text-sm">
            {e.files.filter(isImage).map((f) => (
              <a key={f.id} href={fileUrl(icn, f.id, true)} target="_blank" rel="noreferrer"><img src={fileUrl(icn, f.id, true)} alt={f.name} loading="lazy" className="mb-2 w-full rounded-lg bg-black" /></a>
            ))}
            {e.files.filter((f) => !isImage(f)).map((f) => <a key={f.id} href={fileUrl(icn, f.id)} className="mb-2 flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 hover:bg-white/10"><Icon name="fa-file" /><span className="truncate">{f.name}</span></a>)}
            <p className="text-slate-100">{e.type === 'NOTE_ADDED' ? e.note : <><b>{eventLabel[e.type]}</b>{e.to && e.type !== 'SUBMITTED' && `: ${readable(e.to)}`}{e.note && <span className="block text-slate-300">{e.note}</span>}</>}</p>
            <p className="mt-0.5 text-xs text-slate-500">{e.actor}, {ago(e.at)}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

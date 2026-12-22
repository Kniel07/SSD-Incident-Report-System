import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { fileUrl, isImage } from '../cases/files'
import { api, errorText, query } from '../lib/api'
import { daysBefore, manilaDate, toLocalInput } from '../lib/format'
import type { Case, Summary } from '../lib/types'
import { useApi } from '../lib/useApi'
import { ErrorNote, Icon, PageHeader, useToast } from '../ui'

const MAX_PICTURES = 4
const PAGE = 100

interface Picture { data: string; width: number; height: number }
interface Row { record: Case; pictures: Picture[]; more: number }

/** The table ComCen e-mails every morning: the verified incidents of one day, ready to paste into an e-mail or save as PDF. */
export function DailyBrief() {
  const toast = useToast()
  const [day, setDay] = useState(daysBefore(1))
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const sheet = useRef<HTMLDivElement>(null)
  const { data: queue } = useApi<Summary[]>('/api/incidents/queue', 30_000)
  const waiting = queue?.filter((s) => manilaDate(new Date(s.occurredAt)) === day).length ?? 0

  useEffect(() => {
    let live = true
    setRows(null)
    setError('')
    loadDay(day).then((r) => live && setRows(r)).catch((e) => live && setError(errorText(e)))
    return () => { live = false }
  }, [day])

  const copy = async () => {
    try {
      await copyRich(sheet.current!)
      toast('Copied. Paste it into a new e-mail.')
    } catch {
      setError('The browser did not allow copying. Use Print or save as PDF instead.')
    }
  }

  return (
    <div className="mx-auto max-w-[1300px] p-4">
      <PageHeader title="Daily operations brief">
        <input type="date" aria-label="Date of the incidents" className="input w-auto" value={day} max={manilaDate()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button className="btn-teal" disabled={!rows} onClick={copy}><Icon name="fa-copy" />Copy for e-mail</button>
        <button className="btn-plain" disabled={!rows} onClick={() => window.print()}><Icon name="fa-print" />Print or save as PDF</button>
      </PageHeader>
      <ErrorNote>{error}</ErrorNote>
      {waiting > 0 && <p className="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-950 ring-1 ring-amber-200"><Icon name="fa-triangle-exclamation" className="mr-2" />{waiting === 1 ? '1 report' : `${waiting} reports`} from this day still {waiting === 1 ? 'awaits' : 'await'} verification and {waiting === 1 ? 'is' : 'are'} not in the brief. <Link to="/queue" className="font-semibold underline">Open the queue</Link></p>}
      {!rows && !error && <p className="p-8 text-center text-slate-600">Preparing the brief…</p>}
      {rows && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4"><div ref={sheet} className="print-sheet print-landscape"><Brief day={day} rows={rows} /></div></div>}
    </div>
  )
}

async function loadDay(day: string): Promise<Row[]> {
  const found: Summary[] = []
  for (let page = 0; ; page++) {
    const { items, total } = await api.get<{ items: Summary[]; total: number }>(`/api/incidents${query({ from: day, to: day, page, size: PAGE })}`)
    found.push(...items)
    if (!items.length || found.length >= total) break
  }
  found.sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
  return Promise.all(found.map(async ({ icn }) => {
    const record = await api.get<Case>(`/api/incidents/${icn}`)
    const images = record.events.flatMap((e) => e.files).filter(isImage)
    const pictures = await Promise.all(images.slice(0, MAX_PICTURES).map((f) => shrink(fileUrl(icn, f.id, true))))
    return { record, pictures: pictures.filter((p) => p !== null), more: Math.max(0, images.length - MAX_PICTURES) }
  }))
}

/** A small embedded copy: an e-mail cannot load pictures from this system, and full-size photos would make it too large. */
async function shrink(url: string): Promise<Picture | null> {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    return null // An unreadable file must not stop the brief.
  }
  const scale = Math.min(1, 640 / image.naturalWidth)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return { data: canvas.toDataURL('image/jpeg', 0.8), width: canvas.width, height: canvas.height }
}

async function copyRich(node: HTMLElement) {
  if (window.ClipboardItem && navigator.clipboard?.write) {
    const part = (type: string, text: string) => new Blob([text], { type })
    return navigator.clipboard.write([new ClipboardItem({ 'text/html': part('text/html', node.innerHTML), 'text/plain': part('text/plain', node.innerText) })])
  }
  // The clipboard API is missing when the system is opened without HTTPS.
  const selection = getSelection()!
  selection.selectAllChildren(node)
  const copied = document.execCommand('copy')
  selection.removeAllRanges()
  if (!copied) throw new Error('copy refused')
}

// ---------------------------------------------------------------- the table

// Inline styles and width attributes only: e-mail programs drop style sheets.
const FONT = 'Arial, Helvetica, sans-serif'
const cell: CSSProperties = { border: '1px solid #000', padding: '4px', fontFamily: FONT, fontSize: '12px', lineHeight: '1.25', color: '#000', verticalAlign: 'top' }
const centred: CSSProperties = { ...cell, overflowWrap: 'break-word', textAlign: 'center', verticalAlign: 'middle' }
const head: CSSProperties = { ...cell, textAlign: 'center', fontWeight: 'bold', background: '#FFF2CC' }
const blue: CSSProperties = { ...centred, fontWeight: 'bold', background: '#9DC3E6' }
const PICTURES = 204
const MAX_HEIGHT = 150
const WIDTHS = [90, 56, 112, 104, 98, 196, 38, 38, 186, 44, 50, PICTURES + 10]

const settled = ({ summary: s }: Case) => s.recordStatus === 'CLOSED' || (s.status !== 'OPEN' && s.status !== 'PENDING')
/** What the guard did first, then what each later update and the closure added. */
const actions = (c: Case) => [c.actionTaken, ...c.events.filter((e) => e.type === 'STATUS_UPDATED').map((e) => e.note), c.summary.recordStatus === 'CLOSED' ? c.closureBasis : null].filter(Boolean).join('\n\n')
const Lines = ({ text }: { text: string }) => text.split('\n').map((line, i) => <Fragment key={i}>{i > 0 && <br />}{line}</Fragment>)
const Tick = ({ on }: { on: boolean }) => <td style={{ ...centred, fontSize: '20px', fontWeight: 'bold' }}>{on ? '✓' : ''}</td>

function Brief({ day, rows }: { day: string; rows: Row[] }) {
  const title = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'long' }).format(new Date(day))
  const sites = [...new Set(rows.map((r) => r.record.summary.zone))].map((site) => [site, rows.filter((r) => r.record.summary.zone === site)] as const)
  const th = (text: string, extra: { rowSpan?: number; colSpan?: number } = { rowSpan: 2 }): ReactNode => <th style={head} {...extra}>{text}</th>
  return (
    <>
      <p style={{ fontFamily: FONT, fontSize: '14px', color: '#000', margin: '0 0 14px' }}>{title}, recorded/reported security event for perusal.</p>
      <table width={WIDTHS.reduce((a, b) => a + b)} cellSpacing={0} style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: WIDTHS.reduce((a, b) => a + b), background: '#fff' }}>
        <colgroup>{WIDTHS.map((w, i) => <col key={i} width={w} style={{ width: w }} />)}</colgroup>
        <thead>
          <tr><th colSpan={12} style={{ ...head, background: '#000', color: '#fff', fontSize: '14px' }}>COMCEN Daily Operations Brief</th></tr>
          <tr>{th('Site/ Property')}{th('Time')}{th('Location')}{th('Category')}{th('Sub-Category')}{th('Brief Description')}{th('Significant?', { colSpan: 2 })}{th('Actions Taken')}{th('Status', { colSpan: 2 })}{th('Pictures')}</tr>
          <tr>{th('Yes', {})}{th('No', {})}{th('Open', {})}{th('Closed', {})}</tr>
          <tr><th colSpan={12} style={{ ...head, fontSize: '14px' }}>FILINVEST CITY</th></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={12} style={{ ...centred, padding: '16px' }}>No verified security event for this day.</td></tr>}
          {sites.map(([site, events]) => events.map(({ record: c, pictures, more }, i) => (
            <tr key={c.summary.icn}>
              {i === 0 && <td data-site rowSpan={events.length} style={centred}>{site}</td>}
              <td style={centred}>{toLocalInput(c.summary.occurredAt).slice(11).replace(':', '')}H</td>
              <td style={centred}>{c.summary.locationText}</td>
              <td style={blue}>{c.summary.category.name.toUpperCase()}</td>
              <td style={blue}>{c.subcategory}</td>
              <td style={cell}><Lines text={c.description} /></td>
              <Tick on={c.significant === true} /><Tick on={c.significant === false} />
              <td style={cell}><Lines text={actions(c)} /></td>
              <Tick on={!settled(c)} /><Tick on={settled(c)} />
              <td style={{ ...centred, padding: '2px' }}><Pictures pictures={pictures} />{more > 0 && <div style={{ fontSize: '11px' }}>+{more} more in {c.summary.icn}</div>}</td>
            </tr>
          )))}
        </tbody>
      </table>
    </>
  )
}

/** Two to a line; the first takes the full width when the number is odd. */
function Pictures({ pictures }: { pictures: Picture[] }) {
  return pictures.map((p, i) => {
    const room = pictures.length % 2 && i === 0 ? PICTURES : PICTURES / 2 - 2
    const scale = Math.min(room / p.width, MAX_HEIGHT / p.height) // Tall phone photos would stretch the row.
    const width = Math.round(p.width * scale)
    const height = Math.round(p.height * scale)
    return <img key={i} src={p.data} alt={`Picture ${i + 1}`} width={width} height={height} style={{ width, height, margin: '1px', display: 'inline-block', verticalAlign: 'top' }} />
  })
}

import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { api, query } from '../lib/api'
import { date, severityLabel, toLocalInput } from '../lib/format'
import type { Case, Dashboard, IncidentStatus, Summary } from '../lib/types'
import { fileUrl, isImage } from './files'

/** ComCen's e-mail table, used by the daily brief and the management summary. */

const MAX_PICTURES = 4
const PAGE = 100
/** Records opened at the same time, so that a long period does not flood the server. */
const AT_ONCE = 8

interface Picture { data: string; width: number; height: number }
export interface Row { record: Case; pictures: Picture[]; more: number }

/** December 21, 2026 */
export const longDate = (day: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'long' }).format(new Date(day))

/** Wide tables print sideways. For the whole page while mounted, because a named page has no effect inside a dialog. */
export const PrintLandscape = () => <style>{'@page { size: A4 landscape; margin: 8mm; }'}</style>

/** The verified incidents of a period with what the table needs, oldest first. */
export async function loadRows(filter: { from: string; to: string; severity?: string }, withPictures = true): Promise<Row[]> {
  const found: Summary[] = []
  for (let page = 0; ; page++) {
    const { items, total } = await api.get<{ items: Summary[]; total: number }>(`/api/incidents${query({ ...filter, page, size: PAGE })}`)
    found.push(...items)
    if (!items.length || found.length >= total) break
  }
  found.sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
  const load = async ({ icn }: Summary): Promise<Row> => {
    const record = await api.get<Case>(`/api/incidents/${icn}`)
    const images = withPictures ? record.events.flatMap((e) => e.files).filter(isImage) : []
    const pictures = await Promise.all(images.slice(0, MAX_PICTURES).map((f) => shrink(fileUrl(icn, f.id, true))))
    return { record, pictures: pictures.filter((p) => p !== null), more: Math.max(0, images.length - MAX_PICTURES) }
  }
  const rows: Row[] = []
  for (let i = 0; i < found.length; i += AT_ONCE) rows.push(...await Promise.all(found.slice(i, i + AT_ONCE).map(load)))
  return rows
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

export async function copyRich(node: HTMLElement) {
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
const WIDTHS = [90, 56, 108, 116, 98, 192, 38, 38, 182, 44, 50, PICTURES + 10]

const settled = (status: IncidentStatus, closed: boolean) => closed || (status !== 'OPEN' && status !== 'PENDING')
/** What the guard did first, then what each later update and the closure added. */
const actions = (c: Case) => [c.actionTaken, ...c.events.filter((e) => e.type === 'STATUS_UPDATED').map((e) => e.note), c.summary.recordStatus === 'CLOSED' ? c.closureBasis : null].filter(Boolean).join('\n\n')
const Lines = ({ text }: { text: string }) => text.split('\n').map((line, i) => <Fragment key={i}>{i > 0 && <br />}{line}</Fragment>)
const Tick = ({ on }: { on: boolean }) => <td style={{ ...centred, fontSize: '20px', fontWeight: 'bold' }}>{on ? '✓' : ''}</td>

const th = (text: string, extra: { rowSpan?: number; colSpan?: number } = { rowSpan: 2 }) => <th style={head} {...extra}>{text}</th>
/** 1422H, below its date when the table covers more than one day. */
const When = ({ at, dated }: { at: string; dated?: boolean }) => <td style={centred}>{dated && <>{date(at)}<br /></>}{toLocalInput(at).slice(11).replace(':', '')}H</td>
/** In order of the first incident of each site. */
const bySite = <T,>(rows: T[], site: (row: T) => string) => [...new Set(rows.map(site))].map((name) => [name, rows.filter((r) => site(r) === name)] as const)

/** Black title, column headings and the property band; both tables share them. */
function Frame({ title, intro, widths, columns, empty, children }: { title: string; intro: ReactNode; widths: number[]; columns: ReactNode; empty: boolean; children: ReactNode }) {
  const width = widths.reduce((a, b) => a + b)
  return (
    <>
      <div style={{ fontFamily: FONT, fontSize: '14px', color: '#000', margin: '0 0 14px' }}>{intro}</div>
      <table width={width} cellSpacing={0} style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width, background: '#fff' }}>
        <colgroup>{widths.map((w, i) => <col key={i} width={w} style={{ width: w }} />)}</colgroup>
        <thead>
          <tr><th colSpan={widths.length} style={{ ...head, background: '#000', color: '#fff', fontSize: '14px' }}>{title}</th></tr>
          {columns}
          <tr><th colSpan={widths.length} style={{ ...head, fontSize: '14px' }}>FILINVEST CITY</th></tr>
        </thead>
        <tbody>
          {empty && <tr><td colSpan={widths.length} style={{ ...centred, padding: '16px' }}>No verified security event.</td></tr>}
          {children}
        </tbody>
      </table>
    </>
  )
}

export function BriefTable({ title, intro, rows, dated }: { title: string; intro: ReactNode; rows: Row[]; dated?: boolean }) {
  return (
    <Frame title={title} intro={intro} widths={WIDTHS} empty={!rows.length} columns={<>
      <tr>{th('Site/ Property')}{th('Time')}{th('Location')}{th('Category')}{th('Sub-Category')}{th('Brief Description')}{th('Significant?', { colSpan: 2 })}{th('Actions Taken')}{th('Status', { colSpan: 2 })}{th('Pictures')}</tr>
      <tr>{th('Yes', {})}{th('No', {})}{th('Open', {})}{th('Closed', {})}</tr>
    </>}>
      {bySite(rows, (r) => r.record.summary.zone).map(([site, events]) => events.map(({ record: c, pictures, more }, i) => {
        const closed = settled(c.summary.status, c.summary.recordStatus === 'CLOSED')
        return (
          <tr key={c.summary.icn}>
            {i === 0 && <td data-site rowSpan={events.length} style={centred}>{site}</td>}
            <When at={c.summary.occurredAt} dated={dated} />
            <td style={centred}>{c.summary.locationText}</td>
            <td style={blue}>{c.summary.category.name.toUpperCase()}</td>
            <td style={blue}>{c.subcategory}</td>
            <td style={cell}><Lines text={c.description} /></td>
            <Tick on={c.significant === true} /><Tick on={c.significant === false} />
            <td style={cell}><Lines text={actions(c)} /></td>
            <Tick on={!closed} /><Tick on={closed} />
            <td style={{ ...centred, padding: '2px' }}><Pictures pictures={pictures} />{more > 0 && <div style={{ fontSize: '11px' }}>+{more} more in {c.summary.icn}</div>}</td>
          </tr>
        )
      }))}
    </Frame>
  )
}

/** The same layout for readers without case access: nothing that could identify a person or an exact place. */
export function RestrictedTable({ title, intro, rows }: { title: string; intro: ReactNode; rows: Dashboard['rows'] }) {
  return (
    <Frame title={title} intro={intro} widths={[200, 110, 240, 110, 60, 60]} empty={!rows.length} columns={<>
      <tr>{th('Site/ Property')}{th('Time')}{th('Category')}{th('Severity')}{th('Status', { colSpan: 2 })}</tr>
      <tr>{th('Open', {})}{th('Closed', {})}</tr>
    </>}>
      {bySite([...rows].reverse(), (r) => r.zone).map(([site, events]) => events.map((r, i) => (
        <tr key={r.icn}>
          {i === 0 && <td data-site rowSpan={events.length} style={centred}>{site}</td>}
          <When at={r.occurredAt} dated />
          <td style={blue}>{r.category.toUpperCase()}</td>
          <td style={centred}>{severityLabel[r.severity]}</td>
          <Tick on={!settled(r.status, r.closed)} /><Tick on={settled(r.status, r.closed)} />
        </tr>
      )))}
    </Frame>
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

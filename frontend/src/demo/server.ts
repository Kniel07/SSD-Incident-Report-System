import rows from '../../../backend/src/main/resources/demo-incidents.csv?raw'
import { ApiError } from '../lib/api'
import { demoFiles } from '../lib/demo'
import { manilaDate } from '../lib/format'
import type { Case, CaseAlert, CaseEvent, CaseFile, Category, EventType, GuardCode, IncidentStatus, Role, Severity, Shift, Summary, Trigger, User, Zone } from '../lib/types'

/**
 * A stand-in for the Spring Boot API, for the public demonstration only. It follows the same roles and rules as
 * IncidentService and IncidentQueries, on fictional data kept in this browser tab. It is not a security boundary.
 */

type Account = Omit<User, 'mustChangePassword'> & { enabled: boolean }
interface Upload extends CaseFile { content: string | null; sample: string | null }
type Entry = Omit<CaseEvent, 'files'> & { files: Upload[] }
type Alert = Omit<CaseAlert, 'group'> & { code: string; reminded: boolean }
type Stored = Omit<Case, 'summary' | 'reviewed' | 'possibleDuplicates' | 'events' | 'alerts'>
  & Omit<Summary, 'category' | 'zone' | 'overdue'>
  & { categoryId: number; submittedBy: number; events: Entry[]; alerts: Alert[]; reviewedBy: number[] }
interface Group { code: string; name: string; emails: string }
interface State {
  user: number | null; nextId: number; accounts: Account[]; categories: Category[]; zones: Zone[]; guardCodes: GuardCode[]; groups: Group[]
  incidents: Stored[]; log: { id: number; at: string; username: string; action: string; target: string | null; ip: string | null }[]
}

const STORE = 'ssd-demo-state-4'
const GUARD_CODES = ['OIC', 'Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hawk', 'Lima', 'Juliet', 'Kilo', 'Central 1', 'Central 2', 'Whisky', 'Battle Truck']
const AGENCY = 'Mahugani Security Agency'
const LIMIT = 1024 ** 3
const TIERS: Record<Severity, number> = { LOW: 1, MEDIUM: 2, HIGH: 4, CRITICAL: 5 }
const ACK_MINUTES: Record<Severity, number | null> = { LOW: null, MEDIUM: 60, HIGH: 15, CRITICAL: 5 }
const LEVELS = Object.keys(TIERS) as Severity[]
const FINISHED: IncidentStatus[] = ['TURNED_OVER_BARANGAY', 'TURNED_OVER_PNP', 'RESOLVED']
const GUARD_EVENTS: EventType[] = ['SUBMITTED', 'CLARIFICATION_REQUESTED', 'CLARIFICATION_ANSWERED', 'APPROVED', 'STATUS_UPDATED', 'CLOSED', 'REOPENED', 'MARKED_DUPLICATE']

const refuse = (status: number, message: string): never => { throw new ApiError(status, message) }
const text = (v: unknown) => String(v ?? '').trim()
const orNull = (v: unknown) => text(v) || null
const iso = (ms: number) => new Date(ms).toISOString()
const manila = (at: string) => new Date(Date.parse(at) + 8 * 3_600_000)
const shiftAt = (at: string): Shift => { const h = manila(at).getUTCHours(); return h >= 6 && h < 18 ? 'DAY' : 'NIGHT' }

// ------------------------------------------------------------------ starting data

function seed(): State {
  const category = (id: number, name: string, icon: string, color: string, subcategories: string[]): Category => ({ id, name, icon, color, active: true, subcategories })
  const zone = (id: number, name: string, latitude: number, longitude: number): Zone => ({ id, name, latitude, longitude, active: true })
  const account = (id: number, username: string, displayName: string, role: Role, notificationGroup: string | null = null, caseAccess = false, employer: string | null = null): Account =>
    ({ id, username, displayName, role, employer, notificationGroup, caseAccess, enabled: true })
  const s: State = {
    user: null, nextId: 1000, incidents: [], log: [],
    accounts: [
      account(1, 'guard', 'SG R. Mendoza', 'GUARD', null, false, AGENCY), account(2, 'comcen', 'ComCen Operator 1', 'COMCEN'),
      account(3, 'ssd', 'FAI-SSD Supervisor', 'SSD', 'SUPERVISOR'), account(4, 'manager', 'FAI-SSD Manager', 'SSD', 'MANAGER'),
      account(5, 'gm', 'Filinvest City GM', 'MANAGEMENT', 'FC_GM', true), account(6, 'executive', 'Executive Viewer', 'MANAGEMENT'),
      account(7, 'dpo', 'Data Privacy Officer', 'AUDITOR'), account(8, 'admin', 'IT Administrator', 'ADMIN'),
    ],
    categories: [
      category(1, 'Theft / Pilferage', 'fa-mask', '#E11D48', ['Snatching / Pickpocketing', 'Shoplifting', 'Theft from vehicle']),
      category(2, 'Traffic / Vehicular', 'fa-car-burst', '#D97706', ['Collision', 'Illegal parking / Obstruction', 'Pedestrian involved']),
      category(3, 'Trespassing / Unauthorized Access', 'fa-person-walking-dashed-line-arrow-right', '#6366F1', ['Perimeter breach', 'Restricted area entry']),
      category(4, 'Safety Hazard / Fire', 'fa-fire', '#EA580C', ['Fire / Smoke', 'Electrical hazard', 'Flooding']),
      category(5, 'Medical Emergency', 'fa-kit-medical', '#0D9488', ['Illness', 'Injury']),
      category(6, 'Property Damage', 'fa-hammer', '#64748B', ['Estate infrastructure', 'Vandalism']),
      category(7, 'Disturbance / Altercation', 'fa-users-slash', '#9333EA', ['Verbal altercation', 'Physical altercation']),
    ],
    guardCodes: GUARD_CODES.map((name, i) => ({ id: i + 1, name, active: true })),
    zones: [
      zone(1, 'Northgate Cyberzone', 14.4248, 121.039), zone(2, 'Civic Drive / Westgate', 14.4222, 121.035), zone(3, 'Spectrum Midway', 14.4176, 121.0367),
      zone(4, 'Palm Promenade', 14.4162, 121.0331), zone(5, 'Corporate Woods', 14.4108, 121.0385), zone(6, 'Festival Mall Perimeter', 14.417, 121.0407),
      zone(7, 'South Station Terminal', 14.4212, 121.0434),
    ],
    groups: [['SUPERVISOR', 'Supervisor', 'ssd.supervisor'], ['MANAGER', 'Manager', 'ssd.manager'], ['DEPT_HEAD', 'Department Head', 'ssd.head'], ['FC_GM', 'Filinvest City GM', 'fc.gm'], ['DSU', 'DSU', 'dsu']]
      .map(([code, name, mail]) => ({ code, name, emails: `${mail}@example.invalid` })),
  }
  const now = Date.now()
  const [guard, comcen, ssd] = s.accounts
  const counters = new Map<number, number>()
  rows.split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split('|')).sort((a, b) => +b[0] - +a[0]).forEach((r) => {
    const occurred = now - +r[0] * 86_400_000
    const submittedAt = iso(occurred + 6 * 60_000)
    const year = manila(submittedAt).getUTCFullYear()
    counters.set(year, (counters.get(year) ?? 0) + 1)
    const hotline = r[13] === 'COMCEN_HOTLINE'
    const severity = (r[10] || null) as Severity | null
    const status = r[11] as IncidentStatus
    const recordStatus = r[15] as Stored['recordStatus']
    const zoneId = s.zones.find((z) => z.name === r[4])!.id
    const i: Stored = {
      icn: `ICN-${year}-${String(counters.get(year)).padStart(4, '0')}`, recordStatus, status, channel: hotline ? 'COMCEN_HOTLINE' : 'FIELD_PATROL',
      categoryId: s.categories.find((c) => c.name === r[2])!.id, subcategory: r[3], severity, zoneId, guardCode: GUARD_CODES[1 + ([...r[14]].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 8)], locationText: r[7], dutyGuardName: r[14],
      employer: AGENCY, callerName: hotline ? 'Estate Facilities caller' : null, callerDepartment: hotline ? 'Facilities' : null,
      occurredAt: iso(occurred), occurredApproximate: false, submittedAt, updatedAt: submittedAt, submittedBy: hotline ? comcen.id : guard.id,
      latitude: +r[5], longitude: +r[6], locationConfidence: hotline ? 'APPROXIMATE' : 'EXACT', locationSource: 'MAP_PIN',
      description: r[8], actionTaken: r[9], suspect: 'Not known', victim: 'Not known', witness: 'Not known', responders: 'Roving patrol',
      lateEntryReason: null, referralAgency: null, referralReference: null, actionOwner: null, dueDate: null, approvedAt: null, approvalShift: null,
      reviewerRemarks: null, significant: null, clarificationRequest: null, duplicateOfIcn: null, closedAt: null, closureBasis: null, events: [], alerts: [], reviewedBy: [],
    }
    const add = (type: EventType, at: number, by: Account, values: Partial<Entry>, photo?: string) => {
      i.updatedAt = iso(at)
      i.events.push({
        id: s.nextId++, type, at: i.updatedAt, actor: by.displayName, shift: by.role === 'COMCEN' ? shiftAt(i.updatedAt) : null, field: null, from: null, to: null, note: null, ...values,
        files: photo ? [{ id: s.nextId++, name: `${photo.replace(' ', '_')}.jpg`, contentType: 'image/jpeg', sizeBytes: 30_000, sha256: 'sample image', uploadedAt: iso(at), custodian: by.displayName, content: null, sample: photo }] : [],
      })
    }
    // Field reports reach ComCen without a pin or subcategory.
    if (!severity && !hotline) Object.assign(i, { subcategory: null, latitude: null, longitude: null, locationConfidence: 'DISTRICT_ONLY', locationSource: 'DISTRICT' })
    s.incidents.push(i)
    add('SUBMITTED', Date.parse(submittedAt), hotline ? comcen : guard, { to: 'OPEN' }, 'Scene photo')
    if (recordStatus === 'PENDING_CLARIFICATION') {
      i.clarificationRequest = 'Is this the same event as the field report from Westgate? Please confirm on the ground.'
      add('CLARIFICATION_REQUESTED', Date.parse(submittedAt) + 240_000, comcen, { note: i.clarificationRequest })
    }
    if (!severity) return
    const approved = Date.parse(submittedAt) + +r[12] * 60_000
    i.approvedAt = iso(approved)
    i.approvalShift = shiftAt(i.approvedAt)
    i.significant = severity === 'HIGH' || severity === 'CRITICAL'
    i.reviewerRemarks = 'Verified with ground security.'
    add('APPROVED', approved, comcen, { to: severity, note: i.reviewerRemarks })
    const acknowledged = status !== 'OPEN'
    for (const g of s.groups.slice(0, TIERS[severity])) {
      i.alerts.push({ id: s.nextId++, trigger: 'APPROVAL', severity, code: g.code, delivery: 'MAIL_DISABLED', createdAt: i.approvedAt, sentAt: null, ackDueAt: null,
        acknowledgedAt: acknowledged ? iso(approved + 150_000) : null, acknowledgedBy: acknowledged ? ssd.displayName : null, reminded: false })
    }
    if (status === 'PENDING') {
      i.actionOwner = 'Estate Engineering'
      i.dueDate = manilaDate(new Date(now + (+r[0] > 20 ? -6 : 3) * 86_400_000))
    }
    if (status === 'OPEN') return
    const updated = approved + Math.min(95, Math.floor(+r[0] * 60)) * 60_000
    if (status === 'TURNED_OVER_PNP') Object.assign(i, { referralAgency: 'PNP Alabang PCP', referralReference: 'Blotter entry on file' })
    add('STATUS_UPDATED', updated, comcen, { from: 'OPEN', to: status, note: 'Updated after confirmation from the responding unit.' }, 'Supporting evidence')
    if (recordStatus === 'CLOSED') {
      const closed = updated + 20 * 3_600_000
      i.closedAt = iso(closed)
      i.closureBasis = 'No outstanding action.'
      add('CLOSED', closed, ssd, { note: i.closureBasis }, 'Closure evidence')
    }
  })
  return s
}

/** A plainly labelled drawing in place of a real photograph. */
function sampleImage(title: string, icn: string, color: string, id: number) {
  let n = id * 7919
  const random = (max: number) => { n = (n * 1103515245 + 12345) % 2147483648; return n % max }
  let blocks = ''
  for (let x = -20; x < 960;) {
    const [w, h, shade] = [60 + random(90), 120 + random(240), 40 + random(50)]
    blocks += `<rect x="${x}" y="${430 - h}" width="${w}" height="${h}" fill="rgb(${shade},${shade + 14},${shade + 30})"/>`
    for (let y = 445 - h; y < 415; y += 24) for (let wx = x + 10; wx < x + w - 14; wx += 20) if (!random(3)) blocks += `<rect x="${wx}" y="${y}" width="9" height="12" fill="#f2d48a" opacity=".6"/>`
    x += w + 6
  }
  return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><rect width="960" height="540" fill="#4a6580"/>${blocks}<rect y="430" width="960" height="110" fill="#39434e"/><rect y="500" width="960" height="40" fill="${color}"/><text x="24" y="527" font-family="sans-serif" font-weight="700" font-size="20" fill="#fff">SAMPLE IMAGE - ${title} - ${icn}</text></svg>`], { type: 'image/svg+xml' })
}

// ------------------------------------------------------------------ state

let state = load()
function load(): State {
  try {
    const saved = sessionStorage.getItem(STORE)
    if (saved) return JSON.parse(saved)
  } catch { /* Storage is blocked or damaged: start fresh. */ }
  return seed()
}
function save() {
  try { sessionStorage.setItem(STORE, JSON.stringify(state)) } catch { /* Full or blocked: the demo then lasts until the page reloads. */ }
}
function publishFile(f: Upload, icn: string, color: string) {
  if (f.content) {
    const [head, data] = f.content.split(',')
    demoFiles.set(f.id, URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: head.slice(5).split(';')[0] })))
  } else demoFiles.set(f.id, URL.createObjectURL(sampleImage(f.sample ?? `${f.contentType.split('/')[0]} not kept in the demo`, icn, color, f.id)))
}
for (const i of state.incidents) for (const e of i.events) for (const f of e.files) publishFile(f, i.icn, state.categories.find((c) => c.id === i.categoryId)!.color)
save()

const TYPES = /\.(jpe?g|png|webp|gif|heic|mp4|webm|mov|avi|mkv|mp3|m4a|wav|pdf|txt|csv|zip|docx?|xlsx?)$/i
async function store(files: File[], icn: string, by: Account, color: string): Promise<Upload[]> {
  if (files.reduce((sum, f) => sum + f.size, 0) > LIMIT) refuse(413, 'Attachments may not exceed 1 GB in total per submission.')
  const wrong = files.find((f) => !TYPES.test(f.name))
  if (wrong) refuse(400, `"${wrong.name}" is not an accepted file type. Use photos, video, audio, PDF, Office files or ZIP.`)
  return Promise.all(files.map(async (f) => {
    // Only small pictures are kept, because browser storage is limited.
    const keep = /^image\/(jpeg|png|webp|gif)$/.test(f.type) && f.size < 400_000
    const content = keep ? await new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(r.result as string); r.readAsDataURL(f) }) : null
    const hash = f.size < 50_000_000 && crypto.subtle ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('') : 'not computed in the demo'
    const upload: Upload = { id: state.nextId++, name: f.name, contentType: f.type || 'application/octet-stream', sizeBytes: f.size, sha256: hash, uploadedAt: iso(Date.now()), custodian: by.displayName, content, sample: null }
    publishFile(upload, icn, color)
    return upload
  }))
}

// ------------------------------------------------------------------ reading

const seesCases = (u: Account) => u.role === 'COMCEN' || u.role === 'SSD' || ((u.role === 'MANAGEMENT' || u.role === 'AUDITOR') && u.caseAccess)
const awaits = (i: Stored) => i.recordStatus === 'REPORTED' || i.recordStatus === 'PENDING_CLARIFICATION'
const official = (i: Stored) => i.recordStatus === 'VERIFIED' || i.recordStatus === 'CLOSED'
const overdue = (i: Stored) => i.recordStatus === 'VERIFIED' && !FINISHED.includes(i.status) && i.dueDate !== null && i.dueDate < manilaDate()
const categoryOf = (i: Stored) => state.categories.find((c) => c.id === i.categoryId)!
const zoneOf = (i: Stored) => state.zones.find((z) => z.id === i.zoneId)!
const newestFirst = (a: Stored, b: Stored) => b.occurredAt.localeCompare(a.occurredAt)

function summary(i: Stored): Summary {
  const { id, name, icon, color } = categoryOf(i)
  return { icn: i.icn, recordStatus: i.recordStatus, status: i.status, channel: i.channel, category: { id, name, icon, color }, severity: i.severity, zone: zoneOf(i).name,
    locationText: i.locationText, dutyGuardName: i.dutyGuardName, occurredAt: i.occurredAt, submittedAt: i.submittedAt, updatedAt: i.updatedAt, dueDate: i.dueDate, overdue: overdue(i) }
}
function find(icn: string, u: Account) {
  return state.incidents.find((i) => i.icn === icn && (seesCases(u) || (u.role === 'GUARD' && i.submittedBy === u.id))) ?? refuse(404, 'The incident was not found.')
}
function detail(i: Stored, u: Account): Case {
  const full = seesCases(u)
  const { events, alerts, reviewedBy, submittedBy: _by, categoryId: _category, ...rest } = i
  const window = 2 * 3_600_000
  return {
    ...rest, summary: summary(i), reviewerRemarks: full ? i.reviewerRemarks : null, significant: full ? i.significant : null, reviewed: full && reviewedBy.includes(u.id),
    events: events.filter((e) => full || GUARD_EVENTS.includes(e.type)).map((e) => ({ ...e, note: full || e.type !== 'APPROVED' ? e.note : null, files: e.files.map(({ content: _c, sample: _s, ...f }) => f) })),
    alerts: full ? alerts.map(({ code, reminded: _r, ...a }) => ({ ...a, group: state.groups.find((g) => g.code === code)!.name })) : [],
    possibleDuplicates: full && awaits(i) ? state.incidents.filter((o) => o !== i && o.recordStatus !== 'DUPLICATE' && o.categoryId === i.categoryId && o.zoneId === i.zoneId
      && Math.abs(Date.parse(o.occurredAt) - Date.parse(i.occurredAt)) <= window).map(summary) : [],
  }
}

function search(q: URLSearchParams) {
  const [term, page, size] = [text(q.get('q')).toLowerCase(), +(q.get('page') ?? 0), +(q.get('size') ?? 25)]
  const found = state.incidents.filter((i) => official(i)
    && (!term || [i.icn, i.locationText, i.description, i.dutyGuardName, i.referralReference ?? ''].some((v) => v.toLowerCase().includes(term)))
    && (!q.get('categoryId') || i.categoryId === +q.get('categoryId')!) && (!q.get('severity') || i.severity === q.get('severity')) && (!q.get('status') || i.status === q.get('status'))
    && (!q.get('zoneId') || i.zoneId === +q.get('zoneId')!) && (!q.get('from') || manilaDate(new Date(i.occurredAt)) >= q.get('from')!) && (!q.get('to') || manilaDate(new Date(i.occurredAt)) <= q.get('to')!)
    && (!q.get('overdue') || overdue(i))).sort(newestFirst)
  return { items: found.slice(page * size, (page + 1) * size).map(summary), total: found.length, page, size }
}

function markers(days: number, u: Account) {
  const team = u.role === 'COMCEN' || u.role === 'SSD'
  const from = Date.now() - days * 86_400_000
  const exact = seesCases(u)
  return {
    generalized: !exact,
    markers: state.incidents.filter((i) => (official(i) || (team && awaits(i))) && Date.parse(i.occurredAt) >= from).sort(newestFirst).map((i, n) => {
      const z = zoneOf(i)
      const base = { categoryId: i.categoryId, severity: i.severity, status: i.status, closed: i.recordStatus === 'CLOSED', zoneId: i.zoneId }
      return exact
        ? { ...base, key: i.icn, icn: i.icn, verified: official(i), place: i.locationText, latitude: i.latitude ?? z.latitude, longitude: i.longitude ?? z.longitude, exact: i.locationConfidence === 'EXACT', occurredAt: i.occurredAt, reviewed: i.reviewedBy.includes(u.id) }
        : { ...base, key: `district-${n}`, icn: null, verified: true, place: null, latitude: z.latitude, longitude: z.longitude, exact: false, occurredAt: `${manilaDate(new Date(i.occurredAt))}T00:00:00+08:00`, reviewed: false }
    }),
  }
}

function dashboard(q: URLSearchParams) {
  const [from, to, severity] = [q.get('from')!, q.get('to')!, q.get('severity')]
  const list = state.incidents.filter((i) => { const d = manilaDate(new Date(i.occurredAt)); return official(i) && d >= from && d <= to && (!severity || i.severity === severity) }).sort(newestFirst)
  const count = (...s: IncidentStatus[]) => list.filter((i) => s.includes(i.status)).length
  const levels = (l: Stored[]) => Object.fromEntries(LEVELS.map((s) => [s, l.filter((i) => i.severity === s).length])) as Record<Severity, number>
  const median = (l: Stored[]) => {
    const v = l.map((i) => Math.floor((Date.parse(i.approvedAt!) - Date.parse(i.submittedAt)) / 1000)).sort((a, b) => a - b)
    const m = v.length >> 1
    return v.length % 2 ? v[m] : Math.floor((v[m - 1] + v[m]) / 2)
  }
  const byCategory = state.categories.map((c) => ({ c, own: list.filter((i) => i.categoryId === c.id) })).filter(({ own }) => own.length)
    .map(({ c, own }) => ({ name: c.name, icon: c.icon, bySeverity: levels(own), total: own.length })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
  const byZone = Object.fromEntries(state.zones.map((z) => [z.name, list.filter((i) => i.zoneId === z.id).length] as const).filter(([, n]) => n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])))
  const reviewTimes = [...LEVELS].reverse().flatMap((s) => (['DAY', 'NIGHT'] as Shift[]).map((shift) => ({ s, shift, own: list.filter((i) => i.severity === s && i.approvalShift === shift) })))
    .filter(({ own }) => own.length).map(({ s, shift, own }) => ({ severity: s, shift, reports: own.length, medianSeconds: median(own) }))
  return {
    from, to, generatedAt: iso(Date.now()), verified: list.length, awaitingReview: state.incidents.filter(awaits).length, open: count('OPEN'), pending: count('PENDING'),
    turnedOver: count('TURNED_OVER_BARANGAY', 'TURNED_OVER_PNP'), resolved: count('RESOLVED'), closed: list.filter((i) => i.recordStatus === 'CLOSED').length, overdue: list.filter(overdue).length,
    medianReviewSeconds: list.length ? median(list) : null, bySeverity: levels(list), byCategory, byZone, reviewTimes,
    rows: list.map((i) => ({ icn: i.icn, occurredAt: i.occurredAt, category: categoryOf(i).name, zone: zoneOf(i).name, severity: i.severity!, status: i.status, closed: i.recordStatus === 'CLOSED', overdue: overdue(i) })),
  }
}

// ------------------------------------------------------------------ changing

function record(i: Stored, type: EventType, by: Account | null, values: Partial<Entry> = {}, files: Upload[] = []) {
  i.updatedAt = iso(Date.now())
  i.events.push({ id: state.nextId++, type, at: i.updatedAt, actor: by?.displayName ?? 'System', shift: by?.role === 'COMCEN' ? shiftAt(i.updatedAt) : null, field: null, from: null, to: null, note: null, ...values, files })
}
function raise(i: Stored, severity: Severity, trigger: Trigger, groups: Group[]) {
  const minutes = trigger === 'NO_ACKNOWLEDGMENT' ? null : ACK_MINUTES[severity]
  for (const g of groups) {
    i.alerts.push({ id: state.nextId++, trigger, severity, code: g.code, delivery: 'MAIL_DISABLED', createdAt: iso(Date.now()), sentAt: null, ackDueAt: minutes ? iso(Date.now() + minutes * 60_000) : null, acknowledgedAt: null, acknowledgedBy: null, reminded: false })
  }
}
/** Same escalation as the server: remind the silent group once and alert the next one up. */
function remindSilentGroups() {
  for (const i of state.incidents) {
    for (const a of i.alerts.filter((x) => x.ackDueAt && !x.acknowledgedAt && !x.reminded && Date.parse(x.ackDueAt) < Date.now())) {
      a.reminded = true
      const at = state.groups.findIndex((g) => g.code === a.code)
      const targets = state.groups.slice(at, at + 2)
      raise(i, a.severity, 'NO_ACKNOWLEDGMENT', targets)
      record(i, 'NO_ACKNOWLEDGMENT', null, { to: targets.map((g) => g.name).join(', ') })
    }
  }
}

type Body = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- request bodies, as posted by the forms

async function submit(b: Body, files: File[], u: Account) {
  const hotline = u.role === 'COMCEN'
  if (hotline && !text(b.callerName)) refuse(400, "Enter the hotline caller's name.")
  if (Date.parse(b.occurredAt) > Date.now() + 300_000) refuse(400, 'The incident time cannot be in the future.')
  const pinned = b.latitude !== null && b.longitude !== null
  const now = iso(Date.now())
  const year = manila(now).getUTCFullYear()
  const last = Math.max(0, ...state.incidents.filter((i) => i.icn.startsWith(`ICN-${year}-`)).map((i) => +i.icn.split('-')[2]))
  const icn = `ICN-${year}-${String(last + 1).padStart(4, '0')}`
  const category = state.categories.find((c) => c.id === +b.categoryId) ?? refuse(400, 'Choose a category from the list.')
  const known = (v: unknown) => text(v) || 'Not known'
  const uploads = await store(files, icn, u, category.color)
  const i: Stored = {
    icn, recordStatus: 'REPORTED', status: b.status, channel: hotline ? 'COMCEN_HOTLINE' : 'FIELD_PATROL', categoryId: category.id, subcategory: orNull(b.subcategory), severity: null,
    zoneId: +b.zoneId, guardCode: state.guardCodes.find((g) => g.id === +b.guardCodeId)?.name ?? refuse(400, 'Choose a code name from the list.'), locationText: text(b.locationText), dutyGuardName: text(b.dutyGuardName), employer: hotline ? orNull(b.employer) : u.employer,
    callerName: hotline ? text(b.callerName) : null, callerDepartment: hotline ? orNull(b.callerDepartment) : null, occurredAt: b.occurredAt, occurredApproximate: !!b.occurredApproximate, submittedAt: now, updatedAt: now, submittedBy: u.id,
    latitude: pinned ? b.latitude : null, longitude: pinned ? b.longitude : null, locationConfidence: pinned ? b.locationConfidence : 'DISTRICT_ONLY', locationSource: pinned ? b.locationSource : 'DISTRICT',
    description: text(b.description), suspect: known(b.suspect), victim: known(b.victim), witness: known(b.witness), responders: known(b.responders), actionTaken: text(b.actionTaken), lateEntryReason: orNull(b.lateEntryReason),
    referralAgency: null, referralReference: null, actionOwner: null, dueDate: null, approvedAt: null, approvalShift: null, reviewerRemarks: null, significant: null, clarificationRequest: null, duplicateOfIcn: null, closedAt: null, closureBasis: null, events: [], alerts: [], reviewedBy: [],
  }
  record(i, 'SUBMITTED', u, { to: i.status, note: i.lateEntryReason && `Late entry: ${i.lateEntryReason}` }, uploads)
  state.incidents.push(i)
  return { icn, submittedAt: now }
}

function correct(i: Stored, b: Body, u: Account) {
  if (i.recordStatus === 'CLOSED' || i.recordStatus === 'DUPLICATE') refuse(409, 'Reopen the record before correcting it.')
  if (!applyChanges(i, b, u)) refuse(400, 'Nothing was changed.')
}

/** Logs one event per real change, with the old value, and returns their number. */
function applyChanges(i: Stored, b: Body, u: Account) {
  const before = i.events.length
  const change = (field: string, from: string | null, to: unknown, assign: () => void) => {
    if (!text(to) || from === to) return
    assign()
    record(i, 'CORRECTED', u, { field, from, to: String(to), note: text(b.reason) })
  }
  if (b.categoryId && +b.categoryId !== i.categoryId) {
    const next = state.categories.find((c) => c.id === +b.categoryId)!
    change('Category', categoryOf(i).name, next.name, () => { i.categoryId = next.id; i.subcategory = null })
  }
  change('Subcategory', i.subcategory, b.subcategory, () => { i.subcategory = b.subcategory })
  if (b.occurredAt && Date.parse(b.occurredAt) > Date.now() + 300_000) refuse(400, 'The incident time cannot be in the future.')
  change('Incident time', i.occurredAt, b.occurredAt, () => { i.occurredAt = b.occurredAt })
  if (b.zoneId && +b.zoneId !== i.zoneId) {
    const next = state.zones.find((z) => z.id === +b.zoneId)!
    change('District', zoneOf(i).name, next.name, () => { i.zoneId = next.id })
  }
  if (b.latitude) {
    change('Map pin', i.latitude === null ? null : `${i.latitude.toFixed(5)}, ${i.longitude!.toFixed(5)}`, `${b.latitude.toFixed(5)}, ${b.longitude.toFixed(5)}`,
      () => Object.assign(i, { latitude: b.latitude, longitude: b.longitude, locationConfidence: b.pinApproximate ? 'APPROXIMATE' : 'EXACT', locationSource: 'MAP_PIN' }))
  }
  for (const [field, name] of [['Location', 'locationText'], ['Description', 'description'], ['Suspect', 'suspect'], ['Victim', 'victim'], ['Witness', 'witness'], ['Responders', 'responders'], ['Action taken', 'actionTaken']] as const) {
    change(field, i[name], b[name], () => { i[name] = b[name] })
  }
  const yesNo = (v: unknown) => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : null)
  change('Significant', yesNo(i.significant), yesNo(b.significant), () => { i.significant = b.significant })
  return i.events.length - before
}

async function caseAction(i: Stored, action: string, b: Body, files: File[], u: Account) {
  const needs = (...roles: Role[]) => { if (!roles.includes(u.role)) refuse(403, 'Your role may not do this.') }
  const reviewing = () => { if (!awaits(i)) refuse(409, 'Another operator has already processed this report.') }
  const verified = () => { if (i.recordStatus !== 'VERIFIED') refuse(409, i.recordStatus === 'CLOSED' ? 'This record is closed. Reopen it first.' : 'ComCen must verify this report first.') }
  const evidence = (required: boolean) => (required && !files.length ? refuse(400, 'Attach supporting evidence. It is mandatory for this update.') : store(files, i.icn, u, categoryOf(i).color))
  const reach = (s: Severity) => state.groups.slice(0, TIERS[s])
  switch (action) {
    case 'immediate-alert':
      needs('COMCEN'); reviewing()
      if (TIERS[b.severity as Severity] < TIERS.HIGH) refuse(400, 'Immediate alerts are for high and critical events.')
      record(i, 'IMMEDIATE_ALERT', u, { to: b.severity })
      return raise(i, b.severity, 'IMMEDIATE_ALERT', reach(b.severity))
    case 'approve':
      needs('COMCEN'); reviewing()
      if (typeof b.significant !== 'boolean') refuse(400, 'Answer whether the report is significant')
      applyChanges(i, { significant: b.significant, subcategory: b.subcategory, zoneId: b.zoneId, latitude: b.latitude, longitude: b.longitude, pinApproximate: b.pinApproximate, reason: 'Completed by ComCen at verification' }, u)
      Object.assign(i, { recordStatus: 'VERIFIED', severity: b.severity, approvedAt: iso(Date.now()), approvalShift: shiftAt(iso(Date.now())), reviewerRemarks: orNull(b.remarks) })
      record(i, 'APPROVED', u, { to: b.severity, note: i.reviewerRemarks })
      return raise(i, b.severity, 'APPROVAL', reach(b.severity))
    case 'clarification':
      needs('COMCEN'); reviewing()
      Object.assign(i, { recordStatus: 'PENDING_CLARIFICATION', clarificationRequest: text(b.reason) })
      return record(i, 'CLARIFICATION_REQUESTED', u, { note: text(b.reason) })
    case 'clarification-answer': {
      needs('GUARD', 'COMCEN')
      if (i.recordStatus !== 'PENDING_CLARIFICATION') refuse(409, 'This report is not waiting for clarification.')
      const kept = await evidence(false)
      i.recordStatus = 'REPORTED'
      return record(i, 'CLARIFICATION_ANSWERED', u, { note: text(b.text) }, kept)
    }
    case 'duplicate': {
      needs('COMCEN'); reviewing()
      const icn = text(b.originalIcn).toUpperCase()
      const original = state.incidents.find((o) => o.icn === icn) ?? refuse(404, `${icn} was not found.`)
      if (original === i || original.recordStatus === 'DUPLICATE') refuse(400, 'Link to the original report, not to itself or to another duplicate.')
      Object.assign(i, { recordStatus: 'DUPLICATE', duplicateOfIcn: icn })
      return record(i, 'MARKED_DUPLICATE', u, { to: icn, note: orNull(b.remarks) })
    }
    case 'status': {
      needs('COMCEN', 'SSD'); verified()
      const kept = await evidence(true)
      const from = i.status
      i.status = b.status
      if (i.status.startsWith('TURNED')) Object.assign(i, { referralAgency: orNull(b.referralAgency), referralReference: orNull(b.referralReference) })
      return record(i, 'STATUS_UPDATED', u, { from, to: i.status, note: text(b.notes) }, kept)
    }
    case 'severity': {
      needs('COMCEN'); verified()
      const from = i.severity!
      if (from === b.severity) refuse(400, `The severity is already ${from}.`)
      i.severity = b.severity
      record(i, 'SEVERITY_REVISED', u, { from, to: b.severity, note: text(b.reason) })
      return raise(i, b.severity, 'SEVERITY_REVISION', reach(b.severity).slice(TIERS[from]))
    }
    case 'correction': needs('COMCEN', 'SSD'); return correct(i, b, u)
    case 'follow-up': {
      needs('COMCEN', 'SSD'); verified()
      const from = i.actionOwner && `${i.actionOwner}, due ${i.dueDate}`
      Object.assign(i, { actionOwner: text(b.actionOwner), dueDate: b.dueDate })
      return record(i, 'FOLLOW_UP_SET', u, { from, to: `${i.actionOwner}, due ${i.dueDate}` })
    }
    case 'notes': needs('COMCEN', 'SSD'); return record(i, 'NOTE_ADDED', u, { note: text(b.text) }, await evidence(false))
    case 'close': {
      needs('SSD'); verified()
      if (!FINISHED.includes(i.status)) refuse(409, 'Resolve or turn over the incident before closing it.')
      const kept = await evidence(true)
      Object.assign(i, { recordStatus: 'CLOSED', closedAt: iso(Date.now()), closureBasis: text(b.text) })
      return record(i, 'CLOSED', u, { note: i.closureBasis }, kept)
    }
    case 'reopen': {
      needs('SSD')
      if (i.recordStatus !== 'CLOSED') refuse(409, 'Only closed records can be reopened.')
      const from = i.status
      Object.assign(i, { recordStatus: 'VERIFIED', status: 'OPEN', closedAt: null, closureBasis: null })
      return record(i, 'REOPENED', u, { from, to: 'OPEN', note: text(b.reason) })
    }
    default: refuse(404, 'Not found.')
  }
}

function upsert<T extends { id: number }>(list: T[], id: string | undefined, values: Omit<T, 'id'>) {
  const known = list.find((x) => x.id === Number(id))
  if (known) return Object.assign(known, values)
  const added = { id: state.nextId++, ...values } as T
  list.push(added)
  return added
}

// ------------------------------------------------------------------ routing

async function route(method: string, path: string, q: URLSearchParams, b: Body, files: File[]): Promise<unknown> {
  const me = state.accounts.find((a) => a.id === state.user && a.enabled)
  if (path === '/auth/session') return { user: me ? { ...me, caseAccess: seesCases(me), mustChangePassword: false } : null }
  if (path === '/demo/accounts') return state.accounts.filter((a) => a.enabled)
  const log = (u: Account, action: string, target: string | null = null) => state.log.unshift({ id: state.nextId++, at: iso(Date.now()), username: u.username, action, target, ip: 'demo' })
  if (path === '/auth/login') {
    const next = state.accounts.find((a) => a.username === b.username && a.enabled) ?? refuse(401, 'Unknown account.')
    state.user = next.id
    log(next, 'LOGIN')
    return
  }
  if (path === '/auth/logout') { state.user = null; return }
  if (path === '/auth/password') return refuse(400, 'The public demo has no passwords.')
  const u = me ?? refuse(401, 'Sign in first.')
  const needs = (...roles: Role[]) => { if (!roles.includes(u.role)) refuse(403, 'Your role may not do this.') }
  const [, area, id, action] = path.split('/')

  if (area === 'reference') {
    if (!id) return { categories: state.categories, zones: state.zones, guardCodes: state.guardCodes, escalation: Object.fromEntries(LEVELS.map((s) => [s, state.groups.slice(0, TIERS[s]).map((g) => g.name)])), maxSubmissionBytes: LIMIT, mapEnabled: true, baseUrl: 'http://localhost' }
    needs('SSD', 'ADMIN')
    if (id === 'notification-groups' && !action) return state.groups
    log(u, id === 'categories' ? 'CATEGORY_CHANGED' : id === 'zones' ? 'LOCATION_CHANGED' : id === 'guard-codes' ? 'GUARD_CODE_CHANGED' : 'RECIPIENTS_CHANGED', text(b.name) || action)
    if (id === 'notification-groups') return Object.assign(state.groups.find((g) => g.code === action)!, { emails: text(b.emails) })
    if (id === 'categories') return upsert(state.categories, action, { name: text(b.name), icon: b.icon, color: b.color, active: b.active, subcategories: b.subcategories })
    if (id === 'guard-codes') return upsert(state.guardCodes, action, { name: text(b.name), active: b.active })
    return upsert(state.zones, action, { name: text(b.name), latitude: b.latitude, longitude: b.longitude, active: b.active })
  }
  if (area === 'admin') {
    needs('ADMIN')
    if (method === 'GET') return state.accounts
    if (!action && state.accounts.some((a) => a.username === b.username)) refuse(409, 'That username is already in use.')
    if (Number(action) === u.id && (!b.enabled || b.role !== 'ADMIN')) refuse(400, 'You cannot disable or demote your own account.')
    log(u, action ? 'USER_UPDATED' : 'USER_CREATED', text(b.username))
    return upsert(state.accounts, action, { username: text(b.username), displayName: text(b.displayName), role: b.role, employer: orNull(b.employer), notificationGroup: orNull(b.notificationGroup), caseAccess: b.caseAccess, enabled: b.enabled })
  }
  if (area === 'map') { needs('COMCEN', 'SSD', 'MANAGEMENT', 'AUDITOR'); return markers(+(q.get('days') ?? 90), u) }
  if (area === 'dashboard') { needs('COMCEN', 'SSD', 'MANAGEMENT', 'AUDITOR'); return dashboard(q) }
  if (area === 'audit') {
    needs('AUDITOR', 'ADMIN')
    const term = text(q.get('q')).toLowerCase()
    return state.log.filter((e) => `${e.username} ${e.action} ${e.target ?? ''}`.toLowerCase().includes(term)).slice(0, 300)
  }
  if (area === 'notifications') {
    const mine = state.incidents.flatMap((i) => i.alerts.filter((a) => a.code === u.notificationGroup).map((a) => ({ i, a })))
    if (method === 'GET') {
      return mine.map(({ i, a }) => ({ id: a.id, icn: i.icn, category: categoryOf(i).name, icon: categoryOf(i).icon, color: categoryOf(i).color, zone: zoneOf(i).name, severity: a.severity, trigger: a.trigger, createdAt: a.createdAt, ackDueAt: a.ackDueAt, acknowledgedAt: a.acknowledgedAt, acknowledgedBy: a.acknowledgedBy }))
        .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    }
    const target = mine.find(({ a }) => a.id === Number(id)) ?? refuse(403, 'Only the alerted role can acknowledge this alert.')
    for (const a of target.i.alerts) if (a.code === u.notificationGroup && !a.acknowledgedAt) Object.assign(a, { acknowledgedAt: iso(Date.now()), acknowledgedBy: u.displayName })
    return
  }
  if (area === 'incidents') {
    if (!id) {
      if (method === 'POST') { needs('GUARD', 'COMCEN'); return submit(b, files, u) }
      return seesCases(u) ? search(q) : refuse(403, 'Your role may not do this.')
    }
    if (id === 'queue') { needs('COMCEN', 'SSD'); return state.incidents.filter(awaits).sort((x, y) => x.submittedAt.localeCompare(y.submittedAt)).map(summary) }
    if (id === 'mine') { needs('GUARD', 'COMCEN'); return state.incidents.filter((i) => i.submittedBy === u.id).sort((x, y) => y.submittedAt.localeCompare(x.submittedAt)).map(summary) }
    const i = find(id, u)
    if (action === 'reviewed') {
      i.reviewedBy = i.reviewedBy.filter((x) => x !== u.id)
      if (method === 'PUT') i.reviewedBy.push(u.id)
      return
    }
    if (method === 'POST') await caseAction(i, action, b, files, u)
    else log(u, 'CASE_VIEWED', id)
    return detail(i, u)
  }
  return refuse(404, 'Not found.')
}

export async function handle<T>(method: string, url: string, body: unknown = {}, files: File[] = []): Promise<T> {
  const { pathname, searchParams } = new URL(url, 'http://demo')
  remindSilentGroups()
  try {
    // A copy, as over a network, so that screens never share objects with the store.
    const result = await route(method, pathname.replace(/^\/api/, ''), searchParams, (body ?? {}) as Body, files)
    return (result === undefined ? undefined : structuredClone(result)) as T
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('session-ended'))
    throw e
  } finally {
    save()
  }
}

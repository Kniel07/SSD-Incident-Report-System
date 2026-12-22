import type { EventType, IncidentStatus, RecordStatus, Role, Severity, Trigger } from './types'

/** All times are shown in Philippine time, whatever the device is set to. */
const ZONE = 'Asia/Manila'
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
const stampFormat = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: '2-digit', month: 'short', year: 'numeric' })
const isoFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'short' })

export const dateTime = (iso: string) => dateTimeFormat.format(new Date(iso))
export const stamp = (iso: string) => stampFormat.format(new Date(iso))
export const date = (iso: string) => dateFormat.format(new Date(iso))

/** Value for <input type="datetime-local">, in Philippine time. */
export const toLocalInput = (d: Date | string) => isoFormat.format(new Date(d)).replace(' ', 'T')
export const fromLocalInput = (value: string) => new Date(`${value}:00+08:00`).toISOString()
export const manilaDate = (d = new Date()) => isoFormat.format(d).slice(0, 10)
export const daysBefore = (days: number) => manilaDate(new Date(Date.now() - days * 86_400_000))

export function ago(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`
  return `${Math.round(minutes / 1440)} days ago`
}

export function duration(seconds: number) {
  if (seconds < 60) return `${seconds} s`
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`
  return `${(seconds / 3600).toFixed(1)} h`
}

export function fileSize(bytes: number) {
  if (!bytes) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

export const SEVERITIES: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
export const STATUSES: IncidentStatus[] = ['OPEN', 'PENDING', 'TURNED_OVER_BARANGAY', 'TURNED_OVER_PNP', 'RESOLVED']

export const severityLabel: Record<Severity, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' }
export const severityColor: Record<Severity, string> = { LOW: '#3B82C4', MEDIUM: '#E0A800', HIGH: '#E8590C', CRITICAL: '#9F1239' }
export const severityMeaning: Record<Severity, string> = {
  LOW: 'Minor, limited impact, no known injury',
  MEDIUM: 'Contained, needs coordination',
  HIGH: 'Significant safety risk, injury or damage',
  CRITICAL: 'Imminent threat to life or major emergency',
}
export const statusLabel: Record<IncidentStatus, string> = {
  OPEN: 'Open', PENDING: 'Pending', TURNED_OVER_BARANGAY: 'Turned Over to Barangay',
  TURNED_OVER_PNP: 'Turned Over to PNP/Traffic Bureau', RESOLVED: 'Resolved',
}
export const recordLabel: Record<RecordStatus, string> = {
  REPORTED: 'Awaiting verification', PENDING_CLARIFICATION: 'Pending clarification', VERIFIED: 'Verified',
  DUPLICATE: 'Duplicate / linked', CLOSED: 'Closed',
}
export const roleLabel: Record<Role, string> = {
  GUARD: 'Roving guard', COMCEN: 'ComCen reviewer', SSD: 'FAI-SSD', MANAGEMENT: 'Management',
  AUDITOR: 'Data privacy / audit', ADMIN: 'IT administrator',
}
export const eventLabel: Record<EventType, string> = {
  SUBMITTED: 'Report submitted', IMMEDIATE_ALERT: 'Immediate alert sent', CLARIFICATION_REQUESTED: 'Clarification requested',
  CLARIFICATION_ANSWERED: 'Clarification answered', APPROVED: 'Verified and escalated', MARKED_DUPLICATE: 'Linked as duplicate',
  STATUS_UPDATED: 'Status updated', SEVERITY_REVISED: 'Severity revised', CORRECTED: 'Record corrected',
  FOLLOW_UP_SET: 'Follow-up assigned', NOTE_ADDED: 'Note', NO_ACKNOWLEDGMENT: 'Alert not acknowledged', CLOSED: 'Closed', REOPENED: 'Reopened',
}
export const triggerLabel: Record<Trigger, string> = {
  IMMEDIATE_ALERT: 'Immediate alert (unverified)', APPROVAL: 'Verified incident', SEVERITY_REVISION: 'Severity revised',
  NO_ACKNOWLEDGMENT: 'Reminder: not acknowledged',
}

/** Audit values are stored as codes; show the words people use. */
export const readable = (value: string | null) =>
  value === null ? '—' : (statusLabel[value as IncidentStatus] ?? severityLabel[value as Severity] ?? value)

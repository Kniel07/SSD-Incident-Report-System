export type Role = 'GUARD' | 'COMCEN' | 'SSD' | 'MANAGEMENT' | 'AUDITOR' | 'ADMIN'
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
export type IncidentStatus = 'OPEN' | 'PENDING' | 'TURNED_OVER_BARANGAY' | 'TURNED_OVER_PNP' | 'RESOLVED'
export type RecordStatus = 'REPORTED' | 'PENDING_CLARIFICATION' | 'VERIFIED' | 'DUPLICATE' | 'CLOSED'
export type Channel = 'FIELD_PATROL' | 'COMCEN_HOTLINE'
export type Shift = 'DAY' | 'NIGHT'
export type EventType =
  | 'SUBMITTED' | 'IMMEDIATE_ALERT' | 'CLARIFICATION_REQUESTED' | 'CLARIFICATION_ANSWERED' | 'APPROVED'
  | 'MARKED_DUPLICATE' | 'STATUS_UPDATED' | 'SEVERITY_REVISED' | 'CORRECTED' | 'FOLLOW_UP_SET' | 'NOTE_ADDED'
  | 'NO_ACKNOWLEDGMENT' | 'CLOSED' | 'REOPENED'

export interface User {
  id: number; username: string; displayName: string; role: Role; employer: string | null
  notificationGroup: string | null; caseAccess: boolean; mustChangePassword: boolean
}
export interface Category { id: number; name: string; icon: string; color: string; active: boolean; subcategories: string[] }
export interface Zone { id: number; name: string; latitude: number; longitude: number; active: boolean }
export interface GuardCode { id: number; name: string; active: boolean }
export interface Reference {
  categories: Category[]; zones: Zone[]; guardCodes: GuardCode[]; escalation: Record<Severity, string[]>
  maxSubmissionBytes: number; mapEnabled: boolean; baseUrl: string
}
export interface Summary {
  icn: string; recordStatus: RecordStatus; status: IncidentStatus; channel: Channel
  category: { id: number; name: string; icon: string; color: string }
  severity: Severity | null; zone: string; locationText: string; dutyGuardName: string
  occurredAt: string; submittedAt: string; updatedAt: string; dueDate: string | null; overdue: boolean
}
export interface CaseFile {
  id: number; name: string; contentType: string; sizeBytes: number; sha256: string; uploadedAt: string; custodian: string
}
export interface CaseEvent {
  id: number; type: EventType; at: string; actor: string; shift: Shift | null
  field: string | null; from: string | null; to: string | null; note: string | null; files: CaseFile[]
}
export type Trigger = 'IMMEDIATE_ALERT' | 'APPROVAL' | 'SEVERITY_REVISION' | 'NO_ACKNOWLEDGMENT'
export interface CaseAlert {
  id: number; trigger: Trigger; severity: Severity; group: string
  delivery: 'QUEUED' | 'SENT' | 'FAILED' | 'MAIL_DISABLED'
  createdAt: string; sentAt: string | null; ackDueAt: string | null; acknowledgedAt: string | null; acknowledgedBy: string | null
}
export interface Case {
  summary: Summary; subcategory: string | null; guardCode: string; employer: string | null
  callerName: string | null; callerDepartment: string | null; occurredApproximate: boolean; zoneId: number
  latitude: number | null; longitude: number | null
  locationConfidence: 'EXACT' | 'APPROXIMATE' | 'DISTRICT_ONLY'; locationSource: 'MAP_PIN' | 'DEVICE_GPS' | 'DISTRICT'
  description: string; suspect: string; victim: string; witness: string; responders: string; actionTaken: string
  lateEntryReason: string | null; referralAgency: string | null; referralReference: string | null; actionOwner: string | null
  approvedAt: string | null; approvalShift: Shift | null; reviewerRemarks: string | null; significant: boolean | null; clarificationRequest: string | null
  duplicateOfIcn: string | null; closedAt: string | null; closureBasis: string | null; reviewed: boolean
  events: CaseEvent[]; alerts: CaseAlert[]; possibleDuplicates: Summary[]
}
export interface Marker {
  key: string; icn: string | null; categoryId: number; severity: Severity | null; status: IncidentStatus
  verified: boolean; closed: boolean; zoneId: number; place: string | null
  latitude: number; longitude: number; exact: boolean; occurredAt: string; reviewed: boolean
}
export interface InboxItem {
  id: number; icn: string; category: string; icon: string; color: string; zone: string; severity: Severity
  trigger: Trigger; createdAt: string; ackDueAt: string | null; acknowledgedAt: string | null; acknowledgedBy: string | null
}
export interface Dashboard {
  from: string; to: string; generatedAt: string; verified: number; awaitingReview: number; open: number; pending: number
  turnedOver: number; resolved: number; closed: number; overdue: number; medianReviewSeconds: number | null
  bySeverity: Record<Severity, number>
  byCategory: { name: string; icon: string; bySeverity: Record<Severity, number>; total: number }[]
  byZone: Record<string, number>
  reviewTimes: { severity: Severity; shift: Shift; reports: number; medianSeconds: number }[]
  rows: { icn: string; occurredAt: string; category: string; zone: string; severity: Severity; status: IncidentStatus; closed: boolean; overdue: boolean }[]
}

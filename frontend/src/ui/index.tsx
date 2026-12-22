import { cloneElement, createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { fileSize, recordLabel, severityColor, severityLabel, statusLabel } from '../lib/format'
import type { IncidentStatus, RecordStatus, Severity } from '../lib/types'

export function Icon({ name, className = '' }: { name: string; className?: string }) {
  return <i className={`fa-solid ${name} ${className}`} aria-hidden />
}

export function SeverityBadge({ value, dark = false }: { value: Severity | null; dark?: boolean }) {
  const tone = dark ? 'bg-white/10 text-white' : 'border border-slate-200 bg-white text-slate-800'
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>
      <span className="size-2.5 rounded-full" style={{ background: value ? severityColor[value] : '#94a3b8' }} />
      {value ? severityLabel[value] : 'Severity not set'}
    </span>
  )
}

const statusTone: Record<IncidentStatus, string> = {
  OPEN: 'bg-sky-100 text-sky-900', PENDING: 'bg-amber-100 text-amber-900',
  TURNED_OVER_BARANGAY: 'bg-indigo-100 text-indigo-900', TURNED_OVER_PNP: 'bg-purple-100 text-purple-900',
  RESOLVED: 'bg-teal-100 text-teal-900',
}
export function StatusBadge({ value }: { value: IncidentStatus }) {
  return <span className={`inline-block rounded-xl px-2.5 py-0.5 text-xs font-semibold ${statusTone[value]}`}>{statusLabel[value]}</span>
}

export function RecordBadge({ value }: { value: RecordStatus }) {
  const tone = value === 'VERIFIED' ? 'bg-teal-700 text-white' : value === 'CLOSED' ? 'bg-slate-700 text-white' : value === 'DUPLICATE' ? 'bg-slate-200 text-slate-800' : 'bg-amber-200 text-amber-950'
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{recordLabel[value]}</span>
}

export function Field({ label, required, hint, error, children }: {
  label: string; required?: boolean; hint?: string; error?: string; children: ReactElement<{ id?: string; 'aria-describedby'?: string }>
}) {
  const id = useId()
  const notes = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className="block text-sm font-semibold text-slate-700">
        {label}{required && <span className="text-crimson"> *</span>}
      </label>
      {hint && <span id={`${id}-hint`} className="block text-xs leading-snug text-slate-600">({hint.replace(/\.$/, '')})</span>}
      <div className="mt-auto pt-1.5">{cloneElement(children, { id, 'aria-describedby': notes })}</div>
      {error && <span id={`${id}-error`} className="mt-1 block text-xs font-medium text-crimson">{error}</span>}
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <div role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
      <Icon name="fa-circle-exclamation" className="mt-0.5" /><div>{children}</div>
    </div>
  )
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-slate-500">
      <Icon name={icon} className="text-2xl text-slate-300" /><div>{children}</div>
    </div>
  )
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold text-navy">{title}</h1>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

/** Native dialog: focus trap, Escape and inert background come from the browser. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean | 'sheet' }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl p-0 shadow-2xl backdrop:bg-navy/60 ${wide === 'sheet' ? 'max-w-[1290px]' : wide ? 'max-w-4xl' : 'max-w-lg'}`}>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 no-print">
        <h2 id={id} className="font-bold text-navy">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
          <Icon name="fa-xmark" />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  )
}

export function FilePicker({ files, onChange, maxBytes, required, dark }: {
  files: File[]; onChange: (files: File[]) => void; maxBytes: number; required?: boolean; dark?: boolean
}) {
  const [refused, setRefused] = useState(false)
  const total = files.reduce((sum, f) => sum + f.size, 0)
  const add = (list: FileList | null) => {
    const next = [...files, ...Array.from(list ?? [])]
    const tooBig = next.reduce((sum, f) => sum + f.size, 0) > maxBytes
    setRefused(tooBig)
    if (!tooBig) onChange(next)
  }
  const frame = dark ? 'border-white/20 text-slate-200' : 'border-slate-300 text-slate-700'
  return (
    <div className={`rounded-xl border border-dashed p-3 text-sm ${frame}`}>
      <div className="flex flex-wrap items-center gap-3">
        <label className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold focus-within:outline-2 focus-within:outline-teal ${dark ? 'bg-white/10 hover:bg-white/20' : 'bg-slate-100 text-navy hover:bg-slate-200'}`}>
          <Icon name="fa-paperclip" className="mr-2" />Add files
          <input type="file" multiple className="sr-only" accept="image/*,video/*,audio/*,.pdf,.txt,.csv,.zip,.doc,.docx,.xls,.xlsx"
            onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        </label>
        <span className="tabular-nums">{fileSize(total)} of {fileSize(maxBytes)}</span>
        {required && files.length === 0 && <span className="font-semibold text-amber-700">Evidence required</span>}
      </div>
      <div className={`mt-2 h-1.5 overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-slate-200'}`}>
        <div className="h-full bg-teal-600" style={{ width: `${Math.min(100, (total / maxBytes) * 100)}%` }} />
      </div>
      {refused && <p role="alert" className="mt-2 font-medium text-crimson">Not added: the total would exceed 1 GB.</p>}
      {files.length > 0 && (
        <ul className="mt-2 space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="tabular-nums opacity-70">{fileSize(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, n) => n !== i))} className="px-1.5 opacity-70 hover:opacity-100">
                <Icon name="fa-xmark" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const ToastContext = createContext<(message: string) => void>(() => undefined)
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; message: string }[]>([])
  const next = useRef(0)
  const show = useCallback((message: string) => {
    const id = next.current++
    setItems((list) => [...list, { id, message }])
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), 5000)
  }, [])
  return (
    <ToastContext value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[2000] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} className="rounded-xl bg-navy px-4 py-2.5 text-sm font-medium text-white shadow-xl">
            <Icon name="fa-circle-check" className="mr-2 text-teal-300" />{t.message}
          </div>
        ))}
      </div>
    </ToastContext>
  )
}

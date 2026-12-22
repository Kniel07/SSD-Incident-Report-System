import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { BriefTable, copyRich, loadRows, longDate, PrintLandscape, type Row } from '../cases/brief'
import { errorText } from '../lib/api'
import { daysBefore, manilaDate } from '../lib/format'
import type { Summary } from '../lib/types'
import { useApi } from '../lib/useApi'
import { ErrorNote, Icon, PageHeader, useToast } from '../ui'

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
    loadRows({ from: day, to: day }).then((r) => live && setRows(r)).catch((e) => live && setError(errorText(e)))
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
      <PrintLandscape />
      <PageHeader title="Daily operations brief">
        <input type="date" aria-label="Date of the incidents" className="input w-auto" value={day} max={manilaDate()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button className="btn-teal" disabled={!rows} onClick={copy}><Icon name="fa-copy" />Copy for e-mail</button>
        <button className="btn-plain" disabled={!rows} onClick={() => window.print()}><Icon name="fa-print" />Print or save as PDF</button>
      </PageHeader>
      <ErrorNote>{error}</ErrorNote>
      {waiting > 0 && <p className="mb-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-950 ring-1 ring-amber-200"><Icon name="fa-triangle-exclamation" className="mr-2" />{waiting === 1 ? '1 report' : `${waiting} reports`} from this day still {waiting === 1 ? 'awaits' : 'await'} verification and {waiting === 1 ? 'is' : 'are'} not in the brief. <Link to="/queue" className="font-semibold underline">Open the queue</Link></p>}
      {!rows && !error && <p className="p-8 text-center text-slate-600">Preparing the brief…</p>}
      {rows && <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4"><div ref={sheet} className="print-sheet brief-sheet"><BriefTable title="COMCEN Daily Operations Brief" intro={`${longDate(day)}, recorded/reported security event for perusal.`} rows={rows} /></div></div>}
    </div>
  )
}

import { DEMO, demoFiles } from '../lib/demo'
import type { CaseFile } from '../lib/types'

export const fileUrl = (icn: string, id: number, inline = false) =>
  DEMO ? demoFiles.get(id) ?? '' : `/api/incidents/${icn}/attachments/${id}${inline ? '?inline=true' : ''}`
export const isImage = (f: CaseFile) => ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(f.contentType)

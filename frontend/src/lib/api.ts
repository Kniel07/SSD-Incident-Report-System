import { DEMO } from './demo'

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) {
    super(message)
  }
}

const OFFLINE = 'No connection to the server. Report urgent incidents by radio or phone; your entries stay on this screen.'

function csrfToken() {
  return decodeURIComponent(document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1] ?? '')
}

function toError(status: number, body: string) {
  // The server signals an ended session with 401; the session provider listens for this.
  if (status === 401) window.dispatchEvent(new Event('session-ended'))
  try {
    const parsed = JSON.parse(body)
    return new ApiError(status, parsed.message ?? 'The request failed.', parsed.fields ?? {})
  } catch {
    return new ApiError(status, status === 413 ? 'Attachments may not exceed 1 GB in total.' : 'The request failed.')
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (DEMO) return (await import('../demo/server')).handle<T>(method, path, body)
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(method === 'GET' ? {} : { 'X-XSRF-TOKEN': csrfToken() }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, OFFLINE)
  }
  const text = await response.text()
  if (!response.ok) throw toError(response.status, text)
  return (text ? JSON.parse(text) : undefined) as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown = {}) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),

  /** Multipart request; XHR because fetch cannot report upload progress. */
  upload<T>(path: string, data: unknown, files: File[], onProgress?: (fraction: number) => void): Promise<T> {
    if (DEMO) return import('../demo/server').then((s) => s.handle<T>('POST', path, data, files))
    const form = new FormData()
    form.append('data', new Blob([JSON.stringify(data)], { type: 'application/json' }))
    files.forEach((f) => form.append('files', f))
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', path)
      xhr.setRequestHeader('X-XSRF-TOKEN', csrfToken())
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
      xhr.onerror = () => reject(new ApiError(0, OFFLINE))
      xhr.onload = () =>
        xhr.status < 300 ? resolve(JSON.parse(xhr.responseText)) : reject(toError(xhr.status, xhr.responseText))
      xhr.send(form)
    })
  },
}

export function query(params: Record<string, string | number | boolean | null | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '' && value !== false) search.set(key, String(value))
  }
  return search.size ? `?${search}` : ''
}

export function errorText(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong.'
}

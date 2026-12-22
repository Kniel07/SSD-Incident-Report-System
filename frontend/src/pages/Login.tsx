import { useState, type FormEvent } from 'react'
import { api, errorText } from '../lib/api'
import { BASE } from '../lib/demo'
import { useSession } from '../lib/session'
import { ErrorNote, Field, Icon } from '../ui'

export function Login() {
  const { refresh } = useSession()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      await refresh() // Makes sure a CSRF cookie exists.
      await api.post('/api/auth/login', { username: form.get('username'), password: form.get('password') })
      await refresh()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-navy p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-2xl bg-white p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <img src={`${BASE}/icon.svg`} alt="" className="size-12" />
          <div><h1 className="font-bold leading-tight text-navy">Security Incident Reporting</h1><p className="text-sm text-slate-600">FAI-SSD, Filinvest City</p></div>
        </div>
        <Field label="Username"><input name="username" className="input" autoComplete="username" autoCapitalize="none" required autoFocus /></Field>
        <Field label="Password"><input name="password" type="password" className="input" autoComplete="current-password" required /></Field>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="flex gap-2 text-sm text-slate-600"><Icon name="fa-tower-broadcast" className="mt-1" />In an emergency, radio or call ComCen first. Record it here when it is safe.</p>
      </form>
    </main>
  )
}

export function ChangePassword() {
  const { user, refresh, signOut } = useSession()
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const target = e.currentTarget
    const form = new FormData(target)
    setError('')
    if (form.get('replacement') !== form.get('again')) return setError('The two new passwords differ.')
    try {
      await api.post('/api/auth/password', { current: form.get('current'), replacement: form.get('replacement') })
      target.reset()
      setDone(true)
      await refresh()
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <form onSubmit={submit} className="card mx-auto mt-8 max-w-md space-y-4 p-6">
      <h1 className="text-lg font-bold text-navy">Change password</h1>
      {user?.mustChangePassword && <p className="text-sm text-slate-600">Replace your temporary password to continue.</p>}
      <Field label="Current password"><input name="current" type="password" autoComplete="current-password" className="input" required /></Field>
      <Field label="New password" hint="At least 10 characters"><input name="replacement" type="password" autoComplete="new-password" minLength={10} maxLength={72} className="input" required /></Field>
      <Field label="Repeat new password"><input name="again" type="password" autoComplete="new-password" className="input" required /></Field>
      <ErrorNote>{error}</ErrorNote>
      {done && <p role="status" className="text-sm font-semibold text-teal-800">Password changed.</p>}
      <div className="flex justify-between"><button type="button" className="btn-plain" onClick={signOut}>Sign out</button><button className="btn-primary">Change password</button></div>
    </form>
  )
}

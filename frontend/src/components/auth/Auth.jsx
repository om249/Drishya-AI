import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { usePlatform } from '../../services/platform'
import { api } from '../../services/api'
import { ErrorMessage } from '../common/Feedback'
import { BrandGlyph, NovaMark } from '../common/Brand'
import { Field, PasswordField } from '../common/FormFields'
import { PublicHeader } from '../Landing'

function AuthLayout({ theme, setTheme, onHome, children }) {
  return <div className="public-page auth-shell">
    <PublicHeader theme={theme} setTheme={setTheme} onHome={onHome} />
    <main className="public-shell auth-layout">
      <aside className="auth-intro">
        <div className="visual-grid" aria-hidden="true" />
        <NovaMark size="large" />
        <div className="auth-intro-copy">
          <strong>Make practice a habit.</strong>
          <p>Pick a role, work through realistic interview questions, and use your feedback to decide what to practice next.</p>
        </div>
      </aside>
      <div className="auth-form-area">
        <button type="button" className="back-link" onClick={onHome}><ArrowLeft size={16} aria-hidden="true" /> Back to Drishya</button>
        {children}
      </div>
    </main>
  </div>
}

export default function Auth({ done, initialRegister, theme, setTheme, onHome }) {
  const platform = usePlatform()
  const [register, setRegister] = useState(initialRegister)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reset, setReset] = useState(null)
  const [notice, setNotice] = useState('')

  async function resetPassword(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (!reset) {
        const address = form.get('email')
        const result = await api('/auth/password-reset', { method: 'POST', body: JSON.stringify({ email: address }) })
        setNotice(result.message)
        setReset(address)
      } else {
        const result = await api('/auth/password-reset/confirm', {
          method: 'POST',
          body: JSON.stringify({ email: reset, code: form.get('code'), password: form.get('password') }),
        })
        setNotice(result.message)
        setReset(null)
        setRegister(false)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')

    const form = new FormData(e.currentTarget)

    try {
      if (register) {
        const value = form.get('email')

        await api('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: form.get('name'),
            email: value,
            password: form.get('password'),
          }),
        })

        setEmail(value)
        return
      }

      const result = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: form.get('email'),
          password: form.get('password'),
        }),
      })

      localStorage.setItem('drishya_token', result.access_token)
      done()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function verify(e) {
    e.preventDefault()
    setBusy(true)
    setError('')

    const form = new FormData(e.currentTarget)

    try {
      await api('/auth/verify-registration', {
        method: 'POST',
        body: JSON.stringify({
          email,
          code: form.get('code'),
        }),
      })

      const result = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password: form.get('password'),
        }),
      })

      localStorage.setItem('drishya_token', result.access_token)
      done()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function resendVerification() {
    setBusy(true)
    setError('')

    try {
      const response = await api('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      setNotice(response.message)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  const layout = { theme, setTheme, onHome }
  const resetting = register === 'reset'
  const title = email ? 'Verify your email' : resetting ? 'Reset your password' : register ? 'Create your account' : 'Sign in to Drishya'
  const description = email ? <>Enter the six-digit code sent to <strong>{email}</strong>.</>
    : resetting ? (reset ? <>Enter the code sent to <strong>{reset}</strong>.</> : 'Enter the email associated with your account.')
      : register ? (platform?.registration === 'invite-only' ? 'Use the email address on your staging invitation.' : 'Create a free account to start practicing with Nova.') : 'Continue your interview and career preparation.'

  const formRef = useRef(null)
  useEffect(() => {
    formRef.current?.querySelector('input')?.focus()
  }, [title, reset])

  function switchMode(next) {
    setRegister(next)
    setReset(null)
    setNotice('')
    setError('')
  }

  return <AuthLayout {...layout}>
    <form ref={formRef} className="auth-card" key={title + Boolean(reset)} onSubmit={email ? verify : resetting ? resetPassword : submit} aria-labelledby="auth-title" aria-busy={busy}>
      <BrandGlyph />
      <header className="auth-heading"><h1 id="auth-title">{title}</h1><p>{description}</p></header>
      {email ? <>
        <Field label="Verification code" name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" />
        <PasswordField />
      </> : resetting ? (reset ? <>
        <Field label="Reset code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
        <PasswordField newPassword />
      </> : <Field label="Email" name="email" type="email" autoComplete="email" required />) : <>
        {register && <Field label="Full name" name="name" required minLength={2} maxLength={100} autoComplete="name" />}
        <Field label="Email" name="email" required type="email" placeholder="you@example.com" autoComplete="email" />
        <PasswordField newPassword={register === true} />
        {!register && <button type="button" className="text-btn auth-forgot" disabled={busy} onClick={() => switchMode('reset')}>Forgot your password?</button>}
      </>}
      {notice && <p role="status" className="status-message success"><CheckCircle2 size={16} aria-hidden="true" />{notice}</p>}
      {error && <ErrorMessage message={error} />}
      <button className="primary-btn full-btn" disabled={busy}>
        {busy && <span className="spinner" aria-hidden="true" />}
        {busy ? 'Please wait…' : email ? 'Verify account' : resetting ? (reset ? 'Update password' : 'Request a reset code') : register ? 'Create account' : 'Sign in'}
      </button>
      {email ? <button type="button" onClick={resendVerification} className="text-btn" disabled={busy}>Resend verification code</button>
        : resetting ? <button type="button" className="text-btn" disabled={busy} onClick={() => switchMode(false)}>Back to sign in</button>
          : (register || platform?.registration !== 'closed') && <p className="auth-switch">{register ? 'Already have an account?' : 'New to Drishya?'}{' '}
            <button type="button" className="text-btn" disabled={busy} onClick={() => switchMode(!register)}>{register ? 'Sign in' : 'Create an account'}</button>
          </p>}
    </form>
  </AuthLayout>
}

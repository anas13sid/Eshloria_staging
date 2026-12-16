import { useEffect, useRef, useState } from 'react'
import { authRequest } from '../api/auth.js'

const headings = { login: 'Sign in', signup: 'Create an account', reset: 'Reset your password' }

export default function CustomerAuth({ onAuthenticated, checkout = false }) {
  const [purpose, setPurpose] = useState('login')
  const [step, setStep] = useState('email')
  const [email, setEmail] = useState('')
  const [challengeId, setChallengeId] = useState('')
  const [resendAt, setResendAt] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const formArea = useRef(null)

  useEffect(() => {
    formArea.current?.querySelector('input:not([type="hidden"]):not([disabled])')?.focus()
  }, [step, challengeId])

  useEffect(() => {
    if (!resendAt) return
    function update() {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) setResendAt(0)
    }
    const timer = setInterval(update, 250)
    return () => clearInterval(timer)
  }, [resendAt])

  function startCountdown(duration) {
    setSeconds(duration)
    setResendAt(Date.now() + duration * 1000)
  }

  function choose(next) {
    setPurpose(next)
    setStep('email')
    setChallengeId('')
    setError('')
    setNotice('')
  }

  function editEmail() {
    setStep('email')
    setChallengeId('')
    setResendAt(0)
    setSeconds(0)
    setError('')
    setNotice('')
  }

  async function run(action) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function requestCode() {
    setStep('code')
    await run(async () => {
      try {
        const result = await authRequest('otp/request', { email, purpose })
        setChallengeId(result.challengeId)
        startCountdown(result.retryAfter)
        setNotice('If this email can be used for this request, a code will arrive shortly.')
      } catch (error) {
        if (error.retryAfter) startCountdown(error.retryAfter)
        throw error
      }
    })
  }

  function submitEmail(event) {
    event.preventDefault()
    if (purpose === 'login') {
      setError('')
      setNotice('')
      setStep('password')
    } else {
      requestCode()
    }
  }

  function submitPassword(event) {
    event.preventDefault()
    const password = new FormData(event.currentTarget).get('password')
    run(async () => {
      const { customer } = await authRequest('password/login', { email, password })
      onAuthenticated(customer)
    })
  }

  function submitCode(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    run(async () => {
      const result = await authRequest('otp/complete', { ...fields, email, purpose, challengeId })
      if (result.reset) {
        choose('login')
        setStep('password')
        setNotice('Password updated. Sign in to continue.')
      } else {
        onAuthenticated(result.customer)
      }
    })
  }

  return <section className="checkout-section customer-auth" ref={formArea}>
    <h2 id="auth-dialog-heading">{headings[purpose]}</h2>
    {checkout && step === 'email' && !notice && <p>Use your account to keep this purchase in your order history.</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {step === 'email' ? <form className="form-grid" onSubmit={submitEmail}>
      <label className="field"><span>Email address</span>
        <input type="email" name="email" autoComplete="email" maxLength={254} required value={email}
          disabled={busy} onChange={event => setEmail(event.target.value)} />
      </label>
      <button className="btn btn--gold" disabled={busy}>{purpose === 'login' ? 'Continue' : 'Send email code'}</button>
    </form> : <>
      <div className="auth-email">
        <span>{email}</span><button className="link-underline" type="button" disabled={busy} onClick={editEmail}>Edit email</button>
      </div>
      {step === 'password' ? <>
        <form className="form-grid" onSubmit={submitPassword}>
          <input type="hidden" name="email" autoComplete="username" value={email} />
          <label className="field"><span>Password</span>
            <input type="password" name="password" autoComplete="current-password" maxLength={256} required />
          </label>
          <button className="btn btn--gold" disabled={busy}>Sign in</button>
        </form>
        <div className="auth-actions">
          <button className="link-underline" disabled={busy} onClick={requestCode}>Use an email code instead</button>
          <button className="link-underline" disabled={busy} onClick={() => choose('reset')}>Forgot password?</button>
        </div>
      </> : <>
        {challengeId && <form className="form-grid" key={challengeId} onSubmit={submitCode}>
          <label className="field"><span>Email code</span>
            <input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
          </label>
          {purpose === 'signup' && <label className="field"><span>Full name</span>
            <input name="name" autoComplete="name" maxLength={120} required />
          </label>}
          {purpose !== 'login' && <label className="field"><span>{purpose === 'reset' ? 'New password' : 'Password'}</span>
            <input type="password" name="password" autoComplete="new-password" minLength={15} maxLength={256} required
              aria-describedby="customer-password-help" />
            <small id="customer-password-help">Use 15 to 128 characters.</small>
          </label>}
          <button className="btn btn--gold" disabled={busy}>
            {purpose === 'signup' ? 'Create account' : purpose === 'reset' ? 'Set new password' : 'Sign in with code'}
          </button>
        </form>}
        <div className="auth-actions">
          <button className="link-underline" disabled={busy || seconds > 0} onClick={requestCode}>
            {seconds > 0 ? `Resend code in ${seconds}s` : challengeId ? 'Resend code' : 'Send email code'}
          </button>
          {purpose === 'login' && <button className="link-underline" disabled={busy} onClick={() => {
            setError('')
            setNotice('')
            setStep('password')
          }}>Use password</button>}
        </div>
      </>}
    </>}
    <div className="auth-actions auth-switch">
      {purpose === 'login' ? <button className="link-underline" disabled={busy} onClick={() => choose('signup')}>Create an account</button>
        : <button className="link-underline" disabled={busy} onClick={() => choose('login')}>Back to sign in</button>}
    </div>
  </section>
}

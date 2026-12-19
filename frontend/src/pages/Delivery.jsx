import { useEffect, useRef, useState } from 'react'
import { get } from '../api/post.js'

export function Delivery({ draft }) {
  const [pin, setPin] = useState(draft.pincode ?? '')
  const [rows, setRows] = useState([])
  const [status, setStatus] = useState('')
  const [selection, setSelection] = useState(draft)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(pin)) return
    const controller = new AbortController()
    setStatus('Looking up your PIN…')
    get('/api/checkout/pin/' + pin, controller.signal).then(({ locations }) => {
      if (controller.signal.aborted) return
      setRows(locations)
      setStatus(locations.length ? '' : 'PIN not found. Check all six digits.')
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('Could not load locations.')
    })
    return () => controller.abort()
  }, [pin, retry])

  let matches = rows
  const chosen = {}
  return <fieldset className="delivery-grid">
    <legend>Delivery address</legend>
    <label className="field"><span>PIN code</span>
      <input type="text" name="pincode" inputMode="numeric" autoComplete="postal-code" required
        pattern="[1-9][0-9]{5}" maxLength={6} placeholder="6 digits" value={pin}
        onChange={e => {
          setPin(e.target.value.replace(/\D/g, ''))
          setRows([])
          setSelection({})
          setStatus('')
        }} />
    </label>
    {['state', 'district', 'postOffice'].map(key => {
      const label = key === 'postOffice' ? 'Post office' : key
      const options = [...new Set(matches.map(row => row[key]))].sort()
      const value = options.length === 1 ? options[0] : (options.includes(selection[key]) ? selection[key] : '')
      const previous = { ...chosen }
      chosen[key] = value
      matches = matches.filter(row => row[key] === value)
      return <label key={key} className="field"><span>{label}</span>
        <select name={key} required value={value} onChange={e => setSelection({ ...previous, [key]: e.target.value })}>
          <option value="">{!rows.length ? 'Enter PIN first' : 'Choose ' + label}</option>
          {options.map(option => <option key={option}>{option}</option>)}
        </select>
      </label>
    })}
    <small role="status">{status || (rows.length ? 'Confirm the location above before paying.' : 'Enter your PIN to find your state, district and post office.')}
      {status.startsWith('Could') && <button type="button" onClick={() => setRetry(n => n + 1)}> Retry</button>}
    </small>
    <label className="field field--full"><span>City / village</span>
      <input type="text" required name="city" defaultValue={draft.city} autoComplete="address-level2" maxLength={100} pattern=".*\p{L}.*" title="Enter your city or village" />
    </label>
    <label className="field field--full"><span>House / flat number</span>
      <input type="text" required name="house" defaultValue={draft.house} pattern=".*[0-9].*" title="Include your house or flat number" autoComplete="address-line1" maxLength={150} placeholder="Flat 302, Rose Apartments" />
    </label>
    <label className="field field--full"><span>Street and locality</span>
      <input type="text" required name="locality" defaultValue={draft.locality} autoComplete="address-line2" minLength={3} maxLength={150} placeholder="Park Road, Civil Lines" />
    </label>
  </fieldset>
}

let loading
function loadWidget() {
  if (window.turnstile) return Promise.resolve()
  return loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.onload = resolve
    script.onerror = () => { loading = null; reject(new Error()) }
    document.head.append(script)
  })
}

export function SecurityCheck({ onToken }) {
  const target = useRef(null)
  const [failed, setFailed] = useState(false)
  const [demo, setDemo] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    let widget
    const fail = () => {
      if (active) { onToken(''); setFailed(true) }
    }
    setFailed(false)
    get('/api/checkout/config').then(async ({ siteKey, demo }) => {
      await loadWidget()
      if (!active) return
      setDemo(demo)
      widget = window.turnstile.render(target.current, {
        sitekey: siteKey, action: 'checkout', size: 'flexible', 'response-field': false,
        callback: token => { if (active) { setFailed(false); onToken(token) } },
        'expired-callback': fail, 'error-callback': fail,
      })
    }).catch(fail)
    return () => {
      active = false
      if (widget != null) window.turnstile.remove(widget)
      onToken('')
    }
  }, [retry, onToken])
  return <div>
    <div ref={target} />
    {demo && <small>Test mode · Bot protection is simulated.</small>}
    {failed && <p role="alert">Security check unavailable. <button type="button" className="link-underline"
      onClick={() => setRetry(n => n + 1)}>Try again</button></p>}
  </div>
}

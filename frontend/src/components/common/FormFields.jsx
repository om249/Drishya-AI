
import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export function Field({ label, ...props }) {
  return (
    <label className="field-label">
      {label}
      <input {...props} className="field-input" />
    </label>
  )
}

export function PasswordField({ newPassword = false }) {
  const id = useId()
  const [visible, setVisible] = useState(false)

  return (
    <div className="field-label">
      <label htmlFor={id}>Password</label>
      <div className="password-wrap">
        <input
          id={id}
          name="password"
          required
          type={visible ? 'text' : 'password'}
          minLength={newPassword ? 8 : 1}
          maxLength={128}
          className="field-input password-input"
          autoComplete={newPassword ? 'new-password' : 'current-password'}
        />

        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="password-toggle"
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </div>
  )
}

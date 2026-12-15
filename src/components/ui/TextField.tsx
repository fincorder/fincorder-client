import { Eye, EyeOff } from 'lucide-react'
import { useState, type InputHTMLAttributes } from 'react'

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
}

export function TextField({ label, error, type, id, ...props }: TextFieldProps) {
  const [visible, setVisible] = useState(false)
  const isPassword = type === 'password'
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input id={id} type={isPassword && visible ? 'text' : type} aria-invalid={Boolean(error)} className={`field ${isPassword ? 'pr-10' : ''}`} {...props} />
        {isPassword && <button type="button" onClick={() => setVisible((current) => !current)} aria-label={visible ? 'Hide password' : 'Show password'} className="icon-btn absolute right-1 top-1/2 -translate-y-1/2">{visible ? <EyeOff size={15} /> : <Eye size={15} />}</button>}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}

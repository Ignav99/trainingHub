import * as React from 'react'
import { cn } from '@/lib/utils'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

const BASE =
  'k-input flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

function toDraft(value: InputProps['value']): string {
  return value == null ? '' : String(value)
}

/** ¿El texto que escribe la persona ya equivale al valor que manda el padre? */
function sameValue(draft: string, value: InputProps['value']): boolean {
  const v = toDraft(value)
  if (draft === v) return true
  // El padre suele convertir vacío en 0 (`parseInt(x) || 0`): si la persona dejó el campo
  // vacío a propósito, no se lo rellenamos con un 0 delante.
  if (draft === '' && Number(v) === 0) return true
  if (draft === '' || v === '') return false
  return Number(draft) === Number(v)
}

/**
 * `<input type="number">` sin estilos propios (para inputs sueltos). Número controlado con borrador local: lo que se escribe manda mientras se edita
 * (sin "0" pegado delante), vacío muestra una rayita y la rueda del ratón no cambia el valor.
 */
export const NumberField = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, value, onChange, onFocus, onWheel, placeholder, ...props }, ref) => {
    const [draft, setDraft] = React.useState(() => toDraft(value))

    React.useEffect(() => {
      setDraft((prev) => (sameValue(prev, value) ? prev : toDraft(value)))
    }, [value])

    return (
      <input
        {...props}
        type="number"
        className={className}
        ref={ref}
        value={draft}
        placeholder={placeholder ?? '—'}
        onFocus={(e) => {
          e.currentTarget.select()
          onFocus?.(e)
        }}
        // Sin foco la rueda no toca el número: solo flechitas del teclado o escribir.
        onWheel={(e) => {
          e.currentTarget.blur()
          onWheel?.(e)
        }}
        onChange={(e) => {
          // "05" → "5": si había un 0 y se escribe encima, no se queda delante.
          const raw = e.target.value
          setDraft(/^0\d/.test(raw) ? raw.replace(/^0+(?=\d)/, '') : raw)
          onChange?.(e)
        }}
      />
    )
  }
)
NumberField.displayName = 'NumberField'

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    // Solo los números controlados (value=...) llevan borrador; los no controlados ya van bien.
    if (type === 'number' && props.value !== undefined) {
      return <NumberField ref={ref} className={cn(BASE, className)} {...props} />
    }
    return (
      <input
        type={type}
        className={cn(BASE, className)}
        ref={ref}
        {...props}
        {...(type === 'number'
          ? {
              placeholder: props.placeholder ?? '—',
              onWheel: (e: React.WheelEvent<HTMLInputElement>) => {
                e.currentTarget.blur()
                props.onWheel?.(e)
              },
            }
          : {})}
      />
    )
  }
)
Input.displayName = 'Input'

export { Input }

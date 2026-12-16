import { useState } from 'react'

export function useFormValidation() {
  const [errors, setErrors] = useState({})

  function onInvalid(event) {
    const field = event.target
    if (!field.name) return
    // Keep native focus on the first invalid field and add a persistent hint.
    const label = field.labels?.[0]?.textContent.trim() || 'this field'
    const message = field.validity.valueMissing
      ? field.tagName === 'SELECT' ? `Choose an option for ${label}.` : `Enter a value for ${label}.`
      : field.validity.typeMismatch && field.type === 'email' ? 'Enter an email address like name@example.com.' : field.validationMessage
    setErrors((previous) => ({ ...previous, [field.name]: message }))
  }

  function onInput(event) {
    const field = event.target
    if (field.validity?.valid && errors[field.name]) {
      setErrors((previous) => ({ ...previous, [field.name]: undefined }))
    }
  }

  function fieldProps(name) {
    return { 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `${name}-error` : undefined }
  }

  return { errors, fieldProps, onInvalid, onInput }
}

export function showFormFieldError(form, fieldName, message, documentRef = globalThis.document) {
  const input = form?.elements?.namedItem(fieldName);
  const field = input?.closest('.field');
  if (!input || !field) return false;
  let error = field.querySelector('.field-validation-error');
  if (!error) {
    error = documentRef.createElement('small');
    error.className = 'field-validation-error';
    error.setAttribute('role','alert');
    field.append(error);
  }
  error.textContent = message;
  input.setAttribute('aria-invalid','true');
  input.scrollIntoView?.({ behavior:'smooth', block:'center' });
  input.focus();
  return true;
}

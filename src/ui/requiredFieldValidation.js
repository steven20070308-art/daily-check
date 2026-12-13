export function getMissingRequiredFields(form) {
  if (!form?.querySelectorAll) return [];
  return [...form.querySelectorAll('[required]')]
    .filter((control) => !control.disabled && !control.checkValidity())
    .map((control) => {
      const rawLabel = control.closest?.('.field')?.querySelector?.('span')?.textContent
        || control.labels?.[0]?.textContent
        || control.name
        || '欄位';
      return { control, label:String(rawLabel).replace(/\*/g,'').trim() };
    });
}

export function validateRequiredFieldsForSubmit(form, formatMessage) {
  const missing=getMissingRequiredFields(form);
  const error=form?.querySelector?.('[data-analogy-validation-error]');
  if(!missing.length) {
    if(error) { error.textContent=''; error.hidden=true; }
    return true;
  }
  if(error) {
    error.textContent=formatMessage(missing);
    error.hidden=false;
  }
  const first=missing[0].control;
  first.scrollIntoView?.({behavior:'smooth',block:'center'});
  first.focus?.();
  first.reportValidity?.();
  return false;
}

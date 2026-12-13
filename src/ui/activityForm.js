export function setFieldRequired(input, required) {
  if (!input) return;
  input.required = required;
  const title = input.closest?.('.field')?.querySelector?.('span');
  let marker = title?.querySelector?.('.required-mark');
  if (required && title && !marker) {
    marker = document.createElement('b');
    marker.className = 'required-mark';
    marker.textContent = '*';
    title.append(marker);
  } else if (!required) marker?.remove();
}

export function syncActivityQuestRequired(form, setFieldRequired) {
  const verifying = form?.dataset?.verifying === 'true';
  const questId = form?.elements?.questId?.value || '';
  const directAnalogy = Boolean(form?.elements?.directAnalogy?.checked && form?.elements?.analogyId?.value && !questId);
  setFieldRequired(form?.elements?.questId, !verifying && !questId && !directAnalogy);
}

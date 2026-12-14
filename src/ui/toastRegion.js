export function captureToastMarkup(root) {
  return root?.querySelector?.('#toast-region')?.innerHTML || '';
}

export function restoreToastMarkup(root, markup) {
  if (!markup) return false;
  const region=root?.querySelector?.('#toast-region');
  if (!region) return false;
  region.innerHTML=markup;
  return true;
}

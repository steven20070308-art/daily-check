const FOCUSABLE_SELECTOR = 'button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function focusStorageDialog(dialog) {
  const target = dialog?.querySelector('[data-action="storage-export"]:not([disabled])')
    || dialog?.querySelector('button:not([disabled])')
    || dialog;
  target?.focus?.({ preventScroll: true });
  return target || null;
}

export function restoreStorageDialogFocus(trigger) {
  if (!trigger?.isConnected) return false;
  trigger.focus?.({ preventScroll: true });
  return true;
}

export function handleStorageDialogKeydown(event, dialog, onClose) {
  if (!dialog || event.isComposing) return false;
  if (event.key === 'Escape') {
    event.preventDefault();
    onClose?.();
    return true;
  }
  if (event.key !== 'Tab') return false;
  const focusable = [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)]
    .filter((element) => !element.disabled && !element.hidden && element.getAttribute?.('aria-hidden') !== 'true'
      && (!element.getClientRects || element.getClientRects().length > 0));
  if (!focusable.length) {
    event.preventDefault();
    dialog.focus?.({ preventScroll: true });
    return true;
  }
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!dialog.contains(event.currentTarget?.ownerDocument?.activeElement || globalThis.document?.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus?.({ preventScroll: true });
  } else if (event.shiftKey && (event.currentTarget?.ownerDocument?.activeElement || globalThis.document?.activeElement) === first) {
    event.preventDefault();
    last.focus?.({ preventScroll: true });
  } else if (!event.shiftKey && (event.currentTarget?.ownerDocument?.activeElement || globalThis.document?.activeElement) === last) {
    event.preventDefault();
    first.focus?.({ preventScroll: true });
  }
  return true;
}

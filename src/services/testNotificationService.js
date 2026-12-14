export async function requestTestNotification({ windowObject=globalThis.window, navigatorObject=globalThis.navigator, timeoutMs=5000, onError=()=>{} }={}) {
  if (!windowObject || !('Notification' in windowObject) || !navigatorObject || !('serviceWorker' in navigatorObject)) {
    return { status:'unsupported' };
  }

  let permission;
  try {
    permission=await windowObject.Notification.requestPermission();
  } catch(error) {
    onError(error);
    return { status:'permission' };
  }
  if(permission!=='granted')return { status:'permission' };

  let registration;
  let timeoutId;
  try {
    registration=await Promise.race([
      navigatorObject.serviceWorker.ready,
      new Promise((_,reject)=>{ timeoutId=setTimeout(()=>reject(new Error('Service worker readiness timed out.')),timeoutMs); }),
    ]);
  } catch(error) {
    onError(error);
    return { status:'not-ready' };
  } finally {
    clearTimeout(timeoutId);
  }

  try {
    await registration.showNotification('喻見通知測試', { body:'這是一則測試通知。網站關閉後的排程推播尚未設定。', icon:'./icons/app-icon-192.png' });
  } catch(error) {
    onError(error);
    return { status:'show-failed' };
  }
  return { status:'sent' };
}

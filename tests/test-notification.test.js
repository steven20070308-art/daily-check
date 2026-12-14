import test from 'node:test';
import assert from 'node:assert/strict';
import { requestTestNotification } from '../src/services/testNotificationService.js';
import { t } from '../src/domain/localization.js';

test('test notification failures show localized guidance and never expose browser exception text',async()=>{
  const cases=[
    {
      status:'permission',
      windowObject:{Notification:{requestPermission:async()=>'denied'}},
      navigatorObject:{serviceWorker:{ready:Promise.resolve({})}},
      zh:'通知權限尚未開啟。請在瀏覽器的網站設定中允許喻見顯示通知。',
      en:'Notification permission is not enabled. Allow Yujian to show notifications in your browser’s site settings.',
    },
    {
      status:'show-failed',
      windowObject:{Notification:{requestPermission:async()=>'granted'}},
      navigatorObject:{serviceWorker:{ready:Promise.resolve({showNotification:async()=>{throw new Error("Failed to execute 'showNotification': no permission");}})}},
      zh:'瀏覽器沒有顯示通知。請確認瀏覽器與系統的通知設定都已開啟；部分 App 內建瀏覽器不支援網站通知。',
      en:'The browser did not show a notification. Check the browser and system notification settings; some in-app browsers do not support website notifications.',
    },
    {
      status:'not-ready',
      windowObject:{Notification:{requestPermission:async()=>'granted'}},
      navigatorObject:{serviceWorker:{ready:new Promise(()=>{})}},
      timeoutMs:5,
      zh:'通知功能還在準備中，請重新整理後再試一次。',
      en:'Notifications are still getting ready. Refresh the page and try again.',
    },
  ];
  for(const item of cases) {
    const logged=[];
    const result=await requestTestNotification({...item,onError:(error)=>logged.push(error)});
    assert.equal(result.status,item.status);
    assert.equal(t(`test-notification-error-${result.status}`,{},'zh-TW'),item.zh);
    assert.equal(t(`test-notification-error-${result.status}`,{},'en'),item.en);
    assert.doesNotMatch(item.zh,/Failed to execute/);
    if(item.status==='show-failed')assert.match(logged[0].message,/Failed to execute/);
    else assert.equal(logged.length,item.status==='not-ready'?1:0);
  }
});

test('test notification reports unsupported browsers without requesting permission',async()=>{
  let requested=false;
  const result=await requestTestNotification({windowObject:{},navigatorObject:{},onError:()=>{requested=true;}});
  assert.equal(result.status,'unsupported');
  assert.equal(requested,false);
  assert.equal(t('test-notification-error-unsupported',{},'zh-TW'),'這個瀏覽器不支援網站通知。');
});

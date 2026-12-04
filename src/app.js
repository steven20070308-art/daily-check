import { repository, DEMO_SESSION_KEY } from './data/mockRepository.js';
import { dateKey, shiftDateKey } from './domain/date.js';
import { getActivityStatus } from './domain/xpEngine.js';
import { getUnlockedAchievements } from './domain/achievements.js';
import { createActivity } from './services/activityService.js';
import { buildStats } from './services/statsService.js';
import { archiveAnalogy, saveAnalogy } from './services/analogyService.js';
import { generateAiAnalogy } from './services/firebaseAiService.js';
import { archiveQuest, saveQuest, setQuestStatus } from './services/questService.js';
import { deleteDemoAccount, exportUserData, resetDemoData, updateProfile } from './services/profileService.js';
import { archiveAttribute, moveAttribute, saveAttribute, saveSkill, setSkillArchived } from './services/skillService.js';
import { escapeHtml, renderApp, renderLogin, renderModal, renderSearchResults } from './ui/view.js';
import { readUiPreferences, writeUiPreferences } from './domain/uiPreferences.js';
import { translateRenderedApp, translateText } from './domain/localization.js';
import { observeGoogleAuth, signInWithGoogle, signOutGoogle } from './services/firebaseAuthService.js';

const app = document.querySelector('#app');
const filters = { taskScope: 'open', taskQuery: '', taskSkill: '', historyFrom: '', historyTo: '', historySkill: '', historyQuest: '', analogyQuery: '', analogyStatus: '', analogySkill: '', searchQuery: '', showArchivedSkills: false };
let modal = null;
let mobileNavOpen = false;
let dismissedReminderDate = '';
let toastTimer = 0;
let uiPreferences = readUiPreferences();
let firebaseUser = null;
let authReady = false;
let googleAuthBusy = false;
let loginError = '';

function readDemoSession() {
  try { return localStorage.getItem(DEMO_SESSION_KEY) === 'true'; } catch { return false; }
}

function hasAppSession() {
  return Boolean(firebaseUser) || readDemoSession();
}

function writeSession(active) {
  try {
    if (active) localStorage.setItem(DEMO_SESSION_KEY, 'true');
    else localStorage.removeItem(DEMO_SESSION_KEY);
  } catch { /* demo mode can still run without browser storage */ }
}

function currentPage() {
  const page = location.hash.replace(/^#\/?/, '').split('/')[0];
  return ['today','skills','analogies','tasks','history','settings'].includes(page) ? page : 'today';
}

function reminderIsDue(data, now = new Date()) {
  const { timezone, reminderEnabled, reminderTime } = data.profile;
  if (!reminderEnabled) return false;
  const today = dateKey(now, timezone);
  if (dismissedReminderDate === today) return false;
  if (data.activityLogs.some((log) => log.localDate === today)) return false;
  const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  return localTime >= reminderTime;
}

function render() {
  uiPreferences = readUiPreferences();
  document.documentElement.dataset.theme = uiPreferences.theme;
  document.documentElement.lang = uiPreferences.language;
  if (!authReady) {
    app.innerHTML = '<div class="boot-screen"><span class="boot-mark">✦</span><p>正在連線登入服務…</p></div>';
    return;
  }
  if (!hasAppSession()) {
    app.innerHTML = renderLogin({ busy: googleAuthBusy, error: loginError });
    translateRenderedApp(app, uiPreferences.language);
    return;
  }
  const data = repository.load();
  const now = new Date();
  app.innerHTML = renderApp({ page: currentPage(), data, now, filters, mobileNavOpen, reminderVisible: currentPage() === 'today' && reminderIsDue(data, now), uiPreferences, isGoogleUser: Boolean(firebaseUser) });
  const modalRoot = app.querySelector('#modal-root');
  if (modalRoot) modalRoot.innerHTML = renderModal(modal, data);
  translateRenderedApp(app, uiPreferences.language);
}

function handleAuthUser(user) {
  firebaseUser = user;
  repository.setNamespace(user?.uid || 'demo');
  if (user) {
    writeSession(false);
    repository.transact((state) => {
      state.profile.uid = user.uid;
      state.profile.displayName = user.displayName || user.email || 'Google 學習者';
      state.profile.email = user.email || '';
      state.profile.photoURL = user.photoURL || '';
    });
    loginError = '';
  }
  authReady = true;
  render();
}

function authErrorMessage(error) {
  const messages = {
    'auth/popup-closed-by-user': '你已關閉 Google 登入視窗，尚未登入。',
    'auth/popup-blocked': '瀏覽器封鎖了登入視窗，請允許此網站開啟彈出視窗後重試。',
    'auth/unauthorized-domain': '此網站網域尚未加入 Firebase Authentication 授權網域，請將 steven20070308-art.github.io 加入 Firebase Console。',
    'auth/operation-not-allowed': 'Firebase 專案尚未啟用 Google 登入，請在 Authentication 的登入方式中啟用 Google。',
    'auth/configuration-not-found': 'Firebase Authentication 尚未在此專案初始化，請先完成 Firebase 專案登入設定。',
    'auth/network-request-failed': '目前無法連線至 Firebase，請檢查網路後重試。',
  };
  return messages[error?.code] || error?.message || 'Google 登入失敗，請稍後再試。';
}

async function startGoogleLogin() {
  googleAuthBusy = true;
  loginError = '';
  render();
  try {
    await signInWithGoogle();
    writeSession(false);
  } catch (error) {
    loginError = authErrorMessage(error);
  } finally {
    googleAuthBusy = false;
    render();
  }
}

async function logOut() {
  modal = null;
  location.hash = '#/today';
  if (firebaseUser) {
    try {
      await signOutGoogle();
    } catch (error) {
      toast(authErrorMessage(error), 'error');
    }
    return;
  }
  writeSession(false);
  repository.setNamespace('demo');
  render();
}

function toast(message, tone = 'success') {
  const region = document.querySelector('#toast-region');
  if (!region) return;
  region.innerHTML = `<div class="toast toast-${tone}">${escapeHtml(message)}</div>`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { region.innerHTML = ''; }, 3600);
}

function findItem(collection, id) {
  return repository.load()[collection].find((item) => item.id === id);
}

function openActivity({ questId = '', analogyId = '', markComplete = false } = {}) {
  modal = { type: 'activity', questId, analogyId, markComplete };
  render();
  app.querySelector('[name="durationMin"]')?.focus();
}

function openConfirmation(title, message, operation) {
  modal = { type: 'confirm', title, message, operation };
  render();
}

function completeQuestAfterActivity(questId) {
  const current = repository.load();
  const quest = current.quests.find((item) => item.id === questId);
  if (!quest) return;
  repository.transact((state) => {
    const item = state.quests.find((entry) => entry.id === questId);
    if (!item) return;
    item.completionCount = (item.completionCount || 0) + 1;
    item.lastCompletedAt = new Date().toISOString();
    if (item.recurrence === 'weekly') {
      item.status = 'todo';
      item.dueAt = shiftDateKey(dateKey(new Date(), state.profile.timezone), 7);
    } else {
      item.status = 'completed';
    }
    item.updatedAt = new Date().toISOString();
  });
}

function handleClick(event) {
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  const action = actionButton.dataset.action;
  const id = actionButton.dataset.id;
  const data = repository.load();

  if (action === 'demo-login') {
    repository.setNamespace('demo');
    writeSession(true);
    loginError = '';
    if (!location.hash) location.hash = '#/today';
    render();
    return;
  }
  if (action === 'google-login') { void startGoogleLogin(); return; }
  if (action === 'logout') {
    void logOut(); return;
  }
  if (action === 'close-modal' || (action === 'backdrop-close' && event.target === actionButton)) { modal = null; render(); return; }
  if (action === 'toggle-nav') { mobileNavOpen = !mobileNavOpen; render(); return; }
  if (action === 'close-nav') { mobileNavOpen = false; render(); return; }
  if (action === 'dismiss-reminder') { dismissedReminderDate = dateKey(new Date(),repository.load().profile.timezone); render(); return; }
  if (action === 'go-settings') { location.hash = '#/settings'; mobileNavOpen = false; render(); return; }
  if (action === 'new-quest') { modal = { type: 'quest', item: null, attributeId: actionButton.dataset.attributeId || '' }; render(); return; }
  if (action === 'edit-quest') { modal = { type: 'quest', item: data.quests.find((item) => item.id === id) }; render(); return; }
  if (action === 'start-quest') { openActivity({ questId: id, markComplete: true }); return; }
  if (action === 'log-quest') { openActivity({ questId: id }); return; }
  if (action === 'archive-quest') { openConfirmation('封存這項任務？','封存後任務不會出現在今日推薦，既有練習紀錄會保留。',{type:'archive-quest',id}); return; }
  if (action === 'restore-quest') { setQuestStatus(id,'todo'); render(); toast('任務已恢復到待辦清單。'); return; }
  if (action === 'new-skill') { modal = { type: 'skill', item: null, attributeId: actionButton.dataset.attributeId || '' }; render(); return; }
  if (action === 'edit-skill') { modal = { type: 'skill', item: data.skills.find((item) => item.id === id) }; render(); return; }
  if (action === 'skill-details') { modal = { type: 'skill-detail', item: data.skills.find((item) => item.id === id) }; render(); return; }
  if (action === 'toggle-skill') {
    const archived = actionButton.dataset.archived === 'true';
    if (archived) { setSkillArchived(id,false); render(); toast('技能已恢復。'); }
    else openConfirmation('封存這項技能？','封存後不會出現在新任務與推薦中，累積 XP 和歷史紀錄會保留。',{type:'archive-skill',id});
    return;
  }
  if (action === 'new-attribute') { modal = { type: 'attribute', item: null }; render(); return; }
  if (action === 'edit-attribute') { modal = { type: 'attribute', item: data.attributes.find((item) => item.id === id) }; render(); return; }
  if (action === 'toggle-attribute') {
    const archived = actionButton.dataset.archived === 'true';
    if (!archived) openConfirmation('封存這個領域？','領域下的技能會一併封存，既有任務及歷史紀錄會保留。',{type:'archive-attribute',id});
    else { archiveAttribute(id,false); render(); toast('領域與所屬技能已恢復。'); }
    return;
  }
  if (action === 'move-attribute') { moveAttribute(id,Number(actionButton.dataset.direction)); render(); return; }
  if (action === 'generate-analogy') { modal = { type: 'ai' }; render(); return; }
  if (action === 'new-analogy') { modal = { type: 'analogy', item: null }; render(); return; }
  if (action === 'edit-analogy') { modal = { type: 'analogy', item: data.analogies.find((item) => item.id === id) }; render(); return; }
  if (action === 'confirm-analogy') { const item=data.analogies.find((row)=>row.id===id); if(item){saveAnalogy({...item,status:'organized'},{confirm:true});render();toast('類比卡已整理保存。');} return; }
  if (action === 'verify-analogy') { openActivity({ analogyId:id }); return; }
  if (action === 'archive-analogy') { openConfirmation('封存這張類比卡？','類比卡會從一般搜尋中隱藏，既有活動紀錄仍會保留。',{type:'archive-analogy',id}); return; }
  if (action === 'show-log') { modal = { type: 'log-detail', item: data.activityLogs.find((item) => item.id === id) }; render(); return; }
  if (action === 'task-scope') { filters.taskScope = actionButton.dataset.scope; render(); return; }
  if (action === 'clear-history-filters') { filters.historyFrom = ''; filters.historyTo = ''; filters.historySkill = ''; filters.historyQuest = ''; render(); return; }
  if (action === 'export-data') { downloadExport(); return; }
  if (action === 'reset-data') { openConfirmation('重設示範資料？','這會以範例資料取代目前瀏覽器中的所有前端模擬資料。',{type:'reset-data'}); return; }
  if (action === 'delete-demo') { openConfirmation('清除示範帳號資料？','此動作會清除此瀏覽器的模擬資料並登出。Firebase 帳號不會受到影響。',{type:'delete-demo'}); return; }
  if (action === 'confirm-operation') { runConfirmation(); return; }
}

function downloadExport() {
  const data = repository.load();
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), formatVersion: 1, data }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `analogy-rpg-data-${dateKey(new Date(),data.profile.timezone)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  toast('已匯出目前的示範資料。');
}

function runConfirmation() {
  const operation = modal?.operation;
  if (!operation) { modal = null; render(); return; }
  if (operation.type === 'archive-quest') archiveQuest(operation.id);
  if (operation.type === 'archive-skill') setSkillArchived(operation.id,true);
  if (operation.type === 'archive-attribute') archiveAttribute(operation.id,true);
  if (operation.type === 'archive-analogy') archiveAnalogy(operation.id);
  if (operation.type === 'reset-data') resetDemoData();
  if (operation.type === 'delete-demo') { deleteDemoAccount(); writeSession(false); }
  modal = null;
  if (!hasAppSession()) location.hash = '#/today';
  render();
  toast(operation.type === 'delete-demo' ? '示範資料已清除。' : operation.type === 'reset-data' ? '示範資料已重設。' : '已完成更新。');
}

async function handleSubmit(event) {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const formType = form.dataset.form;
  const formData = new FormData(form);
  const values = Object.fromEntries(formData.entries());
  try {
    if (formType === 'quest') {
      values.isBlocked = form.elements.isBlocked.checked;
      values.id = values.id || undefined;
      saveQuest(values);
      modal = null; render(); toast(values.id ? '任務已更新。' : '任務已建立。'); return;
    }
    if (formType === 'skill') {
      values.id = values.id || undefined;
      saveSkill(values);
      modal = null; render(); toast(values.id ? '技能已更新。' : '技能已建立。'); return;
    }
    if (formType === 'attribute') {
      values.id = values.id || undefined;
      saveAttribute(values);
      modal = null; render(); toast(values.id ? '領域已更新。' : '領域已建立。'); return;
    }
    if (formType === 'ai') {
      const submitButton = form.querySelector('button[type="submit"]');
      const status = form.querySelector('[data-ai-status]');
      const readyLabel = submitButton?.textContent?.trim() || '✦ 生成教學草稿';
      if (submitButton) { submitButton.disabled = true; submitButton.textContent = '正在分析與對照…'; }
      form.setAttribute('aria-busy', 'true');
      if (status) status.textContent = '正在確認知識點的核心機制，並比對情境元素的實際功能…';
      try {
        const draft = await generateAiAnalogy({ concept: values.concept || '', sourceContext: values.sourceContext || '' });
        modal = { type: 'analogy', item: draft };
        render();
        toast('Gemini 已生成教學草稿，請檢查內容後再保存。');
      } catch (error) {
        form.removeAttribute('aria-busy');
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = readyLabel; }
        const errorMessage = /timeout|timed out/i.test(error.message || '')
          ? 'Gemini 回應逾時，請稍後再試。'
          : error.message || '產生草稿失敗，請檢查連線後重試。';
        if (status) status.textContent = errorMessage;
        toast(errorMessage, 'error');
      }
      return;
    }
    if (formType === 'analogy') {
      const mapping = String(values.mappingText||'').split('\n').map((line)=>line.trim()).filter(Boolean).map((line)=>{
        const [left,right=''] = line.split('→'); const separator=right.indexOf('：'); const familiar=separator<0?right:right.slice(0,separator); const relationship=separator<0?'':right.slice(separator+1);
        return { conceptElement:left.trim(), familiarElement:familiar.trim(), relationship:relationship.trim() };
      });
      const confirm = event.submitter?.value === 'confirm';
      saveAnalogy({ ...values, mapping, limitations:String(values.limitationsText||'').split('\n').map((v)=>v.trim()).filter(Boolean), confusionPoints:String(values.confusionPointsText||'').split('\n').map((v)=>v.trim()).filter(Boolean), tags:String(values.tagsText||'').split(/[，,]/).map((v)=>v.trim()).filter(Boolean), skillIds:formData.getAll('skillIds'), status:values.status||'draft', origin:values.origin||'manual' },{confirm});
      modal = null; render(); toast(confirm?'類比卡已確認並保存。':'草稿已保存。'); return;
    }
    if (formType === 'activity') {
      if (values.verificationType === 'other') values.verificationType = String(values.verificationTypeOther || '').trim();
      delete values.verificationTypeOther;
      const previousLevel = buildStats(repository.load()).playerLevel;
      const log = createActivity({ ...values, markComplete:values.markComplete==='true' });
      if (values.markComplete === 'true') completeQuestAfterActivity(values.questId);
      const nextLevel = buildStats(repository.load()).playerLevel;
      modal = null; render();
      if (nextLevel > previousLevel) {
        const newlyUnlocked = getUnlockedAchievements(nextLevel).filter((achievement) => achievement.level > previousLevel);
        const unlockMessage = newlyUnlocked.length
          ? ` · ${translateText('解鎖新封號', uiPreferences.language)}：${newlyUnlocked.map((achievement) => `${translateText(achievement.title, uiPreferences.language)} (Lv. ${achievement.level})`).join('、')}`
          : '';
        toast(`${translateText('玩家升級', uiPreferences.language)} Lv. ${nextLevel} · +${log.xpGained} XP${unlockMessage}`);
      }
      else toast(`練習已記錄，獲得 ${log.xpGained} XP。`);
      return;
    }
    if (formType === 'settings') {
      const current=repository.load().profile.xpRules;
      updateProfile({
        timezone:values.timezone,
        reminderTime:values.reminderTime,
        reminderEnabled:form.elements.reminderEnabled.checked,
        xpRules:{ baseXp:Number(values.baseXp),durationStepMinutes:Number(values.durationStepMinutes),durationStepXp:Number(values.durationStepXp),durationCap:Number(values.durationCap),streakBonusPerDay:Number(values.streakBonusPerDay),streakBonusCap:Number(values.streakBonusCap),analogyVerificationXp:Number(values.analogyVerificationXp),levelStepXp:Number(values.levelStepXp),difficultyBonus:{...(current.difficultyBonus||{}),easy:Number(values.easyBonus),medium:Number(values.mediumBonus),hard:Number(values.hardBonus)} },
        decayDefaults:{decayDays:Number(values.decayDays),warningDays:Number(values.warningDays),dailyLoss:Number(values.dailyLoss),floor:Number(values.floor)},
      });
      render(); toast('設定已保存；已完成的紀錄不會重新計算。'); return;
    }
  } catch (error) {
    toast(error.message || '操作失敗，請檢查輸入內容。','error');
  }
}

function handleInput(event) {
  const target = event.target;
  if (target.matches('[data-filter="searchQuery"]')) {
    filters.searchQuery = target.value;
    const results = app.querySelector('#global-search-results');
    if (results) {
      results.innerHTML = renderSearchResults(target.value,repository.load());
      results.hidden = !target.value.trim();
    }
    return;
  }
  const filterKey = target.dataset.filter;
  if (filterKey && filterKey !== 'showArchivedSkills') {
    filters[filterKey] = target.value;
    rerenderKeepingFocus(target);
  }
}

function setFieldRequired(input, required) {
  if (!input) return;
  input.required = required;
  const title = input.closest('.field')?.querySelector('span');
  let marker = title?.querySelector('.required-mark');
  if (required && title && !marker) {
    marker = document.createElement('b');
    marker.className = 'required-mark';
    marker.textContent = '*';
    title.append(marker);
  } else if (!required) marker?.remove();
}

function handleChange(event) {
  const target=event.target;
  if (target.matches('[data-ui-language]')) {
    uiPreferences = writeUiPreferences(localStorage, { ...uiPreferences, language: target.value });
    render();
    return;
  }
  if (target.matches('[data-ui-theme]')) {
    uiPreferences = writeUiPreferences(localStorage, { ...uiPreferences, theme: target.checked ? 'dark' : 'light' });
    render();
    return;
  }
  if(target.name==='verificationType') {
    const form=target.closest('form');
    const customField=form?.querySelector('[data-verification-custom]');
    const customInput=customField?.querySelector('input');
    const isCustom=target.value==='other';
    if(customField) customField.hidden=!isCustom;
    if(customInput) { customInput.disabled=!isCustom; setFieldRequired(customInput,isCustom); if(!isCustom) customInput.value=''; }
    return;
  }
  if(target.name==='analogyId') {
    const form=target.closest('form');
    const isVerifying=Boolean(target.value);
    const verificationType=form?.querySelector('[name="verificationType"]');
    const analogyInput=form?.querySelector('[name="analogyId"]');
    const evidenceInput=form?.querySelector('[name="verificationEvidence"]');
    setFieldRequired(verificationType,isVerifying);
    setFieldRequired(analogyInput,isVerifying);
    setFieldRequired(evidenceInput,isVerifying);
    return;
  }
  if(['taskSkill','historySkill','historyQuest','historyFrom','historyTo'].includes(target.name)) { filters[target.name]=target.value; render(); return; }
  if(target.dataset.setting==='showArchivedSkills') { filters.showArchivedSkills=target.checked; render(); return; }
  if(target.name==='status'&&currentPage()==='analogies') { filters.analogyStatus=target.value; render(); return; }
  if(target.name==='skill'&&currentPage()==='analogies') { filters.analogySkill=target.value; render(); }
}

function rerenderKeepingFocus(target) {
  const key=target.dataset.filter;
  const start=target.selectionStart; const end=target.selectionEnd;
  render();
  const replacement=app.querySelector(`[data-filter="${CSS.escape(key)}"]`);
  if(replacement){replacement.focus(); if(start!==null&&end!==null)replacement.setSelectionRange(start,end);}
}

app.addEventListener('click',handleClick);
app.addEventListener('submit',handleSubmit);
app.addEventListener('input',handleInput);
app.addEventListener('change',handleChange);
window.addEventListener('hashchange',()=>{mobileNavOpen=false;modal=null;render();});
document.addEventListener('click',(event)=>{
  if(!event.target.closest('.global-search')){
    const results=app.querySelector('#global-search-results'); if(results) results.hidden=true;
  }
});

if (!location.hash) location.hash = '#/today';
repository.setNamespace('demo');
render();
observeGoogleAuth(handleAuthUser, (error) => {
  loginError = authErrorMessage(error);
  authReady = true;
  repository.setNamespace('demo');
  render();
}).catch((error) => {
  loginError = authErrorMessage(error);
  authReady = true;
  repository.setNamespace('demo');
  render();
});

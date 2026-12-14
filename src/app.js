import { repository, DEMO_SESSION_KEY, MOCK_DATA_KEY, USER_SEED_CLEANUP_VERSION, StorageFullError } from './data/mockRepository.js';
import { dateKey, shiftDateKey } from './domain/date.js';
import { canRestartOnboarding } from './domain/onboarding.js';
import { getAppUpdateReloadBlocker, isAppUpdateVersionMismatch, parseDeployedAppVersion } from './domain/appUpdate.js';
import { calculateXp, getLevel } from './domain/xpEngine.js';
import { getAchievementCatalog, getUnlockedAchievements } from './domain/achievements.js';
import { createActivity, undoActivity } from './services/activityService.js';
import { buildStats } from './services/statsService.js';
import { buildBossReviewFeedback, completeAnalogyReview } from './services/reviewService.js';
import { archiveAnalogy, parseAnalogyMapping, restoreAnalogy, saveAnalogy } from './services/analogyService.js';
import { extractStudyConcepts, generateAiAnalogy, generateLectureQuiz, gradeSelfCheckAnswer, recommendFamiliarContexts, suggestLearningDirections } from './services/firebaseAiService.js';
import { friendlyAiError } from './services/friendlyAiError.js';
import { saveDirectionQuestionnaire } from './services/directionQuestionnaireFlow.js';
import { deleteUserCloudData, incrementAiUsageCount, isLocalStateNewer, noteWatchedUserData, readAiUsageCount, readUserData, watchUserData, writeUserData } from './services/firestoreSyncService.js';
import { getPersistedSyncConflictAction, getSyncConflictChoicePolicy, hasAccountRecords, hasLocalSyncData, hasSyncedUserData, isCloudDeletionPending, mergeSyncTombstones, needsEmptySyncChoiceConfirmation, sameSyncedState, saveSystemProfileIdentity, shouldApplyRemoteWhenLocalEmpty, shouldIgnoreWatchedState, shouldUploadLocalOverEmptyRemote } from './services/syncState.js';
import { archiveQuest, saveQuest, setQuestStatus } from './services/questService.js';
import { clearImportSnapshot, deleteDemoAccount, exportUserData, formatXpImportAdjustmentPreview, getXpImportAdjustments, importUserData, prepareUserDataImport, readImportSnapshotInfo, resetDemoData, restoreImportSnapshot, saveImportSnapshot, updateProfile } from './services/profileService.js';
import { archiveAttribute, getSkillArchiveImpact, moveAttribute, saveAttribute, saveSkill, setSkillArchived } from './services/skillService.js';
import { escapeHtml, renderApp, renderLogin, renderAppUpdateBanner, renderLectureBatchIndicator, renderModal, renderSearchResults, renderStorageFullDialog } from './ui/view.js';
import { readUiPreferences, resolveUiTheme, writeUiPreferences } from './domain/uiPreferences.js';
import { quizText, t, translateRenderedApp, translateText } from './domain/localization.js';
import { observeGoogleAuth, signInWithGoogle, signOutGoogle } from './services/firebaseAuthService.js';
import { reminderIsDue } from './services/reminderService.js';
import { clearLectureBatch, lectureBatchPendingCount, readLectureBatch, writeLectureBatch } from './domain/lectureBatchState.js';
import { findExistingConceptCard } from './domain/lectureConcepts.js';
import { getAvailableSkills } from './domain/skillUnlocks.js';
import { getAnalogyVerificationSkills } from './domain/analogySkills.js';
import { reviewAnswerForGrading } from './domain/reviewAnswer.js';
import { showFormFieldError } from './ui/formValidation.js';
import { positionHeatmapScroller } from './ui/heatmapScroll.js';
import { cleanupStorage, cleanupStorageForRetry, formatStorageChars, getBrowserStorage, getStorageUsagePercent, invalidateStorageUsage, storageUsage, writeStorageBackup } from './services/storageMaintenance.js';
import { focusStorageDialog, handleStorageDialogKeydown, restoreStorageDialogFocus } from './ui/storageDialog.js';
import { captureToastMarkup, restoreToastMarkup } from './ui/toastRegion.js';
import { clearAiUsage, clearDemoAiUsageAfterDataReset } from './domain/aiUsageLimit.js';
import { setFieldRequired, syncActivityQuestRequired } from './ui/activityForm.js';
import { validateRequiredFieldsForSubmit } from './ui/requiredFieldValidation.js';
import { lectureFileStore, readLectureFileSnapshot, reimportLectureFileWithStore } from './services/lectureFileStore.js';
import { getCachedLectureConcepts, lectureNameFromFileName, needsLectureReimportNameConfirmation, renameLectureReferences } from './domain/lectureLibrary.js';
import { analogyVerificationEntryAction, calculateQuizScore, calculateQuizXp, defaultQuizQuestionCount, findCardForQuizConcept, getDailyQuizXpBefore, getQuizXpCapSettings, gradeObjectiveQuizQuestion, hasQuizReviewForCardToday, makeQuizResultState, markQuizAnswerReviewAdded, quizAttemptEarnsXpToday, quizResultReturnTarget, quizSetArchiveStatus, summarizeQuizMastery, trimQuizAttempts } from './domain/lectureQuiz.js';
import { applyAiUsageDisplayExact, consumeAiQuotaRequest, finishAiQuotaRequest, releaseAiQuotaReservation, runAiQuotaBatch } from './services/aiQuotaFlow.js';
import { requestTestNotification } from './services/testNotificationService.js';
import { hasCustomDemoContent, buildPersonalDemoTransfer } from './domain/demoTransfer.js';
import { abandonBossBattle, createBossBattle, getBossState, settleBossBattles, summarizeBossAttackResults, updateBossBattleDeadline } from './services/bossBattleService.js';
import { buildDirectionInput, buildDirectionPrivacyCheck, cleanLearnerProfile, parseDirectionSuggestion, parseLearnerProfile, redactDirectionProfilePersonalInfo } from './domain/directionSuggestion.js';
import { createDirectionSelection, undoDirectionCreation } from './services/directionCreationService.js';
import { AUTH_CONFIRMATION_TIMEOUT_MS, chooseStartupSession, clearGoogleSessionMarkers, clearLastGoogleUser, clearLastGoogleUserAfterAuthNull, clearPendingOfflineLogout, endGoogleSessionOnDevice, hasLocalGoogleUserData, isOfflineAuthFailure, isOfflineNetworkAction, markOfflineSyncPending, readLastGoogleUser, readPendingOfflineLogout, resolveAuthConfirmationTimeout, resolveOfflineAccountTransition, saveLastGoogleUser, shouldKeepLocalSessionAfterAuthError } from './domain/offlineSession.js';

const app = document.querySelector('#app');
const APP_BUILD_VERSION = new URL(import.meta.url).searchParams.get('v') || 'dev';
const filters = { taskScope: 'open', taskQuery: '', taskSkill: '', historyFrom: '', historyTo: '', historySkill: '', historyQuest: '', analogyQuery: '', analogyStatus: '', analogySkill: '', analogyTag: '', analogyLecture: '', analogyDueOnly: false, searchQuery: '', showArchivedSkills: false };
let modal = null;
let mountedModal = null;
let modalOpener = null;
let modalFormDirty = false;
let appUpdateReady = false;
let appUpdateNoticeAnimated = false;
let appUpdateNoticeVersion = '';
let activeAiRequestCount = 0;
let mobileNavOpen = false;
let historyHeatmapManuallyScrolled = false;
let historyHeatmapPointerDown = false;
let toastTimer = 0;
let uiPreferences = readUiPreferences();
const systemColorScheme = window.matchMedia?.('(prefers-color-scheme: dark)') || null;
let firebaseUser = null;
let authReady = false;
let offlineSessionUid = '';
let offlineMode = false;
let offlineUnconfirmed = false;
let startupAccountUid = '';
let authChecking = false;
let authConfirmationTimer = 0;
let authObserverUnsubscribe = null;
let authObserverConnecting = false;
let authReconnectRequested = false;
let googleAuthBusy = false;
let loginError = '';
let loginNotice = '';
let pendingImportContents = '';
let pendingImportAdjustmentCount = 0;
let aiGenerationController = null;
let studyFileController = null;
let lectureBatchController = null;
let lectureBatch = null;
let studyRequestId = 0;
let lectureBatchRequestId = 0;
let lectureReviewSession = null;
let lastReminderVisibility = null;
let searchDebounceTimer = 0;
let cloudSyncStatus = 'local';
let cloudSyncActive = false;
let cloudSyncTimer = 0;
let cloudUnsubscribe = null;
let cloudSyncMessage = '';
let deferredInstallPrompt = null;
let cloudRevision = null;
let cloudBaseState = null;
let syncConflict = null;
let cloudWriteInFlight = false;
let applyingRemoteState = false;
let pendingDemoTransfer = null;
let aiUsageDisplay = { uid:'', date:'', count:null };
let lastDirectionCreationUndo = null;
let cloudDataDeletionInProgress = false;
let lectureFiles = [];
let lectureFilesNamespace = '';
let lectureStorageEstimate = null;
let lectureImportOrigin = 'analogies';
let memoryWarningShown = false;
let storageDialogOpen = false;
let storageDialogTrigger = null;
let storageDialogTriggerInfo = null;
let storageDialogRequiredChars = 0;
let storageCleanupAttempted = false;
let lastStorageWarningDate = '';

const SYNC_META_PREFIX = 'analogy-rpg.firestore-sync.v1.';
const SYNC_BACKUP_PREFIX = 'analogy-rpg.firestore-backup.v1.';
const SYNC_CONFLICT_PREFIX = 'analogy-rpg.firestore-sync-conflict.v1.';

function reminderDismissalKey() {
  const namespace = firebaseUser?.uid || 'demo';
  return reminderDismissalKeyFor(namespace);
}

function reminderDismissalKeyFor(namespace) { return `analogy-rpg.reminder-dismissed.v1.${encodeURIComponent(namespace)}`; }

function getDismissedReminderDate() {
  try { return localStorage.getItem(reminderDismissalKey()) || ''; } catch { return ''; }
}

function syncMetaKey(uid) { return `${SYNC_META_PREFIX}${encodeURIComponent(uid)}`; }
function syncBackupKey(uid, side) { return `${SYNC_BACKUP_PREFIX}${encodeURIComponent(uid)}.${side}`; }
function syncConflictKey(uid) { return `${SYNC_CONFLICT_PREFIX}${encodeURIComponent(uid)}`; }
function clearSyncConflictMarker(uid = firebaseUser?.uid) {
  if (uid) { try { localStorage.removeItem(syncConflictKey(uid)); } catch { /* best effort */ } }
  repository.protectedStorageKeys = [];
  invalidateStorageUsage(getBrowserStorage());
}

function setCloudSyncSynced(uid = firebaseUser?.uid) {
  if (syncConflict) return false;
  if (uid) clearSyncConflictMarker(uid);
  cloudSyncStatus = 'synced';
  cloudSyncMessage = '';
  cloudSyncActive = true;
  return true;
}

function clearLocalAccountData(uid) {
  const lectureFileCleanup = clearLectureFilesNamespace(uid);
  discardLectureBatch(`${MOCK_DATA_KEY}.user.${encodeURIComponent(uid)}`);
  clearImportSnapshot(`${MOCK_DATA_KEY}.user.${encodeURIComponent(uid)}`);
  repository.clear();
  clearAiUsage(localStorage, uid);
  if (aiUsageDisplay.uid === uid) aiUsageDisplay = { uid:'', date:'', count:null };
  clearGoogleSessionMarkers(localStorage, uid);
  for (const key of [syncMetaKey(uid), syncBackupKey(uid,'device'), syncBackupKey(uid,'cloud'), syncBackupKey(uid,'recovery'), reminderDismissalKeyFor(uid)]) {
    try { localStorage.removeItem(key); } catch { /* Local storage can be unavailable. */ }
  }
  return lectureFileCleanup;
}

async function clearLectureFilesNamespace(namespace) {
  try {
    await lectureFileStore.deleteNamespace(namespace);
    if (lectureFilesNamespace === namespace) {
      lectureFiles = [];
      lectureStorageEstimate = null;
      if (hasAppSession()) render();
    }
    return true;
  } catch (error) {
    console.warn('清除本機講義檔案失敗：', error);
    return false;
  }
}

function readSyncMeta(uid) {
  try { return JSON.parse(localStorage.getItem(syncMetaKey(uid)) || '{}'); } catch { return {}; }
}

function writeSyncMeta(uid, changes) {
  const next = { ...readSyncMeta(uid), ...changes };
  try { localStorage.setItem(syncMetaKey(uid), JSON.stringify(next)); } catch { /* sync remains paused until the user can export a backup */ }
  return next;
}

function storeSyncBackup(uid, side, state) {
  try {
    writeStorageBackup(localStorage, syncBackupKey(uid, side), { state }, new Date());
    return true;
  } catch {
    return false;
  }
}

function readSyncBackup(uid, side) {
  if (!['device', 'cloud', 'recovery'].includes(side)) return null;
  try {
    const backup = JSON.parse(localStorage.getItem(syncBackupKey(uid, side)) || 'null');
    if (!backup?.state || typeof backup.state !== 'object' || Array.isArray(backup.state)) return null;
    return { savedAt: backup.savedAt || '', state: structuredClone(backup.state) };
  } catch { return null; }
}

function readSyncBackupInfo(uid) {
  return ['device', 'cloud', 'recovery'].flatMap((side) => {
    const backup = readSyncBackup(uid, side);
    return backup ? [{ side, savedAt: backup.savedAt }] : [];
  });
}

function readUnresolvedSyncConflict(uid) {
  try {
    const marker = JSON.parse(localStorage.getItem(syncConflictKey(uid)) || 'null');
    return marker?.status === 'unresolved' ? marker : null;
  } catch { return null; }
}

function restoreUnresolvedSyncConflict(user, currentState, remotePayload) {
  const marker = readUnresolvedSyncConflict(user.uid);
  if (!marker) return false;
  const deviceBackup = readSyncBackup(user.uid, 'device');
  const cloudBackup = readSyncBackup(user.uid, 'cloud');
  const cloudState = remotePayload?.state || cloudBackup?.state;
  if (!cloudState) {
    syncConflict = { localState:structuredClone(deviceBackup?.state || currentState), remotePayload:{ state:structuredClone(currentState), revision:marker.remoteRevision || null } };
  } else {
    syncConflict = {
      localState:structuredClone(currentState || deviceBackup?.state || {}),
      remotePayload:{ ...remotePayload, revision:remotePayload?.revision || marker.remoteRevision || null, state:structuredClone(cloudState) },
    };
  }
  syncConflict.restoredFromMarker = true;
  repository.protectedStorageKeys = [syncBackupKey(user.uid, 'device'), syncBackupKey(user.uid, 'cloud')];
  cloudSyncActive = false;
  cloudSyncStatus = 'conflict';
  cloudSyncMessage = '這台裝置與雲端都有不同資料；同步已暫停。';
  if (!modal) modal = { type:'sync-conflict', localState:syncConflict.localState, remoteState:syncConflict.remotePayload.state };
  return true;
}

function maybeShowPendingDemoTransfer() {
  if (!pendingDemoTransfer || !firebaseUser || syncConflict) return false;
  if (!hasCustomDemoContent(pendingDemoTransfer) || hasAccountRecords(repository.load())
    || readSyncMeta(firebaseUser.uid).demoTransferPromptDismissed) {
    pendingDemoTransfer = null;
    return false;
  }
  modal = { type:'demo-migration', title:'搬移示範模式的進度？' };
  render();
  return true;
}

function aiUsageNoteText(count, isGoogleUser) {
  return isGoogleUser
    ? t('ai-account-usage-note',{ count:count ?? '…' },uiPreferences.language)
    : t('ai-demo-usage-note',{},uiPreferences.language);
}

function updateAiUsageNote() {
  const note = app.querySelector('[data-ai-usage-note]');
  if (note) note.textContent = aiUsageNoteText(modal?.aiUsageCount, Boolean(firebaseUser));
  const directionNote=app.querySelector('[data-direction-quota]');
  if(directionNote) directionNote.textContent=t('direction-finder-quota',{count:Math.max(0,(modal?.aiDailyLimit||15)-(modal?.aiUsageCount||0))},uiPreferences.language);
}

function setAiUsageDisplay(uid, date, count) {
  const previous = aiUsageDisplay.uid === uid && aiUsageDisplay.date === date ? aiUsageDisplay.count : null;
  const nextCount = previous === null ? count : Math.max(previous, count);
  aiUsageDisplay = { uid, date, count:nextCount };
  if (firebaseUser?.uid === uid && ['ai','direction-finder'].includes(modal?.type) && modal.aiUsageDate === date) {
    modal.aiUsageCount = nextCount;
    updateAiUsageNote();
  }
}

function setAiUsageDisplayExact(uid, date, count) {
  const update = applyAiUsageDisplayExact({ display:aiUsageDisplay, modal, activeUid:firebaseUser?.uid || '', uid, date, count });
  aiUsageDisplay = update.display;
  if (update.updateModal) updateAiUsageNote();
}

function directionAiAvailable() {
  return navigator.onLine !== false && !offlineMode && !(offlineSessionUid && !firebaseUser);
}

function openDirectionFinder() {
  const data=repository.load();
  const uid=firebaseUser?.uid||'';
  const date=dateKey(new Date(),data.profile.timezone);
  let count=uid&&aiUsageDisplay.uid===uid&&aiUsageDisplay.date===date?aiUsageDisplay.count:null;
  if(!uid&&count===null) {
    try { const usage=JSON.parse(localStorage.getItem('analogy-rpg.ai-usage.v1.demo')||'null'); count=usage?.date===date?Number(usage.count)||0:0; } catch { count=0; }
  }
  const learnerProfile=parseLearnerProfile(data.profile.learnerProfile);
  modal={type:'direction-finder',learnerProfile,hasPreviousSuggestion:Boolean(parseDirectionSuggestion(data.profile.directionSuggestion)),aiAvailable:directionAiAvailable(),aiUsageCount:count,aiUsageDate:date,aiDailyLimit:uid?50:15};
  const opened=modal;
  render();
  if(uid&&count===null) void readAiUsageCount(uid,date).then((next)=>{
    if(modal!==opened||firebaseUser?.uid!==uid)return;
    setAiUsageDisplay(uid,date,next);
  }).catch(()=>{});
}

function openAiGenerationModal() {
  const uid = firebaseUser?.uid || '';
  const data = repository.load();
  const date = dateKey(new Date(), data.profile.timezone);
  const cached = uid && aiUsageDisplay.uid === uid && aiUsageDisplay.date === date ? aiUsageDisplay.count : null;
  modal = { type:'ai', aiUsageCount:cached, aiUsageDate:date, isGoogleUser:Boolean(uid) };
  const openedModal = modal;
  render();
  if (!uid) return;
  void readAiUsageCount(uid, date).then((count) => {
    if (modal !== openedModal || firebaseUser?.uid !== uid) return;
    setAiUsageDisplay(uid, date, count);
  }).catch((error) => console.warn('讀取今日 AI 使用次數失敗：', error));
}

async function consumeAiRequest() {
  const data = repository.load();
  const date = dateKey(new Date(), data.profile.timezone);
  try {
    return await consumeAiQuotaRequest({
      storage:localStorage,
      firebaseUser,
      getFirebaseUser:() => firebaseUser,
      date,
      readAiUsageCount,
      dailyLimit:50,
      demoLimit:15,
      offline:offlineMode || (offlineSessionUid && !firebaseUser),
      cloudDataDeletionInProgress,
      onUsageCount:({ uid, date:usageDate, count }) => setAiUsageDisplay(uid, usageDate, count),
      onReservation:({ uid, date:usageDate, count }) => {
        if (!['ai','direction-finder'].includes(modal?.type)) return;
        modal.aiUsageDate = usageDate;
        const current = aiUsageDisplay.uid === uid && aiUsageDisplay.date === usageDate ? aiUsageDisplay.count : count;
        modal.aiUsageCount = current;
        updateAiUsageNote();
      },
      onLimitReached:({ limit }) => toast(`今天的 AI 額度已用完（${limit} 次）；明天會自動重置。`, 'error'),
      onNetworkRequired:() => toast(t('network-required',{},uiPreferences.language), 'error'),
    });
  } catch (error) {
    console.warn('保留 AI 使用額度失敗：', error);
    toast(t('network-required',{},uiPreferences.language), 'error');
    return { blocked:'network' };
  }
}

async function finishAiRequest(request, outcome) {
  if (!request?.reservation) return false;
  try {
    const result = await finishAiQuotaRequest(request, outcome, {
      storage:localStorage,
      incrementAiUsageCount,
      onSuccess:(settledRequest) => {
        const { uid, date:usageDate, firestoreCount } = settledRequest;
        const current = aiUsageDisplay.uid === uid && aiUsageDisplay.date === usageDate ? aiUsageDisplay.count : firestoreCount;
        setAiUsageDisplay(uid, usageDate, Math.max(firestoreCount + 1, current + 1));
      },
      onRefund:async (refundedRequest) => {
        let count = aiUsageDisplay.uid === refundedRequest.uid && aiUsageDisplay.date === refundedRequest.date ? aiUsageDisplay.count : 0;
        if (refundedRequest.backend === 'firestore' && firebaseUser?.uid === refundedRequest.uid) {
          try { count = await readAiUsageCount(refundedRequest.uid, refundedRequest.date); } catch { /* keep the last verified count */ }
        } else if (refundedRequest.backend !== 'firestore') {
          try {
            const usage = JSON.parse(localStorage.getItem('analogy-rpg.ai-usage.v1.demo') || 'null');
            count = usage?.date === refundedRequest.date ? Number(usage.count) || 0 : 0;
          } catch { /* the quota service still retains its in-memory refund */ }
        }
        setAiUsageDisplayExact(refundedRequest.uid || 'demo', refundedRequest.date, count);
      },
      onWriteFailure:() => toast(t('network-required',{},uiPreferences.language), 'error'),
    });
    return result;
  } catch (error) {
    releaseAiQuotaReservation(request, { storage:localStorage, outcome });
    console.warn('結算 AI 使用額度失敗：', error);
    toast(t('network-required',{},uiPreferences.language), 'error');
    if (outcome !== 'success') setAiUsageDisplayExact(request.uid || 'demo', request.date, aiUsageDisplay.count || 0);
    return false;
  }
}

function userFacingAiError(error) {
  console.warn('Gemini request failed:', error);
  return friendlyAiError(error,uiPreferences.language);
}

function createAiWaitReporter(getStatus) {
  const startedAt = Date.now();
  let retrying = false;
  const update = () => {
    const status = getStatus?.();
    if (!status?.isConnected) return;
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    if (retrying) status.textContent = t('ai-retrying-seconds',{seconds},uiPreferences.language);
    else if (seconds >= 12) status.textContent = t('ai-waiting-seconds',{seconds},uiPreferences.language);
  };
  const intervalId = window.setInterval(() => update(), 1000);
  return {
    onRetryWait:() => { retrying = true; update(); },
    stop:() => window.clearInterval(intervalId),
  };
}

function createLectureQuizWaitReporter(getStatus, initialBatchCount) {
  const startedAt = Date.now();
  let batchIndex = 1;
  let batchCount = initialBatchCount;
  let retrying = false;
  const update = () => {
    const status = getStatus?.();
    if (!status?.isConnected) return;
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    const longWait=app.querySelector('[data-ai-long-wait]');
    if(longWait) longWait.hidden=seconds<=60;
    status.textContent = retrying
      ? t('ai-retrying-seconds', { seconds }, uiPreferences.language)
      : t('lecture-quiz-progress', { batch:batchIndex, total:batchCount, seconds }, uiPreferences.language);
  };
  const intervalId = window.setInterval(update, 1000);
  update();
  return {
    onProgress:({ batchIndex:nextBatch = 1, batchCount:nextCount = initialBatchCount } = {}) => {
      batchIndex = nextBatch;
      batchCount = nextCount;
      retrying = false;
      update();
    },
    onRetryWait:() => { retrying = true; update(); },
    stop:() => window.clearInterval(intervalId),
  };
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
}

function sameState(first, second) {
  return sameSyncedState(first, second);
}

function profileIdentityFor(user, profile = {}) {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email || profile.displayName || 'Google 學習者',
    email: user.email || profile.email || '',
    photoURL: user.photoURL || profile.photoURL || '',
  };
}

function sameProfileIdentity(first = {}, second = {}) {
  return ['uid', 'displayName', 'email', 'photoURL'].every((field) => (first[field] || '') === (second[field] || ''));
}

function ensureLocalProfileIdentity(user, state) {
  return saveSystemProfileIdentity(repository, user, state);
}

function setSyncConflict(localState, remotePayload) {
  if (!firebaseUser || !remotePayload?.state) return;
  syncConflict = { localState: structuredClone(localState), remotePayload: structuredClone(remotePayload) };
  repository.protectedStorageKeys = [syncBackupKey(firebaseUser.uid, 'device'), syncBackupKey(firebaseUser.uid, 'cloud')];
  const localBackupSaved = storeSyncBackup(firebaseUser.uid, 'device', localState);
  const cloudBackupSaved = storeSyncBackup(firebaseUser.uid, 'cloud', remotePayload.state);
  try { writeStorageBackup(localStorage, syncConflictKey(firebaseUser.uid), { status:'unresolved', remoteRevision:remotePayload.revision || null, remoteUpdatedAt:remotePayload.updatedAt || null, backupKeys:[syncBackupKey(firebaseUser.uid,'device'),syncBackupKey(firebaseUser.uid,'cloud')] }); } catch { /* In-memory protection remains active for this session. */ }
  cloudSyncActive = false;
  cloudSyncStatus = 'conflict';
  cloudSyncMessage = localBackupSaved && cloudBackupSaved
    ? '這台裝置與雲端都有不同資料；同步已暫停，兩份資料已先保存在此瀏覽器。'
    : '這台裝置與雲端都有不同資料；同步已暫停。瀏覽器空間不足以自動備份，請先下載兩份 JSON。';
  if (!modal) modal = { type: 'sync-conflict', localState: syncConflict.localState, remoteState: syncConflict.remotePayload.state };
  render();
}

function downloadJson(contents, filename) {
  const blob = new Blob([contents], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function newlyUnlockedSpecialtyTitles(before, after) {
  const oldIds = new Set(getAchievementCatalog(before).specialty.filter((item) => item.unlocked).map((item) => item.id));
  return getAchievementCatalog(after).specialty.filter((item) => item.unlocked && !oldIds.has(item.id));
}

function achievementToast(before, after) {
  const unlocked = newlyUnlockedSpecialtyTitles(before, after);
  if (!unlocked.length) return '';
  return ` · ${translateText('成就解鎖：', uiPreferences.language)}${unlocked.map((item) => translateText(item.title, uiPreferences.language)).join('、')}`;
}

function dismissReminder(today) {
  try { localStorage.setItem(reminderDismissalKey(), today); } catch { /* reminder remains dismissible for this view */ }
}

function getSkillLevel(skill, levelStepXp) {
  return getLevel(skill.totalXp, levelStepXp);
}

function readDemoSession() {
  try { return localStorage.getItem(DEMO_SESSION_KEY) === 'true'; } catch { return false; }
}

function hasAppSession() {
  return Boolean(firebaseUser || offlineSessionUid) || readDemoSession();
}

function writeSession(active) {
  try {
    if (active) localStorage.setItem(DEMO_SESSION_KEY, 'true');
    else localStorage.removeItem(DEMO_SESSION_KEY);
  } catch { /* demo mode can still run without browser storage */ }
}

function currentPage() {
  const page = location.hash.replace(/^#\/?/, '').split(/[/?#]/)[0];
  return ['today','skills','analogies','tasks','bosses','history','achievements','quizzes','settings'].includes(page) ? page : 'today';
}

function syncAnalogyDueFilterFromLocation() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  filters.analogyDueOnly = params.get('due') === '1';
  if (filters.analogyDueOnly) {
    filters.analogyStatus = '';
    filters.analogySkill = '';
    filters.analogyTag = '';
    filters.analogyLecture = '';
    filters.analogyQuery = '';
  }
}

function ensureLectureFilesLoaded() {
  const namespace = firebaseUser?.uid || offlineSessionUid || (readDemoSession() ? 'demo' : '');
  if (!namespace || lectureFilesNamespace === namespace) return;
  lectureFilesNamespace = namespace;
  lectureFiles = [];
  void Promise.all([lectureFileStore.list(namespace),lectureFileStore.estimate()]).then(([items,estimate]) => {
    if (lectureFilesNamespace !== namespace) return;
    lectureFiles = items;
    lectureStorageEstimate=estimate;
    if (hasAppSession()) render();
  }).catch((error) => console.warn('讀取本機講義清單失敗：', error));
}

function describeFocusTarget(element) {
  if (!element || element === document.body) return null;
  if (element.dataset?.action) return { kind:'action', action:element.dataset.action, id:element.dataset.id || '' };
  if (element.id) return { kind:'id', id:element.id };
  if (element.name) return { kind:'field', name:element.name, value:element.value, tag:element.tagName };
  return null;
}

function findFocusTarget(root, descriptor) {
  if (!descriptor || !root) return null;
  if (descriptor.kind === 'id') return [...root.querySelectorAll('[id]')].find((element) => element.id === descriptor.id) || null;
  if (descriptor.kind === 'action') {
    return [...root.querySelectorAll('[data-action]')].find((element) => element.dataset.action === descriptor.action && (element.dataset.id || '') === descriptor.id) || null;
  }
  if (descriptor.kind === 'field') {
    return [...root.querySelectorAll('input,select,textarea,button')].find((element) => element.tagName === descriptor.tag && element.name === descriptor.name && element.value === descriptor.value) || null;
  }
  return null;
}

function updateModalFocus(previousDialogFocus = null) {
  const dialog = app.querySelector('[role="dialog"][aria-modal="true"]');
  if (modal && dialog) {
    if (mountedModal !== modal) {
      mountedModal = modal;
      const initialFocus = dialog.querySelector('.modal-actions [data-action="close-modal"]')
        || dialog.querySelector('[data-action="close-modal"]')
        || dialog.querySelector('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])')
        || dialog;
      initialFocus.focus({ preventScroll:true });
    } else {
      const target = findFocusTarget(dialog, previousDialogFocus);
      if (target) target.focus({ preventScroll:true });
      else if (!dialog.contains(document.activeElement)) dialog.focus({ preventScroll:true });
    }
    return;
  }
  if (!modal && mountedModal) {
    mountedModal = null;
    modalFormDirty = false;
    const target = findFocusTarget(app, modalOpener);
    modalOpener = null;
    if (target?.isConnected) target.focus({ preventScroll:true });
    else {
      app.tabIndex = -1;
      app.focus({ preventScroll:true });
    }
  }
}

function handleModalKeydown(event) {
  if (event.isComposing) return;
  if (storageDialogOpen) {
    handleStorageDialogKeydown(event, app.querySelector('.storage-full-dialog'), closeStorageFullDialog);
    return;
  }
  if (!modal) return;
  const dialog = app.querySelector('[role="dialog"][aria-modal="true"]');
  if (!dialog) return;
  if (event.key === 'Escape') {
    if (modal.type === 'sync-conflict' || (modal.type === 'confirm' && !modal.operation)) return;
    if (modalFormDirty && dialog.querySelector('form[data-form]')) {
      event.preventDefault();
      if (modal.type === 'analogy' && modal.item?.origin === 'firebase-ai') {
        openAiDraftCloseConfirmation();
        return;
      }
      toast(t('unsaved-escape-blocked',{},uiPreferences.language), 'error');
      return;
    }
    const closeButton = dialog.querySelector('[data-action="close-modal"]');
    if (closeButton) {
      event.preventDefault();
      closeButton.click();
    }
    return;
  }
  if (event.key !== 'Tab') return;
  const focusable = [...dialog.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0);
  if (!focusable.length) {
    event.preventDefault();
    dialog.focus({ preventScroll:true });
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!dialog.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function render() {
  const previousToastHtml=captureToastMarkup(app);
  if (modal && mountedModal !== modal) modalFormDirty = false;
  const previousDialog = mountedModal ? app.querySelector('[role="dialog"][aria-modal="true"]') : null;
  const previousDialogFocus = previousDialog?.contains(document.activeElement) ? describeFocusTarget(document.activeElement) : null;
  if (modal && !mountedModal && !modalOpener) modalOpener = describeFocusTarget(document.activeElement);
  uiPreferences = readUiPreferences();
  applyUiTheme();
  document.documentElement.lang = uiPreferences.language;
  if (!authReady && !readDemoSession() && !offlineSessionUid) {
    app.innerHTML = `<div class="boot-screen"><span class="boot-mark">✦</span><p>${escapeHtml(authChecking ? t('auth-checking-account',{},uiPreferences.language) : '正在連線登入服務…')}</p></div>`;
    mountAppUpdateBanner();
    return;
  }
  if (!hasAppSession()) {
    app.innerHTML = renderLogin({ busy: googleAuthBusy, error: loginError, notice: loginNotice, language: uiPreferences.language });
    translateRenderedApp(app, uiPreferences.language);
    updateModalFocus(previousDialogFocus);
    mountAppUpdateBanner();
    return;
  }
  if (!firebaseUser && readDemoSession()) {
    try { repository.setDemoLanguage(uiPreferences.language); }
    catch (error) { if (error instanceof StorageFullError || error?.code === 'STORAGE_FULL') { showStorageFullDialog(error); return; } throw error; }
  }
  ensureLectureFilesLoaded();
  try { settleBossBattles(new Date()); }
  catch (error) { if (error instanceof StorageFullError || error?.code === 'STORAGE_FULL') { showStorageFullDialog(error); return; } throw error; }
  let data;
  try { data = repository.load(); }
  catch (error) {
    if (error instanceof StorageFullError || error?.code === 'STORAGE_FULL') {
      if (!app.querySelector('#modal-root')) app.innerHTML = '<div id="modal-root"></div>';
      showStorageFullDialog(error);
      return;
    }
    throw error;
  }
  if (lectureBatch && lectureBatch.storageKey !== repository.storageKey) {
    lectureBatchController?.abort();
    lectureBatchController = null;
    lectureBatch = null;
  }
  if (!lectureBatch) lectureBatch = readLectureBatch(localStorage, repository.storageKey);
  const now = new Date();
  const settingsSection = new URLSearchParams(location.hash.split('?')[1] || '').get('section') || '';
  const localStorageArea = getBrowserStorage();
  const usageSummary = storageUsage(localStorageArea, repository.storageKey, { fresh:true });
  const storagePercent = getStorageUsagePercent(usageSummary.totalChars);
  let storageWarning = false;
  if (currentPage() === 'today' && storagePercent >= 80) {
    const warningKey = 'analogy-rpg.storage-warning-date.v1';
    const todayKey = dateKey(now, data.profile.timezone);
    let alreadyShown=false;
    try { alreadyShown=localStorageArea?.getItem(warningKey)===todayKey; } catch { /* Use the in-memory once-per-day guard. */ }
    storageWarning=!alreadyShown&&lastStorageWarningDate!==todayKey;
    if(storageWarning){lastStorageWarningDate=todayKey;try{localStorageArea?.setItem(warningKey,todayKey);invalidateStorageUsage(localStorageArea);}catch{/* The in-memory guard still prevents repeats. */}}
  }
  app.innerHTML = renderApp({ page: currentPage(), data, now, filters, mobileNavOpen, reminderVisible: currentPage() === 'today' && reminderIsDue(data, now, getDismissedReminderDate()), storageWarning, storagePercent, storageUsageSummary:usageSummary, uiPreferences, isGoogleUser: Boolean(firebaseUser || offlineSessionUid), offlineSessionState: offlineMode ? offlineUnconfirmed ? 'offline-unconfirmed' : 'offline' : offlineSessionUid && !firebaseUser ? 'checking' : '', cloudSyncStatus, cloudSyncMessage, canInstallPwa: Boolean(deferredInstallPrompt), importSnapshot: readImportSnapshotInfo(repository.storageKey), syncBackups: (firebaseUser?.uid || offlineSessionUid) ? readSyncBackupInfo(firebaseUser?.uid || offlineSessionUid) : [], lectureFiles, lectureStorageEstimate, settingsSection, revision:repository.revision, cacheNamespace:repository.storageKey, aiAvailable:directionAiAvailable() });
  restoreToastMarkup(app,previousToastHtml);
  positionHistoryHeatmap();
  const modalRoot = app.querySelector('#modal-root');
  if (modalRoot && modal !== lectureBatch) modalRoot.insertAdjacentHTML('beforebegin', renderLectureBatchIndicator(lectureBatch, uiPreferences.language));
  if (modalRoot) modalRoot.innerHTML = renderModal(modal, data, uiPreferences.language, lectureFiles);
  if (modalRoot && storageDialogOpen) modalRoot.insertAdjacentHTML('beforeend', renderStorageFullDialog(usageSummary, uiPreferences.language, repository.storageKey === MOCK_DATA_KEY, { cleanupAttempted:storageCleanupAttempted }));
  translateRenderedApp(app, uiPreferences.language);
  const activityForm = app.querySelector('form[data-form="activity"]');
  if (activityForm) syncActivityVerificationFields(activityForm);
  else updateActivityXpPreview(data);
  if (currentPage() === 'settings' && settingsSection === 'xp-rules') {
    requestAnimationFrame(() => app.querySelector('#xp-rules')?.scrollIntoView?.({ block: 'start' }));
  }
  updateModalFocus(previousDialogFocus);
  if (storageDialogOpen) {
    const storageDialog = app.querySelector('.storage-full-dialog');
    if (storageDialog && !storageDialog.contains(document.activeElement)) focusStorageDialog(storageDialog);
  }
  if (repository.persistenceMode === 'memory' && !memoryWarningShown) {
    memoryWarningShown = true;
    app.insertAdjacentHTML('afterbegin', `<aside class="memory-storage-warning" role="alert">${escapeHtml(t('storage-memory-warning',{},uiPreferences.language))}</aside>`);
  }
  mountAppUpdateBanner();
}

function applyUiTheme() {
  const theme = resolveUiTheme(uiPreferences.theme, Boolean(systemColorScheme?.matches));
  document.documentElement.dataset.theme = theme;
  const themeColor = theme === 'dark' ? '#172121' : '#f4f6f4';
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => { meta.content = themeColor; });
}

function positionHistoryHeatmap() {
  if (currentPage() !== 'history') return;
  const scroller = app.querySelector('.heatmap-scroll');
  if (!scroller) return;
  const hint = app.querySelector('.heatmap-scroll-hint');
  positionHeatmapScroller(scroller,hint,historyHeatmapManuallyScrolled);
}

async function initializeUserSync(user) {
  cloudSyncActive = false;
  cloudSyncStatus = 'loading';
  cloudSyncMessage = '';
  if (cloudUnsubscribe) { cloudUnsubscribe(); cloudUnsubscribe = null; }
  render();
  try {
    let localState = repository.load();
    const localMeta = readSyncMeta(user.uid);
    const unresolvedMarker = readUnresolvedSyncConflict(user.uid);
    let remote;
    try {
      remote = await readUserData(user.uid);
    } catch (error) {
      if (unresolvedMarker && (navigator.onLine === false || error?.code === 'unavailable' || isOfflineAuthFailure(error))) {
        restoreUnresolvedSyncConflict(user, localState, null);
        render();
        return;
      }
      throw error;
    }
    const conflictAction = getPersistedSyncConflictAction(unresolvedMarker, localState, remote, { offline:navigator.onLine === false });
    if (conflictAction === 'clear') clearSyncConflictMarker(user.uid);
    if (conflictAction === 'restore') {
      restoreUnresolvedSyncConflict(user, localState, remote);
      render();
      return;
    }
    if (remote?.ownerUid && remote.ownerUid !== user.uid) throw new Error('雲端資料帳號不符，為保護隱私已停止同步。');
    if (isCloudDeletionPending(remote)) {
      cloudSyncActive = false;
      cloudSyncStatus = 'error';
      cloudSyncMessage = t('delete-cloud-retry',{},uiPreferences.language);
      render();
      return;
    }
    if (remote?.deleted) {
      // A deletion marker prevents an old device snapshot from being uploaded again.
      await clearLocalAccountData(user.uid);
      localState = ensureLocalProfileIdentity(user, repository.load());
      const written = await writeUserData(user.uid, localState, { previousState: remote.state, expectedRevision: remote.revision, allowDeletedReinitialize:true });
      cloudRevision = written.revision;
      cloudBaseState = structuredClone(localState);
      writeSyncMeta(user.uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: written.updatedAt });
    } else if (!remote) {
      const preparedLocal = ensureLocalProfileIdentity(user, localState);
      const written = await writeUserData(user.uid, preparedLocal, { expectedRevision: null });
      cloudRevision = written.revision;
      cloudBaseState = structuredClone(preparedLocal);
      writeSyncMeta(user.uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: written.updatedAt });
    } else {
      cloudRevision = remote.revision || null;
      const localHasData = hasLocalSyncData(localState, localMeta);
      const remoteHasData = hasSyncedUserData(remote.state);
      const remoteNeedsSeedCleanup = Number(remote.state.userSeedCleanupVersion || 0) < USER_SEED_CLEANUP_VERSION;
      const localCleanupAlreadySynced = localMeta.lastSyncedRevision === cloudRevision
        && Number(localState.userSeedCleanupVersion || 0) >= USER_SEED_CLEANUP_VERSION;
      if (remoteNeedsSeedCleanup && !localMeta.pending && (!localHasData || localCleanupAlreadySynced)) {
        if (!storeSyncBackup(user.uid, 'cloud', remote.state)
          || !storeSyncBackup(user.uid, 'device', localState)) {
          setSyncConflict(localState, remote);
        } else {
          const canApplyRemote = localHasData || applyRemotePayload(user, remote);
          if (canApplyRemote) {
            const cleanedState = ensureLocalProfileIdentity(user, repository.load());
            const written = await writeUserData(user.uid, cleanedState, {
              previousState: remote.state,
              expectedRevision: cloudRevision,
              force: true,
            });
            cloudRevision = written.revision;
            cloudBaseState = structuredClone(cleanedState);
            writeSyncMeta(user.uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: written.updatedAt });
          }
        }
      } else if (shouldApplyRemoteWhenLocalEmpty(localState, remote.state, localMeta)) {
        if (!storeSyncBackup(user.uid, 'device', localState)) {
          setSyncConflict(localState, remote);
        } else applyRemotePayload(user, remote);
      } else if (shouldUploadLocalOverEmptyRemote(localState, remote.state, localMeta)) {
        localState = ensureLocalProfileIdentity(user, localState);
        const written = await writeUserData(user.uid, localState, { expectedRevision: cloudRevision });
        cloudRevision = written.revision;
        cloudBaseState = structuredClone(localState);
        writeSyncMeta(user.uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: written.updatedAt });
      } else if (sameState(localState, remote.state)) {
        localState = ensureLocalProfileIdentity(user, localState);
        if (!sameProfileIdentity(localState.profile, remote.state.profile)) {
          await pushLocalStateToCloud(user, localState, remote);
        } else {
          cloudBaseState = structuredClone(remote.state);
          writeSyncMeta(user.uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: remote.updatedAt || new Date().toISOString() });
        }
      } else if (!localHasData && !remoteHasData) {
        applyRemotePayload(user, remote);
      } else if (localMeta.lastSyncedRevision && localMeta.lastSyncedRevision === cloudRevision) {
        await pushLocalStateToCloud(user, localState, remote);
      } else if (localMeta.pending || !localMeta.lastSyncedRevision) {
        setSyncConflict(localState, remote);
      } else if (localMeta.lastSyncedRevision !== cloudRevision) {
        if (isLocalStateNewer(localState, remote.dataUpdatedAt || remote.updatedAt)) {
          await pushLocalStateToCloud(user, localState, remote);
        } else if (!storeSyncBackup(user.uid, 'device', localState)) setSyncConflict(localState, remote);
        else applyRemotePayload(user, remote);
      } else {
        setSyncConflict(localState, remote);
      }
    }
    cloudUnsubscribe = await watchUserData(user.uid, async (payload) => {
      if (!payload?.state || payload.ownerUid !== user.uid) return;
      if (isCloudDeletionPending(payload)) {
        cloudSyncActive = false;
        cloudSyncStatus = 'error';
        cloudSyncMessage = t('delete-cloud-retry',{},uiPreferences.language);
        render();
        return;
      }
      if (payload.deleted) {
        cloudSyncActive = false;
        window.clearTimeout(cloudSyncTimer);
        await clearLocalAccountData(user.uid);
        ensureLocalProfileIdentity(user, repository.load());
        cloudRevision = payload.revision || null;
        cloudBaseState = structuredClone(payload.state);
        writeSyncMeta(user.uid, { pending:false, lastSyncedRevision:cloudRevision, lastSyncedAt:payload.updatedAt || new Date().toISOString() });
        if (!syncConflict) setCloudSyncSynced(user.uid);
        render();
        return;
      }
      const current = repository.load();
      const meta = readSyncMeta(user.uid);
      if (shouldIgnoreWatchedState(current, payload.state, {
        localRevision:meta.lastSyncedRevision || '', remoteRevision:payload.revision || '',
        ownWrite:Boolean(payload.revision && payload.revision === cloudRevision),
      })) {
        const mergedState = structuredClone(payload.state);
        mergedState.profile = { ...(current.profile || {}), ...(payload.state.profile || {}) };
        mergedState.syncTombstones = mergeSyncTombstones(current.syncTombstones, payload.state.syncTombstones);
        const mergedLocal = ensureLocalProfileIdentity(user, mergedState);
        if (!sameState(current, mergedLocal) || JSON.stringify(current.syncTombstones || []) !== JSON.stringify(mergedLocal.syncTombstones || [])) {
          repository.save(mergedLocal, { source:'remote' });
        }
        cloudRevision = payload.revision || cloudRevision;
        cloudBaseState = structuredClone(mergedLocal);
        const tombstonesMatchRemote = sameSyncedState(mergedLocal.syncTombstones || [], payload.state.syncTombstones || []);
        if (!tombstonesMatchRemote) {
          await pushLocalStateToCloud(user, mergedLocal, payload);
          return;
        }
        writeSyncMeta(user.uid, { pending:false, lastSyncedRevision:cloudRevision, lastSyncedAt:payload.updatedAt || new Date().toISOString() });
        if (!syncConflict) setCloudSyncSynced(user.uid);
        render();
        return;
      }
      if (sameState(current, payload.state)) {
        cloudRevision = payload.revision || cloudRevision;
        cloudBaseState = structuredClone(payload.state);
        writeSyncMeta(user.uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: payload.updatedAt || new Date().toISOString() });
        if (!syncConflict) {
          setCloudSyncSynced(user.uid);
          render();
        }
        return;
      }
      if (meta.pending) {
        setSyncConflict(current, payload);
        return;
      }
      if (meta.lastSyncedRevision && meta.lastSyncedRevision !== payload.revision) {
        if (isLocalStateNewer(current, payload.dataUpdatedAt || payload.updatedAt)) {
          await pushLocalStateToCloud(user, current, payload);
          return;
        }
        if (!storeSyncBackup(user.uid, 'device', current)) setSyncConflict(current, payload);
        else applyRemotePayload(user, payload);
        return;
      }
      setSyncConflict(current, payload);
    }, (error) => {
      cloudSyncStatus = 'error';
      cloudSyncMessage = error.message || 'Firestore 即時同步中斷；本機變更會保留，恢復連線後需處理同步。';
      cloudSyncActive = false;
      render();
    }, remote);
    if (!syncConflict) {
      setCloudSyncSynced(user.uid);
    }
    render();
  } catch (error) {
    if (navigator.onLine === false) {
      offlineMode = true;
      cloudSyncStatus = 'local';
      cloudSyncMessage = '';
      cloudSyncActive = false;
      render();
      return;
    }
    cloudSyncStatus = 'error';
    cloudSyncMessage = error?.code === 'permission-denied'
      ? 'Firestore 尚未啟用或安全規則尚未部署；目前資料仍保存在此瀏覽器。'
      : error?.code === 'unavailable' || error?.code === 'failed-precondition'
        ? 'Firestore 資料庫尚未建立或目前無法連線；目前資料仍保存在此瀏覽器。'
        : error.message || '雲端同步無法啟動；目前資料仍保存在此瀏覽器。';
    cloudSyncActive = false;
    render();
  }
}

async function retryCloudSync() {
  if (!firebaseUser) return;
  if (syncConflict) { modal = { type: 'sync-conflict' }; render(); return; }
  await initializeUserSync(firebaseUser);
  if (cloudSyncStatus === 'synced') toast('Firestore 同步已連線，資料會隨 Google 帳號保存。');
  else toast(cloudSyncMessage, 'error');
}

function applyRemotePayload(user, payload) {
  if (!user || !payload?.state || firebaseUser?.uid !== user.uid) return false;
  const current = repository.load();
  if (!storeSyncBackup(user.uid, 'device', current)) {
    setSyncConflict(current, payload);
    return false;
  }
  const nextState = structuredClone(payload.state);
  nextState.profile = {
    ...current.profile,
    ...nextState.profile,
    uid: user.uid,
    displayName: user.displayName || user.email || nextState.profile?.displayName || 'Google 學習者',
    email: user.email || nextState.profile?.email || '',
    photoURL: user.photoURL || nextState.profile?.photoURL || '',
  };
  applyingRemoteState = true;
  try { repository.save(nextState, { source: 'remote' }); }
  finally { applyingRemoteState = false; }
  cloudRevision = payload.revision || null;
  cloudBaseState = structuredClone(nextState);
  syncConflict = null;
  clearSyncConflictMarker(user.uid);
  writeSyncMeta(user.uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: payload.updatedAt || new Date().toISOString() });
  setCloudSyncSynced(user.uid);
  modal = null;
  render();
  return true;
}

async function pushLocalStateToCloud(user, localState, remotePayload) {
  localState = ensureLocalProfileIdentity(user, localState);
  if (!storeSyncBackup(user.uid, 'cloud', remotePayload.state)) {
    setSyncConflict(localState, remotePayload);
    return false;
  }
  writeSyncMeta(user.uid, { pending: true, localUpdatedAt: localState.updatedAt || new Date().toISOString() });
  try {
    const written = await writeUserData(user.uid, localState, {
      previousState: remotePayload.state,
      expectedRevision: remotePayload.revision || null,
      force: true,
    });
    noteWatchedUserData(user.uid, { ...written, state: localState });
    cloudRevision = written.revision;
    cloudBaseState = structuredClone(localState);
    const unchangedWhileSaving = sameState(repository.load(), localState);
    writeSyncMeta(user.uid, {
      pending: !unchangedWhileSaving,
      lastSyncedRevision: cloudRevision,
      lastSyncedAt: written.updatedAt,
    });
    if (!syncConflict) setCloudSyncSynced(user.uid);
    if (!unchangedWhileSaving) window.setTimeout(() => { void flushCloudSync(); }, 0);
    return true;
  } catch (error) {
    if (error.code === 'SYNC_CONFLICT') {
      const latestRemote = await readUserData(user.uid);
      if (latestRemote) setSyncConflict(repository.load(), latestRemote);
      else throw error;
      return false;
    }
    cloudSyncStatus = 'error';
    cloudSyncMessage = error.message || '本機資料上傳失敗，仍已保留在此裝置。';
    cloudSyncActive = false;
    render();
    return false;
  }
}

async function flushCloudSync() {
  if (!firebaseUser || !cloudSyncActive || syncConflict || cloudWriteInFlight) return;
  const uid = firebaseUser.uid;
  if (!readSyncMeta(uid).pending) return;
  cloudWriteInFlight = true;
  const state = repository.load();
  const snapshot = JSON.stringify(stableValue(state));
  try {
    const result = await writeUserData(uid, state, { previousState: cloudBaseState, expectedRevision: cloudRevision });
    noteWatchedUserData(uid, { ...result, state });
    cloudRevision = result.revision;
    cloudBaseState = structuredClone(state);
    const current = repository.load();
    if (JSON.stringify(stableValue(current)) === snapshot) {
      writeSyncMeta(uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: result.updatedAt });
      if (!syncConflict) setCloudSyncSynced(uid);
    } else window.setTimeout(() => { void flushCloudSync(); }, 0);
  } catch (error) {
    if (firebaseUser?.uid !== uid) return;
    if (error.code === 'SYNC_CONFLICT') {
      const remote = await readUserData(uid);
      if (remote) setSyncConflict(repository.load(), remote);
      else {
        cloudSyncStatus = 'error';
        cloudSyncMessage = '同步版本衝突，無法讀取雲端資料；本機修改已保留。';
        cloudSyncActive = false;
        render();
      }
    } else {
      cloudSyncStatus = 'error';
      cloudSyncMessage = error.message || '雲端保存失敗；本機修改已保留，請重試同步。';
      cloudSyncActive = false;
      render();
    }
  } finally {
    cloudWriteInFlight = false;
  }
}

function handleRepositorySave(state, storageKey, previousState, source = 'local') {
  const uid = firebaseUser?.uid || offlineSessionUid;
  if (!uid || applyingRemoteState || source === 'remote' || storageKey !== `analogy-rpg.mock-data.v1.user.${encodeURIComponent(uid)}`) return;
  writeSyncMeta(uid, offlineMode ? markOfflineSyncPending(readSyncMeta(uid)) : { pending: true, localUpdatedAt: new Date().toISOString() });
  if (syncConflict) {
    syncConflict.localState = structuredClone(state);
    if (modal?.type === 'sync-conflict') {
      modal.localState = structuredClone(state);
      storeSyncBackup(uid, 'device', state);
      render();
    }
    return;
  }
  if (!firebaseUser || offlineMode || !cloudSyncActive) return;
  window.clearTimeout(cloudSyncTimer);
  cloudSyncTimer = window.setTimeout(() => { void flushCloudSync(); }, 500);
}

function exportSyncBackups() {
  if (!firebaseUser || !syncConflict) return;
  const date = dateKey(new Date(), repository.load().profile.timezone);
  const localState = ensureLocalProfileIdentity(firebaseUser, repository.load());
  syncConflict.localState = structuredClone(localState);
  downloadJson(exportUserData(localState), `yujian-device-backup-${date}.json`);
  downloadJson(exportUserData(syncConflict.remotePayload.state), `yujian-cloud-backup-${date}.json`);
  toast('已下載這台裝置與雲端的兩份 JSON 備份。');
}

async function resolveSyncConflict(choice, { confirmedEmptyChoice = false } = {}) {
  if (!firebaseUser || !syncConflict) return;
  const uid = firebaseUser.uid;
  const conflict = syncConflict;
  if (conflict.restoredFromMarker) {
    const latestRemote = await readUserData(uid);
    if (latestRemote?.state) conflict.remotePayload = latestRemote;
  }
  const currentLocalState = repository.load();
  if (needsEmptySyncChoiceConfirmation(choice, currentLocalState, conflict.remotePayload.state) && !confirmedEmptyChoice) {
    const discardedSide = choice === 'device' ? 'Firestore 雲端' : '這台裝置';
    const discardedState = choice === 'device' ? conflict.remotePayload.state : currentLocalState;
    const discardedCount = ['attributes','skills','analogies','quests','activityLogs','bossBattles']
      .reduce((sum, key) => sum + (discardedState[key] || []).length, 0);
    const discardedDays = Object.keys(discardedState.dailyProgress || {}).length;
    const detail = `${discardedCount} 筆資料${discardedDays ? `和 ${discardedDays} 天進度` : ''}`;
    openConfirmation('確認使用空白資料？', `這會使用空白資料覆蓋${discardedSide}的 ${detail}，之後的內容可能無法復原。確定要繼續嗎？`, {
      type: 'confirm-empty-sync-choice', choice,
    });
    return;
  }
  if (choice === 'cloud') {
    const localState = repository.load();
    conflict.localState = structuredClone(localState);
    if (!storeSyncBackup(uid, 'device', localState)) {
      toast('無法在瀏覽器自動備份本機資料；請先下載兩份 JSON 備份。', 'error');
      return;
    }
    applyRemotePayload(firebaseUser, conflict.remotePayload);
    await initializeUserSync(firebaseUser);
    maybeShowPendingDemoTransfer();
    toast('已切換為 Firestore 雲端資料；本機版本已保留備份。');
    return;
  }
  if (choice !== 'device') return;
  if (!storeSyncBackup(uid, 'cloud', conflict.remotePayload.state)) {
    toast('無法在瀏覽器自動備份雲端資料；請先下載兩份 JSON 備份。', 'error');
    return;
  }
  const localState = ensureLocalProfileIdentity(firebaseUser, repository.load());
  try {
    const result = await writeUserData(uid, localState, {
      previousState: conflict.remotePayload.state,
      expectedRevision: conflict.remotePayload.revision || null,
      force: true,
    });
    noteWatchedUserData(uid, { ...result, state: localState });
    cloudRevision = result.revision;
    cloudBaseState = structuredClone(localState);
    writeSyncMeta(uid, { pending: false, lastSyncedRevision: cloudRevision, lastSyncedAt: result.updatedAt });
    syncConflict = null;
    setCloudSyncSynced(uid);
    modal = null;
    render();
    await initializeUserSync(firebaseUser);
    maybeShowPendingDemoTransfer();
    toast('已使用這台裝置的資料同步到雲端；雲端舊版本已備份。');
  } catch (error) {
    if (error.code === 'SYNC_CONFLICT') {
      const remote = await readUserData(uid);
      if (remote) setSyncConflict(repository.load(), remote);
      else toast('雲端資料再次變更，請重試同步。', 'error');
    } else toast(error.message || '本機資料尚未同步；本機與雲端備份均已保留。', 'error');
  }
}

function enterOfflineSession(uid, { unconfirmed = false } = {}) {
  if (!uid) return false;
  window.clearTimeout(authConfirmationTimer);
  authConfirmationTimer = 0;
  startupAccountUid = '';
  authChecking = false;
  offlineSessionUid = uid;
  offlineMode = true;
  offlineUnconfirmed = unconfirmed;
  authReady = true;
  cloudSyncActive = false;
  cloudSyncStatus = 'local';
  cloudSyncMessage = '';
  repository.setNamespace(uid);
  render();
  return true;
}

async function handleAuthUser(user) {
  window.clearTimeout(authConfirmationTimer);
  authConfirmationTimer = 0;
  authChecking = false;
  const demoSnapshot = user && readDemoSession() && repository.storageKey === MOCK_DATA_KEY ? structuredClone(repository.load()) : null;
  const pendingLogoutUid = readPendingOfflineLogout(localStorage);
  const offlineTransition = resolveOfflineAccountTransition(offlineSessionUid || startupAccountUid, user, pendingLogoutUid);
  if (offlineTransition.action === 'sign-out') {
    startupAccountUid = '';
    clearLastGoogleUser(localStorage, user.uid);
    firebaseUser = null;
    offlineSessionUid = '';
    offlineMode = false;
    repository.setNamespace('demo');
    try { await signOutGoogle(); clearPendingOfflineLogout(localStorage); } catch (error) { console.warn('離線登出後結束 Google 工作階段失敗：', error); }
    authReady = true;
    render();
    return;
  }
  if (startupAccountUid && user?.uid && user.uid !== startupAccountUid) {
    clearLastGoogleUser(localStorage, startupAccountUid);
    startupAccountUid = '';
  } else if (startupAccountUid && user?.uid === startupAccountUid) {
    startupAccountUid = '';
  } else if (startupAccountUid && !user) {
    clearLastGoogleUserAfterAuthNull(localStorage, startupAccountUid, user, navigator.onLine !== false);
    startupAccountUid = '';
  }
  if (!user && offlineSessionUid && navigator.onLine === false) {
    offlineMode = true;
    authReady = true;
    render();
    return;
  }
  if (!user && offlineSessionUid) clearLastGoogleUser(localStorage, offlineSessionUid);
  if (offlineSessionUid && user && offlineTransition.action === 'switch') {
    clearLastGoogleUser(localStorage, offlineSessionUid);
    offlineSessionUid = '';
    offlineMode = false;
    offlineUnconfirmed = false;
    loginError = '';
  }
  if (firebaseUser?.uid !== user?.uid) {
    syncConflict = null;
    clearSyncConflictMarker(firebaseUser?.uid);
    cloudRevision = null;
    cloudBaseState = null;
    cloudWriteInFlight = false;
    pendingDemoTransfer = null;
    window.clearTimeout(cloudSyncTimer);
  }
  firebaseUser = user;
  if (user) {
    offlineSessionUid = user.uid;
    offlineMode = navigator.onLine === false;
    offlineUnconfirmed = false;
    repository.setNamespace(user.uid);
    saveLastGoogleUser(localStorage, user);
    writeSession(false);
    loginError = '';
    await initializeUserSync(user);
    if (demoSnapshot && hasCustomDemoContent(demoSnapshot)) {
      pendingDemoTransfer = demoSnapshot;
      maybeShowPendingDemoTransfer();
    }
  } else {
    if (pendingLogoutUid) clearGoogleSessionMarkers(localStorage, pendingLogoutUid);
    loginError = '';
    offlineSessionUid = '';
    offlineMode = false;
    offlineUnconfirmed = false;
    repository.setNamespace('demo');
    cloudSyncActive = false;
    cloudSyncStatus = 'local';
    cloudSyncMessage = '';
    if (cloudUnsubscribe) { cloudUnsubscribe(); cloudUnsubscribe = null; }
  }
  authReady = true;
  render();
}

function authErrorMessage(error) {
  if (isOfflineAuthFailure(error)) {
    console.warn('Firebase Authentication 網路連線失敗：', error);
    return t('auth-offline',{},uiPreferences.language);
  }
  const messages = {
    'auth/popup-closed-by-user': '你已關閉 Google 登入視窗，尚未登入。',
    'auth/popup-blocked': '瀏覽器封鎖了登入視窗，請允許此網站開啟彈出視窗後重試。',
    'auth/unauthorized-domain': '此網站網域尚未加入 Firebase Authentication 授權網域，請將 steven20070308-art.github.io 加入 Firebase Console。',
    'auth/operation-not-allowed': 'Firebase 專案尚未啟用 Google 登入，請在 Authentication 的登入方式中啟用 Google。',
    'auth/configuration-not-found': 'Firebase Authentication 尚未在此專案初始化，請先完成 Firebase 專案登入設定。',
    'auth/network-request-failed': '目前無法連線至 Firebase，請檢查網路後重試。',
  };
  if (messages[error?.code]) return messages[error.code];
  console.warn('Google Authentication 初始化或登入失敗：', error);
  return 'Google 登入服務暫時無法使用，請稍後再試。';
}

function handleAuthObserverError(error) {
  const networkFailure = isOfflineAuthFailure(error);
  if (networkFailure) console.warn('Firebase Authentication 目前無法連線，保留本機工作階段：', error);
  if (readDemoSession()) {
    authReady = true;
    return;
  }
  const fallbackUid = offlineSessionUid || startupAccountUid;
  if (fallbackUid && shouldKeepLocalSessionAfterAuthError({ localUid:fallbackUid, error })) {
    loginError = '';
    enterOfflineSession(fallbackUid);
    return;
  }
  window.clearTimeout(authConfirmationTimer);
  authConfirmationTimer = 0;
  startupAccountUid = '';
  authChecking = false;
  loginError = networkFailure ? t('auth-offline',{},uiPreferences.language) : authErrorMessage(error);
  authReady = true;
  if (!networkFailure && offlineSessionUid) {
    offlineSessionUid = '';
    offlineMode = false;
    repository.setNamespace('demo');
  } else if (!offlineSessionUid && !readDemoSession()) repository.setNamespace('demo');
  render();
}

async function connectFirebaseAuth() {
  if (authObserverConnecting) { authReconnectRequested = true; return; }
  if (authObserverUnsubscribe) return;
  authObserverConnecting = true;
  try {
    let failedBeforeSubscription = false;
    const unsubscribe = await observeGoogleAuth((user) => { void handleAuthUser(user); }, (error) => {
      failedBeforeSubscription = true;
      authObserverUnsubscribe?.();
      authObserverUnsubscribe = null;
      handleAuthObserverError(error);
    });
    if (failedBeforeSubscription) unsubscribe();
    else authObserverUnsubscribe = unsubscribe;
  } catch (error) {
    handleAuthObserverError(error);
  } finally {
    authObserverConnecting = false;
    if (authReconnectRequested) {
      authReconnectRequested = false;
      if (authObserverUnsubscribe) { authObserverUnsubscribe(); authObserverUnsubscribe = null; }
      void connectFirebaseAuth();
    }
  }
}

window.addEventListener('offline', () => {
  if (startupAccountUid) {
    enterOfflineSession(startupAccountUid);
    return;
  }
  if (!offlineSessionUid) return;
  offlineMode = true;
  cloudSyncActive = false;
  cloudSyncStatus = 'local';
  cloudSyncMessage = '';
  render();
});
window.addEventListener('online', () => {
  if (authObserverUnsubscribe) {
    authObserverUnsubscribe();
    authObserverUnsubscribe = null;
  }
  void connectFirebaseAuth();
});

async function startGoogleLogin() {
  googleAuthBusy = true;
  loginError = '';
  loginNotice = '';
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
  studyFileController?.abort();
  discardLectureBatch(repository.storageKey);
  lectureBatchController = null;
  modal = null;
  location.hash = '#/today';
  const uid = firebaseUser?.uid || offlineSessionUid;
  if (uid) endGoogleSessionOnDevice(localStorage, uid, { offline:true });
  if (firebaseUser) {
    loginNotice = '講義原文保存在這台裝置；如果是共用電腦，請到設定刪除。';
    cloudSyncActive = false;
    if (cloudUnsubscribe) { cloudUnsubscribe(); cloudUnsubscribe = null; }
    try {
      await signOutGoogle();
    } catch (error) {
      toast(authErrorMessage(error), 'error');
    }
    return;
  }
  writeSession(false);
  offlineSessionUid = '';
  offlineMode = false;
  repository.setNamespace('demo');
  render();
}

function toast(message, tone = 'success', action = null) {
  const region = document.querySelector('#toast-region');
  if (!region) return;
  region.innerHTML = `<div class="toast toast-${tone}"><span>${escapeHtml(message)}</span>${action?.label?` <button type="button" class="button button-secondary toast-action" data-action="${escapeHtml(action.action)}">${escapeHtml(action.label)}</button>`:''}</div>`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { region.innerHTML = ''; }, action?.label?12000:3600);
}

function showStorageFullDialog(error = null, trigger = document.activeElement) {
  if (!storageDialogOpen) {
    storageDialogTrigger = trigger || document.activeElement;
    const form = storageDialogTrigger?.closest?.('form[data-form]') || storageDialogTrigger?.form;
    storageDialogTriggerInfo = { focus:describeFocusTarget(storageDialogTrigger), formType:form?.dataset?.form || '' };
  }
  if (Number(error?.requiredChars) > 0) storageDialogRequiredChars = Number(error.requiredChars);
  storageDialogOpen = true;
  const root = app?.querySelector('#modal-root');
  if (!root || root.querySelector('.storage-full-backdrop')) return;
  invalidateStorageUsage(getBrowserStorage());
  root.insertAdjacentHTML('beforeend', renderStorageFullDialog(storageUsage(getBrowserStorage(), repository.storageKey, { fresh:true }), uiPreferences.language, repository.storageKey === MOCK_DATA_KEY, { cleanupAttempted:storageCleanupAttempted }));
  focusStorageDialog(root.querySelector('.storage-full-dialog'));
}

function closeStorageFullDialog() {
  storageDialogOpen = false;
  app?.querySelector('.storage-full-backdrop')?.remove();
  const trigger = storageDialogTrigger;
  const triggerInfo = storageDialogTriggerInfo;
  storageDialogTrigger = null;
  storageDialogTriggerInfo = null;
  storageDialogRequiredChars = 0;
  storageCleanupAttempted = false;
  const replacement = trigger?.isConnected ? trigger : triggerInfo?.focus ? findFocusTarget(app,triggerInfo.focus) : null;
  const formSubmitter = !replacement && triggerInfo?.formType
    ? app?.querySelector(`form[data-form="${CSS.escape(triggerInfo.formType)}"] button[type="submit"]`)
    : null;
  restoreStorageDialogFocus(replacement || formSubmitter);
}

function mountAppUpdateBanner() {
  if (!app) return;
  const banner = app.querySelector('.app-update-banner');
  mountSidebarUpdateBadge();
  if (!appUpdateReady) {
    banner?.classList.remove('is-visible');
    if (banner) window.setTimeout(() => { if (!appUpdateReady) banner.remove(); }, 280);
    return;
  }
  if (!banner) app.insertAdjacentHTML('afterbegin', renderAppUpdateBanner(uiPreferences.language));
  const mountedBanner = app.querySelector('.app-update-banner');
  if (appUpdateNoticeAnimated) mountedBanner?.classList.add('is-visible');
  else {
    window.requestAnimationFrame(() => mountedBanner?.classList.add('is-visible'));
    appUpdateNoticeAnimated = true;
  }
}

function mountSidebarUpdateBadge() {
  const sidebar = app?.querySelector('.sidebar');
  const version = sidebar?.querySelector('.sidebar-version');
  if (sidebar && version) {
    const existingBadge = version.querySelector('.sidebar-update-badge');
    sidebar.classList.toggle('has-app-update', appUpdateReady);
    if (appUpdateReady && !existingBadge) {
      const label = escapeHtml(t('app-update-sidebar',{},uiPreferences.language));
      version.insertAdjacentHTML('beforeend', `<button type="button" class="sidebar-update-badge" data-action="show-update" aria-label="${label}" title="${label}">${label}</button>`);
    }
    if (!appUpdateReady) existingBadge?.remove();
  }
  const mobileMenu = app?.querySelector('.mobile-menu');
  const existingDot = mobileMenu?.querySelector('.mobile-update-dot');
  if (mobileMenu) {
    mobileMenu.setAttribute('aria-label', appUpdateReady
      ? t('app-update-nav-label',{},uiPreferences.language)
      : translateText('開啟導覽',uiPreferences.language));
    if (appUpdateReady && !existingDot) mobileMenu.insertAdjacentHTML('beforeend', '<span class="mobile-update-dot" aria-hidden="true"></span>');
    if (!appUpdateReady) existingDot?.remove();
  }
}

function showAppUpdateBanner() {
  appUpdateReady = true;
  mountAppUpdateBanner();
}

async function checkDeployedAppVersion() {
  if (APP_BUILD_VERSION === 'dev') return;
  try {
    const response = await fetch('./index.html', { cache:'no-store' });
    if (!response.ok) return;
    const deployedVersion = parseDeployedAppVersion(await response.text());
    if (!deployedVersion || !isAppUpdateVersionMismatch(APP_BUILD_VERSION, deployedVersion)) return;
    if (appUpdateNoticeVersion === deployedVersion) return;
    appUpdateNoticeVersion = deployedVersion;
    showAppUpdateBanner();
  } catch {
    // Version checks are best effort; offline and restricted browser contexts are expected.
  }
}

function getWorkerBuildVersion(worker) {
  if (!worker || typeof MessageChannel === 'undefined') return Promise.resolve('');
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeoutId = window.setTimeout(() => {
      channel.port1.close();
      resolve('');
    }, 1500);
    channel.port1.onmessage = (event) => {
      window.clearTimeout(timeoutId);
      channel.port1.close();
      resolve(typeof event.data?.version === 'string' ? event.data.version : '');
    };
    try {
      worker.postMessage({ type:'GET_BUILD_VERSION' }, [channel.port2]);
    } catch {
      window.clearTimeout(timeoutId);
      channel.port1.close();
      resolve('');
    }
  });
}

async function handleControllerChange() {
  if (APP_BUILD_VERSION === 'dev') return;
  const worker = navigator.serviceWorker.controller;
  const workerVersion = await getWorkerBuildVersion(worker);
  if (worker !== navigator.serviceWorker.controller || !workerVersion || workerVersion === 'dev') return;
  if (isAppUpdateVersionMismatch(APP_BUILD_VERSION, workerVersion)) {
    if (appUpdateNoticeVersion === workerVersion) return;
    appUpdateNoticeVersion = workerVersion;
    showAppUpdateBanner();
  }
}

function updateActivityXpPreview(data = null) {
  const form = app.querySelector('form[data-form="activity"]');
  const preview = form?.querySelector('[data-xp-preview]');
  if (!form || !preview) return;
  data ||= repository.load();
  const durationMinutes = Number(form.elements.durationMin?.value);
  const quest = data.quests.find((item) => item.id === form.elements.questId?.value);
  const analogy = data.analogies.find((item) => item.id === form.elements.analogyId?.value);
  if ((!quest && !analogy) || !Number.isInteger(durationMinutes) || durationMinutes <= 0) {
    preview.innerHTML = `<span>${escapeHtml(translateText('填入分鐘數後，這裡會即時顯示 XP 預估。', uiPreferences.language))}</span>`;
    return;
  }
  const xpQuest = quest || { baseXp: 0, difficulty: 'easy' };
  let verificationType = form.elements.verificationType?.value || '';
  if (verificationType === 'other') verificationType = form.elements.verificationTypeOther?.value?.trim() || '';
  const result = calculateXp({ quest: xpQuest, durationMinutes, logs: data.activityLogs, analogy, verificationType, preferences: data.profile, now: new Date() });
  const { breakdown } = result;
  const rows = [
    ['任務基礎 XP', breakdown.baseXp],
    ['時長加成', breakdown.durationBonus],
    ['難度加成', breakdown.difficultyBonus],
    ['同任務當日遞減', breakdown.repeatTaskReduction],
    ['連續練習加成', breakdown.streakBonus],
    ['首次類比驗證', breakdown.analogyBonus],
    ['每日 XP 軟上限調整', breakdown.dailySoftCapReduction],
  ].filter(([, value]) => Number(value || 0) !== 0)
    .map(([label, value]) => `<span>${escapeHtml(translateText(label, uiPreferences.language))} ${Number(value) > 0 ? '+' : ''}${Number(value)} XP</span>`)
    .join('');
  const repeatNote = breakdown.sameQuestCount > 0
    ? `<span class="xp-preview-repeat">${escapeHtml(translateText('同任務當日', uiPreferences.language))} #${breakdown.sameQuestCount + 1} · ×${Math.round(breakdown.taskXpMultiplier * 100)}%</span>`
    : '';
  const blockMinutes = Math.max(1, Number(data.profile.xpRules?.baseXpBlockMinutes) || 25);
  const maxBlocks = Math.max(1, Number(data.profile.xpRules?.baseXpBlockCap) || 4);
  const dailyCapNote = breakdown.dailyXpBefore + result.totalXp > breakdown.dailyXpSoftCap
    ? `<span>${escapeHtml(translateText('當日 XP 已超過軟上限，超出部分依設定比例計算。',uiPreferences.language))} (${breakdown.dailyXpSoftCap} XP · ${Math.round(breakdown.dailyXpOverCapMultiplier*100)}%)</span>`
    : '';
  const baseBlockNote = !quest
    ? `<span>${escapeHtml(translateText('直接驗證類比，不使用任務基礎 XP', uiPreferences.language))}</span>`
    : `<span>${escapeHtml(translateText('基礎 XP 按投入時間比例計算；最多計', uiPreferences.language))} ${maxBlocks} ${escapeHtml(translateText('段', uiPreferences.language))}（${blockMinutes * maxBlocks} 分鐘）</span>`;
  preview.innerHTML = `<strong>${escapeHtml(translateText('預計獲得', uiPreferences.language))} +${result.totalXp} XP</strong>${repeatNote}${dailyCapNote}${baseBlockNote}<div class="xp-preview-breakdown">${rows}</div>`;
}

function findItem(collection, id) {
  return repository.load()[collection].find((item) => item.id === id);
}

function openActivity({ questId = '', analogyId = '', markComplete = false, returnTo = null } = {}) {
  const data = repository.load();
  const quest = data.quests.find((item) => item.id === questId);
  const analogy = data.analogies.find((item) => item.id === analogyId);
  const entryAction=analogyVerificationEntryAction(analogy);
  if (analogyId && entryAction === 'unavailable') {
    toast(t('quiz-card-not-verifiable',{},uiPreferences.language), 'error');
    return false;
  }
  if (entryAction === 'edit-draft') {
    modal = { type:'analogy', item:analogy, ...(returnTo?{returnTo}: {}) };
    render();
    return true;
  }
  if (analogyId && analogy.status !== 'organized' && analogy.status !== 'verified') {
    toast(t('quiz-card-not-verifiable',{},uiPreferences.language), 'error');
    return false;
  }
  const skillId = quest?.skillId || analogy?.skillIds?.find((id) => getAvailableSkills(data).some((skill) => skill.id === id)) || '';
  modal = { type: 'activity', questId, analogyId, skillId, markComplete, ...(returnTo?{returnTo}: {}) };
  render();
  app.querySelector('[name="durationMin"]')?.focus();
  return true;
}

function openConfirmation(title, message, operation) {
  modal = { type: 'confirm', title, message, operation };
  render();
}

function openAiDraftCloseConfirmation() {
  const returnModal = modal;
  const form = app.querySelector('#modal-root form[data-form="analogy"]');
  if (form && returnModal?.item) {
    const formData = new FormData(form);
    const values = Object.fromEntries(formData.entries());
    const mappingText = values.mappingText || '';
    const limitationsText = values.limitationsText || '';
    const confusionPointsText = values.confusionPointsText || '';
    const tagsText = values.tagsText || '';
    delete values.mappingText;
    delete values.limitationsText;
    delete values.confusionPointsText;
    delete values.tagsText;
    delete values.skillIds;
    returnModal.item = {
      ...returnModal.item,
      ...values,
      mapping:parseAnalogyMapping(mappingText),
      limitations:String(limitationsText).split('\n').map((value) => value.trim()).filter(Boolean),
      confusionPoints:String(confusionPointsText).split('\n').map((value) => value.trim()).filter(Boolean),
      tags:String(tagsText).split(/[，,]/).map((value) => value.trim()).filter(Boolean),
      skillIds:formData.getAll('skillIds'),
    };
  }
  modal = {
    type:'confirm',
    title:t('ai-draft-close-title',{},uiPreferences.language),
    message:t('ai-draft-close-message',{},uiPreferences.language),
    operation:{ type:'close-ai-draft' },
    returnModal,
  };
  render();
}

async function handleClick(event) {
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  const action = actionButton.dataset.action;
  if (action === 'open-direction-finder') { openDirectionFinder(); return; }
  if (action === 'view-direction-suggestion') {
    const data=repository.load();
    const suggestion=parseDirectionSuggestion(data.profile.directionSuggestion);
    if (suggestion) { modal={type:'direction-result',suggestion,fromSaved:true,aiAvailable:directionAiAvailable()}; render(); }
    return;
  }
  if (action === 'edit-direction-answers') {
    const learnerProfile=modal?.learnerProfile;
    if(learnerProfile)modal={...modal,type:'direction-finder',learnerProfile,hasPreviousSuggestion:Boolean(parseDirectionSuggestion(repository.load().profile.directionSuggestion)),aiAvailable:directionAiAvailable()};
    else openDirectionFinder();
    render(); return;
  }
  if (action === 'direction-redact-send') {
    const learnerProfile=modal?.redactedLearnerProfile;
    if(!learnerProfile)return;
    const data=repository.load();
    const uid=firebaseUser?.uid||'';
    const date=dateKey(new Date(),data.profile.timezone);
    const finderModal={...modal,type:'direction-finder',learnerProfile,hasPreviousSuggestion:Boolean(parseDirectionSuggestion(data.profile.directionSuggestion)),aiAvailable:directionAiAvailable(),aiUsageCount:modal.aiUsageCount,aiUsageDate:date,aiDailyLimit:uid?50:15};
    updateProfile({learnerProfile});
    modal=finderModal;
    render();
    const form=app.querySelector('form[data-form="direction-profile"]');
    if(form)await generateDirectionSuggestion(form,learnerProfile,{skipPrivacyCheck:true});
    return;
  }
  if (action === 'direction-allow-send') {
    const learnerProfile=modal?.learnerProfile;
    if(!learnerProfile)return;
    const data=repository.load();
    const uid=firebaseUser?.uid||'';
    const date=dateKey(new Date(),data.profile.timezone);
    const finderModal={...modal,type:'direction-finder',learnerProfile,hasPreviousSuggestion:Boolean(parseDirectionSuggestion(data.profile.directionSuggestion)),aiAvailable:directionAiAvailable(),aiUsageCount:modal.aiUsageCount,aiUsageDate:date,aiDailyLimit:uid?50:15};
    updateProfile({learnerProfile});
    modal=finderModal;
    render();
    const form=app.querySelector('form[data-form="direction-profile"]');
    if(form)await generateDirectionSuggestion(form,learnerProfile,{skipPrivacyCheck:true});
    return;
  }
  if (action === 'delete-direction-data') {
    openConfirmation(t('direction-finder-delete',{},uiPreferences.language),t('direction-finder-delete-confirm',{},uiPreferences.language),{type:'delete-direction-data'});
    return;
  }
  if (action === 'undo-direction-creation') {
    if (!lastDirectionCreationUndo) return;
    undoDirectionCreation(lastDirectionCreationUndo);
    lastDirectionCreationUndo=null;
    render();
    toast(t('direction-finder-undo-done',{},uiPreferences.language));
    return;
  }
  if (action === 'storage-export') { downloadExport(); return; }
  if (action === 'storage-later') { closeStorageFullDialog(); return; }
  if (action === 'storage-clean') {
    repository.protectedStorageKeys = syncConflict && firebaseUser
      ? [syncBackupKey(firebaseUser.uid,'device'),syncBackupKey(firebaseUser.uid,'cloud')]
      : [];
    const result = cleanupStorageForRetry({ storage:getBrowserStorage(), primaryKey:repository.storageKey, requiredChars:storageDialogRequiredChars, protectedKeys:repository.protectedStorageKeys });
    storageCleanupAttempted = true;
    if (result.enoughSpace) {
      closeStorageFullDialog();
      toast(t('storage-cleaned-ready',{released:formatStorageChars(result.releasedChars)},uiPreferences.language));
    } else {
      const root = app?.querySelector('#modal-root');
      const backdrop = root?.querySelector('.storage-full-backdrop');
      if (backdrop) backdrop.outerHTML = renderStorageFullDialog(result.usage, uiPreferences.language, repository.storageKey === MOCK_DATA_KEY, { cleanupAttempted:true });
      focusStorageDialog(root?.querySelector('.storage-full-dialog'));
    }
    return;
  }
  if (action === 'storage-reset-demo') {
    if (repository.storageKey === MOCK_DATA_KEY) { resetDemoData(); modal = null; closeStorageFullDialog(); render(); }
    return;
  }
  if (offlineMode && isOfflineNetworkAction(action)) {
    toast(t('network-required',{},uiPreferences.language), 'error');
    return;
  }
  if (action === 'confirm-analogy-save') {
    const form=actionButton.closest('form[data-form="analogy"]');
    const valid=validateRequiredFieldsForSubmit(form,(missing)=>t('analogy-required-fields-missing',{
      n:missing.length,
      fields:missing.map((item)=>item.label).join(uiPreferences.language==='en'?', ':'、'),
    },uiPreferences.language));
    if (!valid) {
      event.preventDefault();
      return;
    }
    return;
  }
  const id = actionButton.dataset.id;
  const data = repository.load();

  if (action === 'demo-login') {
    repository.setNamespace('demo');
    writeSession(true);
    loginError = '';
    loginNotice = '';
    if (!location.hash) location.hash = '#/today';
    render();
    return;
  }
  if (action === 'google-login') { void startGoogleLogin(); return; }
  if (action === 'transfer-demo-data') {
    if (!firebaseUser || !pendingDemoTransfer || hasAccountRecords(repository.load())) {
      pendingDemoTransfer = null;
      modal = null;
      render();
      toast('帳號已有資料，為避免覆蓋已取消搬移。', 'error');
      return;
    }
    const account = repository.load();
    const transfer = buildPersonalDemoTransfer(pendingDemoTransfer, account);
    repository.save(transfer);
    pendingDemoTransfer = null;
    modal = null;
    render();
    toast('自建技能、任務、類比卡與練習紀錄已搬到 Google 帳號；同步正在更新。');
    return;
  }
  if (action === 'skip-demo-transfer') {
    if (firebaseUser) writeSyncMeta(firebaseUser.uid, { demoTransferPromptDismissed:true });
    pendingDemoTransfer = null;
    modal = null;
    render();
    return;
  }
  if (action === 'logout') {
    if (firebaseUser) void logOut();
    else openConfirmation(t('demo-end-title',{},uiPreferences.language),t('demo-end-message',{},uiPreferences.language),{type:'end-demo'});
    return;
  }
  if (action === 'reload-app') {
    const reloadBlocker = getAppUpdateReloadBlocker({
      hasUnsavedForm:modalFormDirty && Boolean(app.querySelector('#modal-root form[data-form]')),
      lectureBatchRunning:Boolean(lectureBatch?.running),
      aiWorkRunning:activeAiRequestCount > 0 || Boolean(aiGenerationController) || Boolean(studyFileController),
    });
    if (reloadBlocker === 'unsaved') {
      toast(t('app-update-unsaved',{},uiPreferences.language), 'error');
      return;
    }
    if (reloadBlocker === 'lecture-batch') {
      toast(t('lecture-batch-leave-warning',{n:lectureBatchPendingCount(lectureBatch)},uiPreferences.language), 'error');
      return;
    }
    if (reloadBlocker === 'ai') {
      toast(t('app-update-work-running',{},uiPreferences.language), 'error');
      return;
    }
    window.location.reload();
    return;
  }
  if (action === 'show-update') {
    mobileNavOpen = false;
    app.querySelector('.app-shell')?.classList.remove('mobile-nav-open');
    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    window.requestAnimationFrame(() => app.querySelector('.app-update-banner')?.scrollIntoView({ behavior, block:'start' }));
    return;
  }
  if (action === 'dismiss-update') {
    appUpdateReady = false;
    appUpdateNoticeAnimated = false;
    mountAppUpdateBanner();
    return;
  }
  if (action === 'download-sync-backup') {
    if (!firebaseUser) return;
    const backup = readSyncBackup(firebaseUser.uid, id);
    if (!backup) { render(); toast('找不到這份同步備份。','error'); return; }
    const date = dateKey(new Date(), repository.load().profile.timezone);
    downloadJson(exportUserData(backup.state), `yujian-sync-${id}-${date}.json`);
    return;
  }
  if (action === 'restore-sync-backup') {
    if (!firebaseUser) return;
    const backup = readSyncBackup(firebaseUser.uid, id);
    if (!backup) { render(); toast('找不到這份同步備份。','error'); return; }
    const labels = {
      device:translateText('衝突時的本機資料',uiPreferences.language),
      cloud:translateText('衝突時的雲端資料',uiPreferences.language),
      recovery:translateText('還原前的本機資料',uiPreferences.language),
    };
    const savedAt = new Date(backup.savedAt);
    const savedAtLabel = Number.isNaN(savedAt.getTime()) ? '時間不明' : savedAt.toLocaleString(uiPreferences.language);
    openConfirmation('還原同步備份？',t('sync-backup-restore-confirm',{side:labels[id] || id,date:savedAtLabel},uiPreferences.language),{type:'restore-sync-backup',side:id});
    return;
  }
  if (action === 'export-sync-backups') { exportSyncBackups(); return; }
  if (action === 'resolve-sync-cloud') { await resolveSyncConflict('cloud'); return; }
  if (action === 'resolve-sync-device') { await resolveSyncConflict('device'); return; }
  if (action === 'open-sync-conflict') {
    if (syncConflict) {
      syncConflict.localState = repository.load();
      modal = { type:'sync-conflict', localState:syncConflict.localState, remoteState:syncConflict.remotePayload.state };
      render();
    }
    return;
  }
  if ((action === 'close-modal' || action === 'backdrop-close') && modal?.type === 'confirm' && modal.operation?.type === 'close-ai-draft') {
    modal = modal.returnModal;
    render();
    modalFormDirty = true;
    return;
  }
  if ((action === 'close-modal' || (action === 'backdrop-close' && event.target === actionButton)) && modal?.type === 'confirm' && modal.operation?.type === 'discard-quiz-attempt') {
    modal = modal.returnModal;
    render();
    modalFormDirty = true;
    return;
  }
  if (action === 'close-modal' && modal?.type === 'quiz-attempt' && modalFormDirty) {
    const returnModal = modal;
    openConfirmation('離開這份測驗？','目前未交卷的作答會被捨棄。',{ type:'discard-quiz-attempt' });
    modal.returnModal = returnModal;
    render();
    return;
  }
  if (action === 'close-modal' && modal?.type === 'analogy' && (modal.item?.origin === 'firebase-ai' || ['quiz-result','boss'].includes(modal.returnTo?.type)) && modalFormDirty) {
    openAiDraftCloseConfirmation();
    return;
  }
  if (action === 'close-modal' || (action === 'backdrop-close' && event.target === actionButton)) {
    if (modal?.type === 'confirm' && !modal.operation) return;
    if (action === 'backdrop-close' && modalFormDirty && app.querySelector('#modal-root form[data-form]')) {
      if (modal?.type === 'analogy' && (modal.item?.origin === 'firebase-ai' || ['quiz-result','boss'].includes(modal.returnTo?.type))) {
        openAiDraftCloseConfirmation();
        return;
      }
      toast(t('unsaved-escape-blocked',{},uiPreferences.language), 'error');
      return;
    }
    if (modal?.type === 'activity' && modal.returnTo?.type === 'quiz-result') {
      const returnTo=modal.returnTo;
      openQuizResult(returnTo.quizSetId,returnTo.attemptId);
      return;
    }
    if (modal?.type === 'analogy' && modal.returnTo?.type === 'quiz-result') {
      const returnTo=modal.returnTo;
      openQuizResult(returnTo.quizSetId,returnTo.attemptId);
      return;
    }
    if (modal?.type === 'demo-migration') {
      if (firebaseUser) writeSyncMeta(firebaseUser.uid, { demoTransferPromptDismissed:true });
      pendingDemoTransfer = null;
    }
    if (action === 'backdrop-close' && ['ai', 'analogy', 'lecture-loading'].includes(modal?.type)) return;
    if (modal?.type === 'ai' || modal?.type === 'direction-finder') aiGenerationController?.abort();
    if (modal?.type === 'lecture-loading') {
      studyFileController?.abort();
      if (modal.stage === 'quiz') aiGenerationController?.abort();
    }
    if (modal?.type === 'analogy-review') lectureReviewSession = null;
    if (modal?.type === 'confirm' && modal.operation?.type === 'import-data') { pendingImportContents = ''; pendingImportAdjustmentCount = 0; }
    modal = syncConflict ? { type:'sync-conflict', localState:syncConflict.localState, remoteState:syncConflict.remotePayload.state } : null;
    render(); return;
  }
  if (action === 'toggle-nav') { mobileNavOpen = !mobileNavOpen; render(); return; }
  if (action === 'close-nav') { mobileNavOpen = false; render(); return; }
  if (action === 'dismiss-reminder') { dismissReminder(dateKey(new Date(),repository.load().profile.timezone)); render(); return; }
  if (action === 'dismiss-onboarding') { updateProfile({ onboardingDismissedAt: new Date().toISOString() }); render(); return; }
  if (action === 'restart-onboarding') {
    if (!canRestartOnboarding(Boolean(firebaseUser || offlineSessionUid))) return;
    updateProfile({ onboardingDismissedAt: '' });
    location.hash = '#/today';
    mobileNavOpen = false;
    render();
    toast('新手引導已重新顯示。');
    return;
  }
  if (action === 'start-setup-area') { modal = { type:'attribute', item:null, continueSkill:true, returnToQuest:true }; render(); return; }
  if (action === 'start-setup-skill') {
    const attribute = repository.load().attributes.find((item)=>!item.archived);
    if (!attribute) { modal = { type:'attribute', item:null, continueSkill:true, returnToQuest:true }; render(); return; }
    modal = { type:'skill', item:null, attributeId:attribute.id, returnToQuest:true };
    render(); return;
  }
  if (action === 'onboarding-create-skill') {
    const firstAttribute = data.attributes.find((item) => !item.archived);
    modal = firstAttribute
      ? { type: 'skill', item: null, attributeId: firstAttribute.id }
      : { type: 'attribute', item: null, continueOnboarding: true };
    render(); return;
  }
  if (action === 'onboarding-create-task') { modal = { type: 'quest', item: null }; render(); return; }
  if (action === 'onboarding-create-analogy') { openAiGenerationModal(); return; }
  if (action === 'onboarding-first-practice') {
    const firstQuest = data.quests.find((quest) => quest.status !== 'archived' && getAvailableSkills(data).some((skill) => skill.id === quest.skillId));
    if (firstQuest) openActivity({ questId: firstQuest.id });
    else toast('請先建立一項任務。', 'error');
    return;
  }
  if (action === 'go-settings') { location.hash = '#/settings'; mobileNavOpen = false; render(); return; }
  if (action === 'new-quest') { modal = { type: 'quest', item: null, attributeId: actionButton.dataset.attributeId || '' }; render(); return; }
  if (action === 'create-required-skill') { modal = { type:'skill', item:null, returnToQuest:true }; render(); return; }
  if (action === 'edit-quest') { modal = { type: 'quest', item: data.quests.find((item) => item.id === id) }; render(); return; }
  if (action === 'reactivate-task-skill') {
    setSkillArchived(id,false);
    const state=repository.load();const skill=state.skills.find((item)=>item.id===id);const warningDays=Number(state.profile.decayDefaults.warningDays);
    const advisory=skill&&Number(skill.decayDays??state.profile.decayDefaults.decayDays)<=warningDays?` ${t('skill-decay-advisory',{days:warningDays},uiPreferences.language)}`:'';
    render(); toast(`${uiPreferences.language==='en'?'Skill reactivated.':'技能已重新啟用。'}${advisory}`); return;
  }
  if (action === 'start-quest') { openActivity({ questId: id }); return; }
  if (action === 'complete-quest') { openActivity({ questId: id, markComplete: true }); return; }
  if (action === 'log-quest') { openActivity({ questId: id }); return; }
  if (action === 'archive-quest') { openConfirmation('封存這項任務？','封存後任務不會出現在今日推薦，既有練習紀錄會保留。',{type:'archive-quest',id}); return; }
  if (action === 'restore-quest') { setQuestStatus(id,'todo'); render(); toast('任務已恢復到待辦清單。'); return; }
  if (action === 'new-skill') { modal = { type: 'skill', item: null, attributeId: actionButton.dataset.attributeId || '' }; render(); return; }
  if (action === 'edit-skill') { modal = { type: 'skill', item: data.skills.find((item) => item.id === id) }; render(); return; }
  if (action === 'skill-details') { modal = { type: 'skill-detail', item: data.skills.find((item) => item.id === id) }; render(); return; }
  if (action === 'toggle-skill') {
    const archived = actionButton.dataset.archived === 'true';
    if (archived) {
      setSkillArchived(id,false);
      const state=repository.load();const skill=state.skills.find((item)=>item.id===id);const warningDays=Number(state.profile.decayDefaults.warningDays);
      const advisory=skill&&Number(skill.decayDays??state.profile.decayDefaults.decayDays)<=warningDays?` ${t('skill-decay-advisory',{days:warningDays},uiPreferences.language)}`:'';
      render(); toast(`${uiPreferences.language==='en'?'Skill restored.':'技能已恢復。'}${advisory}`);
    }
    else {
      const current=repository.load();
      const today=dateKey(new Date(),current.profile.timezone);
      const impact=getSkillArchiveImpact(current,id,today);
      const taskCount=impact.tasks;
      const analogyCount=impact.analogies;
      const bossCount=impact.bossBattles;
      const language=uiPreferences.language;
      const countLines=[
        taskCount?`${language==='en'?`Ongoing tasks: ${taskCount}`:`進行中的任務 ${taskCount} 個`}`:'',
        analogyCount?`${language==='en'?`Analogy cards: ${analogyCount}`:`類比卡 ${analogyCount} 張`}`:'',
        bossCount?`${language==='en'?`Active boss battles: ${bossCount}`:`進行中的 Boss ${bossCount} 場`}`:'',
      ].filter(Boolean);
      const message=language==='en'
        ? `Archived skills are hidden from new tasks and recommendations. Existing tasks can still be practiced and keep earning XP for this skill; history and XP are retained.${countLines.length?`\nStill linked:\n${countLines.join('\n')}`:''}`
        : `封存後不會出現在新任務與推薦中。既有任務仍可記錄練習，XP 仍計入此技能；累積 XP 和歷史紀錄會保留。${countLines.length?`\n仍在使用此技能：\n${countLines.join('、')}`:''}`;
      openConfirmation(language==='en'?'Archive this skill?':'封存這項技能？',message,{type:'archive-skill',id});
    }
    return;
  }
  if (action === 'new-attribute') {
    const continueSkill = modal?.type === 'skill' && !repository.load().attributes.some((item) => !item.archived);
    modal = { type:'attribute', item:null, ...(continueSkill ? { continueSkill:true, returnToQuest:Boolean(modal.returnToQuest) } : {}) };
    render(); return;
  }
  if (action === 'edit-attribute') { modal = { type: 'attribute', item: data.attributes.find((item) => item.id === id) }; render(); return; }
  if (action === 'toggle-attribute') {
    const archived = actionButton.dataset.archived === 'true';
    if (!archived) openConfirmation('封存這個領域？','領域下的技能會一併封存，既有任務及歷史紀錄會保留。',{type:'archive-attribute',id});
    else { archiveAttribute(id,false); render(); toast('領域與所屬技能已恢復。'); }
    return;
  }
  if (action === 'move-attribute') { moveAttribute(id,Number(actionButton.dataset.direction)); render(); return; }
  if (action === 'generate-analogy') { openAiGenerationModal(); return; }
  if (action === 'choose-study-file') { openLectureImport(actionButton.dataset.origin || currentPage()); return; }
  if (action === 'reimport-lecture-original') {
    if (offlineMode) { toast(t('network-required',{},uiPreferences.language),'error');return; }
    const input=app.querySelector('[data-study-file]');
    if(!input){toast('目前無法開啟講義檔案選擇器。','error');return;}
    input.dataset.origin=actionButton.dataset.origin||currentPage();
    input.dataset.reimportLectureName=actionButton.dataset.lecture||'';
    input.click();return;
  }
  if (action === 'open-lecture-library') { modal={ type:'lecture-library-manager' };render();return; }
  if (action === 'lecture-import-save-only') { const saved=Boolean(modal?.saved);modal=null;render();toast(saved?'講義已保存到這台裝置的本機講義庫。':'瀏覽器未能保存講義原文；之後若要使用，請重新選取檔案。',saved?'success':'error');return; }
  if (action === 'lecture-import-extract') {
    if (modal?.type!=='lecture-import-choice') return;
    const source={ file:modal.file, fileName:modal.fileName, lectureName:modal.lectureName, sourceFileId:modal.sourceFileId, payload:modal.payload, choiceModal:modal };
    await runLectureConceptExtraction(source,{returnModal:modal});
    return;
  }
  if (action === 'lecture-import-quiz') {
    if (modal?.type!=='lecture-import-choice') return;
    const source=modal;
    await openLectureQuizFromFile(source.file);
    return;
  }
  if (action === 'extract-saved-lecture' || action === 'reextract-saved-lecture') {
    const namespace=currentLectureNamespace();
    try {
      const saved=await lectureFileStore.get(id,namespace);
      if (!saved) { toast('找不到這份本機講義原文。','error');return; }
      const source={file:saved,fileName:saved.fileName,lectureName:saved.lectureName,sourceFileId:saved.id,payload:await payloadFromLectureFile(saved),choiceModal:{type:'lecture-import-choice',saved:true,file:saved,fileName:saved.fileName,lectureName:saved.lectureName,sourceFileId:saved.id}};
      await runLectureConceptExtraction(source,{force:action==='reextract-saved-lecture',returnModal:modal});
    } catch(error) { console.warn('讀取已匯入講義失敗：',error);toast('無法讀取這份本機講義原文。','error'); }
    return;
  }
  if (action === 'quiz-library-original') {
    try { const saved=await lectureFileStore.get(id,currentLectureNamespace());if(!saved){toast('找不到這份本機講義原文。','error');return;}await openLectureQuizFromFile(saved); }
    catch(error) { console.warn('讀取本機講義原文失敗：',error);toast('無法讀取這份本機講義檔案。','error'); }
    return;
  }
  if (action === 'quiz-library-cards') {
    const lecture=actionButton.dataset.lecture||'';
    const cards=data.analogies.filter((item)=>item.sourceLecture===lecture&&item.status!=='archived');
    if(cards.length) openLectureQuizSettings({type:'cards',lectureName:lecture,cards});
    else toast('這份講義沒有可用的類比卡。','error');
    return;
  }
  if (action === 'quiz-from-file') {
    if (modal?.type !== 'lecture-concepts') return;
    openLectureQuizSettings({ type:'file', lectureName:modal.lectureName, sourceFileId:modal.sourceFileId, payload:modal.sourcePayload, concepts:modal.concepts, defaultQuestionCount:defaultQuizQuestionCount(modal.concepts?.length||0), availableSourceCount:modal.concepts?.length||10 });
    return;
  }
  if (action === 'quiz-lecture-cards') {
    const lecture=actionButton.dataset.lecture||'';
    const cards=data.analogies.filter((item)=>item.sourceLecture===lecture&&item.status!=='archived');
    if(!cards.some((item)=>['organized','verified'].includes(item.status))) { toast(quizText('quiz-no-ready-cards',{},uiPreferences.language),'error');return; }
    openLectureQuizSettings({ type:'cards', lectureName:lecture, cards });
    return;
  }
  if (action === 'quiz-switch-cards') {
    const cards=(modal?.cards?.length?modal.cards:repository.load().analogies.filter((item)=>item.sourceLecture===modal?.lectureName)).filter((item)=>item.status!=='archived');
    const usable=cards.filter((item)=>['organized','verified'].includes(item.status));
    if (usable.length) { modal.sourceType='cards';modal.items=usable;modal.cards=cards;modal.includeDrafts=false;modal.sourcePayload=null;modal.availableSourceCount=usable.length;modal.selectedItemIds=usable.map((item)=>String(item.id || item.concept));render(); }
    else toast(quizText('quiz-no-ready-cards',{},uiPreferences.language),'error');
    return;
  }
  if (action === 'quiz-reupload') {
    modal=null;render();
    openLectureImport('quizzes');
    return;
  }
  if (action === 'quiz-saved-file' || action === 'quiz-use-saved-file') {
    try {
      const namespace=firebaseUser?.uid||offlineSessionUid||'demo';
      const saved=await lectureFileStore.get(id,namespace);
      if (!saved) { toast('找不到這份本機講義原文。題組仍可作答，或重新上傳講義。','error');return; }
      await openLectureQuizFromFile(saved);
    } catch (error) { console.warn('讀取本機講義原文失敗：',error);toast('無法讀取本機講義檔案。','error'); }
    return;
  }
  if (action === 'quiz-restart') {
    const quizSet=data.quizSets.find((item)=>item.id===id);
    if (quizSet) beginQuizAttempt(quizSet);
    return;
  }
  if (action === 'quiz-view-result') {
    const quizSet=data.quizSets.find((item)=>item.id===id);
    const attempt=[...(quizSet?.attempts||[])].filter((item)=>item.finishedAt).sort((a,b)=>String(b.finishedAt).localeCompare(String(a.finishedAt)))[0];
    if (quizSet&&attempt) openQuizResult(quizSet.id,attempt.id);
    return;
  }
  if (action === 'quiz-delete') { openConfirmation('刪除這份測驗？','刪除後，題目與所有作答紀錄都會從同步資料中移除。',{type:'delete-quiz-set',id});return; }
  if (action === 'quiz-add-review') {
    try {
      const latest=repository.load();
      const latestQuizSets=latest.quizSets||[];
      const today=dateKey(new Date(),latest.profile.timezone);
      if(hasQuizReviewForCardToday(latestQuizSets,id,today,latest.profile.timezone,latest.analogies)) { render();return; }
      completeAnalogyReview(id,{rating:'forgotten',answer:'來自講義測驗的錯題複習',advanceOnlyWhenDue:true});
      const reviewAddedAt=new Date().toISOString();
      repository.transact((state)=>{
        const target=state.quizSets.find((item)=>item.id===modal?.quizSetId);
        const attempt=target?.attempts?.find((item)=>item.id===modal?.attempt?.id);
        if(attempt) markQuizAnswerReviewAdded(target,attempt.id,actionButton.dataset.questionId,reviewAddedAt,id);
      });
      const saved=repository.load().quizSets.find((item)=>item.id===modal?.quizSetId)?.attempts?.find((item)=>item.id===modal?.attempt?.id);
      if(saved) modal.attempt=saved;
      render();
      toast(quizText('quiz-review-added-message',{},uiPreferences.language));
    }
    catch(error) { toast(error.message||'無法加入複習。','error'); }
    return;
  }
  if (action === 'quiz-create-card') {
    modal={type:'analogy',item:{concept:actionButton.dataset.concept||'',sourceLecture:actionButton.dataset.lecture||'',status:'draft',origin:'manual'}};
    render();return;
  }
  if (action === 'quiz-self-rate') {
    let result;
    repository.transact((state)=>{
      const target=state.quizSets.find((item)=>item.id===modal?.quizSetId);
      const attempt=target?.attempts?.find((item)=>item.id===modal?.attempt?.id);
      const answer=attempt?.answers?.find((item)=>item.questionId===id);
      if (!target||!attempt||!answer) return;
      const oldXp=Number(attempt.xpGained)||0;
      answer.score=Number(actionButton.dataset.score);
      answer.feedback='已依參考答案自我評估。';
      const score=calculateQuizScore(target.questions,attempt.answers);
      attempt.score=score.score;
      const today=dateKey(new Date(),state.profile.timezone);
      const eligible=!target.attempts.some((item)=>item.id!==attempt.id&&item.finishedAt&&dateKey(new Date(item.finishedAt),state.profile.timezone)===today);
      const xp=eligible?calculateQuizXp({accuracy:score.total?score.correct/score.total:0,dailyXpBefore:Math.max(0,getDailyQuizXpBefore(state.quizSets,state.activityLogs,today,state.profile.timezone)-oldXp),...getQuizXpCapSettings(state.profile.xpRules)}).xpGained:0;
      attempt.xpGained=xp;
      state.profile.quizBonusXp=Math.max(0,(Number(state.profile.quizBonusXp)||0)+xp-oldXp);
      result={target,attempt,score};
    });
    if (!result) return;
    modal.score=result.score;modal.mastery=summarizeQuizMastery(result.target.questions,result.attempt.answers);modal.attempt=result.attempt;render();return;
  }
  if (action === 'delete-lecture-file') {
    const file=lectureFiles.find((item)=>item.id===id);
    openConfirmation(quizText('quiz-delete-local-title',{},uiPreferences.language),`${quizText('quiz-delete-source-confirm',{},uiPreferences.language)} ${quizText('quiz-source-removed-confirmation',{},uiPreferences.language)} ${file?.lectureName||file?.fileName||''}`,{type:'delete-lecture-file',id});
    return;
  }
  if (action === 'rename-lecture-file') {
    const file=lectureFiles.find((item)=>item.id===id);
    if (!file) { toast('找不到這份本機講義。','error');return; }
    modal={type:'rename-lecture-file',id:file.id,oldName:file.lectureName||file.fileName,fileName:file.fileName};render();
    return;
  }
  if (action === 'refresh-lecture-storage') {
    const estimate=lectureStorageEstimate=await lectureFileStore.estimate();
    const used=estimate?.usage===undefined?'瀏覽器未提供空間資料':`${(estimate.usage/1024/1024).toFixed(1)} MB / ${(estimate.quota/1024/1024).toFixed(1)} MB`;
    toast(`瀏覽器儲存空間：${used}`);return;
  }
  if (action === 'cancel-lecture') { studyFileController?.abort(); if(modal?.stage==='quiz') aiGenerationController?.abort(); modal = null; render(); return; }
  if (action === 'generate-lecture-drafts') { await handleGenerateLectureDrafts(); return; }
  if (action === 'apply-study-context') {
    const context = modal?.applyAllContext?.trim() || '';
    if (!context) { toast(t('lecture-error-apply-context',{},uiPreferences.language), 'error'); return; }
    modal.concepts = (modal.concepts || []).map((item) => ({ ...item, familiarContext:context }));
    render(); return;
  }
  if (action === 'cancel-lecture-batch') {
    if (modal?.type === 'lecture-batch' && modal.running) { modal.cancelRequested = true; lectureBatchController?.abort(); render(); }
    return;
  }
  if (action === 'end-lecture-batch') { endLectureBatch(); return; }
  if (action === 'retry-lecture-concept') { await retryLectureConcept(actionButton.dataset.key); return; }
  if (action === 'open-lecture-batch' && lectureBatch) { modal = lectureBatch; render(); return; }
  if (action === 'resume-lecture-batch' && lectureBatch && !lectureBatch.running) {
    const pending = lectureBatch.concepts.filter((item) => item.status !== 'saved');
    if (pending.length) await runLectureBatch(lectureBatch, pending);
    return;
  }
  if (action === 'view-lecture-drafts') { modal = null; filters.analogyStatus = 'draft'; render(); return; }
  if (action === 'new-analogy') { modal = { type: 'analogy', item: null }; render(); return; }
  if (action === 'edit-analogy') {
    const returnTo=actionButton.dataset.returnBossId?{type:'boss',bossId:actionButton.dataset.returnBossId}:quizResultReturnTarget(modal);
    modal = { type: 'analogy', item: data.analogies.find((item) => item.id === id), ...(returnTo?{returnTo}:{}) }; render(); return;
  }
  if (action === 'quiz-edit-draft') {
    const item=data.analogies.find((analogy)=>analogy.id===id&&analogy.status==='draft');
    if(!item) { toast(t('quiz-card-not-verifiable',{},uiPreferences.language),'error'); return; }
    const returnTo=quizResultReturnTarget(modal);
    modal={type:'analogy',item,...(returnTo?{returnTo}:{})};render();return;
  }
  if (action === 'view-analogy') { modal = { type: 'analogy-view', item: data.analogies.find((item) => item.id === id) }; render(); return; }
  if (action === 'confirm-analogy') { modal = { type: 'analogy', item: data.analogies.find((item) => item.id === id) }; render(); return; }
  if (action === 'verify-analogy') {
    const returnTo=actionButton.dataset.returnBossId?{type:'boss',bossId:actionButton.dataset.returnBossId}:quizResultReturnTarget(modal);
    openActivity({ analogyId:id, returnTo }); return;
  }
  if (action === 'expand-boss-shields') {
    const boss=(data.bossBattles||[]).find((item)=>item.id===id);
    const shield=boss?.cardIds?.map((cardId)=>data.analogies.find((card)=>card.id===cardId&&card.status!=='verified'&&card.status!=='archived')).find(Boolean);
    const details=document.getElementById(`boss-card-details-${id}`);
    if(details) details.open=true;
    if(shield) document.getElementById(`boss-shield-${shield.id}`)?.scrollIntoView({behavior:'smooth',block:'center'});
    return;
  }
  if (action === 'start-analogy-review') {
    lectureReviewSession = null;
    modal = { type: 'analogy-review', item: data.analogies.find((item) => item.id === id), revealed: false };
    render(); return;
  }
  if (action === 'start-lecture-review') {
    const lecture = actionButton.dataset.lecture || '';
    const cards = data.analogies.filter((item) => item.sourceLecture === lecture && item.status === 'verified');
    if (!cards.length) { toast(t('lecture-review-none',{},uiPreferences.language), 'error'); return; }
    lectureReviewSession = { lecture, ids:cards.map((item) => item.id), index:0, total:cards.length, completed:0, remembered:0, fuzzy:0, forgotten:0 };
    modal = { type:'analogy-review', item:cards[0], revealed:false, sessionProgress:{current:1,total:cards.length} };
    render(); return;
  }
  if (action === 'new-boss') {
    modal = { type:'boss-create', minDate:shiftDateKey(dateKey(new Date(),data.profile.timezone),1), lectures:[] };
    render(); return;
  }
  if (action === 'edit-boss-deadline') {
    const boss = (data.bossBattles || []).find((item) => item.id === id);
    if (!boss || !['active','retreated'].includes(boss.status)) { toast('只有進行中或已撤退的 Boss 可以修改考試日期。','error'); return; }
    const today = dateKey(new Date(),data.profile.timezone);
    modal = { type:'boss-deadline', id:boss.id, bossName:boss.name, deadline:boss.deadline, minDate:shiftDateKey(today,1) };
    render(); return;
  }
  if (action === 'abandon-boss') {
    const boss = (data.bossBattles || []).find((item) => item.id === id);
    if (!boss || !['active','retreated'].includes(boss.status)) { toast('這場 Boss 戰目前不能放棄。','error'); return; }
    openConfirmation('放棄這場 Boss 戰？',`放棄「${boss.name}」後會保留在歷史紀錄，不會獲得 XP 或稱號。`,{type:'abandon-boss',id:boss.id});
    return;
  }
  if (action === 'start-boss-attack') {
    const boss = (data.bossBattles || []).find((item) => item.id === id);
    if (!boss) { toast('找不到這場 Boss 戰。', 'error'); return; }
    const today = dateKey(new Date(),data.profile.timezone);
    const state = getBossState(boss,data.analogies,today);
    const weakIds = new Set(boss.weakCardIds || []);
    const cards = [...state.readyCards].sort((first,second) => Number(weakIds.has(second.id))-Number(weakIds.has(first.id)));
    if (!cards.length) { toast('今天可攻擊的卡片都已完成；明天再回來繼續。'); return; }
    lectureReviewSession = {
      type:'boss', bossId:boss.id, bossName:boss.name, ids:cards.map((item)=>item.id),
      index:0, total:cards.length, completed:0, remembered:0, fuzzy:0, forgotten:0,
      damage:0, damagedCards:[], reviewResults:[],
    };
    modal = { type:'analogy-review', item:cards[0], revealed:false, bossBattleName:boss.name, sessionProgress:{current:1,total:cards.length} };
    render(); return;
  }
  if (action === 'retry-boss') {
    const boss = (data.bossBattles || []).find((item) => item.id === id);
    if (!boss) { toast('找不到這場 Boss 戰。', 'error'); return; }
    const remaining = (boss.cardIds || []).filter((cardId) => {
      const card = data.analogies.find((item) => item.id === cardId && item.status === 'verified');
      return card && new Set(boss.hits?.[cardId] || []).size < 2;
    });
    if (!remaining.length) { toast('沒有可再戰的已驗證卡片。', 'error'); return; }
    try {
      const today = dateKey(new Date(),data.profile.timezone);
      const retry = createBossBattle({
        name:`${boss.name.slice(0,108)}（再戰）`, lectures:[], cardIds:remaining,
        deadline:shiftDateKey(today,7),
      },data);
      location.hash = '#/bosses';
      modal = null;
      render();
      toast(`已建立「${retry.name}」，沿用 ${remaining.length} 張未擊破卡片。`);
    } catch (error) { toast(error.message || '建立再戰 Boss 失敗。','error'); }
    return;
  }
  if (action === 'equip-boss-title') {
    const boss = (data.bossBattles || []).find((item) => item.id === id && item.status === 'defeated');
    if (!boss) { toast('只有擊敗的 Boss 才會解鎖討伐稱號。','error'); return; }
    updateProfile({ equippedAchievementId:`boss-title:${boss.id}` });
    modal = null;
    location.hash = '#/bosses';
    render(); toast(`已佩戴「${boss.name} 討伐者」稱號。`); return;
  }
  if (action === 'reveal-review-answer') {
    modal.answer = String(new FormData(actionButton.closest('form')).get('answer') || '').trim();
    if (!modal.answer) { toast('先用自己的話回答，再查看參考答案。', 'error'); return; }
    modal.revealed = true;
    render();
    app.querySelector('[data-form="analogy-review"] textarea[name="answer"]')?.focus();
    return;
  }
  if (action === 'grade-review-answer') {
    const answer = reviewAnswerForGrading(modal,new FormData(actionButton.closest('form')).get('answer') || '');
    if (!answer) { toast('先寫下你的回答，再請 AI 批改。', 'error'); return; }
    const aiRequest = await consumeAiRequest();
    if (!aiRequest || aiRequest.blocked) return;
    activeAiRequestCount += 1;
    let requestSucceeded = false;
    const waitReporter = createAiWaitReporter(() => app.querySelector('[data-ai-status]'));
    const aiStatus = app.querySelector('[data-ai-status]');
    if (aiStatus) aiStatus.textContent = t('ai-work-grading',{},uiPreferences.language);
    actionButton.disabled = true;
    actionButton.textContent = 'AI 正在整理回饋…';
    try {
      const item = modal.item;
      modal.answer = answer;
      modal.gradeResult = await gradeSelfCheckAnswer({
        concept:item.concept,
        question:item.selfCheckQuestion || `請說明「${item.concept || '這個概念'}」的核心原理與一項限制。`,
        referenceAnswer:item.selfCheckAnswer,
        summary:item.summary,
        analogyText:item.analogyText,
        mapping:item.mapping,
        limitations:item.limitations,
        learnerAnswer:answer,
      }, { onRetryWait:waitReporter.onRetryWait });
      requestSucceeded = true;
      await finishAiRequest(aiRequest, 'success');
      render();
    } catch (error) {
      if (!requestSucceeded) await finishAiRequest(aiRequest, error?.name === 'AbortError' ? 'cancelled' : 'failed');
      actionButton.disabled = false;
      actionButton.textContent = '✦ AI 批改我的回答';
      const message = userFacingAiError(error);
      const status = app.querySelector('[data-ai-status]');
      if (status) status.textContent = message;
      toast(message, 'error');
    } finally {
      waitReporter.stop();
      activeAiRequestCount = Math.max(0, activeAiRequestCount - 1);
    }
    return;
  }
  if (action === 'recommend-contexts') {
    const form = actionButton.closest('form');
    const values = Object.fromEntries(new FormData(form).entries());
    modal.concept = values.concept || '';
    modal.interests = values.interests || '';
    modal.sourceContext = values.sourceContext || '';
    const aiRequest = await consumeAiRequest();
    if (!aiRequest || aiRequest.blocked) return;
    activeAiRequestCount += 1;
    let requestSucceeded = false;
    const waitReporter = createAiWaitReporter(() => app.querySelector('[data-ai-status]'));
    const aiStatus = app.querySelector('[data-ai-status]');
    if (aiStatus) aiStatus.textContent = t('ai-work-recommending',{},uiPreferences.language);
    actionButton.disabled = true;
    actionButton.textContent = '正在尋找適合的情境…';
    try {
      modal.suggestions = await recommendFamiliarContexts({ concept:modal.concept, interests:modal.interests }, { onRetryWait:waitReporter.onRetryWait });
      requestSucceeded = true;
      await finishAiRequest(aiRequest, 'success');
      render();
    } catch (error) {
      if (!requestSucceeded) await finishAiRequest(aiRequest, error?.name === 'AbortError' ? 'cancelled' : 'failed');
      actionButton.disabled = false;
      actionButton.textContent = '推薦三種熟悉情境';
      const message = userFacingAiError(error);
      const status = app.querySelector('[data-ai-status]');
      if (status) status.textContent = message;
      toast(message, 'error');
    } finally {
      waitReporter.stop();
      activeAiRequestCount = Math.max(0, activeAiRequestCount - 1);
    }
    return;
  }
  if (action === 'choose-context') {
    modal.sourceContext = actionButton.dataset.context || '';
    render();
    app.querySelector('[data-form="ai"] textarea[name="sourceContext"]')?.focus();
    return;
  }
  if (action === 'retry-cloud-sync') { void retryCloudSync(); return; }
  if (action === 'install-pwa') {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') toast('喻見已加入主畫面。');
      deferredInstallPrompt = null;
      render();
    } else toast('iPhone 請在 Safari 選「分享」→「加入主畫面」；Android Chrome 可從瀏覽器選單安裝。');
    return;
  }
  if (action === 'test-notification') {
    const result=await requestTestNotification({onError:(error)=>console.warn('測試通知失敗：',error)});
    if(result.status==='sent')toast(t('test-notification-sent',{},uiPreferences.language));
    else toast(t(`test-notification-error-${result.status}`,{},uiPreferences.language),'error');
    return;
  }
  if (action === 'restore-analogy') { restoreAnalogy(id); filters.analogyStatus = ''; render(); toast('類比卡已恢復。'); return; }
  if (action === 'archive-analogy') {
    if ((data.bossBattles || []).some((boss) => ['active', 'retreated'].includes(boss.status) && (boss.cardIds || []).includes(id))) {
      toast('這張卡仍在可恢復的 Boss 名單內，請先完成、放棄戰鬥或恢復卡片，再封存。','error');
      return;
    }
    openConfirmation('封存這張類比卡？','類比卡會從一般搜尋中隱藏，既有活動紀錄仍會保留。',{type:'archive-analogy',id}); return;
  }
  if (action === 'show-log') { modal = { type: 'log-detail', item: data.activityLogs.find((item) => item.id === id) }; render(); return; }
  if (action === 'undo-log') { openConfirmation('撤銷這筆練習紀錄？','這會退回 XP，並還原技能活躍時間、類比驗證次數、每日進度與任務完成狀態。只能撤銷最新一筆紀錄。',{type:'undo-activity',id}); return; }
  if (action === 'task-scope') { filters.taskScope = actionButton.dataset.scope; filters.taskLimit=50; render(); return; }
  if (action === 'clear-history-filters') { filters.historyFrom = ''; filters.historyTo = ''; filters.historySkill = ''; filters.historyQuest = ''; filters.historyLimit=50; render(); return; }
  if (action === 'show-more') {
    const page = actionButton.dataset.page;
    const key = page === 'analogies' ? 'analogyLimit' : page === 'tasks' ? 'taskLimit' : 'historyLimit';
    filters[key] = Math.max(50, Number(filters[key]) || 50) + 50;
    render(); return;
  }
  if (action === 'export-data') { downloadExport(); return; }
  if (action === 'import-data') { app.querySelector('[data-import-file]')?.click(); return; }
  if (action === 'restore-import-snapshot') {
    const snapshot = readImportSnapshotInfo(repository.storageKey);
    if (!snapshot) { render(); toast('找不到可還原的匯入前快照。','error'); return; }
    const savedAt = new Date(snapshot.savedAt);
    const savedAtLabel = Number.isNaN(savedAt.getTime()) ? '時間不明' : savedAt.toLocaleString(uiPreferences.language);
    openConfirmation('還原匯入前快照？',t('restore-import-snapshot-confirm',{date:savedAtLabel},uiPreferences.language),{type:'restore-import-snapshot'});
    return;
  }
  if (action === 'ai-cancel') {
    aiGenerationController?.abort();
    actionButton.disabled = true;
    const status = app.querySelector('[data-ai-status]');
    if (status) status.textContent = '正在取消生成…';
    return;
  }
  if (action === 'reset-data') { openConfirmation('重設示範資料？',`這會以範例資料取代目前瀏覽器中的所有前端模擬資料。 ${quizText('quiz-demo-source-warning',{},uiPreferences.language)}`,{type:'reset-data'}); return; }
  if (action === 'delete-demo') { openConfirmation('清除示範帳號資料？',`此動作會清除此瀏覽器的模擬資料並登出。Firebase 帳號不會受到影響。 ${quizText('quiz-demo-source-warning',{},uiPreferences.language)}`,{type:'delete-demo'}); return; }
  if (action === 'delete-cloud-data') { openConfirmation(t('delete-cloud-title',{},uiPreferences.language),t('delete-cloud-confirm',{},uiPreferences.language),{type:'delete-cloud-data'}); return; }
  if (action === 'confirm-operation') { await runConfirmation(); return; }
}

function downloadExport() {
  const data = repository.load();
  const blob = new Blob([exportUserData(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `yujian-backup-${dateKey(new Date(),data.profile.timezone)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  toast(`已匯出目前的${firebaseUser ? 'Google 帳號' : '示範帳號'}資料。`);
}

function encodeFileBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

function currentLectureNamespace() {
  return firebaseUser?.uid || offlineSessionUid || (readDemoSession() ? 'demo' : '');
}

async function refreshLectureFiles(namespace = currentLectureNamespace()) {
  if (!namespace) return;
  const { files:items, estimate } = await readLectureFileSnapshot(lectureFileStore,namespace);
  if (lectureFilesNamespace !== namespace) return;
  lectureFiles = items;
  lectureStorageEstimate = estimate;
}

function openLectureImport(origin = 'analogies') {
  if (offlineMode) { toast(t('network-required',{},uiPreferences.language), 'error'); return; }
  lectureImportOrigin = origin === 'quizzes' ? 'quizzes' : 'analogies';
  let input = app.querySelector('[data-study-file]');
  if (!input) {
    location.hash = `#/${lectureImportOrigin}`;
    render();
    input = app.querySelector('[data-study-file]');
  }
  if (!input) { toast('目前無法開啟講義檔案選擇器。','error'); return; }
  input.dataset.origin = lectureImportOrigin;
  input.click();
}

async function openLectureQuizFromFile(file) {
  const payload = await payloadFromLectureFile(file);
  const data = repository.load();
  const cards = data.analogies.filter((item)=>item.sourceLecture===file.lectureName && item.status!=='archived');
  const cached = getCachedLectureConcepts(file);
  const concepts = cached?.length ? cached : cards.length ? cards : [{ id:'all-content', concept:'全部講義內容', summary:'依講義原文出題' }];
  try { if (file.id) await lectureFileStore.touch(file.id,currentLectureNamespace()); } catch (error) { console.warn('更新本機講義使用時間失敗：',error); }
  openLectureQuizSettings({ type:'file', lectureName:file.lectureName, sourceFileId:file.id || '', payload, concepts, cards, defaultQuestionCount:cached?.length?defaultQuizQuestionCount(cached.length):10, availableSourceCount:cached?.length||cards.length||10 });
}

async function payloadFromLectureFile(file) {
  if (!file) return null;
  if (file.mimeType === 'application/pdf') {
    const buffer = typeof file.content?.arrayBuffer === 'function'
      ? await file.content.arrayBuffer()
      : file.content instanceof ArrayBuffer ? file.content
        : ArrayBuffer.isView(file.content) ? file.content.buffer.slice(file.content.byteOffset, file.content.byteOffset + file.content.byteLength)
          : null;
    if (!buffer) throw new Error('無法讀取 PDF 檔案內容。');
    return { fileName:file.fileName, mimeType:file.mimeType, base64:encodeFileBase64(buffer) };
  }
  const text = typeof file.content === 'string'
    ? file.content
    : typeof file.content?.text === 'function' ? await file.content.text() : '';
  return { fileName:file.fileName, mimeType:file.mimeType, text };
}

function lectureConceptsForReview(concepts = []) {
  const analogies = repository.load().analogies;
  return concepts.map((item) => {
    const duplicate = findExistingConceptCard(item.concept, analogies);
    return { ...item, selected:!duplicate, duplicateCardId:duplicate?.id || '' };
  });
}

function showLectureConcepts(source, concepts, { fromCache = false } = {}) {
  modal = {
    type:'lecture-concepts', fileName:source.fileName, lectureName:source.lectureName,
    concepts:lectureConceptsForReview(concepts), sourcePayload:source.payload,
    sourceFileId:source.sourceFileId || '', sourceType:'file', conceptsFromCache:fromCache,
  };
  render();
}

async function runLectureConceptExtraction(source, { force = false, returnModal = modal } = {}) {
  const cached = getCachedLectureConcepts(source.file, { force });
  if (cached) {
    showLectureConcepts(source, cached, { fromCache:true });
    return;
  }
  if (offlineMode) { toast(t('network-required',{},uiPreferences.language), 'error'); return; }
  const aiRequest = await consumeAiRequest();
  if (!aiRequest || aiRequest.blocked) return;
  const requestId = ++studyRequestId;
  const controller = new AbortController();
  studyFileController = controller;
  activeAiRequestCount += 1;
  modal = { type:'lecture-loading', stage:'extract', fileName:source.fileName, requestId };
  render();
  const waitReporter = createAiWaitReporter(() => app.querySelector('[data-ai-status]'));
  let timedOut = false;
  let requestSucceeded = false;
  const timeoutId = window.setTimeout(() => { timedOut = true; controller.abort(); }, 120000);
  try {
    const extracted = await extractStudyConcepts(source.payload, { signal:controller.signal, onRetryWait:waitReporter.onRetryWait });
    requestSucceeded = true;
    await finishAiRequest(aiRequest, 'success');
    if (controller.signal.aborted || modal?.requestId !== requestId) return;
    if (source.sourceFileId) {
      try {
        await lectureFileStore.setConceptCache(source.sourceFileId, currentLectureNamespace(), extracted);
        await refreshLectureFiles();
        source.file = await lectureFileStore.get(source.sourceFileId, currentLectureNamespace()) || source.file;
      } catch (error) { console.warn('保存講義概念快取失敗：', error); }
    }
    showLectureConcepts(source, extracted);
  } catch (error) {
    if (!requestSucceeded) await finishAiRequest(aiRequest, timedOut ? 'timeout' : error?.name === 'AbortError' ? 'cancelled' : 'failed');
    if (modal?.requestId !== requestId) return;
    const message = timedOut ? t('lecture-timeout-extract',{},uiPreferences.language)
      : error?.name === 'AbortError' ? t('lecture-cancel-extract',{},uiPreferences.language)
        : error?.code === 'LECTURE_TEXT_TOO_LONG' ? t('lecture-error-text-long',{},uiPreferences.language) : userFacingAiError(error);
    if (returnModal?.type === 'lecture-concepts') {
      returnModal.error = message;
      modal = returnModal;
    } else {
      modal = { ...source.choiceModal, error:message };
    }
    render();
    toast(message, 'error');
  } finally {
    window.clearTimeout(timeoutId);
    waitReporter.stop();
    if (studyFileController === controller) studyFileController = null;
    activeAiRequestCount = Math.max(0, activeAiRequestCount - 1);
  }
}

async function handleStudyFile(file, origin = 'analogies', reimportLectureName = '') {
  const extension = file.name.split('.').pop()?.toLowerCase();
  const mimeType = file.type === 'application/pdf' || extension === 'pdf'
    ? 'application/pdf'
    : ['md', 'markdown'].includes(extension) || file.type === 'text/markdown' ? 'text/markdown' : 'text/plain';
  if (!['pdf', 'txt', 'md', 'markdown'].includes(extension)) {
    toast(t('lecture-error-file',{},uiPreferences.language), 'error');
    return;
  }
  if (mimeType === 'application/pdf' && file.size > 14 * 1024 * 1024) {
    toast(t('lecture-error-pdf-size',{},uiPreferences.language), 'error');
    return;
  }
  if (mimeType !== 'application/pdf' && file.size > 1024 * 1024) {
    toast(t('lecture-error-text-size',{},uiPreferences.language), 'error');
    return;
  }
  const namespace = currentLectureNamespace();
  if (!namespace) { toast('請先進入示範模式或登入後再匯入講義。','error'); return; }
  let content;
  try {
    content = mimeType === 'application/pdf' ? file : await file.text();
  } catch (error) {
    console.warn('讀取講義檔案失敗：',error);
    toast('無法讀取這份講義檔案。','error');
    return;
  }
  const lectureName = lectureNameFromFileName(file.name);
  if(reimportLectureName) {
    const targetName=String(reimportLectureName).trim();
    const reimport={namespace,lectureName:targetName,fileName:file.name,mimeType,size:file.size,content,hashContent:file,origin};
    if(needsLectureReimportNameConfirmation(file.name,targetName)) {
      openConfirmation(quizText('quiz-reimport-title',{},uiPreferences.language),quizText('quiz-reimport-confirmation',{file:file.name,lecture:targetName},uiPreferences.language),{type:'reimport-lecture-file',record:reimport});
      return;
    }
    await saveReimportedLectureFile(reimport);
    return;
  }
  const saveResult = await lectureFileStore.save({ namespace, lectureName, fileName:file.name, mimeType, size:file.size, content, hashContent:file });
  const savedFile = saveResult.saved ? saveResult.file : null;
  if (savedFile) {
    try { await refreshLectureFiles(namespace); }
    catch (error) { console.warn('更新本機講義清單失敗：',error); }
  } else {
    toast(saveResult.reason === 'capacity'
      ? '講義原文沒有保存，因為本機儲存空間不足；仍可用這次選取的內容出題或擷取。'
      : '瀏覽器未能保存講義原文；仍可用這次選取的內容出題或擷取。','error');
  }
  try {
    const unsavedRecord = { id:'', namespace, lectureName, fileName:file.name, mimeType, size:file.size, content };
    const fileRecord = savedFile || unsavedRecord;
    const payload = await payloadFromLectureFile(fileRecord);
    const choiceModal = {
      type:'lecture-import-choice', origin, fileName:fileRecord.fileName, lectureName:fileRecord.lectureName,
      sourceFileId:savedFile?.id || '', payload, file:fileRecord, saved:Boolean(savedFile),
      defaultAction:origin==='quizzes'?'quiz':'concepts',
    };
    modal = choiceModal;
    render();
  } catch (error) {
    console.warn('讀取講義檔案失敗：',error);
    toast('無法讀取這份講義檔案。','error');
  }
}

async function saveReimportedLectureFile(record) {
  const result=await reimportLectureFileWithStore(lectureFileStore,record);
  if(!result.saved) {
    toast(result.reason==='capacity'?'本機儲存空間不足，無法保存講義原文。':'無法保存講義原文。','error');return false;
  }
  await refreshLectureFiles(record.namespace);
  render();
  toast(quizText('quiz-reimport-success',{lecture:record.lectureName},uiPreferences.language),'success');
  return true;
}

function openLectureQuizSettings(source) {
  const allCards=(source.cards||[]).filter((item)=>item.status!=='archived');
  const items = source.type === 'cards' ? allCards.filter((item)=>['organized','verified'].includes(item.status)) : source.concepts;
  if (!items?.length) { toast('目前沒有可用的講義內容出題。', 'error'); return; }
  modal = {
    type:'quiz-settings', sourceType:source.type, lectureName:source.lectureName || '',
    sourceFileId:source.sourceFileId || '', sourcePayload:source.payload || null,
    items, cards:allCards,
    questionCount:source.defaultQuestionCount??defaultQuizQuestionCount(items.length), questionTypes:['single','short'], difficulty:'standard',
    includeDrafts:false,
    selectedItemIds:items.map((item,index)=>String(item.id || item.concept || index)),
    availableSourceCount:source.availableSourceCount??items.length,
  };
  const uid=firebaseUser?.uid;
  const date=dateKey(new Date(),repository.load().profile.timezone);
  if (uid) {
    const count=aiUsageDisplay.uid===uid&&aiUsageDisplay.date===date?aiUsageDisplay.count:null;
    modal.remainingAiUses=count===null?'載入中':Math.max(0,50-count);
    const opened=modal;
    void readAiUsageCount(uid,date).then((remoteCount)=>{ if(modal===opened){opened.remainingAiUses=Math.max(0,50-remoteCount);render();} }).catch(()=>{ if(modal===opened){opened.remainingAiUses='需連線查詢';render();} });
  } else {
    try { const usage=JSON.parse(localStorage.getItem('analogy-rpg.ai-usage.v1.demo')||'null'); modal.remainingAiUses=Math.max(0,15-(usage?.date===date?Number(usage.count)||0:0)); } catch { modal.remainingAiUses=15; }
  }
  render();
}

async function generateQuizFromSettings(form) {
  if (offlineMode) { toast(t('network-required',{},uiPreferences.language), 'error'); return; }
  const sourceModal = modal;
  const formData = new FormData(form);
  const selectedIds = formData.getAll('scopeIds').map(String);
  const items = (sourceModal.items || []).filter((item,index) => selectedIds.includes(String(item.id || item.concept || index)));
  if (!items.length) { toast('請至少選擇一個出題範圍。', 'error'); return; }
  const settings = {
    questionCount:Number(formData.get('questionCount')) || 10,
    questionTypes:formData.getAll('questionTypes').map(String),
    difficulty:String(formData.get('difficulty') || 'standard'),
    selectedItemIds:selectedIds,
  };
  if (!settings.questionTypes.length) { toast('請至少選擇一種題型。', 'error'); return; }
  sourceModal.questionCount=settings.questionCount;
  sourceModal.questionTypes=settings.questionTypes;
  sourceModal.difficulty=settings.difficulty;
  sourceModal.selectedItemIds=selectedIds;
  sourceModal.quizError='';
  const source = sourceModal.sourceType === 'cards'
    ? { type:'cards', lectureName:sourceModal.lectureName, cards:items }
    : { type:'file', lectureName:sourceModal.lectureName, payload:sourceModal.sourcePayload, text:sourceModal.sourcePayload?.text || '' };
  settings.scopeItems = items.map((item)=>String(item.concept||item.title||'')).filter(Boolean);
  const aiRequest = await consumeAiRequest();
  if (!aiRequest || aiRequest.blocked) return;
  const controller = new AbortController();
  aiGenerationController = controller;
  activeAiRequestCount += 1;
  const loadingModal = { type:'lecture-loading', stage:'quiz', batchCount:Math.ceil(settings.questionCount / 5), fileName:sourceModal.lectureName, requestId:`quiz-${Date.now()}` };
  modal = loadingModal;
  render();
  const quizBatchCount = Math.ceil(Number(settings.questionCount || 10) / 5);
  const waitReporter = createLectureQuizWaitReporter(() => app.querySelector('[data-ai-status]'), quizBatchCount);
  let timedOut=false;
  const timeoutMs = quizBatchCount * 250000;
  const timeoutId = window.setTimeout(() => { timedOut=true;controller.abort(); }, timeoutMs);
  let finished = false;
  try {
    const questions = await generateLectureQuiz(source, settings, { signal:controller.signal, onProgress:waitReporter.onProgress, onRetryWait:waitReporter.onRetryWait });
    if(controller.signal.aborted) throw new DOMException('Quiz generation cancelled.','AbortError');
    finished = true;
    await finishAiRequest(aiRequest, 'success');
    if (modal !== loadingModal) return;
    const now = new Date().toISOString();
    const quizSet = {
      id:`quiz-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`,
      title:sourceModal.lectureName || '講義測驗', sourceLecture:sourceModal.lectureName || '',
      sourceType:sourceModal.sourceType,
      sourceFileId:sourceModal.sourceType === 'file' ? sourceModal.sourceFileId || '' : '',
      sourceCardIds:sourceModal.sourceType === 'cards' ? items.map((item)=>item.id).filter(Boolean) : [],
      createdAt:now, updatedAt:now, settings:{ questionCount:settings.questionCount, questionTypes:settings.questionTypes, difficulty:settings.difficulty, selectedItemIds:settings.selectedItemIds }, questions, attempts:[],
    };
    repository.transact((state) => { state.quizSets ||= []; state.quizSets.unshift(quizSet); });
    beginQuizAttempt(quizSet);
  } catch (error) {
    if (!finished) await finishAiRequest(aiRequest, timedOut ? 'timeout' : error?.name === 'AbortError' ? 'cancelled' : 'failed');
    if (modal === loadingModal) {
      sourceModal.quizError=timedOut?t('lecture-quiz-timeout',{},uiPreferences.language):error?.name==='AbortError'?'已取消出題。':userFacingAiError(error);
      modal = sourceModal;
      render();
      toast(sourceModal.quizError, 'error');
    }
  } finally {
    window.clearTimeout(timeoutId);
    waitReporter.stop();
    if (aiGenerationController === controller) aiGenerationController = null;
    activeAiRequestCount = Math.max(0, activeAiRequestCount - 1);
  }
}

function beginQuizAttempt(quizSet) {
  modal = { type:'quiz-attempt', quizSetId:quizSet.id, questionIndex:0, answers:{}, startedAt:new Date().toISOString() };
  modalFormDirty = false;
  render();
}

function openQuizResult(quizSetId, attemptId) {
  const data=repository.load();
  const result=makeQuizResultState(data.quizSets,quizSetId,attemptId);
  if(!result) { modal=null;render();return false; }
  modal=result;
  modalFormDirty=false;
  render();
  return true;
}

function saveQuizResponse(form, answers, question) {
  const values = new FormData(form);
  const response = String(values.get('response') || '').trim();
  answers[question.id] = { response, score:null, feedback:'', selfAssessed:false };
}

async function finishQuizAttempt(quizSet, answers, startedAt) {
  const byQuestion = { ...answers };
  const data = repository.load();
  for (const question of quizSet.questions) {
    if (question.type !== 'short') continue;
    const answer = byQuestion[question.id] || { response:'' };
    const aiRequest = await consumeAiRequest();
    if (!aiRequest || aiRequest.blocked) {
      byQuestion[question.id] = { ...answer, score:null, feedback:`需要自評。參考答案：${question.answer}`, selfAssessed:true };
      continue;
    }
    const gradeController=new AbortController();
    const gradeTimeout=window.setTimeout(()=>gradeController.abort(),120000);
    try {
      const graded = await gradeSelfCheckAnswer({ concept:question.concept, question:question.question, referenceAnswer:question.answer, learnerAnswer:answer.response }, { signal:gradeController.signal });
      await finishAiRequest(aiRequest, 'success');
      byQuestion[question.id] = {
        ...answer, score:graded.score >= 80 ? 1 : graded.score >= 50 ? 0.5 : 0,
        feedback:[graded.feedback, ...(graded.missingPoints || []).map((item)=>`缺漏：${item}`)].filter(Boolean).join(' ').slice(0,500), selfAssessed:false,
      };
    } catch (error) {
      await finishAiRequest(aiRequest, error?.name === 'AbortError' ? 'timeout' : 'failed');
      byQuestion[question.id] = { ...answer, score:null, feedback:`暫時無法批改，請自評。參考答案：${question.answer}`, selfAssessed:true };
    } finally { window.clearTimeout(gradeTimeout); }
  }
  const answerList = quizSet.questions.map((question) => ({ questionId:question.id, ...(byQuestion[question.id] || { response:'', score:0, feedback:'', selfAssessed:false }) }));
  const score = calculateQuizScore(quizSet.questions, answerList);
  const now = new Date();
  const current = repository.load();
  const currentSet = current.quizSets.find((item)=>item.id===quizSet.id) || quizSet;
  const earnsXp = quizAttemptEarnsXpToday(currentSet, now, current.profile.timezone);
  const xp = earnsXp ? calculateQuizXp({ accuracy:score.total ? score.correct / score.total : 0, dailyXpBefore:getDailyQuizXpBefore(current.quizSets,current.activityLogs,dateKey(now,current.profile.timezone),current.profile.timezone), ...getQuizXpCapSettings(current.profile.xpRules) }) : { xpGained:0 };
  const attempt = { id:`attempt-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`, startedAt, finishedAt:now.toISOString(), answers:answerList, score:score.score, xpGained:xp.xpGained };
  repository.transact((state) => {
    const target = state.quizSets.find((item)=>item.id===quizSet.id);
    if (!target) return;
    target.attempts = trimQuizAttempts([attempt, ...(target.attempts || [])]);
    if (xp.xpGained) state.profile.quizBonusXp = Math.max(0,Number(state.profile.quizBonusXp)||0) + xp.xpGained;
  });
  const savedSet = repository.load().quizSets.find((item)=>item.id===quizSet.id) || quizSet;
  modal = { type:'quiz-result', quizSetId:quizSet.id, attempt, score, mastery:summarizeQuizMastery(quizSet.questions,answerList) };
  modalFormDirty = false;
  render();
}

async function handleGenerateLectureDrafts() {
  if (modal?.type !== 'lecture-concepts') return;
  if (lectureBatch?.running) { toast(t('lecture-batch-already-running',{},uiPreferences.language), 'error'); return; }
  const skillId = modal.skillId || '';
  const concepts = (modal.concepts || []).map((item,index)=>({ ...item, key:String(index), skillIds:skillId?[skillId]:[], status:'waiting', message:'' })).filter((item) => item.selected);
  if (!concepts.length) { toast(t('lecture-error-empty-selection',{},uiPreferences.language), 'error'); return; }
  if (concepts.some((item) => !item.concept?.trim() || !item.familiarContext?.trim() || !item.summary?.trim())) {
    toast(t('lecture-error-context',{},uiPreferences.language), 'error'); return;
  }
  lectureBatch = { type:'lecture-batch', fileName:modal.fileName, lectureName:modal.lectureName?.trim() || modal.fileName.replace(/\.[^.]+$/, '') || modal.fileName, concepts, selectedCount:concepts.length, skillId, storageKey:repository.storageKey, saved:[], failures:[], running:false };
  modal = lectureBatch;
  await runLectureBatch(lectureBatch, concepts);
}

async function retryLectureConcept(key) {
  if (modal?.type !== 'lecture-batch' || modal.running) return;
  const failed = modal.failures.find((item) => item.key === String(key));
  if (failed) await runLectureBatch(modal, [failed]);
}

function upsertLectureFailure(batch, item, message) {
  item.status = 'failed';
  item.message = message;
  refreshLectureBatchState(batch);
}

function refreshLectureBatchState(batch) {
  batch.saved = batch.concepts.filter((item) => item.status === 'saved');
  batch.failures = batch.concepts.filter((item) => item.status === 'failed');
  batch.progress = {
    completed:batch.concepts.filter((item) => item.status === 'saved' || item.status === 'failed').length,
    total:batch.selectedCount,
  };
  if (!batch.discarded) writeLectureBatch(localStorage, batch);
}

function pauseLectureBatch(storageKey) {
  const batch = lectureBatch?.storageKey === storageKey ? lectureBatch : null;
  if (!batch) return;
  batch.pausing = true;
  batch.running = false;
  batch.cancelRequested = true;
  batch.concepts.forEach((item) => {
    if (item.status === 'generating') {
      item.status = 'waiting';
      item.message = '';
    }
  });
  batch.requestId = null;
  lectureBatchController?.abort();
  lectureBatchController = null;
  lectureBatchRequestId += 1;
  refreshLectureBatchState(batch);
}

function discardLectureBatch(storageKey) {
  const batch = lectureBatch?.storageKey === storageKey ? lectureBatch : null;
  if (batch) {
    batch.discarded = true;
    lectureBatchController?.abort();
    if (modal === batch) modal = null;
    lectureBatch = null;
  }
  clearLectureBatch(localStorage, storageKey);
}

function endLectureBatch() {
  const batch = lectureBatch;
  if (!batch) return;
  const savedCount = batch.saved?.length || 0;
  discardLectureBatch(batch.storageKey);
  modal = null;
  render();
  toast(t('lecture-batch-ended',{saved:savedCount},uiPreferences.language));
}

function updateLectureBatchPresentation(batch) {
  if (modal === batch) {
    render();
    return;
  }
  const existing = app.querySelector('.lecture-batch-floating');
  const markup = renderLectureBatchIndicator(batch, uiPreferences.language);
  if (existing) existing.outerHTML = markup;
  else if (markup) app.querySelector('#modal-root')?.insertAdjacentHTML('beforebegin', markup);
}

async function runLectureBatch(batch, jobs) {
  const activeJobs = jobs.filter((item) => !batch.saved.some((saved) => saved.key === item.key));
  if (!activeJobs.length) return;
  const requestId = ++lectureBatchRequestId;
  const controller = new AbortController();
  lectureBatchController = controller;
  batch.pausing = false;
  batch.running = true;
  batch.cancelRequested = false;
  batch.requestId = requestId;
  refreshLectureBatchState(batch);
  modal = batch;
  render();
  const attempted = new Set();
  try {
    await runAiQuotaBatch(activeJobs, {
      concurrency:2,
      shouldContinue:() => !controller.signal.aborted,
      consume:async (item) => {
        attempted.add(item.key);
        return consumeAiRequest();
      },
      onBlocked:(item, request) => {
        const message = request?.blocked === 'network'
          ? t('network-required',{},uiPreferences.language)
          : request?.blocked === 'cancelled'
            ? t('lecture-card-cancelled',{},uiPreferences.language)
            : '今日 AI 額度已用完；明天可重試這張草稿。';
        upsertLectureFailure(batch, item, message);
        refreshLectureBatchState(batch);
        updateLectureBatchPresentation(batch);
      },
      onError:async (item, error, request, stage) => {
        if (request?.reservation) await finishAiRequest(request, 'failed');
        console.warn(`講義批次額度流程失敗（${stage}）：`, error);
        if (lectureBatch !== batch || batch.requestId !== requestId || batch.pausing) return;
        upsertLectureFailure(batch, item, stage === 'consume'
          ? t('network-required',{},uiPreferences.language)
          : userFacingAiError(error));
        refreshLectureBatchState(batch);
        updateLectureBatchPresentation(batch);
      },
      cancelRequest:(request) => finishAiRequest(request, 'cancelled'),
      onComplete:() => {
        if (batch.requestId === requestId) batch.running = false;
      },
      run:async (item, aiRequest) => {
        item.status = 'generating';
        item.message = '';
        refreshLectureBatchState(batch);
        updateLectureBatchPresentation(batch);
        const itemStartedAt = Date.now();
        const jobController = new AbortController();
        let timedOut = false;
        const abortJob = () => jobController.abort();
        controller.signal.addEventListener('abort', abortJob, { once:true });
        const timeoutId = window.setTimeout(() => { timedOut = true; jobController.abort(); }, 120000);
        let requestSucceeded = false;
        try {
          const referenceNotes = [item.summary, item.evidence].filter(Boolean).join('\n\n').slice(0,1800);
          const draft = await generateAiAnalogy({ concept:item.concept, sourceContext:item.familiarContext, referenceNotes }, {
            signal:jobController.signal,
            onRetryWait:() => {
              item.message = t('ai-retrying-seconds',{seconds:Math.floor((Date.now() - itemStartedAt) / 1000)},uiPreferences.language);
              refreshLectureBatchState(batch);
              if (lectureBatch === batch && batch.requestId === requestId && !batch.pausing) updateLectureBatchPresentation(batch);
            },
          });
          requestSucceeded = true;
          await finishAiRequest(aiRequest, 'success');
          if (controller.signal.aborted) {
            if (lectureBatch === batch && batch.requestId === requestId && !batch.pausing) upsertLectureFailure(batch, item, t('lecture-card-cancelled',{},uiPreferences.language));
            return;
          }
          if (lectureBatch !== batch || batch.requestId !== requestId || batch.pausing) return;
          if (repository.storageKey !== batch.storageKey) {
            upsertLectureFailure(batch, item, t('lecture-card-account-changed',{},uiPreferences.language));
            return;
          }
          draft.skillIds = [...(item.skillIds || [])];
          draft.sourceLecture = batch.lectureName;
          const id = saveAnalogy(draft);
          item.id = id;
          item.status = 'saved';
          item.message = '';
        } catch (error) {
          if (!requestSucceeded) await finishAiRequest(aiRequest, timedOut ? 'timeout' : controller.signal.aborted || error?.name === 'AbortError' ? 'cancelled' : 'failed');
          if (lectureBatch !== batch || batch.requestId !== requestId || batch.pausing) return;
          const message = timedOut
            ? t('lecture-card-timeout',{},uiPreferences.language)
            : controller.signal.aborted || error?.name === 'AbortError'
              ? t('lecture-card-cancelled',{},uiPreferences.language)
              : userFacingAiError(error);
          upsertLectureFailure(batch, item, message);
        } finally {
          window.clearTimeout(timeoutId);
          controller.signal.removeEventListener('abort', abortJob);
          if (batch.requestId === requestId && !batch.pausing) {
            refreshLectureBatchState(batch);
            if (lectureBatch === batch) updateLectureBatchPresentation(batch);
          }
        }
      },
    });
    if (controller.signal.aborted && batch.requestId === requestId && !batch.pausing) {
      activeJobs.filter((item) => !attempted.has(item.key)).forEach((item) => upsertLectureFailure(batch, item, t('lecture-card-cancelled',{},uiPreferences.language)));
    }
  } finally {
    if (lectureBatchController === controller) lectureBatchController = null;
    if (lectureBatch === batch && batch.requestId === requestId) {
      batch.running = false;
      batch.cancelRequested = false;
      refreshLectureBatchState(batch);
      if (!lectureBatchPendingCount(batch) && !batch.failures.length) clearLectureBatch(localStorage, batch.storageKey);
      updateLectureBatchPresentation(batch);
      if (!batch.failures.length) toast(t('lecture-success',{n:batch.saved.length},uiPreferences.language));
      else toast(t('lecture-batch-partial',{success:batch.saved.length,failed:batch.failures.length},uiPreferences.language), 'error');
    }
  }
}

async function deleteGoogleCloudData() {
  if (!firebaseUser) return;
  const uid = firebaseUser.uid;
  cloudDataDeletionInProgress = true;
  cloudSyncActive = false;
  window.clearTimeout(cloudSyncTimer);
  if (cloudUnsubscribe) { cloudUnsubscribe(); cloudUnsubscribe = null; }
  studyFileController?.abort();
  aiGenerationController?.abort();
  lectureBatchController?.abort();
  modal = { type:'confirm', title:t('delete-cloud-working-title',{},uiPreferences.language), message:t('delete-cloud-working-message',{},uiPreferences.language), operation:null };
  render();
  while (cloudWriteInFlight) await new Promise((resolve) => window.setTimeout(resolve, 100));
  while (activeAiRequestCount > 0 || lectureBatch?.running) await new Promise((resolve) => window.setTimeout(resolve, 100));
  window.clearTimeout(cloudSyncTimer);
  try {
    await deleteUserCloudData(uid);
    const lectureFilesCleared = await clearLocalAccountData(uid);
    cloudRevision = null;
    cloudBaseState = null;
    syncConflict = null;
    clearSyncConflictMarker(uid);
    modal = null;
    loginError = '';
    loginNotice = `${t('delete-cloud-success',{},uiPreferences.language)}${lectureFilesCleared?'':' 本機講義檔案未能清除，請到設定重試後再離開這台裝置。'}`;
    try { await signOutGoogle(); } catch (error) { loginError = error.message || '資料已刪除，但登出 Google 帳號失敗。'; }
    render();
    if (loginError) toast(loginError,'error');
  } catch (error) {
    cloudSyncStatus = 'error';
    cloudSyncMessage = t('delete-cloud-retry',{},uiPreferences.language);
    modal = null;
    render();
    toast(cloudSyncMessage,'error');
  } finally {
    cloudDataDeletionInProgress = false;
  }
}

async function runConfirmation() {
  const operation = modal?.operation;
  if (!operation) { modal = null; render(); return; }
  const importAdjustmentCount = operation.type === 'import-data' ? pendingImportAdjustmentCount : 0;
  if (operation.type === 'delete-direction-data') {
    updateProfile({learnerProfile:null,directionSuggestion:null});
    modal=null;
    render();
    toast(t('direction-finder-delete-done',{},uiPreferences.language));
    return;
  }
  if (operation.type === 'close-ai-draft') {
    const returnTo=modal?.returnModal?.returnTo;
    if (returnTo?.type === 'quiz-result') openQuizResult(returnTo.quizSetId,returnTo.attemptId);
    else { modal=null;render(); }
    return;
  }
  if (operation.type === 'confirm-empty-sync-choice') {
    await resolveSyncConflict(operation.choice, { confirmedEmptyChoice:true });
    return;
  }
  if (operation.type === 'delete-cloud-data') { await deleteGoogleCloudData(); return; }
  if (operation.type === 'reimport-lecture-file') {
    const record=operation.record;
    modal=null;render();
    if(record) await saveReimportedLectureFile(record);
    return;
  }
  if (operation.type === 'delete-lecture-file') {
    const namespace=currentLectureNamespace();
    try {
      const deleted=await lectureFileStore.delete(operation.id,namespace);
      await refreshLectureFiles(namespace);
      modal=null;render();
      toast(quizText(deleted?'quiz-delete-file-toast':'quiz-delete-file-missing',{},uiPreferences.language),deleted?'success':'error');
    } catch(error) {
      console.warn('刪除講義檔案失敗：',error);
      modal=null;render();toast('無法刪除本機講義檔案。','error');
    }
    return;
  }
  if (operation.type === 'restore-sync-backup') {
    if (!firebaseUser) { modal = null; render(); return; }
    const uid = firebaseUser.uid;
    const backup = readSyncBackup(uid, operation.side);
    if (!backup || !backup.state.profile || !Array.isArray(backup.state.analogies) || !Array.isArray(backup.state.quests)) {
      modal = null;
      render();
      toast('這份同步備份不存在或資料不完整。','error');
      return;
    }
    const currentState = repository.load();
    if (!storeSyncBackup(uid, 'recovery', currentState)) {
      modal = null;
      render();
      toast('無法先保存還原前資料；請先匯出目前資料再試。','error');
      return;
    }
    const restoredState = structuredClone(backup.state);
    restoredState.profile = {
      ...restoredState.profile,
      ...profileIdentityFor(firebaseUser, currentState.profile),
      bossBattleRepairVersion: Math.max(Number(currentState.profile.bossBattleRepairVersion) || 0, Number(restoredState.profile.bossBattleRepairVersion) || 0),
    };
    try {
      applyingRemoteState = true;
      repository.save(restoredState);
    } catch (error) {
      modal = null;
      render();
      toast(error.message || '同步備份還原失敗。','error');
      return;
    } finally { applyingRemoteState = false; }
    writeSyncMeta(uid, { pending:true, localUpdatedAt:new Date().toISOString() });
    modal = null;
    if (cloudSyncActive) {
      cloudSyncStatus = 'loading';
      cloudSyncMessage = '正在同步還原的資料…';
    } else {
      cloudSyncStatus = 'error';
      cloudSyncMessage = '同步備份已還原到本機；目前尚未連線到 Firestore，重連後可重試同步。';
    }
    render();
    if (cloudSyncActive) window.setTimeout(() => { void flushCloudSync(); }, 0);
    toast('同步備份已還原；還原前的資料也已保留在設定頁。');
    return;
  }
  if (operation.type === 'abandon-boss') {
    try {
      abandonBossBattle(operation.id);
      modal = null;
      render();
      toast('Boss 戰已放棄，沒有發放 XP 獎勵。');
    } catch (error) {
      modal = null;
      render();
      toast(error.message || '無法放棄這場 Boss 戰。','error');
    }
    return;
  }
  if (operation.type === 'end-demo') {
    const clearData = app.querySelector('[data-demo-clear]')?.checked !== false;
    studyFileController?.abort();
    aiGenerationController?.abort();
    if (clearData) {
      if (!await clearLectureFilesNamespace('demo')) {
        modal = null;
        render();
        toast('無法清除本機講義檔案，示範資料未結束清除。請重試。', 'error');
        return;
      }
      discardLectureBatch(repository.storageKey);
      resetDemoData();
      clearDemoAiUsageAfterDataReset(localStorage, true);
    } else {
      pauseLectureBatch(repository.storageKey);
    }
    modal = null;
    location.hash = '#/today';
    writeSession(false);
    repository.setNamespace('demo');
    render();
    toast(t(clearData?'demo-end-cleared':'demo-end-kept',{},uiPreferences.language));
    return;
  }
  const beforeOperation = operation.type === 'undo-activity' ? repository.load() : null;
  if (operation.type === 'archive-quest') archiveQuest(operation.id);
  if (operation.type === 'archive-skill') setSkillArchived(operation.id,true);
  if (operation.type === 'archive-attribute') archiveAttribute(operation.id,true);
  if (operation.type === 'archive-analogy') {
    try { archiveAnalogy(operation.id); }
    catch (error) {
      modal = null;
      render();
      toast(error.message || '無法封存這張類比卡。','error');
      return;
    }
  }
  if (operation.type === 'delete-quiz-set') {
    repository.transact((state)=>{ state.quizSets=(state.quizSets||[]).filter((item)=>item.id!==operation.id); });
  }
  if (operation.type === 'undo-activity') {
    try {
      undoActivity(operation.id);
    } catch (error) {
      modal = null;
      render();
      toast(error.message || '無法安全撤銷這筆紀錄。', 'error');
      return;
    }
  }
  if (operation.type === 'reset-data' || operation.type === 'delete-demo') {
    if (!await clearLectureFilesNamespace('demo')) {
      modal = null;
      render();
      toast('無法清除本機講義檔案，示範資料未重設。請重試。', 'error');
      return;
    }
    discardLectureBatch(repository.storageKey);
    clearImportSnapshot(MOCK_DATA_KEY);
    if (operation.type === 'reset-data') resetDemoData();
    else { deleteDemoAccount(); writeSession(false); }
    clearDemoAiUsageAfterDataReset(localStorage, true);
  }
  if (operation.type === 'restore-import-snapshot') {
    try {
      restoreImportSnapshot(repository.storageKey);
    } catch (error) {
      modal = null;
      render();
      toast(error.message || '無法還原匯入前快照。','error');
      return;
    }
  }
  if (operation.type === 'import-data') {
    try {
      saveImportSnapshot(repository.storageKey, repository.load());
      importUserData(pendingImportContents, repository.load());
      pendingImportContents = '';
      pendingImportAdjustmentCount = 0;
    } catch (error) {
      pendingImportContents = '';
      pendingImportAdjustmentCount = 0;
      modal = null;
      render();
      toast(error.message || '匯入失敗。', 'error');
      return;
    }
  }
  modal = null;
  if (!hasAppSession()) location.hash = '#/today';
  render();
  const undoAchievementMessage = operation.type === 'undo-activity' && beforeOperation ? achievementToast(beforeOperation, repository.load()) : '';
  const importAdjustmentNotice = operation.type === 'import-data' && importAdjustmentCount
    ? ` ${t('xp-import-adjusted-toast',{n:importAdjustmentCount},uiPreferences.language)}` : '';
  toast(operation.type === 'close-ai-draft'
    ? t('ai-draft-saved-toast',{},uiPreferences.language)
    : `${operation.type === 'discard-quiz-attempt' ? '已離開測驗，未交卷的作答已捨棄。' : operation.type === 'delete-demo' ? '示範資料已清除。' : operation.type === 'reset-data' ? '示範資料已重設。' : operation.type === 'import-data' ? t('import-data-success',{},uiPreferences.language) : operation.type === 'restore-import-snapshot' ? '已還原匯入前的資料快照。' : operation.type === 'undo-activity' ? '練習紀錄已撤銷，XP 與相關進度已還原。' : '已完成更新。'}${importAdjustmentNotice}${undoAchievementMessage}`);
}

function collectDirectionProfile(form) {
  const formData=new FormData(form);
  const text=(key)=>String(formData.get(`answer_${key}`)||'').trim();
  const fields={};
  const multi=new Set(['goals','learningStyles']);
  const keys=['ageRange','identity','education','workArea','interests','goals','goalNote','improvement','weeklyTime','learningStyles','other'];
  for(const key of keys) {
    let value;
    if(multi.has(key)) value=formData.getAll(`answer_${key}`).map((item)=>String(item).trim()).filter(Boolean);
    else if(key==='interests') value=text(key).split(/[、,，;；\n]/).map((item)=>item.trim()).filter(Boolean).slice(0,10);
    else value=text(key);
    fields[key]={value,includeInAi:form.elements[`include_${key}`]?.checked===true};
  }
  return cleanLearnerProfile({fields,updatedAt:new Date().toISOString()});
}

function collectDirectionSelection(form, suggestion) {
  const formData=new FormData(form);
  const current=repository.load();
  return {
    areas:(suggestion?.content?.areas||[]).map((area,ai)=>({
      selected:formData.has(`area_${ai}`)||Boolean(directionDuplicateInCurrent(area.name,current.attributes)), name:String(formData.get(`areaName_${ai}`)||area.name), reason:area.reason,
      skills:(area.skills||[]).map((skill,si)=>({
        selected:formData.has(`skill_${ai}_${si}`)||Boolean(directionDuplicateInCurrent(skill.name,current.skills)), name:String(formData.get(`skillName_${ai}_${si}`)||skill.name), description:skill.description,
        tasks:(skill.tasks||[]).map((task,ti)=>({...task,selected:formData.has(`task_${ai}_${si}_${ti}`)})),
      })),
    })),
    routineTips:(suggestion?.content?.routineTips||[]).map((title,i)=>({title,selected:formData.has(`routine_${i}`),skillId:String(formData.get(`routineSkill_${i}`)||'')})),
  };
}

function directionDuplicateInCurrent(value,items) {
  const key=String(value||'').normalize('NFKC').replace(/[\s\u3000]/g,'').toLocaleLowerCase();
  return (items||[]).some((item)=>!item.archived&&String(item.name||item.title||'').normalize('NFKC').replace(/[\s\u3000]/g,'').toLocaleLowerCase()===key);
}

function updateDirectionSelectionControls(form, target=null) {
  if(target?.matches?.('[data-direction-area]')&&!target.checked) {
    form.querySelectorAll(`[data-area="${target.name.replace('area_','')}"]`).forEach((item)=>{item.checked=false;});
  }
  if(target?.matches?.('[data-direction-skill]')&&!target.checked) {
    form.querySelectorAll(`[data-area="${target.dataset.area}"][data-skill="${target.name.split('_')[2]}"]`).forEach((item)=>{item.checked=false;});
  }
  const suggestion=modal?.suggestion?.content;
  if(!suggestion)return;
  for(const select of form.querySelectorAll('select[name^="routineSkill_"]')) {
    const chosen=select.value;
    select.querySelectorAll('option[value^="new:"]').forEach((option)=>option.remove());
    suggestion.areas.forEach((area,ai)=>area.skills.forEach((skill,si)=>{
      if(!form.elements[`area_${ai}`]?.checked||!form.elements[`skill_${ai}_${si}`]?.checked)return;
      const value=`new:${ai}:${si}`;
      const option=document.createElement('option');
      option.value=value;
      option.textContent=`${String(form.elements[`skillName_${ai}_${si}`]?.value||skill.name)} · ${t('direction-finder-suggested-skill',{},uiPreferences.language)}`;
      select.append(option);
      if(chosen===value)select.value=value;
    }));
    if(chosen.startsWith('new:')&&!select.querySelector(`option[value="${CSS.escape(chosen)}"]`))select.value='';
  }
  let count=0;
  const current=repository.load();
  suggestion.areas.forEach((area,ai)=>{
    const areaName=form.elements[`areaName_${ai}`]?.value||area.name;
    const existingArea=directionDuplicateInCurrent(areaName,current.attributes);
    const areaSelected=form.elements[`area_${ai}`]?.checked||existingArea;
    if(form.elements[`area_${ai}`]?.checked&&!existingArea)count+=1;
    area.skills.forEach((skill,si)=>{
      const skillName=form.elements[`skillName_${ai}_${si}`]?.value||skill.name;
      const existingSkill=directionDuplicateInCurrent(skillName,current.skills);
      const skillSelected=areaSelected&&(form.elements[`skill_${ai}_${si}`]?.checked||existingSkill);
      if(skillSelected&&form.elements[`skill_${ai}_${si}`]?.checked&&!existingSkill)count+=1;
      if(skillSelected)skill.tasks.forEach((_,ti)=>{if(form.elements[`task_${ai}_${si}_${ti}`]?.checked)count+=1;});
    });
  });
  (suggestion.routineTips||[]).forEach((_,i)=>{if(form.elements[`routine_${i}`]?.checked)count+=1;});
  const button=form.querySelector('[data-direction-create-submit]');
  if(button){button.textContent=t('direction-finder-create',{n:count},uiPreferences.language);button.disabled=count===0;}
}

async function generateDirectionSuggestion(form, learnerProfile,{skipPrivacyCheck=false}={}) {
  const built=buildDirectionInput(learnerProfile);
  const status=form.querySelector('[data-direction-status]');
  if(!Object.keys(built.input).length) {
    if(status) status.textContent=t('direction-finder-empty',{},uiPreferences.language);
    return;
  }
  const privacyCheck=buildDirectionPrivacyCheck(learnerProfile);
  if(!skipPrivacyCheck&&privacyCheck.detectedMatches.length) {
    modal={...modal,type:'direction-personal-info',learnerProfile,redactedLearnerProfile:redactDirectionProfilePersonalInfo(learnerProfile,{marker:t('direction-finder-redacted-marker',{},uiPreferences.language)}),detectedFields:privacyCheck.detectedFields,detectedMatches:privacyCheck.detectedMatches,aiAvailable:directionAiAvailable()};
    render();
    return;
  }
  updateProfile({learnerProfile});
  if(modal?.type==='direction-finder')modal.learnerProfile=learnerProfile;
  const requestModal=modal;
  const aiRequest=await consumeAiRequest();
  if(!aiRequest||aiRequest.blocked)return;
  if(modal!==requestModal) { await finishAiRequest(aiRequest,'cancelled'); return; }
  if(modal?.type==='direction-finder') {
    modal.aiUsageCount=Math.max(Number(modal.aiUsageCount)||0,Number(aiRequest.count)||0);
    updateAiUsageNote();
  }
  activeAiRequestCount+=1;
  let requestSucceeded=false;
  let timedOut=false;
  const controller=new AbortController();
  aiGenerationController=controller;
  const waitReporter=createAiWaitReporter(()=>app.querySelector('[data-direction-status]'));
  const timeoutId=window.setTimeout(()=>{timedOut=true;controller.abort();},120000);
  form.setAttribute('aria-busy','true');
  for(const button of form.querySelectorAll('button[type="submit"]')) button.disabled=true;
  if(status)status.textContent=uiPreferences.language==='en'?'Preparing your suggestions…':'正在整理適合你的方向…';
  try {
    const content=await suggestLearningDirections(built.input,{signal:controller.signal,onRetryWait:waitReporter.onRetryWait,language:uiPreferences.language});
    if(controller.signal.aborted) throw controller.signal.reason||new DOMException('AI request cancelled.','AbortError');
    const labelKeys={ageRange:'direction-finder-age',identity:'direction-finder-identity',education:'direction-finder-education',workArea:'direction-finder-work-area',interests:'direction-finder-interests',goals:'direction-finder-goals',goalNote:'direction-finder-goal-note',improvement:'direction-finder-improvement',weeklyTime:'direction-finder-weekly-time',learningStyles:'direction-finder-learning-style',other:'direction-finder-other'};
    const suggestion={createdAt:new Date().toISOString(),usedFields:built.usedFields.map((item)=>({key:item.key,label:labelKeys[item.key]})),content};
    updateProfile({learnerProfile,directionSuggestion:suggestion});
    requestSucceeded=true;
    await finishAiRequest(aiRequest,'success');
    modal={type:'direction-result',suggestion,aiAvailable:directionAiAvailable()};
    render();
  } catch(error) {
    console.warn('Gemini direction suggestion failed:', error);
    if(!requestSucceeded) await finishAiRequest(aiRequest,timedOut?'timeout':error?.name==='AbortError'?'cancelled':'failed');
    if(modal?.type==='direction-finder') {
      form.removeAttribute('aria-busy');
      for(const button of form.querySelectorAll('button[type="submit"]')) button.disabled=false;
      if(error instanceof StorageFullError||error?.code==='STORAGE_FULL') { showStorageFullDialog(error,form.querySelector('button[value="generate"]')); return; }
      const message=timedOut?(uiPreferences.language==='en'?'AI request timed out. Your answers are still saved; try again.':'AI 建議超過 120 秒，已取消。問卷回答仍已保存，請再試一次。'):(error?.name==='AbortError'?(uiPreferences.language==='en'?'Request cancelled.':'已取消 AI 建議。'):friendlyAiError(error,uiPreferences.language));
      if(status)status.textContent=message;
    }
  } finally {
    window.clearTimeout(timeoutId);
    waitReporter.stop();
    if(aiGenerationController===controller)aiGenerationController=null;
    activeAiRequestCount=Math.max(0,activeAiRequestCount-1);
  }
}

async function handleSubmit(event) {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const formType = form.dataset.form;
  if (offlineMode && formType === 'ai') {
    toast(t('network-required',{},uiPreferences.language), 'error');
    return;
  }
  if (formType === 'quiz-settings') { await generateQuizFromSettings(form); return; }
  const formData = new FormData(form);
  const values = Object.fromEntries(formData.entries());
  try {
    if(formType==='direction-profile') {
      const learnerProfile=collectDirectionProfile(form);
      const intent=event.submitter?.value||'save';
      if(intent==='generate') { await generateDirectionSuggestion(form,learnerProfile); return; }
      saveDirectionQuestionnaire(learnerProfile,{
        updateProfile,
        closeDialog:() => { modal=null; render(); },
        notify:(message) => toast(message),
        language:uiPreferences.language,
      });
      return;
    }
    if(formType==='direction-create') {
      const suggestion=modal?.suggestion;
      const created=createDirectionSelection(collectDirectionSelection(form,suggestion));
      lastDirectionCreationUndo=created.ids;
      modal=null;
      location.hash='#/today';
      render();
      toast(t('direction-finder-created',{areas:created.attributes,skills:created.skills,tasks:created.quests},uiPreferences.language),'success',{label:t('direction-finder-undo',{},uiPreferences.language),action:'undo-direction-creation'});
      return;
    }
    if (formType === 'rename-lecture-file') {
      const namespace=currentLectureNamespace();
      const file=await lectureFileStore.get(String(values.id||''),namespace);
      if (!file) { toast('找不到這份本機講義原文。','error');return; }
      const nextName=String(values.lectureName||'').trim().slice(0,120);
      if (!nextName) { toast('請輸入講義名稱。','error');return; }
      const previousName=file.lectureName||file.fileName;
      const renamed=await lectureFileStore.rename(file.id,namespace,nextName);
      if (!renamed) { toast('無法保存講義名稱。','error');return; }
      const updateReferences=form.elements.updateReferences?.checked!==false;
      if (updateReferences&&previousName!==nextName) {
        const updatedAt=new Date().toISOString();
        repository.transact((state)=>renameLectureReferences(state,previousName,nextName,updatedAt));
      }
      await refreshLectureFiles(namespace);
      modal={type:'lecture-library-manager'};render();
      toast(updateReferences?'講義名稱已更新，相關類比卡與題組也已一併更新。':'講義名稱已更新；卡片與題組名稱保留原值。');
      return;
    }
    if (formType === 'quiz-attempt') {
      const quizSet=repository.load().quizSets.find((item)=>item.id===modal?.quizSetId);
      const question=quizSet?.questions?.[modal.questionIndex];
      if (!quizSet||!question) { modal=null;render();toast('找不到這份測驗。','error');return; }
      saveQuizResponse(form,modal.answers ||= {},question);
      const navigation=event.submitter?.value||'finish';
      if (navigation==='previous') { modal.questionIndex=Math.max(0,modal.questionIndex-1);render();return; }
      if (navigation==='next') { modal.questionIndex=Math.min(quizSet.questions.length-1,modal.questionIndex+1);render();return; }
      await finishQuizAttempt(quizSet,modal.answers,modal.startedAt);
      return;
    }
    if (formType === 'analogy-review') {
      const rating = event.submitter?.value;
      if (!rating) return;
      const reviewSession = lectureReviewSession;
      const beforeData = reviewSession?.type === 'boss' ? repository.load() : null;
      const beforeBoss = beforeData?.bossBattles.find((boss) => boss.id === reviewSession.bossId);
      const beforeHp = beforeBoss ? getBossState(beforeBoss,beforeData.analogies,dateKey(new Date(),beforeData.profile.timezone)).hp : 0;
      const beforeCardHits = beforeBoss ? new Set(beforeBoss.hits?.[values.id] || []).size : 0;
      const reviewResult = completeAnalogyReview(values.id, { rating, answer:values.answer || '', advanceOnlyWhenDue:Boolean(lectureReviewSession) });
      if (lectureReviewSession) {
        const session = lectureReviewSession;
        session[rating] += 1;
        session.completed += 1;
        let bossHitFeedback = '';
        let bossHitConcept = '';
        if (session.type === 'boss') {
          const afterData = repository.load();
          const afterBoss = afterData.bossBattles.find((boss) => boss.id === session.bossId);
          const afterHp = afterBoss ? getBossState(afterBoss,afterData.analogies,dateKey(new Date(),afterData.profile.timezone)).hp : beforeHp;
          const damage = Math.max(0,beforeHp-afterHp);
          session.damage += damage;
          const card = afterData.analogies.find((item)=>item.id===values.id);
          const afterCardHits = new Set(afterBoss?.hits?.[values.id] || []).size;
          session.reviewResults.push({ cardId:values.id, concept:card?.concept||'', rating, damage, afterHits:afterCardHits });
          if (damage) {
            bossHitFeedback = beforeCardHits < 2 && afterCardHits >= 2 ? 'break' : 'hit';
            bossHitConcept = card?.concept || '';
            session.damagedCards.push(bossHitConcept);
          }
        }
        if (session.type === 'boss') {
          session.lastHitFeedback = bossHitFeedback;
          session.lastHitConcept = bossHitConcept;
        }
        session.index += 1;
        const remainingIds = session.ids.slice(session.index);
        const refreshed = repository.load();
        const nextCard = remainingIds.map((itemId) => refreshed.analogies.find((item) => item.id === itemId && item.status === 'verified')).find(Boolean);
        if (nextCard) {
          modal = { type:'analogy-review', item:nextCard, revealed:false, bossBattleName:session.type==='boss'?session.bossName:'', bossHitFeedback, bossHitConcept, sessionProgress:{current:session.index + 1,total:session.total} };
          render(); return;
        }
        lectureReviewSession = null;
        if (session.type === 'boss') {
          const afterData = repository.load();
          const boss = afterData.bossBattles.find((item)=>item.id===session.bossId);
          const attackResults=summarizeBossAttackResults(session.reviewResults);
          modal = {
            type:'boss-attack-summary', bossId:session.bossId, bossName:session.bossName, total:session.completed,
            remembered:session.remembered, fuzzy:session.fuzzy, forgotten:session.forgotten,
            damage:session.damage, damagedCards:[...new Set(session.damagedCards.filter(Boolean))],
            lastHitFeedback:session.lastHitFeedback, lastHitConcept:session.lastHitConcept,
            status:boss?.status || 'active', rewardXp:boss?.rewardXp || 0,
            ...attackResults,
            weakCards:(boss?.weakCardIds||[]).map((cardId)=>afterData.analogies.find((item)=>item.id===cardId)?.concept).filter(Boolean),
          };
        } else {
          modal = { type:'lecture-review-summary', lecture:session.lecture, total:session.completed, remembered:session.remembered, fuzzy:session.fuzzy, forgotten:session.forgotten };
        }
        render(); return;
      }
      const defeatedBoss = (reviewResult.bossOutcomes || []).find((item) => item.status === 'defeated');
      if (defeatedBoss) {
        modal = { type:'boss-attack-summary', bossId:defeatedBoss.bossId, bossName:defeatedBoss.bossName, status:'defeated', rewardXp:defeatedBoss.rewardXp };
        render();
        return;
      }
      modal = null; render();
      const afterReview = repository.load();
      const interval = afterReview.analogies.find((item) => item.id === values.id)?.reviewIntervalDays || 1;
      const concept = afterReview.analogies.find((item) => item.id === values.id)?.concept || '';
      const bossFeedback = buildBossReviewFeedback(reviewResult.bossOutcomes, concept, uiPreferences.language);
      toast(`複習已記錄；下次複習安排在 ${interval} 天後。${bossFeedback ? ` ${bossFeedback}` : ''}`); return;
    }
    if (formType === 'weekly-review') {
      updateProfile({ weeklyReviewGoal: values.weeklyReviewGoal || '' });
      render(); toast('下週目標已保存。'); return;
    }
    if (formType === 'boss-create') {
      values.lectures = formData.getAll('lectures');
      values.skillIds = formData.getAll('skillIds');
      values.tags = formData.getAll('tags');
      const boss = createBossBattle(values,repository.load(),new Date(),repository,uiPreferences.language);
      modal = null;
      location.hash = '#/bosses';
      render();
      toast(`Boss「${boss.name}」已建立，包含 ${boss.cardIds.length} 張固定卡片。`); return;
    }
    if (formType === 'boss-deadline') {
      const boss = updateBossBattleDeadline(values.id,values.deadline);
      modal = null;
      render();
      toast(`「${boss.name}」考試日期已更新為 ${boss.deadline}，戰鬥已恢復。`); return;
    }
    if (formType === 'quest') {
      values.isBlocked = form.elements.isBlocked.checked;
      values.id = values.id || undefined;
      const before = repository.load();
      saveQuest(values);
      const after = repository.load();
      modal = null; render(); toast(`${values.id ? '任務已更新。' : '任務已建立。'}${achievementToast(before,after)}`); return;
    }
    if (formType === 'skill') {
      const returnToQuest = Boolean(modal?.returnToQuest);
      values.id = values.id || undefined;
      const before = repository.load();
      saveSkill(values);
      const after = repository.load();
      if (returnToQuest) {
        modal = { type:'quest', item:null };
        render();
        toast('技能已建立，接著建立任務。');
        return;
      }
      modal = null; render(); toast(`${values.id ? '技能已更新。' : '技能已建立。'}${achievementToast(before,after)}`); return;
    }
    if (formType === 'attribute') {
      const continueSkill = Boolean(modal?.continueSkill);
      const returnToQuest = Boolean(modal?.returnToQuest);
      const existingAttributeIds = new Set(repository.load().attributes.map((attribute) => attribute.id));
      values.id = values.id || undefined;
      saveAttribute(values);
      if (continueSkill) {
        const newAttribute = repository.load().attributes.find((attribute) => !existingAttributeIds.has(attribute.id));
        if (newAttribute) {
          modal = { type:'skill', item:null, attributeId:newAttribute.id, returnToQuest };
          render();
          toast('領域已建立，接著新增技能。');
          return;
        }
      }
      const onboardingAttribute = modal?.continueOnboarding ? repository.load().attributes.find((attribute) => !attribute.archived) : null;
      if (onboardingAttribute && !repository.load().skills.some((skill) => !skill.archived)) {
        modal = { type: 'skill', item: null, attributeId: onboardingAttribute.id };
        render(); toast('學習領域已建立，接著新增第一項技能。'); return;
      }
      modal = null; render(); toast(values.id ? '領域已更新。' : '領域已建立。'); return;
    }
    if (formType === 'ai') {
      const submitButton = form.querySelector('button[type="submit"]');
      const status = form.querySelector('[data-ai-status]');
      const readyLabel = submitButton?.textContent?.trim() || '✦ 生成教學草稿';
      const cancelButton = form.querySelector('[data-action="ai-cancel"]');
      const requestModal = modal;
      const controller = new AbortController();
      const aiRequest = await consumeAiRequest();
      if (!aiRequest || aiRequest.blocked) return;
      let timedOut = false;
      let requestSucceeded = false;
      aiGenerationController = controller;
      activeAiRequestCount += 1;
      const waitReporter = createAiWaitReporter(() => app.querySelector('[data-ai-status]'));
      const timeoutId = window.setTimeout(() => { timedOut = true; controller.abort(); }, 120000);
      if (submitButton) { submitButton.disabled = true; submitButton.textContent = '正在分析與對照…'; }
      if (cancelButton) { cancelButton.hidden = false; cancelButton.disabled = false; }
      form.setAttribute('aria-busy', 'true');
      if (status) status.textContent = '正在確認知識點的核心機制，並比對情境元素的實際功能…';
      try {
        const draft = await generateAiAnalogy({ concept: values.concept || '', sourceContext: values.sourceContext || '' }, { signal: controller.signal, onRetryWait:waitReporter.onRetryWait });
        requestSucceeded = true;
        await finishAiRequest(aiRequest, 'success');
        if (controller.signal.aborted) return;
        if (modal !== requestModal) return;
        saveAnalogy(draft);
        const savedDraft = repository.load().analogies.find((item) => item.id === draft.id) || draft;
        modal = { type: 'analogy', item: savedDraft };
        render();
        modalFormDirty = true;
        toast('Gemini 草稿已自動保存，請檢查內容後再整理。');
      } catch (error) {
        if (!requestSucceeded) await finishAiRequest(aiRequest, timedOut ? 'timeout' : error?.name === 'AbortError' ? 'cancelled' : 'failed');
        if (modal !== requestModal) return;
        form.removeAttribute('aria-busy');
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = readyLabel; }
        if (cancelButton) { cancelButton.hidden = true; cancelButton.disabled = false; }
        const errorMessage = timedOut
          ? 'Gemini 生成超過 120 秒，已自動取消；請稍後再試。'
          : error?.name === 'AbortError'
            ? '已取消 Gemini 生成。'
          : userFacingAiError(error);
        if (status) status.textContent = errorMessage;
        toast(errorMessage, 'error');
      } finally {
        window.clearTimeout(timeoutId);
        waitReporter.stop();
        if (aiGenerationController === controller) aiGenerationController = null;
        activeAiRequestCount = Math.max(0, activeAiRequestCount - 1);
      }
      return;
    }
    if (formType === 'analogy') {
      const returnTo=modal?.returnTo||null;
      const mapping = parseAnalogyMapping(values.mappingText || '');
      const confirm = event.submitter?.value === 'confirm';
      const before = repository.load();
      saveAnalogy({ ...values, mapping, limitations:String(values.limitationsText||'').split('\n').map((v)=>v.trim()).filter(Boolean), confusionPoints:String(values.confusionPointsText||'').split('\n').map((v)=>v.trim()).filter(Boolean), tags:String(values.tagsText||'').split(/[，,]/).map((v)=>v.trim()).filter(Boolean), skillIds:formData.getAll('skillIds'), status:values.status||'draft', origin:values.origin||'manual' },{confirm});
      const after = repository.load();
      if(returnTo?.type==='quiz-result') openQuizResult(returnTo.quizSetId,returnTo.attemptId);
      else { modal = null; render(); }
      toast(`${confirm?'類比卡已確認並保存。':'草稿已保存。'}${achievementToast(before,after)}`); return;
    }
    if (formType === 'activity') {
      const returnTo=modal?.returnTo||null;
      if (values.verificationType === 'other') values.verificationType = String(values.verificationTypeOther || '').trim();
      delete values.verificationTypeOther;
      const before = repository.load();
      const previousLevel = buildStats(before).playerLevel;
      const previousStandardLevel = getAchievementCatalog(before).measures.playerLevel;
      const previousSkillLevels = new Map(before.skills.map((skill) => [skill.id, getSkillLevel(skill, before.profile.xpRules.levelStepXp)]));
      const previousAvailableSkillIds = new Set(getAvailableSkills(before).map((skill) => skill.id));
      const log = createActivity({ ...values, markComplete:form.elements.markComplete?.checked === true });
      const after = repository.load();
      const nextLevel = buildStats(after).playerLevel;
      const nextStandardLevel = getAchievementCatalog(after).measures.playerLevel;
      const skillUpgrades = after.skills.filter((skill) => previousSkillLevels.has(skill.id) && getSkillLevel(skill, after.profile.xpRules.levelStepXp) > previousSkillLevels.get(skill.id));
      const newlyUnlockedSkills = getAvailableSkills(after).filter((skill) => !previousAvailableSkillIds.has(skill.id));
      if(returnTo?.type==='quiz-result') openQuizResult(returnTo.quizSetId,returnTo.attemptId);
      else { modal = null; render(); }
      const skillMessage = skillUpgrades.length
        ? ` · 技能升級：${skillUpgrades.map((skill) => `${skill.name} Lv. ${getSkillLevel(skill, after.profile.xpRules.levelStepXp)}`).join('、')}`
        : '';
      const specialtyMessage = achievementToast(before,after);
      const newBranchMessage = newlyUnlockedSkills.length ? ` · ${t('skill-new-branch',{skills:newlyUnlockedSkills.map((skill) => skill.name).join('、')},uiPreferences.language)}` : '';
      if (nextLevel > previousLevel) {
        const newlyUnlocked = getUnlockedAchievements(nextStandardLevel).filter((achievement) => achievement.level > previousStandardLevel);
        const unlockMessage = newlyUnlocked.length
          ? ` · ${translateText('解鎖新封號', uiPreferences.language)}：${newlyUnlocked.map((achievement) => `${translateText(achievement.title, uiPreferences.language)} (Lv. ${achievement.level})`).join('、')}`
          : '';
        toast(`${translateText('玩家升級', uiPreferences.language)} Lv. ${nextLevel} · +${log.xpGained} XP${unlockMessage}${specialtyMessage}${skillMessage}${newBranchMessage}`);
      }
      else toast(`練習已記錄，獲得 ${log.xpGained} XP。${specialtyMessage}${skillMessage}${newBranchMessage}`);
      return;
    }
    if (formType === 'equip-title') {
      updateProfile({ equippedAchievementId: values.equippedAchievementId || '' });
      render(); toast('佩戴稱號已更新。'); return;
    }
      if (formType === 'settings') {
      const current=repository.load().profile.xpRules;
      const nextLevelStepXp = Number(values.levelStepXp);
      updateProfile({
        timezone:values.timezone,
        reminderTime:values.reminderTime,
        reminderEnabled:form.elements.reminderEnabled.checked,
        xpRules:{ baseXp:Number(values.baseXp),baseXpBlockMinutes:Number(values.baseXpBlockMinutes),baseXpBlockCap:Number(values.baseXpBlockCap),durationStepMinutes:Number(values.durationStepMinutes),durationStepXp:Number(values.durationStepXp),durationCap:Number(values.durationCap),streakBonusPerDay:Number(values.streakBonusPerDay),streakBonusCap:Number(values.streakBonusCap),analogyVerificationXp:Number(values.analogyVerificationXp),dailyXpSoftCap:Number(values.dailyXpSoftCap),dailyXpOverCapMultiplier:Number(values.dailyXpOverCapMultiplier),levelStepXp:Number(values.levelStepXp),difficultyBonus:{...(current.difficultyBonus||{}),easy:Number(values.easyBonus),medium:Number(values.mediumBonus),hard:Number(values.hardBonus)} },
        decayDefaults:{decayDays:Number(values.decayDays),warningDays:Number(values.warningDays),dailyLoss:Number(values.dailyLoss),floor:Number(values.floor)},
      });
      render(); toast(nextLevelStepXp !== current.levelStepXp
        ? '設定已保存。每級 XP 步距已變更，玩家與技能等級會重新計算；已結算的練習 XP 不變。'
        : '設定已保存；已完成的練習 XP 不會重新計算。'); return;
    }
  } catch (error) {
    if (error instanceof StorageFullError || error?.code === 'STORAGE_FULL') { showStorageFullDialog(error, event.submitter || document.activeElement); return; }
    if (form && error.code === 'XP_VALUE_OUT_OF_RANGE') {
      showFormFieldError(form, error.field, t('xp-value-range-validation', { min:error.min, max:error.max }, uiPreferences.language));
      return;
    }
    if (form && error.code === 'TASK_DUE_BEFORE_TODAY') {
      showFormFieldError(form, 'dueAt', t('task-due-before-today', {}, uiPreferences.language));
      return;
    }
    if (form && formType === 'settings' && error.code === 'DECAY_SKILL_WARNING_CONFLICT') {
      const conflicts = (error.conflicts || []).slice(0, 3).map((item) => t('decay-warning-skill-item', item, uiPreferences.language));
      if ((error.conflicts || []).length > 3) conflicts.push(t('decay-warning-skills-more', { n: error.conflicts.length - 3 }, uiPreferences.language));
      showFormFieldError(form, 'warningDays', t('decay-warning-skills-validation', { skills: conflicts.join(uiPreferences.language === 'en' ? '; ' : '；') }, uiPreferences.language));
      return;
    }
    if (form && formType === 'settings' && String(error.message || '').startsWith('警告天數必須小於衰減天數')) {
      const days = String(error.message).match(/為 (\d+) 天/)?.[1] || '0';
      showFormFieldError(form, 'warningDays', t('decay-warning-validation',{days},uiPreferences.language));
      return;
    }
    if (form && formType === 'skill' && String(error.message || '').startsWith('技能衰減天數必須大於警告天數')) {
      const days = String(error.message).match(/為 (\d+) 天/)?.[1] || '0';
      showFormFieldError(form, 'decayDays', t('skill-decay-validation',{days},uiPreferences.language));
      return;
    }
    if(formType==='direction-create') {
      toast(t('direction-finder-create-error',{reason:uiPreferences.language==='en'?'Check the selected names and skill assignments, then try again.':error.message},uiPreferences.language),'error');
      return;
    }
    if(formType==='direction-profile') {
      toast(uiPreferences.language==='en'?'Could not save the questionnaire. Please check the answers and try again.':(error.message||'問卷保存失敗，請檢查後再試。'),'error');
      return;
    }
    toast(error.message || '操作失敗，請檢查輸入內容。','error');
  }
}

function handleInput(event) {
  const target = event.target;
  if (target.closest('#modal-root form[data-form]')) modalFormDirty = true;
  if(target.closest('form[data-form="direction-profile"]')&&target.name?.startsWith('answer_')) {
    const key=target.name.slice(7); const include=target.form?.elements[`include_${key}`];
    if(include&&(target.type==='checkbox'?target.checked:Boolean(String(target.value||'').trim())))include.checked=true;
  }
  if(target.closest('form[data-form="direction-create"]')) { updateDirectionSelectionControls(target.closest('form'),target); return; }
  if (modal?.type === 'lecture-concepts') {
    if (target.matches('[data-study-apply-all]')) modal.applyAllContext = target.value;
    else if (target.matches('[data-study-lecture-name]')) modal.lectureName = target.value;
    else if (target.matches('[data-study-concept]')) {
      const index=Number(target.dataset.studyConcept);
      const item=modal.concepts[index];
      if (item) {
        item.concept=target.value;
        const duplicate=findExistingConceptCard(target.value,repository.load().analogies);
        const row=target.closest('.lecture-concept-option');
        const note=row?.querySelector('[data-duplicate-note]');
        if (note) {
          note.hidden=!duplicate;
          note.textContent=duplicate?t('lecture-duplicate-existing',{concept:duplicate.concept},uiPreferences.language):'';
        }
        if (duplicate && item.selected) {
          item.selected=false;
          const checkbox=row?.querySelector('[data-study-selected]');
          if (checkbox) checkbox.checked=false;
        }
      }
    }
    else if (target.matches('[data-study-summary]')) modal.concepts[Number(target.dataset.studySummary)].summary = target.value;
    else if (target.matches('[data-study-context]')) modal.concepts[Number(target.dataset.studyContext)].familiarContext = target.value;
    if (target.matches('[data-study-apply-all], [data-study-lecture-name], [data-study-concept], [data-study-summary], [data-study-context]')) return;
  }
  if (target.matches('[data-filter="searchQuery"]')) {
    filters.searchQuery = target.value;
    window.clearTimeout(searchDebounceTimer);
    const query = target.value;
    searchDebounceTimer = window.setTimeout(() => {
      const results = app.querySelector('#global-search-results');
      if (!results) return;
      results.innerHTML = renderSearchResults(query, repository.load(),uiPreferences.language);
      results.hidden = query.trim().length < 2;
    }, 300);
    return;
  }
  const filterKey = target.dataset.filter;
  if (filterKey && filterKey !== 'showArchivedSkills') {
    if (filterKey === 'analogyQuery') filters.analogyLimit = 50;
    if (filterKey === 'taskQuery') filters.taskLimit = 50;
    filters[filterKey] = target.value;
    rerenderKeepingFocus(target);
  }
}

function syncActivityVerificationFields(form) {
  const data = repository.load();
  const questId = form.elements.questId?.value || '';
  const analogyId = form.elements.analogyId?.value || '';
  const analogyToggle = form.elements.useAnalogy;
  const directAnalogyToggle = form.elements.directAnalogy;
  if (questId && directAnalogyToggle) directAnalogyToggle.checked = false;
  const directAnalogy = Boolean(directAnalogyToggle?.checked && analogyId && !questId);
  const analogyPanel = form.querySelector('[data-analogy-options]');
  if (analogyToggle && analogyId) analogyToggle.checked = true;
  if (analogyPanel) analogyPanel.hidden = !(analogyToggle?.checked || analogyId);
  const skillWrap = form.querySelector('[data-no-task-skill]');
  const skillSelect = form.elements.skillId;
  const needsSkill = directAnalogy;
  if (skillWrap) skillWrap.hidden = !needsSkill;
  if (skillSelect) {
    const analogy = data.analogies.find((item) => item.id === analogyId);
    const skills = getAnalogyVerificationSkills(getAvailableSkills(data), analogy);
    const previous = skillSelect.value;
    if ((analogyId || directAnalogy) && !questId) {
      skillSelect.replaceChildren(new Option('請選擇關聯技能', ''));
      skills.forEach((skill) => skillSelect.add(new Option(skill.name, skill.id)));
      skillSelect.value = skills.some((skill) => skill.id === previous) ? previous : '';
      setFieldRequired(skillSelect, needsSkill);
    }
  }
  const verificationType = form.elements.verificationType;
  const evidence = form.elements.verificationEvidence;
  const analogySelect = form.elements.analogyId;
  const directAnalogyOption = form.querySelector('[data-direct-analogy-option]');
  if (directAnalogyOption) directAnalogyOption.hidden = !(analogyToggle?.checked && analogyId);
  syncActivityQuestRequired(form, setFieldRequired);
  setFieldRequired(analogySelect, Boolean(analogyToggle?.checked));
  setFieldRequired(verificationType, Boolean(analogyId));
  setFieldRequired(evidence, Boolean(analogyId));
  const customField = form.querySelector('[data-verification-custom]');
  const customInput = customField?.querySelector('input');
  const customRequired = Boolean(analogyId && verificationType?.value === 'other');
  if (customField) customField.hidden = !customRequired;
  if (customInput) {
    customInput.disabled = !customRequired;
    setFieldRequired(customInput, customRequired);
    if (!customRequired) customInput.value = '';
  }
  updateActivityXpPreview(data);
}

async function handleChange(event) {
  const target=event.target;
  if (target.closest('#modal-root form[data-form]')) modalFormDirty = true;
  if(target.closest('form[data-form="direction-profile"]')&&target.name?.startsWith('answer_')) {
    const key=target.name.slice(7); const include=target.form?.elements[`include_${key}`];
    if(include&&(target.type==='checkbox'?target.checked:Boolean(String(target.value||'').trim())))include.checked=true;
  }
  if(target.closest('form[data-form="direction-create"]')) { updateDirectionSelectionControls(target.closest('form'),target); return; }
  if (['historyFrom','historyTo','historySkill','historyQuest'].includes(target.name)) filters.historyLimit = 50;
  if (['status','analogyDueOnly','skill','tag','lecture'].includes(target.name) && currentPage()==='analogies') filters.analogyLimit = 50;
  if (target.name==='taskSkill' && currentPage()==='tasks') filters.taskLimit = 50;
  if (modal?.type==='quiz-settings' && target.closest('form[data-form="quiz-settings"]')) {
    const form=target.closest('form');
    const oldSelected=new Set([...form.querySelectorAll('[name="scopeIds"]:checked')].map((item)=>item.value));
    modal.questionCount=Number(form.elements.questionCount?.value)||10;
    modal.questionTypes=[...form.querySelectorAll('[name="questionTypes"]:checked')].map((item)=>item.value);
    modal.difficulty=form.elements.difficulty?.value||'standard';
    if(target.matches('[data-include-quiz-drafts]')) {
      modal.includeDrafts=target.checked;
      const draftIds=(modal.cards||[]).filter((item)=>item.status==='draft').map((item,index)=>String(item.id||item.concept||index));
      if(target.checked) draftIds.forEach((item)=>oldSelected.add(item));
      else draftIds.forEach((item)=>oldSelected.delete(item));
      modal.items=(modal.cards||[]).filter((item)=>['organized','verified'].includes(item.status)||(modal.includeDrafts&&item.status==='draft'));
    }
    modal.selectedItemIds=[...oldSelected];
    const allContentScope=modal.sourceType==='file'&&(modal.items||[]).some((item)=>String(item.id||item.concept)==='all-content');
    modal.availableSourceCount=allContentScope?Math.max(1,Number(modal.availableSourceCount)||10):(modal.items||[]).filter((item,index)=>oldSelected.has(String(item.id||item.concept||index))).length;
    render();return;
  }
  if (modal?.type === 'lecture-concepts' && target.matches('[data-study-skill]')) {
    modal.skillId = target.value;
    return;
  }
  if (modal?.type === 'lecture-concepts' && target.matches('[data-study-selected]')) {
    const item = modal.concepts[Number(target.dataset.studySelected)];
    if (item) item.selected = target.checked;
    return;
  }
  if (target.matches('[data-study-file]')) {
    const file = target.files?.[0];
    const origin = target.dataset.origin || lectureImportOrigin;
    const reimportLectureName=target.dataset.reimportLectureName||'';
    target.value = '';
    target.dataset.origin = '';
    target.dataset.reimportLectureName = '';
    if (offlineMode) { toast(t('network-required',{},uiPreferences.language), 'error'); return; }
    if (file) await handleStudyFile(file, origin,reimportLectureName);
    return;
  }
  if (target.matches('[data-import-file]')) {
    const file = target.files?.[0];
    target.value = '';
    if (!file) return;
    try {
      const contents = await file.text();
      prepareUserDataImport(contents, repository.load());
      const adjustments = getXpImportAdjustments(contents);
      pendingImportContents = contents;
      pendingImportAdjustmentCount = adjustments.length;
      let message = t('import-data-confirm-base',{},uiPreferences.language);
      if (adjustments.length) {
        message += ` ${formatXpImportAdjustmentPreview(adjustments,uiPreferences.language)}`;
      }
      openConfirmation(t('import-data-confirm-title',{},uiPreferences.language), message, { type: 'import-data' });
    } catch (error) {
      pendingImportContents = '';
      pendingImportAdjustmentCount = 0;
      toast(error.message || '無法讀取這個 JSON 備份。', 'error');
    }
    return;
  }
  if (target.matches('[data-ui-language]')) {
    uiPreferences = writeUiPreferences(localStorage, { ...uiPreferences, language: target.value });
    render();
    return;
  }
  if (target.matches('[data-ui-theme]')) {
    uiPreferences = writeUiPreferences(localStorage, { ...uiPreferences, theme: target.value });
    render();
    return;
  }
  if(target.name==='verificationType') {
    const form=target.closest('form');
    if(form) syncActivityVerificationFields(form);
    return;
  }
  if(target.name==='analogyId') {
    const form=target.closest('form');
    if (form) syncActivityVerificationFields(form);
    return;
  }
  if(target.name==='directAnalogy') {
    const form=target.closest('form[data-form="activity"]');
    if (form) {
      if (target.checked && form.elements.questId) form.elements.questId.value = '';
      syncActivityVerificationFields(form);
    }
    return;
  }
  if(target.name==='useAnalogy') {
    const form=target.closest('form[data-form="activity"]');
    if (form) {
      if (!target.checked) {
        if (form.elements.analogyId) form.elements.analogyId.value = '';
        if (form.elements.directAnalogy) form.elements.directAnalogy.checked = false;
      }
      syncActivityVerificationFields(form);
    }
    return;
  }
  if(target.name==='questId'&&target.closest('form[data-form="activity"]')) {
    if (target.value && target.form.elements.directAnalogy) target.form.elements.directAnalogy.checked = false;
    syncActivityVerificationFields(target.closest('form'));
    return;
  }
  if(['taskSkill','historySkill','historyQuest','historyFrom','historyTo'].includes(target.name)) { filters[target.name]=target.value; render(); return; }
  if(target.dataset.setting==='showArchivedSkills') { filters.showArchivedSkills=target.checked; render(); return; }
  if(target.name==='analogyDueOnly'&&currentPage()==='analogies') {
    filters.analogyDueOnly=target.value==='1';
    location.hash=filters.analogyDueOnly?'#/analogies?due=1':'#/analogies';
    render();return;
  }
  if(target.name==='status'&&currentPage()==='analogies') { filters.analogyStatus=target.value; render(); return; }
  if(target.name==='skill'&&currentPage()==='analogies') { filters.analogySkill=target.value; render(); }
  if(target.name==='tag'&&currentPage()==='analogies') { filters.analogyTag=target.value; render(); }
  if(target.name==='lecture'&&currentPage()==='analogies') { filters.analogyLecture=target.value; render(); }
}

function rerenderKeepingFocus(target) {
  const key=target.dataset.filter;
  const start=target.selectionStart; const end=target.selectionEnd;
  render();
  const replacement=app.querySelector(`[data-filter="${CSS.escape(key)}"]`);
  if(replacement){replacement.focus(); if(start!==null&&end!==null)replacement.setSelectionRange(start,end);}
}

app.addEventListener('click',(event)=>{
  Promise.resolve(handleClick(event)).catch((error)=>{
    if (error instanceof StorageFullError || error?.code === 'STORAGE_FULL') showStorageFullDialog(error, event.target.closest('[data-action]'));
    else { console.error(error); toast(error.message || '操作失敗。','error'); }
  });
});
app.addEventListener('submit',handleSubmit);
app.addEventListener('invalid',(event)=>{
  const input=event.target;
  if (!(input instanceof HTMLInputElement) || input.type!=='number' || !input.name) return;
  if (!input.closest('.field') || !input.hasAttribute('min') || !input.hasAttribute('max')) return;
  const form=input.form;
  if (!form?.matches('[data-form="quest"],[data-form="settings"]')) return;
  showFormFieldError(form,input.name,t('xp-value-range-validation',{min:input.min,max:input.max},uiPreferences.language));
},{capture:true});
app.addEventListener('pointerdown',(event)=>{if(event.target.closest('.heatmap-scroll'))historyHeatmapPointerDown=true;},true);
app.addEventListener('pointerup',()=>{historyHeatmapPointerDown=false;},true);
app.addEventListener('pointercancel',()=>{historyHeatmapPointerDown=false;},true);
app.addEventListener('wheel',(event)=>{if(event.target.closest('.heatmap-scroll'))historyHeatmapManuallyScrolled=true;},{capture:true,passive:true});
app.addEventListener('touchmove',(event)=>{if(event.target.closest('.heatmap-scroll'))historyHeatmapManuallyScrolled=true;},{capture:true,passive:true});
app.addEventListener('scroll',(event)=>{if(event.target.matches?.('.heatmap-scroll')&&historyHeatmapPointerDown)historyHeatmapManuallyScrolled=true;},true);
app.addEventListener('input',handleInput);
app.addEventListener('change',handleChange);
const handleSystemThemeChange = () => {
  if (uiPreferences.theme === 'system') applyUiTheme();
};
if (systemColorScheme?.addEventListener) systemColorScheme.addEventListener('change', handleSystemThemeChange);
else systemColorScheme?.addListener?.(handleSystemThemeChange);
document.addEventListener('keydown',handleModalKeydown);
app.addEventListener('input',(event)=>{
  if(event.target.closest('form[data-form="activity"]')&&['durationMin','verificationTypeOther'].includes(event.target.name)) updateActivityXpPreview();
});
app.addEventListener('change',(event)=>{
  if(event.target.closest('form[data-form="activity"]')&&['questId','analogyId','verificationType'].includes(event.target.name)) updateActivityXpPreview();
});
window.addEventListener('hashchange',()=>{if(modal?.type==='lecture-loading')studyFileController?.abort();if(modal?.type==='direction-finder')aiGenerationController?.abort();syncAnalogyDueFilterFromLocation();historyHeatmapManuallyScrolled=false;historyHeatmapPointerDown=false;lectureReviewSession=null;mobileNavOpen=false;modal=null;render();});
window.addEventListener('beforeunload',(event)=>{
  if (!lectureBatch?.running || !lectureBatchPendingCount(lectureBatch)) return;
  event.preventDefault();
  event.returnValue = t('lecture-batch-leave-warning',{n:lectureBatchPendingCount(lectureBatch)},uiPreferences.language);
});
document.addEventListener('click',(event)=>{
  if(!event.target.closest('.global-search')){
    const results=app.querySelector('#global-search-results'); if(results) results.hidden=true;
  }
});

window.setInterval(() => {
  if (!authReady || !hasAppSession()) return;
  const data = repository.load();
  const visible = currentPage() === 'today' && reminderIsDue(data, new Date(), getDismissedReminderDate());
  if (visible !== lastReminderVisibility) {
    lastReminderVisibility = visible;
    if (!modal && currentPage() === 'today') render();
  }
}, 60_000);

repository.setSaveListener(handleRepositorySave);
if (APP_BUILD_VERSION !== 'dev') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkDeployedAppVersion();
  });
  window.setInterval(() => { void checkDeployedAppVersion(); }, 30 * 60 * 1000);
}
if ('serviceWorker' in navigator) {
  let hasController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hasController) void handleControllerChange();
    hasController = true;
  });
  navigator.serviceWorker.register(new URL('../service-worker.js', import.meta.url), { updateViaCache: 'none' }).then((registration) => {
    const checkForServiceWorkerUpdate = () => { void registration.update().catch(() => {}); };
    checkForServiceWorkerUpdate();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkForServiceWorkerUpdate();
    });
    window.setInterval(checkForServiceWorkerUpdate, 60 * 60 * 1000);
  }).catch((error) => {
    console.warn('喻見離線快取初始化失敗：', error);
  });
}
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  render();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  render();
});

if (!location.hash) location.hash = '#/today';
syncAnalogyDueFilterFromLocation();
const lastGoogleUser = readLastGoogleUser(localStorage);
const startupSession = chooseStartupSession({
  demoMode:readDemoSession(),
  online:navigator.onLine !== false,
  lastGoogleUser,
  hasLocalData:hasLocalGoogleUserData(localStorage, MOCK_DATA_KEY, lastGoogleUser?.uid),
});
if (startupSession.mode === 'offline') {
  offlineSessionUid = startupSession.uid;
  offlineMode = true;
  authReady = true;
  repository.setNamespace(startupSession.uid);
} else if (startupSession.mode === 'checking') {
  startupAccountUid = startupSession.uid;
  authChecking = true;
  authReady = false;
  repository.setNamespace('demo');
} else {
  repository.setNamespace('demo');
  authReady = readDemoSession();
}
cleanupStorage({ storage:getBrowserStorage(), aggressive:false });
render();
if (startupSession.mode === 'checking') {
  authConfirmationTimer = window.setTimeout(() => {
    if (resolveAuthConfirmationTimeout(startupAccountUid) === 'offline') {
      enterOfflineSession(startupAccountUid, { unconfirmed:true });
    }
  }, AUTH_CONFIRMATION_TIMEOUT_MS);
}
void connectFirebaseAuth();

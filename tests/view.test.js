import test from 'node:test';
import assert from 'node:assert/strict';
import { MockRepository } from '../src/data/mockRepository.js';
import { renderApp, renderLogin, renderAppUpdateBanner, renderLectureBatchIndicator, renderModal, renderQuizPage, renderSearchResults, SYNC_CONFLICT_FIELD_NAMES } from '../src/ui/view.js';
import { createAnalogyDraft } from '../src/domain/analogyDraft.js';
import { getAvailableSkills } from '../src/domain/skillUnlocks.js';
import { setFieldRequired, syncActivityQuestRequired } from '../src/ui/activityForm.js';
import { getMissingRequiredFields, validateRequiredFieldsForSubmit } from '../src/ui/requiredFieldValidation.js';
import { t } from '../src/domain/localization.js';
import { buildXpRuleDescriptions } from '../src/ui/xpRuleDescriptions.js';
import { calculateQuizXp } from '../src/domain/lectureQuiz.js';
import { calculateBossBattleRewardXp } from '../src/services/bossBattleService.js';
import { reviewAnswerForGrading } from '../src/domain/reviewAnswer.js';
import { canRestartOnboarding } from '../src/domain/onboarding.js';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

const data = new MockRepository(new MemoryStorage(), () => new Date('2026-12-04T05:00:00.000Z')).load();
const now = new Date('2026-12-04T05:00:00.000Z');

test('app update notice renders persistent banner actions separate from transient toasts', () => {
  const banner = renderAppUpdateBanner('en');
  assert.match(banner, /class="app-update-banner"/);
  assert.match(banner, /A new version of Yujian is ready/);
  assert.match(banner, /data-action="reload-app"/);
  assert.match(banner, /data-action="dismiss-update"/);
  assert.doesNotMatch(banner, /toast-region/);
});

test('signed-out view and all nine application routes render complete shells', () => {
  const login = renderLogin();
  assert.match(login, /data-action="google-login"/);
  assert.match(login, /data-action="demo-login"/);
  assert.match(login, /使用流程/);
  assert.match(login, /比較相似處與差異/);
  const expected = {
    today: '今天值得做什麼',
    skills: '技能樹',
    analogies: '類比卡庫',
    tasks: '任務',
    bosses: '頭目戰',
    history: '練習紀錄',
    achievements: '稱號與成就',
    quizzes: '講義測驗',
    settings: '個人偏好',
  };
  for (const [page, label] of Object.entries(expected)) {
    const html = renderApp({ page, data, now });
    assert.match(html, new RegExp(label));
    if (!['quizzes','bosses'].includes(page)) {
      assert.match(html, /class="demo-guide"/);
      assert.match(html, /本頁教學指引/);
      assert.match(html, /查看操作步驟/);
    }
    assert.match(html, /class="sidebar"/);
    assert.doesNotMatch(html, /undefined/);
  }
  const googleApp = renderApp({ page: 'today', data, now, isGoogleUser: true });
  assert.match(googleApp, /登出 Google 帳號/);
  assert.doesNotMatch(googleApp, /class="demo-guide"/);
  assert.match(googleApp, /class="player-level-card"/);
  assert.match(googleApp, /player-achievement-next/);
  assert.match(googleApp, /下一個等級里程碑：Lv\. 10/);
  assert.match(googleApp, /player-title-icon/);
  assert.match(googleApp, /role="progressbar"/);
  assert.match(googleApp, /今日 XP/);
  assert.match(googleApp, /aria-label="今日 XP 進度"/);
  const achievementsApp = renderApp({ page: 'achievements', data, now, isGoogleUser: true });
  assert.match(achievementsApp, /name="equippedAchievementId"/);
  assert.match(achievementsApp, /等級稱號/);
  assert.match(achievementsApp, /href="#\/achievements"/);
  const settingsApp = renderApp({ page: 'settings', data, now, isGoogleUser: true });
  assert.match(settingsApp, /尚未同步到 Firestore/);
  assert.doesNotMatch(settingsApp, /account-rank|account-level-rank/);
  assert.match(settingsApp, /喻見/);
  assert.match(settingsApp, /href="\.\/喻見類比RPG系統使用說明_v2\.docx"/);
  assert.match(settingsApp, /完整使用說明/);
});

test('today shows the due-card total and links to an analogies due filter with review actions', () => {
  const dueCards=Array.from({length:6},(_,index)=>({id:`due-${index}`,concept:`Due concept ${index}`,status:'verified',nextReviewAt:'2026-12-03',mapping:[],skillIds:[],reviewIntervalDays:1}));
  const dueData={...data,analogies:[...data.analogies.map((item)=>({...item,status:'draft',nextReviewAt:''})),...dueCards,{id:'not-due',concept:'Future concept',status:'verified',nextReviewAt:'2026-12-10',mapping:[],skillIds:[]}]};
  const today=renderApp({page:'today',data:dueData,now});
  assert.match(today,/今日類比複習 · 共 6 張到期/);
  assert.match(today,/查看全部 6 張到期卡/);
  assert.match(today,/#\/analogies\?due=1/);
  assert.equal((today.match(/data-action="start-analogy-review"/g)||[]).length,3);

  const analogies=renderApp({page:'analogies',data:dueData,now,filters:{analogyDueOnly:true}});
  assert.match(analogies,/6 張類比卡/);
  assert.equal((analogies.match(/data-action="start-analogy-review"/g)||[]).length,6);
  assert.match(analogies,/只看已到期/);
  assert.match(analogies,/開始複習/);
});

test('English achievement page shows the boss goal progress and keeps its unlocked title text translated', () => {
  const bossBattles=Array.from({length:0},(_,index)=>({id:`boss-${index}`,name:`Exam ${index}`,status:'defeated',cardIds:[],hits:{},deadline:'2026-12-10'}));
  const html=renderApp({page:'achievements',data:{...data,bossBattles},now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(html,/RPG protagonist/);
  assert.match(html,/Defeat 20 exam bosses/);
  assert.match(html,/0 \/ 20/);
});

test('English achievement and settings views explain the standard level scale while display levels remain personal', () => {
  const customData=structuredClone(data);
  customData.profile.xpRules.levelStepXp=1;
  customData.profile.achievementUnlockIds=[];
  customData.profile.bossBonusXp=0;
  customData.profile.quizBonusXp=0;
  customData.skills=[{id:'skill-standard',name:'JavaScript',attributeId:customData.attributes[0].id,totalXp:50,archived:false,decayDays:14,lastActiveAt:'',activityScore:100}];
  const achievements=renderApp({page:'achievements',data:customData,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(achievements,/Your displayed level is Lv\. 10; your standard level is Lv\. 1\./);
  assert.match(achievements,/Level achievements use the standard level scale \(100 XP per level\)/);
  const today=renderApp({page:'today',data:customData,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(today,/class="player-level-badge"><span>Lv\.<\/span><strong>10<\/strong>/);

  const settings=renderApp({page:'settings',data:customData,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(settings,/This only affects level displays\. Level achievements and titles use the standard level scale\./);

  customData.profile.decayDefaults.warningDays=6;
  customData.skills[0].decayDays=5;
  const skillModal=renderModal({type:'skill',item:{...customData.skills[0],archived:true}},customData,'en');
  assert.match(skillModal,/The current decay threshold is at or below the warning period/);
  assert.match(skillModal,/Consider setting it above 6 days/);
});

test('AI generation shows the demo reminder or the signed-in shared account count', () => {
  const demoModal = renderModal({ type:'ai', isGoogleUser:false }, data, 'zh-TW');
  const accountModal = renderModal({ type:'ai', isGoogleUser:true, aiUsageCount:23 }, data, 'zh-TW');

  assert.match(demoModal,/示範模式每天最多 15 次/);
  assert.match(demoModal,/data-ai-usage-note/);
  assert.match(accountModal,/此帳號今天已使用 23／50 次，所有裝置共用/);
  assert.match(accountModal,/程式端仍可繞過/);
});

test('demo reset confirmation and login notice explain the AI reminder reset', () => {
  const confirmation = renderModal({ type:'confirm', title:'結束示範？', operation:{ type:'end-demo' } }, data, 'zh-TW');
  const login = renderLogin({ language:'zh-TW' });

  assert.match(confirmation,/今日 AI 使用次數/);
  assert.match(login,/示範模式每天最多 15 次 AI 使用提醒/);
  assert.match(login,/清除示範資料時會一併重設/);
});

test('offline session banner is shown while local account data remains available', () => {
  const html = renderApp({ page:'today', data, now, isGoogleUser:true, offlineSessionState:'offline' });
  assert.match(html, /class="offline-session-banner"/);
  assert.match(html, /離線模式：目前無法連線 Google/);
  const checking = renderApp({ page:'today', data, now, isGoogleUser:true, offlineSessionState:'checking' });
  assert.match(checking, /正在確認帳號/);
  const unconfirmed = renderApp({ page:'today', data, now, isGoogleUser:true, offlineSessionState:'offline-unconfirmed' });
  assert.match(unconfirmed, /暫時無法確認帳號/);
});

test('every seeded synced field has a Traditional Chinese conflict label', () => {
  const collections = ['attributes','skills','analogies','quests','activityLogs','bossBattles','quizSets'];
  const ignored = new Set(['id','updatedAt','createdAt','ownerUid']);
  for (const collection of collections) {
    for (const item of data[collection] || []) {
      for (const field of Object.keys(item)) {
        if (ignored.has(field)) continue;
        assert.ok(SYNC_CONFLICT_FIELD_NAMES[field], `${collection}.${field} needs a conflict field label`);
      }
    }
  }
  assert.equal(SYNC_CONFLICT_FIELD_NAMES.lastActiveAt, '最近練習時間');
  assert.equal(SYNC_CONFLICT_FIELD_NAMES.verificationRewardGranted, '驗證獎勵');
  const quiz={id:'quiz-test',title:'第一章',sourceLecture:'講義',sourceType:'file',sourceFileId:'file-id',sourceCardIds:['card-id'],createdAt:'now',updatedAt:'now',settings:{questionCount:5,questionTypes:['single'],difficulty:'standard',selectedItemIds:['Queue']},questions:[{id:'q1',type:'single',question:'Q?',options:['a','b','c','d'],answer:0,explanation:'why',concept:'Queue',evidence:'evidence',difficulty:'standard'}],attempts:[{id:'a1',startedAt:'now',finishedAt:'now',answers:[{questionId:'q1',response:'0',score:1,feedback:'good',selfAssessed:false}],score:100,xpGained:10}]};
  for (const field of Object.keys(quiz)) if (!ignored.has(field)) assert.ok(SYNC_CONFLICT_FIELD_NAMES[field],`quizSets.${field} needs a conflict field label`);
  for (const object of [quiz.settings,quiz.questions[0],quiz.attempts[0],quiz.attempts[0].answers[0]]) for (const field of Object.keys(object)) {
    if (ignored.has(field)) continue;
    assert.ok(SYNC_CONFLICT_FIELD_NAMES[field],`quizSets nested ${field} needs a conflict field label`);
  }
});

test('lecture quiz list, configuration, and one-question attempt have actionable controls', () => {
  const quiz={id:'quiz-ui',title:'資料結構第一章',sourceLecture:'第一章',sourceType:'file',sourceFileId:'missing-file',sourceCardIds:[],createdAt:'2026-12-11T00:00:00.000Z',updatedAt:'2026-12-11T00:00:00.000Z',settings:{questionCount:5,questionTypes:['single','short'],difficulty:'standard',selectedItemIds:['Queue']},questions:[{id:'q1',type:'single',question:'Queue 依什麼順序移除？',options:['FIFO','LIFO','隨機','無序'],answer:0,explanation:'先進先出。',concept:'Queue',evidence:'先進先出',difficulty:'standard'}],attempts:[]};
  const view=renderApp({page:'quizzes',data:{...data,quizSets:[quiz],analogies:[]}});
  assert.match(view,/這台裝置的講義原文已刪除或尚未匯入/);
  assert.match(view,/quiz-restart/);
  assert.doesNotMatch(view,/data-action="quiz-view-result"/);
  const settings=renderModal({type:'quiz-settings',sourceType:'file',lectureName:'第一章',items:[{concept:'Queue'}],selectedItemIds:['Queue'],remainingAiUses:10},data);
  assert.match(settings,/name="questionTypes"/);
  assert.match(settings,/出題會使用 1 次 AI/);
  assert.doesNotMatch(settings,/data-action="quiz-use-saved-file"/);
  const leaveConfirmation=renderModal({type:'confirm',title:'離開這份測驗？',message:'目前未交卷的作答會被捨棄。',operation:{type:'discard-quiz-attempt'}},data);
  assert.match(leaveConfirmation,/data-action="confirm-operation">離開測驗/);
  const attempt=renderModal({type:'quiz-attempt',quizSetId:'quiz-ui',questionIndex:0,answers:{}},{...data,quizSets:[quiz]});
  assert.match(attempt,/下一題|交卷/);
  assert.match(attempt,/>A<\/b> FIFO/);
  const selectedZero=renderModal({type:'quiz-attempt',quizSetId:'quiz-ui',questionIndex:0,answers:{q1:{response:0}}},{...data,quizSets:[quiz]});
  assert.match(selectedZero,/value="0" checked/);
  const result=renderModal({type:'quiz-result',quizSetId:'quiz-ui',attempt:{answers:[{questionId:'q1',response:0}]},score:{score:0,correct:0,total:1},mastery:[],attemptXpGained:0},{...data,quizSets:[quiz]});
  assert.match(result,/你的回答[:：] FIFO/);
  assert.doesNotMatch(result,/你的回答：0/);
  assert.match(result,/>A<\/b> FIFO/);
  const englishLoading=renderModal({type:'lecture-loading',stage:'quiz',fileName:'Chapter',batchCount:2},{...data},'en');
  assert.match(englishLoading,/Generating batch 1\/2; waited 0 seconds/);
  const loading=renderModal({type:'lecture-loading',stage:'quiz',fileName:'第一章'},data);
  assert.match(loading,/正在產生第 1\/1 批，已等待 0 秒/);
  const bossSetup=renderModal({type:'boss-create',minDate:'2026-12-04'},data);
  assert.match(bossSetup,/data-action="quiz-lecture-cards"/);
});

test('completed quiz cards offer a result review action and repeat warnings appear for small sources', () => {
  const quiz={id:'quiz-result-entry',title:'Chapter',sourceLecture:'Chapter',sourceType:'cards',sourceFileId:'',sourceCardIds:[],createdAt:'now',updatedAt:'now',settings:{questionCount:5,questionTypes:['single'],difficulty:'standard',selectedItemIds:['Queue']},questions:[{id:'q1',type:'single',question:'Question?',options:['A','B','C','D'],answer:0,explanation:'Why.',concept:'Queue',evidence:'Evidence.',difficulty:'standard'}],attempts:[{id:'attempt',startedAt:'2026-12-12T00:00:00.000Z',finishedAt:'2026-12-12T01:00:00.000Z',answers:[{questionId:'q1',response:'0',score:1,feedback:'',selfAssessed:false}],score:100,xpGained:10}]};
  const page=renderQuizPage({...data,quizSets:[quiz]},now,[],'en');
  assert.match(page,/data-action="quiz-view-result" data-id="quiz-result-entry">View last result/);
  const warning=renderModal({type:'quiz-settings',sourceType:'cards',lectureName:'Chapter',items:Array.from({length:4},(_,index)=>({id:`card-${index}`,concept:`Concept ${index}`})),cards:[],selectedItemIds:['card-0','card-1','card-2','card-3'],availableSourceCount:4,questionCount:15},data,'en');
  assert.match(warning,/There is limited source material, so some questions may repeat\./);
  const enough=renderModal({type:'quiz-settings',sourceType:'cards',lectureName:'Chapter',items:Array.from({length:8},(_,index)=>({id:`card-${index}`,concept:`Concept ${index}`})),cards:[],selectedItemIds:['card-0','card-1','card-2','card-3','card-4','card-5','card-6','card-7'],availableSourceCount:8,questionCount:15},data,'en');
  assert.doesNotMatch(enough,/limited source material/);
});

test('quiz generation estimates use a realistic wait note and English batch singular/plural', () => {
  const settings=(questionCount,language)=>renderModal({type:'quiz-settings',sourceType:'cards',lectureName:'Chapter',items:[{id:'c1',concept:'Queue'}],cards:[],selectedItemIds:['c1'],questionCount},data,language);
  assert.match(settings(5,'zh-TW'),/約需 1 批，每批通常 15–60 秒；Gemini 忙碌時可能需要 2 分鐘以上。/);
  assert.match(settings(5,'en'),/About 1 batch; each usually takes 15–60 seconds, and may take over 2 minutes when Gemini is busy\./);
  assert.match(settings(10,'en'),/About 2 batches; each usually takes 15–60 seconds, and may take over 2 minutes when Gemini is busy\./);
});

test('demo draft cards satisfy confirmation requirements and missing required fields produce a clear warning', () => {
  const drafts=data.analogies.filter((card)=>card.status==='draft');
  assert.ok(drafts.length>0);
  for(const card of drafts) {
    const html=renderModal({type:'analogy',item:card},data);
    assert.match(html,/name="concept"[^>]*required/);
    assert.match(html,/name="analogyText"[^>]*required/);
    assert.match(html,/data-action="confirm-analogy-save"/);
    assert.match(html,/type="submit" name="intent" value="draft" formnovalidate class="button button-secondary">儲存草稿/);
    assert.match(html,/data-analogy-validation-error role="alert" hidden/);
    const fields=[['想學習的知識點',card.concept],['情境化解釋',card.analogyText]].map(([label,value])=>({
      required:true,disabled:false,checkValidity:()=>Boolean(String(value||'').trim()),
      closest:()=>({querySelector:()=>({textContent:`${label} *`})}),
    }));
    assert.deepEqual(getMissingRequiredFields({querySelectorAll:()=>fields}),[],`${card.id} should be confirmable`);
  }
  const missingControl={required:true,disabled:false,checkValidity:()=>false,closest:()=>({querySelector:()=>({textContent:'情境化解釋 *'})})};
  const missing=getMissingRequiredFields({querySelectorAll:()=>[missingControl]});
  assert.equal(missing.length,1);
  assert.equal(missing[0].label,'情境化解釋');
  const warning={hidden:true,textContent:''};
  const calls=[];
  const warningForm={querySelectorAll:()=>[missingControl],querySelector:()=>warning};
  const valid=validateRequiredFieldsForSubmit(warningForm,(items)=>t('analogy-required-fields-missing',{n:items.length,fields:items.map((item)=>item.label).join('、')}));
  assert.equal(valid,false);
  assert.equal(warning.hidden,false);
  assert.equal(warning.textContent,'還有 1 個必填欄位未填：情境化解釋');
  missingControl.scrollIntoView=()=>calls.push('scroll');
  missingControl.focus=()=>calls.push('focus');
  missingControl.reportValidity=()=>calls.push('native-validation');
  validateRequiredFieldsForSubmit(warningForm,(items)=>t('analogy-required-fields-missing',{n:items.length,fields:items.map((item)=>item.label).join('、')}));
  assert.deepEqual(calls,['scroll','focus','native-validation']);
  assert.equal(t('analogy-required-fields-missing',{n:1,fields:'Analogy text'},'en'),'1 required field is still empty: Analogy text');
  assert.equal(t('analogy-required-fields-missing',{n:2,fields:'Concept, Analogy text'},'en'),'2 required fields are still empty: Concept, Analogy text');
});

test('verification activity keeps its optional task field free of required markers', () => {
  const html=renderModal({type:'activity',analogyId:data.analogies[0]?.id||'verified-card'},data);
  const optionalTask=html.match(/<label class="field"><span>關聯任務（選填）[\s\S]*?<\/label>/)?.[0]||'';
  assert.ok(optionalTask);
  assert.doesNotMatch(optionalTask,/required|required-mark/);
});

test('lecture quiz English page and dialogs use English interface strings with English sample data', () => {
  const englishQuiz={id:'quiz-en',title:'Chapter One',sourceLecture:'Chapter One',sourceType:'cards',sourceFileId:'',sourceCardIds:[],createdAt:'2026-12-12T00:00:00.000Z',updatedAt:'2026-12-12T00:00:00.000Z',settings:{questionCount:5,questionTypes:['single','true-false'],difficulty:'standard',selectedItemIds:['Queue']},questions:[{id:'q-en',type:'single',question:'Which item leaves first?',options:['First','Last','Any','None'],answer:0,explanation:'First in, first out.',concept:'Queue',evidence:'Items leave in arrival order.',difficulty:'standard'}],attempts:[]};
  const englishData={...data,analogies:[],quizSets:[englishQuiz]};
  const page=renderQuizPage(englishData,now,[],'en');
  const settings=renderModal({type:'quiz-settings',sourceType:'cards',lectureName:'Chapter One',items:[{id:'card-1',concept:'Queue',status:'verified'}],cards:[{id:'card-1',concept:'Queue',status:'verified'},{id:'card-draft',concept:'Stack',status:'draft'}],selectedItemIds:['card-1'],remainingAiUses:12},englishData,'en',[]);
  const attempt=renderModal({type:'quiz-attempt',quizSetId:'quiz-en',questionIndex:0,answers:{}},englishData,'en');
  const result=renderModal({type:'quiz-result',quizSetId:'quiz-en',attempt:{id:'attempt',answers:[{questionId:'q-en',response:'1'}]},score:{score:0,correct:0,total:1},mastery:[]},englishData,'en');
  const importChoice=renderModal({type:'lecture-import-choice',fileName:'chapter.md',lectureName:'Chapter One',saved:true,defaultAction:'quiz'},englishData,'en');
  const manager=renderModal({type:'lecture-library-manager'},englishData,'en',[]);
  const includedDrafts=renderModal({type:'quiz-settings',sourceType:'cards',lectureName:'Chapter One',items:[{id:'card-1',concept:'Queue',status:'verified'},{id:'card-draft',concept:'Stack',status:'draft'}],cards:[{id:'card-1',concept:'Queue',status:'verified'},{id:'card-draft',concept:'Stack',status:'draft'}],includeDrafts:true,selectedItemIds:['card-1','card-draft'],remainingAiUses:12},englishData,'en',[]);
  const slowLoading=renderModal({type:'lecture-loading',stage:'quiz',fileName:'Chapter One',batchCount:1,elapsedSeconds:61},englishData,'en');
  const emptyPage=renderQuizPage({...englishData,quizSets:[]},now,[],'en');
  const shell=renderApp({page:'quizzes',data:englishData,now,uiPreferences:{theme:'light',language:'en'},lectureFiles:[]});
  for(const html of [page,emptyPage,settings,attempt,result,importChoice,manager,includedDrafts,slowLoading,shell]) assert.doesNotMatch(html,/[\u3400-\u9fff]/);
  assert.match(emptyPage,/No lecture quizzes yet/);
  assert.match(settings,/Include 1 unreviewed draft cards/);
  assert.doesNotMatch(settings,/Stack/);
  assert.match(includedDrafts,/Stack/);
  assert.match(settings,/About 2 batches; each usually takes 15–60 seconds, and may take over 2 minutes when Gemini is busy\./);
  assert.match(slowLoading,/Still generating\. Gemini may take longer when busy/);
  assert.doesNotMatch(settings,/data-action="quiz-reupload"/);
});

test('lecture quiz page copy follows the signed-in, demo, and offline session state', () => {
  const demo=renderQuizPage({...data,quizSets:[]},now,[],'zh-TW');
  const signedIn=renderQuizPage({...data,quizSets:[]},now,[],'zh-TW',{isGoogleUser:true});
  const offline=renderQuizPage({...data,quizSets:[]},now,[],'zh-TW',{isGoogleUser:true,offlineSessionState:'offline'});
  assert.match(demo,/示範模式的作答紀錄只保存在這個瀏覽器/);
  assert.match(signedIn,/作答紀錄會同步到你的帳號/);
  assert.match(offline,/目前離線，作答紀錄會在恢復連線後同步/);
});

test('quiz result review suggestions target only the matching concept and respect card status', () => {
  const quiz={id:'quiz-review-ui',title:'Chapter',sourceLecture:'Chapter',sourceType:'cards',sourceFileId:'',sourceCardIds:[],createdAt:'2026-12-12T00:00:00.000Z',updatedAt:'2026-12-12T00:00:00.000Z',settings:{questionCount:5,questionTypes:['single'],difficulty:'standard',selectedItemIds:['Graph']},questions:[{id:'q-graph',type:'single',question:'Graph?',options:['A','B','C','D'],answer:0,explanation:'Because A.',concept:'Graph（GRAPH）',evidence:'Graph evidence.',difficulty:'standard'}],attempts:[]};
  const render=(cards,reviewAddedAt,language='zh-TW')=>{
    const answers=[{questionId:'q-graph',response:'1',score:0,feedback:'',selfAssessed:false,...(reviewAddedAt?{reviewAddedAt,reviewCardId:'graph-verified'}:{})}];
    const quizWithAttempt={...quiz,attempts:[{id:'attempt',startedAt:new Date().toISOString(),finishedAt:new Date().toISOString(),answers,score:0,xpGained:0}]};
    return renderModal({type:'quiz-result',quizSetId:quiz.id,attempt:{id:'attempt',answers},score:{score:0,correct:0,total:1},mastery:[]},{...data,analogies:cards,quizSets:[quizWithAttempt]},language);
  };
  const unrelated=render([{...data.analogies[0],id:'unrelated',concept:'Array',sourceLecture:'Chapter',status:'verified'}]);
  assert.match(unrelated,/data-action="quiz-create-card"/);
  assert.doesNotMatch(unrelated,/data-action="quiz-add-review"/);
  const draft=render([{...data.analogies[0],id:'graph-draft',concept:'Graph (graph)',sourceLecture:'Chapter',status:'draft'}]);
  assert.match(draft,/data-action="quiz-edit-draft" data-id="graph-draft"/);
  assert.match(draft,/草稿確認後，才能驗證並加入複習/);
  const draftEnglish=render([{...data.analogies[0],id:'graph-draft',concept:'Graph (GRAPH)',sourceLecture:'Chapter',status:'draft'}],undefined,'en');
  assert.match(draftEnglish,/Review draft/);
  assert.match(draftEnglish,/Confirm the draft before verifying it and adding it to review/);
  const organized=render([{...data.analogies[0],id:'graph-organized',concept:'Graph (graph)',sourceLecture:'Chapter',status:'organized'}]);
  assert.match(organized,/data-action="verify-analogy" data-id="graph-organized"/);
  assert.doesNotMatch(draft,/data-action="quiz-add-review"/);
  const verified=render([{...data.analogies[0],id:'graph-verified',concept:'Graph (graph)',sourceLecture:'Chapter',status:'verified'}]);
  assert.match(verified,/data-action="quiz-add-review" data-id="graph-verified" data-question-id="q-graph"/);
  const added=render([{...data.analogies[0],id:'graph-verified',concept:'Graph (graph)',sourceLecture:'Chapter',status:'verified'}],new Date().toISOString());
  assert.match(added,/disabled>今天已加入複習/);
  const addedEnglish=render([{...data.analogies[0],id:'graph-verified',concept:'Graph (graph)',sourceLecture:'Chapter',status:'verified'}],new Date().toISOString(),'en');
  assert.match(addedEnglish,/disabled>Added to review today/);
});

test('activity verification quest remains optional after the dynamic field sync runs', () => {
  const card=data.analogies.find((item)=>item.status==='verified');
  const verificationHtml=renderModal({type:'activity',analogyId:card.id},data);
  assert.match(verificationHtml,/data-form="activity" data-verifying="true"/);

  const makeField=({required=false,hasMarker=false}={})=>{
    const fieldState={marker:hasMarker};
    const span={
      querySelector:(selector)=>selector==='.required-mark'&&fieldState.marker?{remove:()=>{fieldState.marker=false;}}:null,
      append:()=>{fieldState.marker=true;},
    };
    const field={querySelector:(selector)=>selector==='span'?span:null};
    return { input:{value:'',required,closest:(selector)=>selector==='.field'?field:null}, fieldState };
  };
  const originalDocument=globalThis.document;
  globalThis.document={createElement:()=>({className:'',textContent:''})};
  try {
    const verifyingQuest=makeField({required:true,hasMarker:true});
    const verifyingForm={dataset:{verifying:'true'},elements:{questId:verifyingQuest.input,directAnalogy:{checked:true},analogyId:{value:card.id}}};
    syncActivityQuestRequired(verifyingForm,setFieldRequired);
    assert.equal(verifyingQuest.input.required,false);
    assert.equal(verifyingQuest.fieldState.marker,false);

    const regularQuest=makeField();
    const regularForm={dataset:{verifying:'false'},elements:{questId:regularQuest.input,directAnalogy:{checked:false},analogyId:{value:''}}};
    syncActivityQuestRequired(regularForm,setFieldRequired);
    assert.equal(regularQuest.input.required,true);
    assert.equal(regularQuest.fieldState.marker,true);
  } finally {
    if(originalDocument===undefined) delete globalThis.document;
    else globalThis.document=originalDocument;
  }
});

test('Boss cards render locked armor, last-day warnings, date editing, and abandonment actions', () => {
  const verified=data.analogies.find((item)=>item.status==='verified');
  const draft={...verified,id:'boss-draft-card',concept:'Draft shield',status:'draft',sourceLecture:'Exam notes'};
  const secondDraft={...draft,id:'boss-draft-card-2',concept:'Second draft shield'};
  const boss={
    id:'boss-ui-check',name:'Exam boss',lectures:['Exam notes'],cardIds:[verified.id,draft.id,secondDraft.id],deadline:'2026-12-04',
    status:'active',hits:{},weakCardIds:[],scratchCounts:{},attackLog:[],createdAt:'2026-12-01T00:00:00.000Z',
    updatedAt:'2026-12-01T00:00:00.000Z',defeatedAt:'',retreatedAt:'',abandonedAt:'',rewardXp:0,
  };
  const bossData={...data,analogies:[...data.analogies,draft,secondDraft],bossBattles:[boss]};
  const html=renderApp({page:'bosses',data:bossData,now});
  assert.match(html,/剩餘護甲 6 \/ 6/);
  assert.match(html,/鎖住的護甲/);
  assert.match(html,/data-action="edit-analogy" data-id="boss-draft-card" data-return-boss-id="boss-ui-check"/);
  assert.match(html,/剩 2 \/ 2 護甲/);
  assert.match(html,/需要更多複習日/);
  assert.match(html,/2 張草稿未驗證，已來不及在考前擊破/);
  assert.match(html,/data-action="edit-boss-deadline"/);
  assert.match(html,/data-action="abandon-boss"/);
  const dateModal=renderModal({type:'boss-deadline',id:boss.id,bossName:boss.name,deadline:boss.deadline,minDate:'2026-12-05'},bossData);
  assert.match(dateModal,/data-form="boss-deadline"/);
  assert.match(dateModal,/min="2026-12-05"/);
});

test('Boss armor labels show remaining HP, weak-point armor, and broken state with English text', () => {
  const verified=data.analogies.find((item)=>item.status==='verified');
  const boss={id:'armor-label-test',name:'Armor test',lectures:[],cardIds:[verified.id],deadline:'2026-12-20',status:'active',hits:{},weakCardIds:[verified.id],attackLog:[]};
  const oneHit={...data,bossBattles:[boss],analogies:data.analogies.map((card)=>card.id===verified.id?{...card}:card)};
  const first=renderApp({page:'bosses',data:oneHit,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(first,/2 \/ 2 armor left/);
  assert.match(first,/aria-label="2 \/ 2 armor left"/);
  assert.match(first,/Weak point/);
  boss.hits[verified.id]=['2026-12-03'];
  const damaged=renderApp({page:'bosses',data:oneHit,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(damaged,/1 \/ 2 armor left/);
  boss.hits[verified.id]=['2026-12-02','2026-12-03'];
  const broken=renderApp({page:'bosses',data:oneHit,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(broken,/✓ Broken/);
});

test('shield deadline warning appears only when the minimum review window starts today', () => {
  const verified=data.analogies.find((item)=>item.status==='verified');
  const draft={...verified,id:'due-shield',concept:'Deadline shield',status:'draft'};
  const make=(deadline)=>({ ...data,analogies:[...data.analogies,draft],bossBattles:[{id:'due-test',name:'Due boss',lectures:[],cardIds:[draft.id],deadline,status:'active',hits:{},weakCardIds:[],attackLog:[]}] });
  const tomorrow=renderApp({page:'bosses',data:make('2026-12-05'),now});
  assert.match(tomorrow,/1 張卡今天必須先驗證並答對/);
  assert.match(tomorrow,/data-action="edit-analogy" data-id="due-shield"/);
  assert.match(tomorrow,/data-action="expand-boss-shields"/);
  const fiveDays=renderApp({page:'bosses',data:make('2026-12-09'),now});
  assert.doesNotMatch(fiveDays,/今天必須先驗證並答對/);
});

test('Boss attack result separates fully broken, weakened, and reinforcement cards', () => {
  const boss=data.bossBattles[0];
  const html=renderModal({type:'boss-attack-summary',status:'active',bossId:boss.id,bossName:'Chapter boss',damage:3,total:3,remembered:2,fuzzy:1,forgotten:0,fullyBrokenCards:['Queue'],weakenedCards:['Stack','Tree'],needsReinforcement:['Tree']},data,'en');
  assert.match(html,/−3 armor/);
  assert.match(html,/Reviewed this round 3 cards/);
  assert.match(html,/Fully broken:/);
  assert.match(html,/Queue/);
  assert.match(html,/Weakened:/);
  assert.match(html,/Stack、Tree/);
  assert.match(html,/Needs reinforcement:/);
  assert.match(html,/Tree/);
  assert.doesNotMatch(html,/armor broken on/);
});

test('Boss creation disables source choices with zero available cards', () => {
  const modal=renderModal({type:'boss-create',minDate:'2026-12-05'},data,'en');
  assert.match(modal,/name="skillIds" value="skill-speaking"[^>]*disabled/);
  assert.match(modal,/is-disabled/);
});

test('revealing a review answer makes the response readonly and grading keeps the pre-reveal response', () => {
  const card=data.analogies.find((item)=>item.status==='verified');
  const revealed=renderModal({type:'analogy-review',item:card,answer:'My original answer',revealed:true},data,'en');
  assert.match(revealed,/name="answer"[^>]*readonly/);
  assert.match(revealed,/The reference answer is shown; your response is locked/);
  assert.equal(reviewAnswerForGrading({revealed:true,answer:'My original answer'},'pasted reference answer'),'My original answer');
  assert.equal(reviewAnswerForGrading({revealed:false,answer:''},'  My answer  '),'My answer');
  const nextCard=renderModal({type:'analogy-review',item:card,answer:'',revealed:false},data);
  assert.doesNotMatch(nextCard,/name="answer"[^>]*readonly/);
});

test('demo skill activity dates are never older than their latest seeded practice record', () => {
  const demo=new MockRepository(new MemoryStorage(),()=>now).load();
  for(const skill of demo.skills){
    const latest=demo.activityLogs.filter((log)=>log.skillId===skill.id).map((log)=>Date.parse(log.createdAt)).reduce((max,value)=>Math.max(max,value),0);
    if(latest) assert.ok(Date.parse(skill.lastActiveAt)>=latest,`${skill.name} lastActiveAt should cover its latest activity log`);
  }
});

test('demo Boss page immediately shows the sample fight and accurate shield explanation', () => {
  const demoData = new MockRepository(new MemoryStorage(), () => now).load();
  const html = renderApp({ page: 'bosses', data: demoData, now });
  assert.match(html, /資料結構第二章期中考/);
  assert.match(html, /剩餘護甲 6 \/ 10/);
  assert.match(html, /1 張鎖住護甲/);
  assert.match(html, /需要補強：陣列（Array）/);
  assert.match(html, /草稿是護盾，會先佔住血條；檢查並驗證後才能攻擊。/);
  assert.match(html, /data-action="start-boss-attack"/);
  assert.match(html, /今天已擊破 0 \/ 1 格護甲/);

  const damagedDemo = structuredClone(demoData);
  const damagedBoss = damagedDemo.bossBattles.find((boss) => boss.id === 'boss-demo-data-structures');
  damagedBoss.hits['analogy-demo-array'] = ['2026-12-03','2026-12-04'];
  damagedBoss.attackLog = [{ date:'2026-12-04', analogyId:'analogy-demo-array', rating:'remembered', damage:1 }];
  assert.match(renderApp({ page:'bosses', data:damagedDemo, now }), /✓ 今日目標完成/);
});

test('Boss appearance stays tied to its lecture and reacts to low armor', () => {
  const demoData = new MockRepository(new MemoryStorage(), () => now).load();
  const getMonster = (lecture, id = 'appearance-check') => {
    const fixture = structuredClone(demoData);
    const boss = fixture.bossBattles.find((item) => item.id === 'boss-demo-data-structures');
    boss.id = id;
    boss.lectures = [lecture];
    return renderApp({ page:'bosses', data:fixture, now }).match(/<svg class="boss-monster[^>]*>[\s\S]*?<\/svg>/)?.[0] || '';
  };
  const firstRender = getMonster('資料結構 第二章');
  const sameLecture = getMonster('資料結構 第二章','another-boss-id');
  const otherLecture = getMonster('經濟學 第三章');
  assert.equal(firstRender, sameLecture);
  assert.notEqual(firstRender, otherLecture);

  const injured = structuredClone(demoData);
  const injuredBoss = injured.bossBattles.find((boss) => boss.id === 'boss-demo-data-structures');
  for (const cardId of injuredBoss.cardIds.filter((id) => id !== 'analogy-demo-graph')) injuredBoss.hits[cardId] = ['2026-12-02','2026-12-03'];
  const injuredHtml = renderApp({ page:'bosses', data:injured, now });
  assert.match(injuredHtml,/data-mood="critical"/);
  assert.match(injuredHtml,/boss-monster-cracks/);
});

test('Boss victory uses a full-screen celebration with battle statistics and reward', () => {
  const victoryData = structuredClone(data);
  const boss = victoryData.bossBattles.find((item) => item.id === 'boss-demo-data-structures');
  boss.createdAt = '2026-12-01T05:00:00.000Z';
  boss.defeatedAt = '2026-12-04T05:00:00.000Z';
  boss.status = 'defeated';
  boss.rewardXp = 75;
  boss.hits = Object.fromEntries(boss.cardIds.map((cardId) => [cardId,['2026-12-02','2026-12-04']]));
  boss.totalAttacks = 7;
  boss.forgottenCounts = { 'analogy-demo-array':2, 'analogy-demo-stack':1 };
  for (const card of victoryData.analogies.filter((item) => boss.cardIds.includes(item.id))) card.status = 'verified';
  boss.attackLog = [
    { analogyId:'analogy-demo-array', rating:'forgotten', damage:0 },
    { analogyId:'analogy-demo-array', rating:'forgotten', damage:0 },
    { analogyId:'analogy-demo-stack', rating:'forgotten', damage:0 },
    { analogyId:'analogy-demo-array', rating:'remembered', damage:1 },
    { analogyId:'analogy-demo-array', rating:'remembered', damage:1 },
    { analogyId:'analogy-demo-stack', rating:'remembered', damage:1 },
    { analogyId:'analogy-demo-tree', rating:'remembered', damage:1 },
  ];
  const html = renderModal({ type:'boss-attack-summary', status:'defeated', bossId:boss.id, rewardXp:75 },victoryData);
  assert.match(html,/class="boss-victory-backdrop"/);
  assert.match(html,/討伐成功/);
  assert.match(html,/4 天/);
  assert.match(html,/10 次/);
  assert.match(html,/5 張/);
  assert.match(html,/陣列（Array） · 忘了 2 次/);
  assert.match(html,/\+75 XP/);
  assert.match(html,/資料結構第二章期中考 討伐者/);
  assert.match(html,/data-action="equip-boss-title"/);
});

test('onboarding earns first XP before optional analogy cards in Google and demo modes', () => {
  const emptyGoogle = {
    ...structuredClone(data),
    profile: { ...data.profile, onboardingDismissedAt: '' },
    attributes: [], skills: [], analogies: [], quests: [], activityLogs: [], dailyProgress: {},
  };
  const onboarding = renderApp({ page: 'today', data: emptyGoogle, now, isGoogleUser: true });
  assert.match(onboarding, /class="onboarding-card/);
  assert.match(onboarding, /建立第一項技能/);
  assert.match(onboarding, /建立第一個任務/);
  assert.match(onboarding, /完成練習，獲得 XP/);
  assert.match(onboarding, /選做：建立一張類比卡/);
  assert.match(onboarding, /日常練習不需要類比卡/);
  assert.match(onboarding, /data-action="onboarding-create-skill"/);
  assert.match(onboarding, /data-action="onboarding-first-practice"/);
  assert.match(onboarding, /data-action="onboarding-create-analogy"/);
  assert.doesNotMatch(onboarding, /class="demo-guide"/);
  const readyForFirstPractice = {
    ...emptyGoogle,
    attributes: [{ id: 'first-area', name: 'Learning', archived: false }],
    skills: [{ id: 'first-skill', attributeId: 'first-area', name: 'Basics', totalXp: 0, archived: false }],
    quests: [{ id: 'first-task', skillId: 'first-skill', title: 'Try a short session', status: 'todo' }],
  };
  const readyHtml = renderApp({ page: 'today', data: readyForFirstPractice, now, isGoogleUser: true });
  assert.match(readyHtml, /data-action="onboarding-first-practice"[^>]*>記錄第一段練習/);
  assert.match(readyHtml, /data-action="onboarding-create-analogy"[^>]*>產生 AI 類比草稿/);
  const demoOnboarding = renderApp({ page: 'today', data, now });
  assert.doesNotMatch(demoOnboarding, /class="onboarding-card/);
  assert.doesNotMatch(demoOnboarding, /你已完成初次起步/);
  assert.match(demoOnboarding, /class="demo-guide"/);

  const dismissed = { ...emptyGoogle, profile: { ...emptyGoogle.profile, onboardingDismissedAt: now.toISOString() } };
  assert.doesNotMatch(renderApp({ page: 'today', data: dismissed, now, isGoogleUser: true }), /class="onboarding-card/);

  const settings = renderApp({ page: 'settings', data: dismissed, now, isGoogleUser: true });
  assert.match(settings, /data-action="restart-onboarding"/);
  assert.match(settings, /重新顯示新手引導/);
  const demoSettings = renderApp({ page:'settings', data:emptyGoogle, now });
  assert.doesNotMatch(demoSettings,/data-action="restart-onboarding"/);
  assert.match(demoSettings,/新手引導會在使用 Google 帳號登入後出現。/);
  const englishDemoSettings = renderApp({ page:'settings', data:emptyGoogle, now, uiPreferences:{theme:'light',language:'en'} });
  assert.match(englishDemoSettings,/The onboarding guide appears after you sign in with a Google account\./);
  assert.doesNotMatch(englishDemoSettings,/data-action="restart-onboarding"/);
  assert.equal(canRestartOnboarding(false),false);
  assert.equal(canRestartOnboarding(true),true);
});

test('empty account today page gives a short setup path and restores the regular dashboard after a skill exists', () => {
  const empty = {
    ...structuredClone(data),
    profile:{...data.profile,onboardingDismissedAt:''},
    attributes:[],skills:[],quests:[],activityLogs:[],analogies:[],bossBattles:[],
  };
  const noArea=renderApp({page:'today',data:empty,now,reminderVisible:true});
  assert.equal((noArea.match(/class="[^"]*start-using-card/g)||[]).length,1);
  assert.match(noArea,/class="panel start-using-card"[\s\S]*?<h2>開始使用<\/h2>[\s\S]*?完成以下三步，就能開始安排練習。/);
  assert.match(noArea,/data-action="start-setup-area"[^>]*>.*?從建立第一個領域開始/s);
  assert.match(noArea,/<button class="button button-primary"[^>]*data-action="start-setup-area"/);
  assert.match(noArea,/class="player-level-card"/);
  assert.match(noArea,/連續練習/);
  for(const hidden of ['alternative-grid','recent-panel','skill-overview','analogy-spotlight','boss-dashboard']) assert.doesNotMatch(noArea,new RegExp(`class="[^"]*${hidden}`));
  assert.doesNotMatch(noArea,/class="demo-guide"|data-action="new-quest"/);
  assert.doesNotMatch(noArea,/class="reminder-banner"/);

  const oneArea={...empty,attributes:[{id:'setup-area',name:'Programming',archived:false}]};
  const areaHtml=renderApp({page:'today',data:oneArea,now});
  assert.match(areaHtml,/建立一個領域/);
  assert.match(areaHtml,/data-action="start-setup-skill"[^>]*>.*?新增第一項技能/s);
  assert.doesNotMatch(areaHtml,/data-action="start-setup-area"/);

  const oneSkill={...oneArea,skills:[{id:'setup-skill',attributeId:'setup-area',name:'JavaScript',archived:false,totalXp:0}],quests:[]};
  const skillHtml=renderApp({page:'today',data:oneSkill,now});
  assert.doesNotMatch(skillHtml,/class="start-using-card"/);
  assert.match(skillHtml,/今天值得做什麼/);
  assert.match(skillHtml,/data-action="new-quest"[^>]*>.*?建立任務/s);

  const googleHtml=renderApp({page:'today',data:empty,now,isGoogleUser:true});
  assert.match(googleHtml,/class="onboarding-card/);
  assert.equal((googleHtml.match(/data-action="open-direction-finder"/g)||[]).length,1);
  assert.match(googleHtml,/class="onboarding-card[\s\S]*?data-action="open-direction-finder"/);
  assert.doesNotMatch(googleHtml,/class="start-using-card"/);
  assert.doesNotMatch(googleHtml,/alternative-grid|recent-panel|skill-overview|analogy-spotlight/);
  assert.match(googleHtml,/class="player-level-card"/);

  const englishSetup=renderApp({page:'today',data:empty,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(englishSetup,/Get started/);
  assert.match(englishSetup,/Start by creating your first subject area/);
  assert.match(englishSetup,/Add a skill under the subject area/);
  assert.doesNotMatch(englishSetup,/建立一個領域|從建立第一個領域開始/);

  const googleOffline=renderApp({page:'today',data:empty,now,isGoogleUser:true,aiAvailable:false,uiPreferences:{theme:'system',language:'en'}});
  assert.equal((googleOffline.match(/data-action="open-direction-finder"/g)||[]).length,1);
  assert.match(googleOffline,/data-action="open-direction-finder"[^>]*disabled/);
  assert.match(googleOffline,/Connect to the internet to use AI suggestions\./);
});

test('unresolved Google sync conflicts keep a visible banner and paused account labels',()=>{
  const paused=renderApp({page:'settings',data:structuredClone(data),now,isGoogleUser:true,cloudSyncStatus:'conflict',cloudSyncMessage:'sync paused'});
  assert.match(paused,/role="alert" class="sync-conflict-banner"|class="sync-conflict-banner" role="alert"/);
  assert.match(paused,/Cloud sync is paused|雲端同步已暫停/);
  assert.match(paused,/data-action="open-sync-conflict"/);
  assert.match(paused,/Google 帳號 · 同步暫停/);
  assert.doesNotMatch(paused,/Google 帳號 · Firestore 同步/);
});

test('archived skills keep due reviews and active Boss visible while the recommendation becomes setup guidance', () => {
  const archivedSkills={...structuredClone(data),skills:data.skills.map((skill)=>({...skill,archived:true}))};
  const html=renderApp({page:'today',data:archivedSkills,now});
  assert.match(html,/考前頭目/);
  assert.match(html,/今日類比複習 · 共 6 張到期/);
  assert.match(html,/class="panel start-using-card"/);
  assert.match(html,/<h2>追蹤練習與 XP（選用）<\/h2>/);
  assert.match(html,/你已經可以用類比卡、講義測驗和 Boss 準備考試。想記錄練習時數、累積技能 XP 和等級，可以再建立技能與任務。/);
  assert.match(html,/你的技能都已封存，可以到技能樹重新啟用，或新增一項技能。/);
  assert.match(html,/<a href="#\/skills">前往技能樹<\/a>/);
  assert.match(html,/<button class="button button-secondary"[^>]*data-action="start-setup-skill"/);
  assert.match(html,/class="panel recent-panel"/);
  assert.doesNotMatch(html,/class="alternative-grid"/);

  const english=renderApp({page:'today',data:archivedSkills,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(english,/<h2>Track practice and XP \(optional\)<\/h2>/);
  assert.match(english,/You can already study with analogy cards, lecture quizzes and Bosses\. Create a skill and tasks if you also want to log practice time and earn skill XP and levels\./);
  assert.match(english,/All your skills are archived\. Re-enable one from the skill tree or add a new skill\./);
  assert.match(english,/<button class="button button-secondary"[^>]*data-action="start-setup-skill"/);

  const onlyCard={...structuredClone(data),attributes:[],skills:[],bossBattles:[],activityLogs:[],quizSets:[]};
  const cardOnlyHtml=renderApp({page:'today',data:onlyCard,now});
  assert.match(cardOnlyHtml,/今日類比複習/);
  assert.match(cardOnlyHtml,/class="panel start-using-card"/);
  assert.match(cardOnlyHtml,/<h2>追蹤練習與 XP（選用）<\/h2>/);
  assert.match(cardOnlyHtml,/你已經可以用類比卡/);
  assert.match(cardOnlyHtml,/<button class="button button-secondary"[^>]*data-action="start-setup-area"/);
  assert.doesNotMatch(cardOnlyHtml,/class="alternative-grid"/);
});

test('weekly review distinguishes no skills, active skills, and skills without recent practice', () => {
  const empty={...structuredClone(data),skills:[],activityLogs:[]};
  const emptyHtml=renderApp({page:'history',data:empty,now});
  assert.match(emptyHtml,/還沒有技能。 <a href="#\/skills">前往技能樹<\/a>/);
  assert.doesNotMatch(emptyHtml,/所有技能上週都有活動。/);
  const emptyEnglish=renderApp({page:'history',data:empty,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(emptyEnglish,/No skills yet\./);

  const baseSkill=data.skills.find((skill)=>!skill.archived);
  const skillData={...structuredClone(data),skills:[{...baseSkill,id:'weekly-skill',name:'Weekly skill',archived:false}],activityLogs:[]};
  const withoutPractice=renderApp({page:'history',data:skillData,now});
  assert.match(withoutPractice,/上週還沒有練習紀錄。/);
  assert.match(withoutPractice,/<li>Weekly skill<\/li>/);
  assert.doesNotMatch(withoutPractice,/還沒有技能。/);

  const withActivity={...skillData,activityLogs:[{id:'weekly-log',skillId:'weekly-skill',localDate:'2026-11-27',createdAt:'2026-11-27T12:00:00.000Z',durationMin:10,xpGained:8}]};
  const activeHtml=renderApp({page:'history',data:withActivity,now});
  assert.match(activeHtml,/<li>Weekly skill <b>\+8 XP<\/b><\/li>/);
  assert.match(activeHtml,/所有技能上週都有活動。/);
});

test('daily reminder and test notification descriptions match their actual behavior in Chinese and English', () => {
  const reminderData={...structuredClone(data),profile:{...data.profile,reminderEnabled:true,reminderTime:'20:00'}};
  const todayHtml=renderApp({page:'today',data:reminderData,now});
  assert.match(todayHtml,/每天 20:00 起，打開喻見的今日頁時會顯示站內提醒；網頁沒開時不會通知。/);
  const settingsHtml=renderApp({page:'settings',data:reminderData,now});
  assert.match(settingsHtml,/name="reminderTime"[^>]*value="20:00"/);
  assert.match(settingsHtml,/每天 20:00 起，打開喻見的今日頁時會顯示站內提醒；網頁沒開時不會通知。/);
  assert.match(settingsHtml,/「測試通知」會在允許通知權限後立即送出瀏覽器通知；每日提醒不會在網站關閉時推播。/);
  const englishSettings=renderApp({page:'settings',data:reminderData,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(englishSettings,/From 20:00 each day, an in-app reminder appears when you open Yujian’s Today page\. There is no notification while the site is closed\./);
  assert.match(englishSettings,/“Test notification” requests permission and immediately sends a browser notification\. Daily reminders are not pushed while the site is closed\./);
});

test('modal views cover task, skill, attribute, AI, analogy, activity and record details', () => {
  const modals = [
    { type: 'quest' },
    { type: 'skill' },
    { type: 'attribute' },
    { type: 'ai' },
    { type: 'analogy' },
    { type: 'activity', questId: 'quest-login-model', markComplete: true },
    { type: 'skill-detail', item: data.skills[0] },
    { type: 'log-detail', item: data.activityLogs[0] },
    { type: 'confirm', title: '確認', message: '請確認。' },
  ];
  for (const modal of modals) {
    const html = renderModal(modal, data);
    assert.match(html, /role="dialog"/);
    assert.doesNotMatch(html, /undefined/);
  }
});

test('analogy editor lets existing cards join a lecture chapter group', () => {
  const html=renderModal({type:'analogy',item:{id:'old-card',concept:'Queue',sourceLecture:'Chapter 1.pdf',status:'verified'}},data,'en');
  assert.match(html,/Lecture \/ chapter \(optional\)/);
  assert.match(html,/name="sourceLecture"[^>]*value="Chapter 1\.pdf"/);
});

test('lecture filters keep full lecture names and expose the quiz entry point', () => {
  const lecture='資料結構 第一章 Queue 與 Stack';
  const card={...data.analogies.find((item)=>item.status==='verified'),id:'lecture-filter-card',concept:'Queue filtered card',sourceLecture:lecture,nextReviewAt:'2026-12-14'};
  const html=renderApp({page:'analogies',data:{...data,analogies:[card]},filters:{analogyLecture:lecture},now});
  assert.match(html,new RegExp(`<option value="${lecture}" selected>${lecture}</option>`));
  assert.match(html,/Queue filtered card/);
  assert.match(html,/data-action="quiz-lecture-cards"/);
  assert.match(html,/下次複習日：2026-12-14/);
});

test('both lecture pages share one import entry and quiz page merges local, card, and quiz lecture sources', () => {
  const lecture='資料結構第一章';
  const file={id:'local-lecture',fileName:'chapter.md',lectureName:lecture,size:120,savedAt:'2026-12-11T00:00:00Z',mimeType:'text/markdown',conceptCache:{concepts:[{concept:'Queue'}]}};
  const cards=[{...data.analogies[0],id:'lecture-card',concept:'Queue',sourceLecture:lecture,status:'verified'}];
  const quiz={id:'quiz-only',title:'離散數學',sourceLecture:'離散數學第二章',sourceType:'cards',sourceFileId:'',sourceCardIds:[],questions:[],attempts:[]};
  const analogyHtml=renderApp({page:'analogies',data:{...data,analogies:cards},lectureFiles:[file],now});
  assert.match(analogyHtml,/data-action="choose-study-file"[^>]*data-origin="analogies"/);
  assert.match(analogyHtml,/從已匯入講義建立卡片/);
  assert.match(analogyHtml,/data-action="extract-saved-lecture" data-id="local-lecture"/);
  assert.match(analogyHtml,/data-study-file/);

  const quizHtml=renderApp({page:'quizzes',data:{...data,analogies:cards,quizSets:[quiz]},lectureFiles:[file],now});
  assert.match(quizHtml,/data-action="choose-study-file"[^>]*data-origin="quizzes"/);
  assert.match(quizHtml,/data-study-file/);
  assert.match(quizHtml,/data-action="quiz-library-original" data-id="local-lecture"/);
  assert.match(quizHtml,/data-action="quiz-library-cards" data-lecture="資料結構第一章"/);
  assert.match(quizHtml,/有原文（這台裝置）/);
  assert.match(quizHtml,/只有測驗題組（無原文）/);
  assert.match(quizHtml,/離散數學第二章/);
  const noOriginalAnalogy=renderApp({page:'analogies',data:{...data,analogies:[{...cards[0],sourceLecture:'Chapter Without File'}]},lectureFiles:[],now});
  assert.match(noOriginalAnalogy,/這台裝置沒有原文/);
  assert.match(noOriginalAnalogy,/data-action="reimport-lecture-original" data-origin="analogies" data-lecture="Chapter Without File"/);
});

test('quiz card counts separate ready cards from drafts and disable card quizzes when only drafts remain', () => {
  const lecture='Chapter Drafts';
  const cards=[{...data.analogies[0],id:'draft-only',sourceLecture:lecture,status:'draft'}];
  const html=renderQuizPage({...data,analogies:cards,quizSets:[]},now,[],'en');
  assert.match(html,/0 quiz-ready cards \(plus 1 draft\)/);
  assert.match(html,/No organized or verified cards are available for quizzes\./);
  assert.match(html,/<button type="button" class="button button-secondary" disabled>Create quiz from cards<\/button>/);
});

test('lecture import offers extraction, quiz generation, and save-only choices; manager supports rename and delete', () => {
  const file={id:'local-lecture',fileName:'chapter.md',lectureName:'資料結構第一章',size:120,savedAt:'2026-12-11T00:00:00Z'};
  const choice=renderModal({type:'lecture-import-choice',fileName:file.fileName,lectureName:file.lectureName,saved:true,defaultAction:'quiz'},data);
  assert.match(choice,/data-action="lecture-import-extract"/);
  assert.match(choice,/data-action="lecture-import-quiz"/);
  assert.match(choice,/data-action="lecture-import-save-only"/);

  const manager=renderModal({type:'lecture-library-manager'},data,'zh-TW',[file]);
  assert.match(manager,/data-action="rename-lecture-file" data-id="local-lecture"/);
  assert.match(manager,/data-action="delete-lecture-file" data-id="local-lecture"/);
  const rename=renderModal({type:'rename-lecture-file',id:file.id,oldName:file.lectureName,fileName:file.fileName},data);
  assert.match(rename,/name="updateReferences" checked/);
  assert.match(rename,/一併更新相關卡片與題組名稱/);
  const confirmation=renderModal({type:'confirm',title:'刪除本機講義原文？',message:'類比卡與題組會保留，但之後無法用原文重新出題或擷取。',operation:{type:'delete-lecture-file'}},data);
  assert.match(confirmation,/類比卡與題組會保留/);
});

test('analogy detail displays its next review date and unlinked cards offer available skills for verification', () => {
  const card={...data.analogies.find((item)=>item.status==='verified'),id:'unlinked-card',concept:'Unlinked card',skillIds:[],nextReviewAt:'2026-12-14'};
  const detail=renderModal({type:'analogy-view',item:card},data);
  assert.match(detail,/下次複習日：2026-12-14/);

  const activity=renderModal({type:'activity',analogyId:card.id}, {...data,analogies:[...data.analogies,card]});
  const availableSkill=getAvailableSkills(data)[0];
  assert.ok(availableSkill);
  assert.match(activity,new RegExp(`<option value="${availableSkill.id}"`));
  assert.match(activity,/這張卡尚未關聯技能/);
});

test('quiz settings keep chosen options and show a recoverable generation error', () => {
  const settings=renderModal({type:'quiz-settings',sourceType:'cards',lectureName:'第一章',items:[{concept:'Queue'}],selectedItemIds:['Queue'],questionCount:5,questionTypes:['true-false'],difficulty:'challenge',quizError:'Gemini 忙碌，請稍後再試。'},data);
  assert.match(settings,/name="questionCount"><option value="5" selected/);
  assert.match(settings,/value="challenge" selected/);
  assert.match(settings,/name="questionTypes" value="true-false" checked/);
  assert.match(settings,/role="alert">Gemini 忙碌，請稍後再試/);
});

test('skill creation can preselect its parent attribute and archive actions expose current state', () => {
  const skillHtml = renderModal({ type: 'skill', attributeId: 'attr-analysis' }, data);
  assert.match(skillHtml, /<option value="attr-analysis" selected>/);

  const archivedData = structuredClone(data);
  archivedData.attributes.find((item) => item.id === 'attr-analysis').archived = true;
  archivedData.skills.find((item) => item.id === 'skill-system-analysis').archived = true;
  const html = renderApp({ page: 'skills', data: archivedData, now, filters: { showArchivedSkills: true } });
  assert.match(html, /data-action="toggle-attribute" data-id="attr-analysis" data-archived="true"/);
  assert.match(html, /data-action="toggle-skill" data-id="skill-system-analysis" data-archived="true"/);
  assert.match(html, /data-action="toggle-skill" data-id="skill-js" data-archived="false"/);
});

test('task and skill forms guide new accounts to create their required setup first', () => {
  const emptySetup = structuredClone(data);
  emptySetup.attributes = [];
  emptySetup.skills = [];

  const quest = renderModal({ type: 'quest', item: null }, emptySetup, 'en');
  assert.match(quest, /Create a skill before adding a task\./);
  assert.match(quest, /data-action="create-required-skill"/);

  const skill = renderModal({ type: 'skill' }, emptySetup, 'en');
  assert.match(skill, /Create an area before adding a skill\./);
  assert.match(skill, /data-action="new-attribute"/);
});

test('sync conflict dialog counts the latest local state instead of its opening snapshot', () => {
  const latestLocal = structuredClone(data);
  latestLocal.analogies.push({ id: 'new-local-card' });
  const html = renderModal({
    type: 'sync-conflict',
    localState: { analogies: [] },
    remoteState: { analogies: [{ id: 'cloud-card' }] },
  }, latestLocal);
  const currentCount = ['attributes', 'skills', 'analogies', 'quests', 'activityLogs', 'bossBattles']
    .reduce((sum, key) => sum + (latestLocal[key] || []).length, 0);
  assert.match(html, new RegExp(`這台裝置</strong><span>${currentCount} 筆資料`));
});

test('sync conflict dialog names items that differ between device and cloud', () => {
  const local = { attributes:[], skills:[], analogies:[{ id:'local-card', concept:'這台裝置離線的修改' }, { id:'same-card', concept:'佇列', summary:'本機摘要', memoryHook:'本機記憶句', selfCheckQuestion:'本機問題' }], quests:[], activityLogs:[], bossBattles:[], dailyProgress:{} };
  const remote = { attributes:[], skills:[], analogies:[{ id:'cloud-card', concept:'另一台裝置的修改' }, { id:'same-card', concept:'佇列', summary:'雲端摘要', memoryHook:'雲端記憶句', selfCheckQuestion:'雲端問題' }], quests:[], activityLogs:[], bossBattles:[], dailyProgress:{} };
  const html = renderModal({ type:'sync-conflict', remoteState:remote }, local);
  assert.match(html, /這台裝置離線的修改/);
  assert.match(html, /另一台裝置的修改/);
  assert.match(html, /概念摘要/);
  assert.match(html, /記憶句/);
  assert.match(html, /自我檢查問題/);
  assert.match(html, /sync-conflict-differences/);
});

test('sync conflict dialog recommends the populated side when the other side is empty', () => {
  const blank = { attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], dailyProgress:{} };
  const cloud = { ...blank, analogies:[{ id:'cloud-card', concept:'雲端資料' }] };
  const html = renderModal({ type:'sync-conflict', remoteState:cloud }, blank);
  assert.match(html, /使用雲端資料（建議）/);
  assert.match(html, /data-action="resolve-sync-device"/);
  assert.match(html, /若一邊沒有學習紀錄，建議保留有資料的一邊/);
});

test('profile key order alone does not show a sync conflict difference', () => {
  const local = {
    attributes:[], skills:[], analogies:[], quests:[], activityLogs:[], bossBattles:[], dailyProgress:{},
    profile:{ xpRules:{ activity:10, review:5 }, decayDefaults:{ graceDays:3, decayRate:0.1 } },
  };
  const remote = {
    ...local,
    profile:{ decayDefaults:{ decayRate:0.1, graceDays:3 }, xpRules:{ review:5, activity:10 } },
  };
  const html = renderModal({ type:'sync-conflict', remoteState:remote }, local);
  assert.doesNotMatch(html, /個人設定有修改/);
});

test('analogy cards in active or retreated Boss rosters show a disabled archive control', () => {
  const battleData = structuredClone(data);
  const card = battleData.analogies.find((item) => item.status !== 'archived');
  battleData.bossBattles = [{ id:'boss-resumable', status:'retreated', cardIds:[card.id] }];
  const html = renderApp({ page:'analogies', data:battleData });
  assert.match(html, /Boss 戰名單中/);
  assert.match(html, /Boss 戰名單中的卡片無法封存/);
  assert.match(html, /<button class="icon-button" type="button"[^>]*disabled>/);
  assert.doesNotMatch(html, new RegExp(`data-action="archive-analogy" data-id="${card.id}"`));
});

test('Google settings expose downloadable and restorable sync backups', () => {
  const html = renderApp({
    page:'settings', data, isGoogleUser:true, cloudSyncStatus:'synced',
    syncBackups:[{ side:'device', savedAt:'2026-12-08T12:00:00.000Z' }, { side:'cloud', savedAt:'2026-12-08T12:01:00.000Z' }],
  });
  assert.match(html, /同步備份/);
  assert.match(html, /衝突時的本機資料/);
  assert.match(html, /data-action="download-sync-backup" data-id="device"/);
  assert.match(html, /data-action="restore-sync-backup" data-id="cloud"/);
});

test('skill tree shows locked advanced skills as buds and only offers them after unlock', () => {
  const progression = structuredClone(data);
  progression.skills.push({
    id: 'skill-react', attributeId: 'attr-programming', name: 'React', description: '', totalXp: 0,
    prerequisiteSkillId: 'skill-js', unlockRequiredLevel: 5, decayDays: 14, archived: false,
    lastActiveAt: '', activityScore: 100, activityStatus: 'active',
  });

  const lockedTree = renderApp({ page: 'skills', data: progression, now });
  assert.match(lockedTree, /class="skill-tree-leaf is-locked"/);
  assert.match(lockedTree, /JavaScript Lv\. 3 \/ 5/);
  assert.doesNotMatch(renderModal({ type: 'quest', item: null }, progression), /value="skill-react"/);

  progression.skills.find((skill) => skill.id === 'skill-js').totalXp = 1000;
  assert.match(renderModal({ type: 'quest', item: null }, progression), /value="skill-react"/);
});

test('activity form follows required-field rules and supports a custom verification method', () => {
  const html = renderModal({ type: 'activity', questId: 'quest-login-model' }, data);
  assert.match(html, /name="durationMin"[^>]*required[^>]*max="600"/);
  assert.match(html, /data-xp-preview/);
  assert.match(html, /填入分鐘數後，這裡會即時顯示 XP 預估/);
  assert.match(html, /name="result"/);
  assert.doesNotMatch(html, /name="result"[^>]*required/);
  assert.match(html, /name="useAnalogy"/);
  assert.match(html, /data-analogy-options hidden/);
  assert.match(html, /data-verification-custom hidden/);
  assert.match(html, /name="verificationTypeOther"[^>]*disabled/);
  assert.match(html, /name="verificationEvidence"/);
  assert.match(html, /驗證方式/);
  assert.match(html, /關聯類比卡/);
  assert.match(html, /這次完成了這項任務/);
  assert.match(html, /name="markComplete" value="true"/);
  const completionOption = html.match(/<input type="checkbox" name="markComplete"[^>]*>/)?.[0] || '';
  assert.ok(completionOption);
  assert.doesNotMatch(completionOption, /checked/);
  assert.doesNotMatch(html, /name="analogyId" required/);
  assert.doesNotMatch(html, /name="verificationEvidence"[^>]*required/);
  assert.doesNotMatch(html, /記錄並完成任務/);
});

test('open tasks provide distinct actions for logging a session and completing the task', () => {
  const html = renderApp({ page: 'tasks', data, now });
  assert.match(html, /data-action="start-quest"[^>]*data-id="quest-login-model"[^>]*>.*?記錄練習/);
  assert.match(html, /data-action="complete-quest"[^>]*data-id="quest-login-model"[^>]*>.*?完成任務/);
});

test('latest activity details offer safe undo and show repeat-task XP reductions', () => {
  const latestData = structuredClone(data);
  const log = { ...structuredClone(latestData.activityLogs[0]), id: 'log-undoable', xpBreakdown: { baseXp: 10, repeatTaskReduction: -5 }, undoSnapshot: {} };
  latestData.activityLogs.unshift(log);
  const html = renderModal({ type: 'log-detail', item: log }, latestData);
  assert.match(html, /data-action="undo-log" data-id="log-undoable"/);
  assert.match(html, /同任務當日遞減/);
  assert.match(html, /-5 XP/);
});

test('settings expose the base XP time block and explain repeat-task reductions', () => {
  const html = renderApp({ page: 'settings', data, now });
  assert.match(html, /name="baseXpBlockMinutes"/);
  assert.match(html, /name="dailyXpSoftCap"/);
  assert.match(html, /超出上限後按設定比例計算：50%/);
  assert.match(html, /單筆基礎 XP 上限段數/);
  assert.match(html, /難度加成從 25 分鐘起計/);
  assert.match(html, /50 分鐘、中等難度/);
  assert.match(html, /29 XP/);
  assert.match(html, /<details class="advanced-settings">/);
  assert.match(html, /Africa\/Abidjan/);
});

test('settings list practice, lecture quiz, and Boss XP rules in order and link to the expanded XP section', () => {
  const html = renderApp({ page:'settings', data, now, settingsSection:'xp-rules' });
  const practice = html.indexOf('練習 XP');
  const quiz = html.indexOf('講義測驗 XP');
  const boss = html.indexOf('Boss 戰獎勵');
  assert.ok(practice >= 0 && practice < quiz && quiz < boss);
  assert.match(html, /<details class="advanced-settings" open>/);
  assert.match(html, /<h2 id="xp-rules">XP 規則<\/h2>/);
  assert.match(html, /href="#\/settings\?section=xp-rules"/);

  const descriptions = buildXpRuleDescriptions();
  assert.match(descriptions.quizExamples, /4\/5（80%）= 10 \+ 8 = 18 XP；全錯 = 5 XP/);
  assert.match(descriptions.bossReward, /6 張已驗證卡 = 80 XP/);
  assert.equal(calculateQuizXp({ accuracy:0.8 }).xpGained, 18);
  assert.equal(calculateQuizXp({ accuracy:0 }).xpGained, 5);
  assert.equal(calculateBossBattleRewardXp(6), 80);
});

test('XP rule descriptions interpolate injected constants and calculated examples', () => {
  const descriptions = buildXpRuleDescriptions({
    xpRules:{dailyXpSoftCap:240,dailyXpOverCapMultiplier:0.25},
    quizConstants:{ threshold:0.55, base:22, lowBase:9, accuracyMax:15 },
    bossConstants:{ cardHp:3, reviewDays:4, base:70, perVerifiedCard:8, exampleCards:6 },
    calculateQuiz:({ accuracy }) => ({ xpGained:accuracy ? 49 : 9 }),
    calculateBossReward:(cards,{ baseXp, xpPerVerifiedCard }) => baseXp + cards * xpPerVerifiedCard,
  });
  assert.match(descriptions.quizFormula, /55%.*22 XP.*9 XP.*15/);
  assert.match(descriptions.quizExamples, /22 \+ 12 = 49 XP；全錯 = 9 XP/);
  assert.match(descriptions.quizSoftCap, /目前 240 XP.*25%/);
  assert.match(descriptions.bossHealth, /3 點護甲.*4 個不同日期/);
  assert.match(descriptions.bossReward, /基本 70 XP \+ 每張已驗證卡 8 XP.*6 張已驗證卡 = 118 XP/);
});

test('settings XP soft-cap explanation reflects the current profile cap and multiplier', () => {
  const configuredData={
    ...data,
    profile:{...data.profile,xpRules:{...data.profile.xpRules,dailyXpSoftCap:300,dailyXpOverCapMultiplier:0.2}},
  };
  const html=renderApp({page:'settings',data:configuredData,now});
  assert.match(html,/講義測驗與練習共用每日 XP 軟上限（目前 300 XP），超過後按 20% 計算。/);
  const englishHtml=renderApp({page:'settings',data:configuredData,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(englishHtml,/Lecture quizzes and practice share the daily XP soft cap \(currently 300 XP\); XP above it is calculated at 20%\./);
});

test('task forms constrain base XP and prevent newly created tasks from using past due dates', () => {
  const modal=renderModal({type:'quest',item:{id:'legacy-task',title:'Legacy',skillId:data.skills[0].id,baseXp:100000,difficulty:'easy'}},data);
  assert.match(modal,/name="baseXp" required min="0" max="50" step="1" value="50"/);
  assert.match(modal,/此任務的基礎 XP 超過上限，練習時會以 50 計算；請調整後保存/);
  const createModal=renderModal({type:'quest',item:null},data);
  assert.match(createModal,/name="dueAt" value="" min="\d{4}-\d{2}-\d{2}"/);
});

test('settings apply shared min and max limits to every XP rule input', () => {
  const html=renderApp({page:'settings',data,now});
  for(const name of ['baseXp','baseXpBlockMinutes','baseXpBlockCap','durationStepMinutes','durationStepXp','durationCap','dailyXpSoftCap','dailyXpOverCapMultiplier','streakBonusPerDay','streakBonusCap','analogyVerificationXp','levelStepXp','easyBonus','mediumBonus','hardBonus']) {
    assert.match(html,new RegExp(`name="${name}"[^>]*min="[^"]+"[^>]*max="[^"]+"`),`${name} should have min/max`);
  }
  assert.match(html,/XP 規則欄位皆設有合理範圍限制/);
});

test('legacy XP settings render clamped values with field and form notices in Chinese and English', () => {
  const legacy=structuredClone(data);
  legacy.profile.xpRules.dailyXpSoftCap=2000;
  const html=renderApp({page:'settings',data:legacy,now});
  assert.match(html,/<input type="number" name="dailyXpSoftCap"[^>]*max="1000"[^>]*value="1000"/);
  assert.match(html,/原本的設定 2000 超出新的允許範圍（50–1000），目前以 1000 計算；保存設定後會更新為新值/);
  assert.match(html,/有 1 個 XP 設定超出新的允許範圍，已自動調整，保存後生效/);
  const english=renderApp({page:'settings',data:legacy,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(english,/The previous setting 2000 is outside the new allowed range \(50–1000\)\. It is currently treated as 1000/);
  assert.match(english,/1 XP setting is outside the new allowed ranges and has been adjusted/);
  assert.doesNotMatch(english,/原本的設定|允許範圍|有 1 個 XP 設定/);
});

test('English XP-adjustment import confirmation uses translated actions and preview content', () => {
  const html=renderModal({type:'confirm',title:'Import JSON backup?',message:'These XP values will be clamped to the allowed range: Daily XP soft cap: 2000 → 1000; Task “Chapter” base XP: 100000 → 50',operation:{type:'import-data'}},data,'en');
  assert.match(html,/Import JSON backup\?/);
  assert.match(html,/Daily XP soft cap: 2000 → 1000/);
  assert.match(html,/Task “Chapter” base XP: 100000 → 50/);
  assert.match(html,/data-action="close-modal">Cancel/);
  assert.match(html,/data-action="confirm-operation">Import/);
  assert.doesNotMatch(html,/[\u3400-\u9fff]/);
});

test('history heatmap includes an English scroll hint and comparison panel structure', () => {
  const html=renderApp({page:'history',data,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(html,/heatmap-scroll-hint/);
  assert.match(html,/Scroll sideways to see earlier activity/);
  assert.match(html,/<section class="panel review-comparison">/);
});

test('English XP rule subsection copy is fully English, with other locales falling back to English', () => {
  for (const language of ['en','ja']) {
    const descriptions = buildXpRuleDescriptions({ language });
    const copy = Object.values(descriptions).join(' ');
    assert.doesNotMatch(copy, /[\u3400-\u9fff]/);
  }
  const englishShell=renderApp({page:'today',data,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(englishShell,/<a href="#\/settings\?section=xp-rules">View all XP and activity rules<\/a>/);
});

test('analogy generator clearly asks for a knowledge point and familiar context elements', () => {
  const input = renderModal({ type: 'ai' }, data);
  assert.match(input, /想學習的知識點/);
  assert.match(input, /熟悉的情境與其中元素/);
  assert.match(input, /Firebase AI Logic 傳給 Google Gemini/);
  assert.match(input, /自我檢查批改會傳送題目、回答及參考答案/);

  const draft = createAnalogyDraft({
    concept: '奈許均衡',
    sourceContext: '籃球比賽，球員選擇傳球或投籃',
    generated: {
      summary: '其他參與者策略固定時，沒有單方面改變策略就能改善自身結果的狀態。',
      analogyText: '球員選擇傳球或投籃；在隊友與對手策略固定時，單獨改變若不能改善結果，就類似均衡。真實比賽與模型條件不同。',
      mapping: [
        { conceptElement: '參與者', familiarElement: '球員', relationship: '各自選擇行動。' },
        { conceptElement: '策略', familiarElement: '傳球或投籃', relationship: '是可選的行動方案。' },
      ],
      workedExample: '帶著情境走一次：\n1. 球員依局勢選擇傳球或投籃。\n2. 隊友與對手固定時，檢查自己改變是否更好。',
      confusionPoints: ['均衡不表示結果最好。'],
      selfCheckQuestion: '其他策略固定時，什麼情況下單獨改變會更好？',
      selfCheckAnswer: '如果單獨改變策略能提高自己的結果，原策略組合就不是穩定狀態。',
      memoryHook: '別人不動時，自己單改也沒有好處。',
      limitations: ['真實比賽的規則比簡化模型複雜。'],
      tags: ['賽局理論'],
    },
  });
  const editor = renderModal({ type: 'analogy', item: draft }, data);
  assert.match(editor, /Gemini 已分析知識點/);
  assert.match(editor, /先釐清知識點/);
  assert.match(editor, /用熟悉情境對比/);
  assert.match(editor, /逐項對照/);
  assert.match(editor, /帶例子走一次/);
  assert.match(editor, /換你想想/);
  assert.match(editor, /參考答案（閱讀時預設收合）/);
  assert.match(editor, /一句話記住/);
  assert.match(editor, /類比限制/);
  assert.match(editor, /知識點與情境元素對應/);

  const analogyData = structuredClone(data);
  analogyData.analogies.push(draft);
  const cardList = renderApp({ page: 'analogies', data: analogyData, now, filters: {} });
  assert.match(cardList, /帶例子練習與記憶提示/);
  assert.match(cardList, /data-action="view-analogy"/);
  const readOnly = renderModal({ type: 'analogy-view', item: draft }, analogyData);
  assert.match(readOnly, /看參考答案/);
  assert.doesNotMatch(readOnly, /name="selfCheckAnswer"/);
});

test('English analogy library translates the lecture extraction action', () => {
  const html = renderApp({ page:'analogies', data, now, uiPreferences:{ theme:'light', language:'en' } });
  assert.match(html, /Extract concepts from notes/);
  assert.doesNotMatch(html, /從講義擷取概念/);
});

test('analogy library filters cards by lecture and offers a chapter review queue', () => {
  const lectureData=structuredClone(data);
  lectureData.analogies[0].sourceLecture='Biology Chapter 1.pdf';
  lectureData.analogies[0].status='verified';
  lectureData.analogies[1].sourceLecture='Biology Chapter 1.pdf';
  lectureData.analogies[1].status='verified';
  const html=renderApp({page:'analogies',data:lectureData,now,filters:{analogyLecture:'Biology Chapter 1.pdf'},uiPreferences:{theme:'light',language:'en'}});
  assert.match(html,/name="lecture"/);
  assert.match(html,/Biology Chapter 1\.pdf/);
  assert.match(html,/data-action="start-lecture-review"/);
  assert.match(html,/Review this chapter/);
  assert.match(html,/data-action="view-analogy"/);
});

test('lecture concept review exposes editable summaries and explicit apply-to-all action', () => {
  const html = renderModal({
    type:'lecture-concepts', fileName:'notes.pdf', applyAllContext:'', skillId:data.skills[0].id, concepts:[
      { concept:'Opportunity cost', summary:'The value of the next best option given up.', evidence:'Page 2', familiarContext:'', selected:true },
      { concept:'Scarcity', summary:'Limited resources require choices.', evidence:'Limited resources require choices.', familiarContext:'', selected:true },
    ],
  }, data, 'en');
  assert.match(html, /Apply to all/);
  assert.match(html, /data-action="apply-study-context"/);
  assert.match(html, /data-study-skill/);
  assert.match(html, /Link a skill \(optional; applies to all drafts\)/);
  assert.match(html, new RegExp(`value="${data.skills[0].id}" selected`));
  assert.match(html, /data-study-summary="0"/);
  assert.match(html, /The value of the next best option given up\./);
  assert.match(html, /Page 2/);
  assert.equal((html.match(/Limited resources require choices\./g)||[]).length, 1);
});

test('duplicate extracted concepts are marked and unchecked by default', () => {
  const html=renderModal({type:'lecture-concepts',fileName:'notes.pdf',concepts:[{
    concept:'佇列 Queue',summary:'First in, first out.',evidence:'Page 1',familiarContext:'',selected:false,
  }]},data,'en');
  assert.match(html,/Existing card:/);
  assert.match(html,/Excluded by default/);
  assert.doesNotMatch(html,/data-study-selected="0" checked/);
});

test('chapter review progress and summary show completed recall count', () => {
  const progress=renderModal({type:'analogy-review',item:data.analogies[0],sessionProgress:{current:3,total:8}},data,'en');
  assert.match(progress,/Chapter card 3 of 8/);
  const summary=renderModal({type:'lecture-review-summary',lecture:'Biology Chapter 1.pdf',total:10,remembered:7,fuzzy:2,forgotten:1},data,'en');
  assert.match(summary,/Remembered 7 of 10 cards/);
  assert.match(summary,/Fuzzy: 2 · Forgotten: 1/);
});

test('lecture batch modal lists one-card retries and already-saved drafts', () => {
  const html = renderModal({
    type:'lecture-batch', fileName:'notes.pdf', running:false,
    progress:{ completed:2, total:3 }, saved:[{ key:'0', concept:'Queue', id:'analogy-1' }],
    concepts:[
      { key:'0', concept:'Queue', status:'saved' },
      { key:'1', concept:'Stack', status:'failed', message:'Temporary error' },
      { key:'2', concept:'Tree', status:'waiting' },
    ],
    failures:[{ key:'1', concept:'Stack', message:'Temporary error', summary:'LIFO', familiarContext:'Stack of plates', evidence:'Page 3' }],
  }, data, 'en');
  assert.match(html, /1 drafts saved/);
  assert.match(html, /Stack/);
  assert.match(html, /Retry this card/);
  assert.match(html, /End this batch/);
  assert.match(html, /data-action="end-lecture-batch"/);
  assert.match(html, /Continue 2 remaining/);
  assert.match(html, /data-action="resume-lecture-batch"/);
  assert.match(html, /data-action="retry-lecture-concept"/);
  assert.match(html, /data-action="view-lecture-drafts"/);
  assert.match(html, /Waiting/);
  assert.match(html, /Saved/);
  assert.match(html, /Failed/);
});

test('background lecture indicator reopens running or failed batches', () => {
  const running = renderLectureBatchIndicator({ running:true, progress:{completed:3,total:10}, failures:[] }, 'en');
  assert.match(running, /Study drafts: 3 \/ 10 complete/);
  assert.match(running, /data-action="open-lecture-batch"/);
  const failed = renderLectureBatchIndicator({ running:false, failures:[{},{}] }, 'en');
  assert.match(failed, /2 study drafts failed/);
  const interrupted = renderLectureBatchIndicator({ running:false, concepts:[{status:'waiting'},{status:'waiting'},{status:'saved'}], failures:[] }, 'en');
  assert.match(interrupted, /2 concepts unfinished · Click to resume/);
  assert.equal(renderLectureBatchIndicator({ running:false, failures:[] }, 'en'), '');
});

test('review outcomes show remembered, fuzzy, and forgotten self-rating counts', () => {
  const reviewData=structuredClone(data);
  reviewData.analogies[0].reviewStats={count:1,rememberedCount:0,ratingCounts:{total:1,remembered:0,fuzzy:1,forgotten:0}};
  const html=renderApp({page:'history',data:reviewData,now,uiPreferences:{theme:'light',language:'en'}});
  assert.match(html,/Remembered 0 · Fuzzy 1 · Forgot 0/);
  assert.match(html,/Spaced review comparison/);
  assert.match(html,/Spaced reviews \(2\+, 14 days apart\)/);
  assert.match(html,/No spaced review \(first rating after 14 days\)/);
});

test('task and activity history screens filter by skill, and history filters by date and task', () => {
  const tasks = renderApp({ page: 'tasks', data, now, filters: { taskScope: 'all', taskSkill: 'skill-system-analysis' } });
  assert.match(tasks, /完成登入流程資料模型/);
  assert.doesNotMatch(tasks, /整理演算法類比卡/);
  assert.match(tasks, /name="taskSkill"/);

  const history = renderApp({ page: 'history', data, now, filters: { historySkill: 'skill-data-structures', historyFrom: '2026-12-02', historyTo: '2026-12-02', historyQuest: 'quest-queue-card' } });
  assert.match(history, /seed-log-2/);
  assert.doesNotMatch(history, /seed-log-4/);
  assert.match(history, /name="historyFrom"/);
  assert.match(history, /name="historyQuest"/);
});

test('task-bound archived skills stay selected, task actions are visible, and archived history filters remain available', () => {
  const archived=structuredClone(data);
  archived.skills.find((skill)=>skill.id==='skill-data-structures').archived=true;
  archived.quests.find((quest)=>quest.id==='quest-queue-card').status='todo';
  const taskPage=renderApp({page:'tasks',data:archived,now});
  assert.match(taskPage,/技能已封存/);
  assert.match(taskPage,/data-action="edit-quest" data-id="quest-queue-card"/);
  assert.match(taskPage,/改選技能/);
  assert.match(taskPage,/data-action="reactivate-task-skill" data-id="skill-data-structures"/);
  const activity=renderModal({type:'activity',questId:'quest-queue-card',skillId:'skill-data-structures'},archived);
  assert.match(activity,/name="questId"[^>]*>[\s\S]*?<option value="quest-queue-card" selected>/);
  assert.match(activity,/option value="skill-data-structures" selected>資料結構（已封存）/);

  const historyData=structuredClone(archived);
  historyData.quests.find((quest)=>quest.id==='quest-queue-card').status='archived';
  const history=renderApp({page:'history',data:historyData,now,filters:{historySkill:'skill-data-structures',historyQuest:'quest-queue-card'}});
  assert.match(history,/資料結構（已封存）/);
  assert.match(history,/整理演算法類比卡（已封存）/);
  assert.match(history,/seed-log-2/);
  assert.doesNotMatch(history,/seed-log-1/);
  const stale=renderApp({page:'history',data:historyData,now,filters:{historySkill:'missing-skill'}});
  assert.match(stale,/找不到這個篩選條件/);
  assert.match(stale,/data-action="clear-history-filters"/);
  const english=renderApp({page:'history',data:historyData,now,filters:{historySkill:'skill-data-structures'},uiPreferences:{theme:'light',language:'en'}});
  assert.match(english,/\(archived\)/);
});

test('global search finds seeded task, skill and analogy content', () => {
  assert.match(renderSearchResults('登入', data), /完成登入流程資料模型/);
  assert.match(renderSearchResults('JavaScript', data), /JavaScript/);
  assert.match(renderSearchResults('佇列', data), /佇列/);
  assert.equal(renderSearchResults('x', data), '');
});

test('English demo task edits and global search use the stored English sample data', () => {
  const storage = new MemoryStorage();
  const repo = new MockRepository(storage, () => now);
  const english = repo.setDemoLanguage('en');
  const task = english.quests.find((quest) => quest.id === 'quest-login-model');
  const edit = renderModal({ type: 'quest', item: task }, english);
  assert.match(edit, /value="Complete the sign-in data model"/);
  assert.doesNotMatch(edit, /value="完成登入流程資料模型"/);
  assert.match(renderSearchResults('Complete the sign-in', english), /Complete the sign-in data model/);

  repo.transact((state) => { state.quests.find((quest) => quest.id === task.id).title = 'Build the sign-in model'; });
  assert.equal(repo.load().quests.find((quest) => quest.id === task.id).title, 'Build the sign-in model');
  assert.match(storage.getItem('analogy-rpg.mock-data.v1'), /Build the sign-in model/);
});

test('AI direction entry, questionnaire and result render localized, escaped and offline-safe',()=>{
  const empty=structuredClone(data);
  empty.attributes=[];empty.skills=[];empty.analogies=[];empty.quests=[];empty.activityLogs=[];empty.bossBattles=[];empty.quizSets=[];
  const today=renderApp({page:'today',data:empty,now,aiAvailable:false});
  assert.match(today,/不知道從哪開始？讓 AI 幫我想/);
  assert.match(today,/需要連線才能使用 AI 建議/);
  assert.match(today,/data-action="open-direction-finder" disabled/);
  const settings=renderApp({page:'settings',data:empty,now,aiAvailable:false});
  assert.match(settings,/學習方向問卷/);
  const questionnaire=renderModal({type:'direction-finder',learnerProfile:null,aiAvailable:false,aiDailyLimit:15,aiUsageCount:0},empty);
  assert.match(questionnaire,/AI 幫我找方向/);
  assert.match(questionnaire,/勾選的內容會傳給 Google Gemini/);
  assert.match(questionnaire,/data-form="direction-profile"/);
  assert.match(questionnaire,/name="include_ageRange"/);
  assert.match(questionnaire,/value="generate" disabled/);
  assert.match(questionnaire,/需要連線才能使用 AI 建議/);
  assert.match(questionnaire,/今日剩餘 15 次/);

  const english=renderModal({type:'direction-finder',learnerProfile:null,aiAvailable:true,aiDailyLimit:50,aiUsageCount:0},empty,'en');
  assert.match(english,/AI learning direction finder/);
  assert.match(english,/Selected answers are sent to Google Gemini/);
  assert.match(renderApp({page:'today',data:empty,now,uiPreferences:{theme:'light',language:'en'}}),/Not sure where to start\? Ask AI for ideas/);
  const privacyWarning=renderModal({type:'direction-personal-info',detectedFields:['other','interests'],detectedMatches:[{key:'other',value:'@steven',type:'social-handle'},{key:'interests',value:'0912-345-678',type:'taiwan-mobile'}]},empty);
  assert.match(privacyWarning,/其他想讓 AI 知道的事、興趣/);
  assert.match(privacyWarning,/@steven（社群帳號）/);
  assert.match(privacyWarning,/0912-345-678（手機號碼）/);
  assert.match(privacyWarning,/data-action="direction-redact-send"/);
  assert.match(privacyWarning,/data-action="direction-allow-send"/);
  assert.match(privacyWarning,/自動移除後送出/);
  assert.match(privacyWarning,/這不是個資，照原樣送出/);
  assert.match(privacyWarning,/返回修改/);
  assert.ok(privacyWarning.indexOf('data-action="direction-redact-send"')<privacyWarning.indexOf('data-action="direction-allow-send"'));
  assert.ok(privacyWarning.indexOf('data-action="direction-allow-send"')<privacyWarning.indexOf('data-action="edit-direction-answers"'));
  const longDetectedUrl=`https://instagram.com/${'a'.repeat(40)}`;
  const truncatedWarning=renderModal({type:'direction-personal-info',detectedMatches:[{key:'other',value:longDetectedUrl,type:'personal-url'}]},empty);
  assert.ok(truncatedWarning.includes(`${longDetectedUrl.slice(0,30)}…（個人網址）`));
  assert.doesNotMatch(truncatedWarning,/a{31}/);
  const englishPrivacyWarning=renderModal({type:'direction-personal-info',detectedFields:['other'],detectedMatches:[{key:'other',value:'@steven',type:'social-handle'}]},empty,'en');
  assert.match(englishPrivacyWarning,/Anything else for the AI to know/);
  assert.match(englishPrivacyWarning,/Remove it and send/);
  assert.match(englishPrivacyWarning,/This is not personal information; send as is/);
  assert.match(englishPrivacyWarning,/social handle/);

  const suggestion={createdAt:'2026-12-14T00:00:00.000Z',usedFields:[{key:'interests',label:'興趣'}],content:{summary:'<img src=x onerror=alert(1)>',areas:[{name:'藝術',reason:'原因',skills:[{name:'繪畫',description:'練習色彩',reason:'興趣相關',tasks:[{title:'畫一張色彩卡',description:'觀察三種配色',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:[]}};
  const result=renderModal({type:'direction-result',suggestion},empty);
  assert.match(result,/這次 AI 參考了：興趣/);
  assert.match(result,/name="areaName_0"/);
  assert.match(result,/name="skillName_0_0"/);
  assert.match(result,/data-direction-create-submit/);
  assert.doesNotMatch(result,/<img src=x/);

  empty.profile.learnerProfile={fields:{interests:{value:['繪畫'],includeInAi:true}},updatedAt:'2026-12-14T00:00:00.000Z'};
  empty.profile.directionSuggestion=suggestion;
  const savedSettings=renderApp({page:'settings',data:empty,now});
  assert.match(savedSettings,/已保存 1 個欄位的回答/);
  assert.match(savedSettings,/data-action="view-direction-suggestion"/);
  assert.match(savedSettings,/data-action="delete-direction-data"/);
  const savedResult=renderModal({type:'direction-result',suggestion,fromSaved:true},empty);
  assert.match(savedResult,/這是 2026\/12\/14 產生的建議/);
  assert.match(savedResult,/重新產生（使用 1 次 AI）/);
  assert.match(savedResult,/data-direction-create-submit/);
});

test('saved direction suggestions remain actionable and mark current duplicates unchecked',()=>{
  const current=structuredClone(data);
  current.attributes=[{id:'area-art',name:'藝術',archived:false}];
  current.skills=[{id:'skill-drawing',attributeId:'area-art',name:'繪畫',archived:false}];
  current.quests=[{id:'quest-draw',skillId:'skill-drawing',title:'畫一張色彩卡'}];
  const suggestion={createdAt:'2026-12-14T00:00:00.000Z',usedFields:[],content:{summary:'Start',areas:[{name:'藝術',reason:'reason',skills:[{name:'繪畫',description:'description',reason:'reason',tasks:[{title:'畫一張色彩卡',description:'duplicate',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'},{title:'練習新的色彩',description:'new',estimatedDurationMin:15,difficulty:'easy',cadence:'weekly'}]}]}],routineTips:[]}};
  const result=renderModal({type:'direction-result',suggestion,fromSaved:true,aiAvailable:true},current);
  assert.match(result,/已存在，將放在原本的領域下/);
  assert.match(result,/已有相同任務/);
  assert.match(result,/name="area_0" value="1" data-direction-area\s*\/>/);
  assert.match(result,/name="skill_0_0" value="1" data-direction-skill data-area="0"\s*\/>/);
  assert.match(result,/name="task_0_0_0" value="1" data-direction-task data-area="0" data-skill="0"\s*\/>/);
  assert.match(result,/name="task_0_0_1" value="1" data-direction-task data-area="0" data-skill="0" checked/);
});

test('cloud deletion failure prompt asks for retry without exposing Firestore errors',()=>{
  const message=t('delete-cloud-retry',{},'zh-TW');
  assert.equal(message,'雲端資料刪除沒有完成，請確認網路後再按一次「刪除我的雲端資料」。');
  assert.match(t('delete-cloud-retry',{},'en'),/Check your connection.*Delete my cloud data/);
  assert.doesNotMatch(message,/Missing or insufficient permissions|permission-denied|Firestore/);
});

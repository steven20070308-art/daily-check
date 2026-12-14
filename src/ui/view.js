import { icon } from './icons.js';
import { dateKey, dayDifference, formatDate, getGreeting } from '../domain/date.js';
import { clampXpRules, clampXpValue, DEFAULT_XP_RULES, getActivityStatus, getLevel, getXpRuleAdjustments, levelThreshold, MAX_ACTIVITY_MINUTES, XP_RULE_LIMITS } from '../domain/xpEngine.js';
import { buildLearningHeatmap, buildStats, buildWeeklyReview } from '../services/statsService.js';
import { getRecommendations } from '../services/questService.js';
import { getAnalogyReviewStats, getDueAnalogyReviews } from '../services/reviewService.js';
import { LANGUAGE_OPTIONS, localizeDemoData, quizText, t, translateText } from '../domain/localization.js';
import { ACHIEVEMENT_LEVEL_STEP_XP, getAchievementCatalog, getEquippedAchievement, getNextPlayerAchievement } from '../domain/achievements.js';
import { getLatestActivityLog } from '../services/activityService.js';
import { findExistingConceptCard } from '../domain/lectureConcepts.js';
import { getSyncConflictChoicePolicy, sameSyncedState } from '../services/syncState.js';
import { getAvailableSkills, getSkillUnlockRequirement, isSkillUnlocked } from '../domain/skillUnlocks.js';
import { getAnalogyVerificationSkills } from '../domain/analogySkills.js';
import { BOSS_CARD_HP, getBossState } from '../services/bossBattleService.js';
import { quizSetArchiveStatus } from '../domain/lectureQuiz.js';
import { buildLectureLibrary } from '../domain/lectureLibrary.js';
import { allocateQuestionTypes, findCardForQuizConcept, formatQuizAnswerResponse, hasQuizReviewForCardToday, missingQuizQuestionTypes, QUIZ_OPTION_LETTERS } from '../domain/lectureQuiz.js';
import { buildXpRuleDescriptions } from './xpRuleDescriptions.js';
import { getTodaySetupState } from '../domain/onboarding.js';
import { ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS, formatStorageChars, getStorageUsagePercent } from '../services/storageMaintenance.js';
import { parseDirectionSuggestion, parseLearnerProfile } from '../domain/directionSuggestion.js';

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

const pageMeta = {
  today: ['今日儀表板', '讓每天的下一步清楚、簡單。'],
  skills: ['技能樹', '把持續練習的能力，整理成看得見的成長。'],
  analogies: ['類比卡庫', '用熟悉的情境建立理解，也記下比喻的邊界。'],
  tasks: ['任務', '安排一段今天真的做得到的練習。'],
  history: ['紀錄與覆盤', '回顧練習、XP 與技能活躍趨勢。'],
  achievements: ['稱號與成就', '查看已解鎖的成長足跡，並選擇佩戴稱號。'],
  bosses: ['頭目戰', '用每日複習削弱考前 Boss 的護甲。'],
  quizzes: ['講義測驗', '依講義出題、作答並查看解析。'],
  settings: ['設定', '調整提醒、計分與個人偏好。'],
};
const demoGuides = {
  today: {
    intro: '從今日建議開始，完成一小段練習即可累積技能經驗。',
    steps: ['查看今日首選與推薦原因。', '按「記錄練習」，輸入實際投入時間。', '保存後查看 XP 結算；要結束任務可勾選「這次完成了這項任務」。'],
  },
  skills: {
    intro: '用領域整理能力，再用技能追蹤 XP、等級與近期活躍度。',
    steps: ['先新增領域，再在領域中新增一項技能。', '完成任務並記錄練習，技能會累積 XP 和等級。', '查看活躍度；不需要的項目可封存，之後也能恢復。'],
  },
  analogies: {
    intro: '把新知識和熟悉情境逐項對照，整理成可檢查的學習卡。',
    steps: ['選「AI 生成草稿」，輸入想學的知識點和熟悉情境。', '檢查概念說明、每項對應、相似處、差異與類比限制。', '修正後選「確認並保存」；也可以手動建立或記錄類比驗證。'],
  },
  tasks: {
    intro: '把學習目標拆成可完成的練習，並連結到要培養的技能。',
    steps: ['新增任務，填寫標題、關聯技能、難度和預估時間。', '用待辦、進行中、完成或封存整理任務。', '按「記錄練習」累積單次進度；真正完成時再選「完成任務」。'],
  },
  history: {
    intro: '回看每次練習、XP 結算和技能活躍趨勢。',
    steps: ['用日期、技能或任務篩選紀錄。', '選取單筆練習，查看當時的 XP 計算明細。', '比較近 7 日練習日、時數和 XP，安排下一步練習。'],
  },
  settings: {
    intro: '調整介面偏好與練習規則；部分規則只影響之後的新紀錄。',
    steps: ['切換語言或深色模式，變更會立即保存在此瀏覽器。', '設定時區與每日提醒時間，再按「儲存設定」。', '查看 XP 與活躍度規則；資料可匯出備份或匯入 JSON。'],
  },
  achievements: {
    intro: '成就會記錄你的學習里程碑，已解鎖的稱號可以佩戴在名字旁。',
    steps: ['查看等級稱號與各類專精成就。', '未解鎖項目會顯示目前進度或解鎖條件。', '在頁面上方選擇已解鎖的稱號並套用。'],
  },
};

function renderDemoGuide(page, language = 'zh-TW') {
  const guide = demoGuides[page];
  if (!guide) return '';
  return `<details class="demo-guide" aria-label="${escapeHtml(translateText('示範模式教學指引',language))}"><summary><span class="guide-mark">?</span><span><strong>${escapeHtml(translateText('本頁教學指引',language))}</strong><small>${escapeHtml(translateText('查看操作步驟',language))} · ${escapeHtml(translateText(guide.intro,language))}</small></span></summary><ol>${guide.steps.map((step) => `<li>${escapeHtml(translateText(step,language))}</li>`).join('')}</ol></details>`;
}

const navItems = [
  ['today', '今日儀表板', 'today'],
  ['skills', '技能樹', 'skills'],
  ['analogies', '類比卡庫', 'analogy'],
  ['tasks', '任務', 'tasks'],
  ['bosses', '頭目戰', 'trophy'],
  ['quizzes', '講義測驗', 'book'],
  ['history', '紀錄與覆盤', 'history'],
  ['achievements', '稱號與成就', 'trophy'],
];

const bossText = (zh, en, language) => language === 'en' ? en : zh;

const statusLabels = { draft: '草稿', organized: '已整理', verified: '已驗證', archived: '已封存' };
const activityLabels = { active: '近期穩定', warning: '需要練習', decaying: '衰減中' };
const difficultyLabels = { easy: '簡單', medium: '中等', hard: '困難' };
const questStatusLabels = { todo: '待辦', in_progress: '進行中', completed: '已完成', archived: '已封存' };

const field = (label, name, value = '', options = {}) => {
  const { type = 'text', required = false, placeholder = '', min, max, step, help = '', disabled = false } = options;
  const attrs = [type === 'textarea' ? '' : `type="${type}"`, `name="${escapeHtml(name)}"`, required ? 'required' : '', min !== undefined ? `min="${min}"` : '', max !== undefined ? `max="${max}"` : '', step !== undefined ? `step="${step}"` : '', placeholder ? `placeholder="${escapeHtml(placeholder)}"` : '', disabled ? 'disabled' : ''].filter(Boolean).join(' ');
  const control = type === 'textarea'
    ? `<textarea name="${escapeHtml(name)}" ${required ? 'required' : ''} placeholder="${escapeHtml(placeholder)}" ${disabled ? 'disabled' : ''}>${escapeHtml(value)}</textarea>`
    : `<input ${attrs} value="${escapeHtml(value)}" />`;
  return `<label class="field"><span>${escapeHtml(label)}${required ? '<b class="required-mark">*</b>' : ''}</span>${control}${help ? `<small>${escapeHtml(help)}</small>` : ''}</label>`;
};

function selectField(label, name, value, options, { required = false, help = '' } = {}) {
  return `<label class="field"><span>${escapeHtml(label)}${required ? '<b class="required-mark">*</b>' : ''}</span><select name="${escapeHtml(name)}" ${required ? 'required' : ''}>${options.map(([v, title]) => `<option value="${escapeHtml(v)}" ${v === value ? 'selected' : ''}>${escapeHtml(title)}</option>`).join('')}</select>${help ? `<small>${escapeHtml(help)}</small>` : ''}</label>`;
}

function timezoneLabel(zone, now, language = 'en') {
  const cities = {
    'Asia/Taipei': { 'zh-TW': '台北', en: 'Taipei', de: 'Taipeh', ja: '台北', ko: '타이베이', fr: 'Taipei', id: 'Taipei', es: 'Taipéi', 'pt-BR': 'Taipé' },
    'Asia/Tokyo': { 'zh-TW': '東京', en: 'Tokyo', de: 'Tokio', ja: '東京', ko: '도쿄', fr: 'Tokyo', id: 'Tokyo', es: 'Tokio', 'pt-BR': 'Tóquio' },
    'Asia/Seoul': { 'zh-TW': '首爾', en: 'Seoul', de: 'Seoul', ja: 'ソウル', ko: '서울', fr: 'Séoul', id: 'Seoul', es: 'Seúl', 'pt-BR': 'Seul' },
    'Asia/Singapore': { 'zh-TW': '新加坡', en: 'Singapore', de: 'Singapur', ja: 'シンガポール', ko: '싱가포르', fr: 'Singapour', id: 'Singapura', es: 'Singapur', 'pt-BR': 'Singapura' },
    'Asia/Hong_Kong': { 'zh-TW': '香港', en: 'Hong Kong', de: 'Hongkong', ja: '香港', ko: '홍콩', fr: 'Hong Kong', id: 'Hong Kong', es: 'Hong Kong', 'pt-BR': 'Hong Kong' },
    'Asia/Shanghai': { 'zh-TW': '上海', en: 'Shanghai', de: 'Shanghai', ja: '上海', ko: '상하이', fr: 'Shanghai', id: 'Shanghai', es: 'Shanghái', 'pt-BR': 'Xangai' },
    'Europe/London': { 'zh-TW': '倫敦', en: 'London', de: 'London', ja: 'ロンドン', ko: '런던', fr: 'Londres', id: 'London', es: 'Londres', 'pt-BR': 'Londres' },
    'Europe/Berlin': { 'zh-TW': '柏林', en: 'Berlin', de: 'Berlin', ja: 'ベルリン', ko: '베를린', fr: 'Berlin', id: 'Berlin', es: 'Berlín', 'pt-BR': 'Berlim' },
    'America/New_York': { 'zh-TW': '紐約', en: 'New York', de: 'New York', ja: 'ニューヨーク', ko: '뉴욕', fr: 'New York', id: 'New York', es: 'Nueva York', 'pt-BR': 'Nova York' },
    'America/Los_Angeles': { 'zh-TW': '洛杉磯', en: 'Los Angeles', de: 'Los Angeles', ja: 'ロサンゼルス', ko: '로스앤젤레스', fr: 'Los Angeles', id: 'Los Angeles', es: 'Los Ángeles', 'pt-BR': 'Los Angeles' },
    'Australia/Sydney': { 'zh-TW': '雪梨', en: 'Sydney', de: 'Sydney', ja: 'シドニー', ko: '시드니', fr: 'Sydney', id: 'Sydney', es: 'Sídney', 'pt-BR': 'Sydney' },
  };
  const city = zone === 'UTC' ? 'UTC' : cities[zone]?.[language] || zone.split('/').slice(1).join(' · ').replaceAll('_', ' ') || zone;
  if (zone === 'UTC') return 'UTC';
  try {
    const offset = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset', hour: '2-digit' })
      .formatToParts(now).find((part) => part.type === 'timeZoneName')?.value || 'GMT';
    return `${city} (${offset.replace(/^GMT/, 'UTC').replace('-', '−')})`;
  } catch { return zone; }
}

function timezoneField(value, detectedTimezone, supportedTimeZones, now, language) {
  const known = new Set(supportedTimeZones);
  known.add('UTC');
  known.add(detectedTimezone);
  known.add(value);
  const common = [...new Set([detectedTimezone, 'Asia/Taipei', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Singapore', 'Asia/Hong_Kong', 'Asia/Shanghai', 'UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney'])];
  const commonOptions = common.filter((zone) => known.has(zone)).map((zone) => {
    const current = zone === detectedTimezone ? `${translateText('目前裝置', language)} · ` : '';
    const saved = zone === value && !supportedTimeZones.includes(zone) ? ` · ${translateText('Saved setting', language)}` : '';
    return `<option value="${escapeHtml(zone)}" ${zone === value ? 'selected' : ''}>${escapeHtml(`${current}${timezoneLabel(zone, now, language)}${saved}`)}</option>`;
  }).join('');
  const grouped = new Map();
  [...known].filter((zone) => !common.includes(zone)).sort((a, b) => a.localeCompare(b)).forEach((zone) => {
    const region = zone.includes('/') ? zone.split('/')[0] : 'Etc';
    const zones = grouped.get(region) || [];
    zones.push(zone);
    grouped.set(region, zones);
  });
  const regionOptions = [...grouped].map(([region, zones]) => `<optgroup label="${escapeHtml(translateText(region, language) || region)}">${zones.map((zone) => `<option value="${escapeHtml(zone)}" ${zone === value ? 'selected' : ''}>${escapeHtml(timezoneLabel(zone, now, language))}</option>`).join('')}</optgroup>`).join('');
  return `<label class="field"><span>${escapeHtml(translateText('時區', language))}<b class="required-mark">*</b></span><select name="timezone" required><optgroup label="${escapeHtml(translateText('常用時區', language))}">${commonOptions}</optgroup>${regionOptions}</select><small>${escapeHtml(translateText('時區選單依地區分組，並顯示 UTC 時差。', language))}</small></label>`;
}

function badge(label, tone = 'neutral') {
  return `<span class="badge badge-${tone}">${escapeHtml(label)}</span>`;
}

function button(action, label, { kind = 'secondary', iconName = '', id = '', extra = '', disabled = false } = {}) {
  return `<button class="button button-${kind}" type="button" data-action="${escapeHtml(action)}" ${id ? `data-id="${escapeHtml(id)}"` : ''} ${extra} ${disabled ? 'disabled' : ''}>${iconName ? icon(iconName, 17) : ''}<span>${escapeHtml(label)}</span></button>`;
}

function pageHeader(title, description, actions = '', guide = '') {
  return `<div class="page-heading"><div><p class="eyebrow">喻見 · 用你熟悉的世界，遇見新知識。</p><h1>${escapeHtml(title)}</h1><p class="page-description">${escapeHtml(description)}</p></div><div class="page-heading-actions">${actions}</div></div><!--PAGE-GUIDE-->${guide}`;
}

function skillProgress(skill, data, now) {
  const activity = getActivityStatus(skill, data.profile, now);
  const level = getLevel(skill.totalXp, data.profile.xpRules.levelStepXp);
  const currentLevelXp = levelThreshold(level, data.profile.xpRules.levelStepXp);
  const nextLevelXp = levelThreshold(level + 1, data.profile.xpRules.levelStepXp);
  const progress = Math.max(0, Math.min(100, ((skill.totalXp - currentLevelXp) / Math.max(1, nextLevelXp - currentLevelXp)) * 100));
  return { activity, level, progress, nextLevelXp };
}

function activityTone(status) {
  return status === 'decaying' ? 'warning' : status === 'warning' ? 'caution' : 'success';
}

function renderSkillMini(skill, data, now, { clickable = false } = {}, language = 'zh-TW') {
  const { activity, level } = skillProgress(skill, data, now);
  const last = !skill.lastActiveAt ? '尚無練習紀錄' : activity.inactiveDays === 0 ? '最近練習：今天' : t('practice-recent-days', { n: activity.inactiveDays }, language);
  return `<div class="skill-mini ${clickable ? 'skill-mini-clickable' : ''}" ${clickable ? `data-action="skill-details" data-id="${escapeHtml(skill.id)}" role="button" tabindex="0"` : ''}>
    <div class="skill-mini-top"><span class="skill-dot dot-${activityTone(activity.status)}"></span><strong>${escapeHtml(skill.name)}</strong><span class="skill-level">Lv. ${level}</span>${activity.status!=='active'?badge(translateText(activityLabels[activity.status],language), activityTone(activity.status)):''}</div>
    <div class="skill-mini-bottom"><span>${escapeHtml(last)}</span></div>
  </div>`;
}

function renderStatCard(iconName, label, value, note, tone = 'mint') {
  return `<article class="stat-card"><div class="stat-icon stat-icon-${tone}">${icon(iconName, 20)}</div><div class="stat-copy"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></div></article>`;
}

function renderPlayerLevel(stats, language, standardLevel = stats.playerLevel) {
  const next = getNextPlayerAchievement(standardLevel);
  return `<section class="player-level-card" aria-label="玩家等級進度"><div class="player-level-badge"><span>Lv.</span><strong>${stats.playerLevel}</strong></div><div class="player-level-content"><div class="player-level-heading"><div><strong>玩家等級</strong><small>${stats.totalXp.toLocaleString()} XP</small></div><span>${escapeHtml(t('next-level-xp',{n:stats.xpToNextLevel.toLocaleString()},language))}</span></div><div class="player-level-meter" role="progressbar" aria-label="本級進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(stats.playerLevelProgress)}"><span style="width:${stats.playerLevelProgress}%"></span></div><div class="player-achievement-next">${next ? icon(next.icon,14) : icon('trophy',14)}<span>${next ? `${translateText('下一個等級里程碑：Lv.',language)} ${next.level}` : translateText('已解鎖最高等級里程碑',language)}</span></div></div></section>`;
}

function renderPlayerName(name, achievement, language, className = '') {
  const title = achievement ? translateText(achievement.title, language) : '';
  return `<span class="${className}">${achievement ? `<span class="player-title-lockup"><span class="player-title-icon" role="img" aria-label="${escapeHtml(title)}" title="${escapeHtml(title)}">${icon(achievement.icon,14)}</span><span class="player-title-text">${escapeHtml(title)}</span></span>` : ''}<span class="player-display-name">${escapeHtml(name)}</span></span>`;
}

function renderAchievementPanel(data, catalog, equipped, language) {
  const groups = [
    ['beginner', '新手階段'], ['analogy', '類比卡專屬'], ['streak', '連續練習'],
    ['tasks', '任務完成'], ['skills', '技能樹'], ['hidden', '隱藏稱號'], ['legendary', '傳說級'],
  ];
  const unlocked = catalog.specialty.filter((item) => item.unlocked);
  const unlockedLevels = catalog.level.filter((item) => item.unlocked);
  const currentId = equipped?.id || data.profile.equippedAchievementId || '';
  const specialtyOptions=unlocked.map((item) => `<option value="${item.id}" ${item.id === currentId ? 'selected' : ''}>${escapeHtml(translateText(item.title, language))}</option>`).join('');
  const levelOptions=unlockedLevels.map((item) => `<option value="${item.id}" ${item.id === currentId ? 'selected' : ''}>Lv. ${item.level} · ${escapeHtml(translateText(item.title, language))}</option>`).join('');
  const bossTitles=(data.bossBattles||[]).filter((boss)=>boss.status==='defeated').map((boss)=>`<option value="boss-title:${escapeHtml(boss.id)}" ${currentId===`boss-title:${boss.id}`?'selected':''}>${escapeHtml(bossText(`${boss.name} 討伐者`,`${boss.name} Slayer`,language))}</option>`).join('');
  const options=`${specialtyOptions?`<optgroup label="專精稱號">${specialtyOptions}</optgroup>`:''}${levelOptions?`<optgroup label="等級稱號">${levelOptions}</optgroup>`:''}${bossTitles?`<optgroup label="${escapeHtml(bossText('Boss 討伐稱號','Boss slayer titles',language))}">${bossTitles}</optgroup>`:''}`;
  const sections = groups.map(([group, label]) => {
    const items = catalog.specialty.filter((item) => item.category === group);
    return `<section class="achievement-group"><h4>${escapeHtml(translateText(label, language))}</h4><div class="achievement-grid">${items.map((item) => {
      const hiddenName = item.hidden && !item.unlocked;
      const title = hiddenName ? '？？？' : translateText(item.title, language);
      const condition = hiddenName ? '探索後揭曉' : translateText(item.condition, language);
      const progress = item.progress === null ? '' : `<div class="achievement-progress"><span style="width:${item.progress}%"></span></div>`;
      const progressText = item.unlocked ? '已解鎖' : item.current !== null && item.target ? `${Math.min(item.current, item.target)} / ${item.target}` : '尚未解鎖';
      return `<article class="achievement-tile ${item.unlocked ? 'is-unlocked' : 'is-locked'}"><span class="achievement-tile-icon">${icon(item.icon,16)}</span><div class="achievement-tile-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(condition)}</small>${progress}<em>${escapeHtml(progressText)}</em></div></article>`;
    }).join('')}</div></section>`;
  }).join('');
  const allCount = catalog.level.length + catalog.specialty.length;
  const earnedCount = catalog.level.filter((item) => item.unlocked).length + unlocked.length;
  const displayLevel = getLevel(catalog.measures.totalXp, data.profile?.xpRules?.levelStepXp || DEFAULT_XP_RULES.levelStepXp);
  const standardLevelCopy = t('achievement-standard-level-note', { step: ACHIEVEMENT_LEVEL_STEP_XP }, language)
    + (Number(data.profile?.xpRules?.levelStepXp || DEFAULT_XP_RULES.levelStepXp) !== ACHIEVEMENT_LEVEL_STEP_XP
      ? ` ${t('achievement-standard-level-comparison', { display: displayLevel, standard: catalog.measures.playerLevel }, language)}` : '');
  return `<section class="panel achievement-panel"><div class="panel-heading"><div><h2>稱號與成就</h2><p>已解鎖的成就永久保留；選擇一個稱號佩戴在名字旁。</p></div><span class="soft-count">${earnedCount} / ${allCount}</span></div><form data-form="equip-title" class="equip-title-form"><label class="field"><span>佩戴稱號</span><select name="equippedAchievementId">${options || '<option value="">完成成就以解鎖稱號</option>'}</select></label><button class="button button-secondary" type="submit">套用稱號</button></form><section class="achievement-group"><h4>等級稱號</h4><p class="muted-copy">${escapeHtml(standardLevelCopy)}</p><div class="achievement-grid">${catalog.level.map((item) => `<article class="achievement-tile ${item.unlocked ? 'is-unlocked' : 'is-locked'}"><span class="achievement-tile-icon">${icon('trophy',16)}</span><div class="achievement-tile-copy"><strong>${escapeHtml(translateText(item.title, language))}</strong><small>${escapeHtml(translateText(item.condition, language))}</small><em>${item.unlocked ? '已解鎖' : `Lv. ${item.target}`}</em></div></article>`).join('')}</div></section>${sections}</section>`;
}

function renderOnboarding(data, language, aiAvailable = true) {
  if (data.profile.onboardingDismissedAt) return '';
  const availableSkills = getAvailableSkills(data);
  const hasSkill = availableSkills.length > 0;
  const hasTask = data.quests.some((quest) => quest.status !== 'archived' && availableSkills.some((skill) => skill.id === quest.skillId));
  const hasAnalogy = data.analogies.some((item) => !['draft', 'archived'].includes(item.status));
  const hasXp = availableSkills.some((skill) => Number(skill.totalXp) > 0);
  const steps = [
    { title: '建立第一項技能', description: '先建立一個學習領域，再新增你想培養的技能。', done: hasSkill, action: 'onboarding-create-skill', label: data.attributes.some((item) => !item.archived) ? '新增第一項技能' : '建立領域與技能', ready: true },
    { title: '建立第一個任務', description: '把技能變成一個具體、今天做得到的小任務。', done: hasTask, action: 'onboarding-create-task', label: '建立第一個任務', ready: hasSkill },
    { title: '完成練習，獲得 XP', description: '記錄實際投入時間；日常練習不需要類比卡，任務也不會因此自動完成。', done: hasXp, action: 'onboarding-first-practice', label: '記錄第一段練習', ready: hasTask },
    { title: '選做：建立一張類比卡', description: '想學一個知識點時，再用熟悉的情境建立類比卡；這不是日常練習的必要步驟。', done: hasAnalogy, action: 'onboarding-create-analogy', label: '產生 AI 類比草稿', ready: true, optional: true },
  ];
  const requiredSteps = steps.filter((step) => !step.optional);
  const requiredCompleted = requiredSteps.filter((step) => step.done).length;
  const allComplete = requiredCompleted === requiredSteps.length;
  const t = (text) => escapeHtml(translateText(text, language));
  return `<section class="onboarding-card ${allComplete ? 'onboarding-complete' : ''}" aria-label="新手引導"><div class="onboarding-heading"><div><span class="onboarding-kicker">${t('快速開始')}</span><h2>${t(allComplete ? '你已完成初次起步！' : '用三步驟開始第一次練習')}</h2><p>${t(allComplete ? '技能、任務與第一次 XP 都已準備好；類比卡可在需要學習新知識時選擇使用。' : '先建立技能、安排任務並記錄第一次練習。想用熟悉情境學習知識時，再選擇建立類比卡。')}</p></div>${allComplete ? '' : `<button class="onboarding-skip" type="button" data-action="dismiss-onboarding">${t('略過引導')}</button>`}</div><div class="onboarding-progress-line"><span style="width:${Math.round(requiredCompleted / requiredSteps.length * 100)}%"></span></div><div class="onboarding-steps">${steps.map((step, index) => `<article class="onboarding-step ${step.done ? 'is-done' : ''} ${!step.ready && !step.done ? 'is-pending' : ''} ${step.optional ? 'is-optional' : ''}"><div class="onboarding-step-index">${step.done ? icon('check',16) : index + 1}</div><div class="onboarding-step-copy"><strong>${t(step.title)}</strong><p>${t(step.description)}</p>${step.done ? `<span class="onboarding-step-status">${t('已完成')}</span>` : `<button class="button ${step.ready ? 'button-primary' : 'button-secondary'} onboarding-step-button" type="button" data-action="${step.action}" ${step.ready ? '' : 'disabled'}>${t(step.ready ? step.label : '先完成前一步')}</button>`}</div></article>`).join('')}</div>${allComplete ? `<button class="button button-primary onboarding-finish" type="button" data-action="dismiss-onboarding">${t('完成引導')}</button>${hasAnalogy ? '' : `<div class="onboarding-count">${t('類比卡是選做項目')}</div>`}` : `<div class="onboarding-count">${t('已完成')} ${requiredCompleted} / ${requiredSteps.length} ${t('必要步驟')}</div>`}<div class="onboarding-direction-action">${button('open-direction-finder',language==='en'?'Not sure where to start? Ask AI for ideas':'不知道從哪開始？讓 AI 幫我想',{kind:'secondary',disabled:!aiAvailable})}${aiAvailable?'':`<p class="muted-copy" role="note">${language==='en'?'Connect to the internet to use AI suggestions.':'需要連線才能使用 AI 建議'}</p>`}</div></section>`;
}

function renderNextStepCard(data, language) {
  if (!data.profile.onboardingDismissedAt) return '';
  const activeBossCardIds = new Set((data.bossBattles || []).filter((boss)=>boss.status==='active').flatMap((boss)=>boss.cardIds||[]));
  const lectureCards = data.analogies.filter((card)=>card.status!=='archived'&&card.sourceLecture?.trim());
  if (lectureCards.length && lectureCards.some((card)=>!activeBossCardIds.has(card.id))) {
    return `<section class="panel next-step-card"><div><span class="onboarding-kicker">${escapeHtml(bossText('下一步可以試試','NEXT STEP',language))}</span><h2>${escapeHtml(bossText('用講義卡建立一場 Boss 戰','Build a Boss battle from lecture cards',language))}</h2><p>${escapeHtml(bossText('把同一份講義的卡片排成考前挑戰，按不同日子的複習逐格削弱護甲。','Turn a lecture group into an exam challenge and break its armor with spaced reviews.',language))}</p></div><a class="button button-primary" href="#/bosses">${escapeHtml(bossText('建立頭目戰','Create Boss battle',language))}</a></section>`;
  }
  const usableCards = data.analogies.filter((card)=>card.status!=='archived');
  if (usableCards.length >= 3) {
    return `<section class="panel next-step-card"><div><span class="onboarding-kicker">${escapeHtml(bossText('下一步可以試試','NEXT STEP',language))}</span><h2>${escapeHtml(bossText('從講義擷取值得學的概念','Extract concepts from your notes',language))}</h2><p>${escapeHtml(bossText('上傳課堂筆記或 PDF，批次建立草稿，並依講義整理複習。','Upload notes or a PDF to create concept drafts and organize reviews by lecture.',language))}</p></div><a class="button button-primary" href="#/analogies">${escapeHtml(bossText('前往類比卡庫','Open analogy library',language))}</a></section>`;
  }
  return `<section class="panel next-step-card"><div><span class="onboarding-kicker">${escapeHtml(bossText('下一步可以試試','NEXT STEP',language))}</span><h2>${escapeHtml(bossText('建立更多類比卡','Create more analogy cards',language))}</h2><p>${escapeHtml(bossText('累積幾張概念卡後，就能從講義擷取概念或開啟整章 Boss 挑戰。','With a few concept cards, you can extract ideas from notes or start a chapter Boss challenge.',language))}</p></div><a class="button button-primary" href="#/analogies">${escapeHtml(bossText('建立類比卡','Create an analogy card',language))}</a></section>`;
}

function renderQuestCard(quest, data, index, { compact = false } = {}, language = 'zh-TW') {
  const skill = data.skills.find((item) => item.id === quest.skillId);
  const analogy = data.analogies.find((item) => item.id === quest.analogyId);
  const title = index === 0 ? translateText('優先行動',language) : t('alternative-task',{n:String(index).padStart(2, '0')},language);
  if (compact) {
    return `<article class="quest-card quest-card-compact"><div class="quest-card-top"><span class="quest-number">${title}</span>${quest.dueAt ? badge(translateText('有截止日',language), 'neutral') : ''}</div><h3>${escapeHtml(quest.title)}</h3><p>${escapeHtml(quest.description || quest.reason || '')}</p><div class="quest-card-footer"><span>${escapeHtml(skill?.name || translateText('未指定技能',language))} <i>·</i> ${escapeHtml(t('estimated-minutes',{n:quest.estimatedDurationMin},language))}</span><button type="button" class="button button-secondary alternative-practice-button" aria-label="記錄練習：${escapeHtml(quest.title)}" data-action="start-quest" data-id="${escapeHtml(quest.id)}">${escapeHtml(translateText('記錄練習',language))}</button></div></article>`;
  }
  return `<article class="quest-card quest-card-primary"><div class="quest-primary-heading"><div class="badge-row"><span class="badge badge-success">${icon('spark', 14)} ${title}</span>${quest.skill?.status === 'decaying' ? badge(translateText('技能需要回溫',language), 'caution') : ''}${quest.isBlocked ? badge(translateText('卡關任務',language), 'warning') : ''}</div><button class="icon-button subtle" aria-label="${escapeHtml(translateText('任務選項',language))}" data-action="edit-quest" data-id="${escapeHtml(quest.id)}">${icon('edit', 18)}</button></div><h2>${escapeHtml(quest.title)}</h2><p class="quest-description">${escapeHtml(quest.description || translateText('安排一段專注練習，完成後記下成果。',language))}</p><div class="metadata-row"><span>${icon('skills', 15)} ${escapeHtml(skill?.name || translateText('未指定技能',language))}</span><span>${icon('spark', 15)} ${escapeHtml(t('difficulty-label',{difficulty:translateText(difficultyLabels[quest.difficulty] || '中等',language)},language))}</span><span>${icon('clock', 15)} ${escapeHtml(t('estimated-minutes',{n:quest.estimatedDurationMin},language))}</span>${analogy ? `<span>${icon('book', 15)} ${escapeHtml(analogy.concept)}</span>` : ''}</div><div class="quest-reason"><div class="reason-icon">${icon(quest.skill?.status === 'decaying' || quest.isBlocked ? 'alert' : 'spark', 17)}</div><div><span>${escapeHtml(translateText('推薦原因',language))}</span><p>${escapeHtml(quest.reason || translateText('這項任務符合目前的技能練習安排。',language))}</p></div><button class="button button-primary" data-action="start-quest" data-id="${escapeHtml(quest.id)}">${escapeHtml(translateText('記錄練習',language))} ${icon('arrow', 17)}</button></div></article>`;
}

function bossMonster(boss, language, hpRatio = 1) {
  const palettes = [
    ['#9b5262','#f5c7a5'],['#5c709b','#d9d7c6'],['#537e68','#e9cd82'],
    ['#8a6a9e','#edc3d4'],['#a56b3d','#f0d293'],['#397e88','#b2e1cf'],
  ];
  const seedSource = (boss.lectures || []).filter(Boolean).sort((first,second)=>first.localeCompare(second)).join('|') || boss.name || boss.id;
  const seed = [...String(seedSource)].reduce((value, char) => (value * 31 + char.codePointAt(0)) >>> 0, 17);
  const [main, accent] = palettes[seed % palettes.length];
  const bodyShapes = [
    'M39 78c0-27 19-49 51-49s51 22 51 49c0 15-11 25-26 25H65C50 103 39 93 39 78Z',
    'M42 77c0-23 19-43 48-48 29 5 48 25 48 48 0 19-12 27-28 27H70c-16 0-28-8-28-27Z',
    'M46 80c0-34 17-51 44-51s44 17 44 51c0 12-9 23-23 23H69c-14 0-23-11-23-23Z',
  ];
  const horns = [
    '<path d="M68 39 53 14l27 18Zm44 0 15-25-27 18Z"/>',
    '<path d="m86 31 4-24 15 25Z"/>',
    '<path d="m68 39-11-20 22 14Zm22-6 1-25 12 25Zm22 6 15-21-5 28Z"/>',
  ][seed % 3];
  const eyeStyles = [
    '<circle cx="73" cy="62" r="9" fill="#fff"/><circle cx="111" cy="62" r="9" fill="#fff"/><circle cx="76" cy="64" r="4" fill="#273b45"/><circle cx="108" cy="64" r="4" fill="#273b45"/>',
    '<path d="M64 62q9-14 19 0-9 13-19 0Zm38 0q9-14 19 0-9 13-19 0Z" fill="#fff"/><circle cx="74" cy="62" r="4" fill="#273b45"/><circle cx="112" cy="62" r="4" fill="#273b45"/>',
    '<ellipse cx="73" cy="62" rx="7" ry="10" fill="#fff"/><ellipse cx="111" cy="62" rx="7" ry="10" fill="#fff"/><ellipse cx="75" cy="64" rx="3" ry="5" fill="#273b45"/><ellipse cx="109" cy="64" rx="3" ry="5" fill="#273b45"/>',
  ][seed % 3];
  const mood = hpRatio > .55 ? 'calm' : hpRatio > .2 ? 'nervous' : 'critical';
  const brows = mood === 'calm' ? '' : mood === 'nervous'
    ? '<path d="m65 49 18 3m20-3 18 3" fill="none" stroke="#523741" stroke-width="3" stroke-linecap="round"/>'
    : '<path d="m66 54 18-5m19 5 18-5" fill="none" stroke="#523741" stroke-width="4" stroke-linecap="round"/>';
  const mouth = mood === 'calm'
    ? '<path d="M81 79q9 8 18 0" fill="none" stroke="#273b45" stroke-width="4" stroke-linecap="round"/>'
    : mood === 'nervous'
      ? '<path d="M80 84q10-9 20 0" fill="none" stroke="#273b45" stroke-width="4" stroke-linecap="round"/>'
      : '<ellipse cx="90" cy="82" rx="8" ry="11" fill="#273b45"/><ellipse cx="90" cy="79" rx="3" ry="3" fill="#fff"/>';
  const cracks = hpRatio <= .2
    ? '<path class="boss-monster-cracks" d="m119 37-8 13 8 5-9 14m-48-8 9 7-5 10" fill="none" stroke="#513b43" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'
    : '';
  const sweat = mood === 'critical' ? '<path d="M129 46c0 5-4 8-7 5-2-2 0-6 4-11 2 2 3 4 3 6Z" fill="#b9e9f1"/>' : '';
  return `<svg class="boss-monster is-${mood}" data-style="${seed % 3}" data-mood="${mood}" viewBox="0 0 180 112" role="img" aria-label="${escapeHtml(`${boss.name} · ${bossText('考前頭目','Exam boss',language)}`)}"><path d="${bodyShapes[seed % bodyShapes.length]}" fill="${main}"/><g fill="${accent}" stroke="${main}" stroke-width="5" stroke-linejoin="round">${horns}</g>${eyeStyles[seed % eyeStyles.length]}${brows}${mouth}${cracks}${sweat}</svg>`;
}

function bossStatusLabel(status, language) {
  return status === 'defeated' ? bossText('已擊敗','Defeated',language)
    : status === 'retreated' ? bossText('已撤退','Retreated',language)
      : status === 'abandoned' ? bossText('已放棄','Abandoned',language)
      : bossText('進行中','Active',language);
}

function renderBossCard(boss, data, now, language = 'zh-TW', compact = false) {
  const today = dateKey(now, data.profile.timezone);
  const state = getBossState(boss, data.analogies, today);
  const status = state.status;
  const bossId = escapeHtml(boss.id);
  const attackRows = (boss.attackLog || []).slice(-5).reverse().map((entry) => {
    const card = data.analogies.find((item) => item.id === entry.analogyId);
    const rating = entry.rating === 'remembered' ? bossText('記得','Remembered',language) : entry.rating === 'fuzzy' ? bossText('模糊','Fuzzy',language) : bossText('忘了','Forgot',language);
    return `<li><span>${escapeHtml(entry.date)}</span><b>${escapeHtml(card?.concept || bossText('已封存的卡片','Archived card',language))}</b><em>${escapeHtml(rating)}${entry.damage ? ` · ${bossText('護甲','armor',language)} −${entry.damage}` : ''}</em></li>`;
  }).join('');
  const cardRows = state.cards.map((card) => {
    const isShield=card.status!=='verified';
    const hits = isShield?0:Math.min(BOSS_CARD_HP,[...new Set(boss.hits?.[card.id] || [])].length);
    const armorLeft=Math.max(0,BOSS_CARD_HP-hits);
    const weak = (boss.weakCardIds || []).includes(card.id);
    const armorCopy=armorLeft===0?bossText('✓ 已擊破','✓ Broken',language):bossText(`剩 ${armorLeft} / ${BOSS_CARD_HP} 護甲`,`${armorLeft} / ${BOSS_CARD_HP} armor left`,language);
    const armorAria=bossText(`剩 ${armorLeft} / ${BOSS_CARD_HP} 護甲`,`${armorLeft} / ${BOSS_CARD_HP} armor left`,language);
    const shieldAction=isShield&&card.status==='draft'
      ? `<button type="button" class="button button-secondary" data-action="edit-analogy" data-id="${escapeHtml(card.id)}" data-return-boss-id="${bossId}">${escapeHtml(bossText('檢查草稿','Review draft',language))}</button>`
      : isShield?`<button type="button" class="button button-secondary" data-action="verify-analogy" data-id="${escapeHtml(card.id)}" data-return-boss-id="${bossId}">${escapeHtml(bossText('前往驗證','Verify card',language))}</button>`:'';
    return `<li id="boss-shield-${escapeHtml(card.id)}" class="boss-card-row ${isShield?'is-shield':''} ${weak?'is-weak':''}"><span class="armor-pips" aria-label="${escapeHtml(armorAria)}">${Array.from({length:BOSS_CARD_HP},(_,index)=>`<i class="${index<hits?'is-broken':''}"></i>`).join('')}</span><strong>${escapeHtml(card.concept)}</strong><small>${isShield?`◇ ${escapeHtml(bossText('鎖住的護甲','Locked armor',language))} · `:''}${weak?`⚠ ${escapeHtml(bossText('弱點','Weak point',language))} · `:''}${escapeHtml(armorLeft===0?armorCopy:weak?`${armorCopy}`:isShield?`${armorCopy} · ${bossText('先檢查並驗證','verify before attacking',language)}`:armorCopy)}</small>${shieldAction}</li>`;
  }).join('');
  const missingIds = state.verified.filter((card) => new Set(boss.hits?.[card.id] || []).size < 2).map((card) => card.id);
  const abandonAction = `<button class="boss-abandon-link" type="button" data-action="abandon-boss" data-id="${bossId}">${escapeHtml(bossText('放棄戰鬥','Abandon battle',language))}</button>`;
  const attackActions = status === 'active'
    ? `<button class="button button-primary" type="button" data-action="start-boss-attack" data-id="${bossId}" ${state.canAttack?'':'disabled'}>${escapeHtml(bossText('發動攻擊','Attack boss',language))} ${icon('arrow',15)}</button>${compact?'':`<button class="button button-secondary" type="button" data-action="edit-boss-deadline" data-id="${bossId}">${escapeHtml(bossText('修改考試日','Edit exam date',language))}</button>${abandonAction}`}`
    : status === 'retreated'
      ? `${missingIds.length?`<button class="button button-secondary" type="button" data-action="retry-boss" data-id="${bossId}">${escapeHtml(bossText('用剩下的卡再戰','Fight again with remaining cards',language))}</button>`:''}<button class="button button-secondary" type="button" data-action="edit-boss-deadline" data-id="${bossId}">${escapeHtml(bossText('修改考試日並恢復','Edit date and resume',language))}</button>${abandonAction}`
      : status === 'defeated'
        ? `<button class="button button-secondary" type="button" data-action="equip-boss-title" data-id="${bossId}">${escapeHtml(bossText('佩戴討伐稱號','Equip slayer title',language))}</button>` : '';
  const dailyProgress = state.dailyTarget
    ? state.damageToday >= state.dailyTarget
      ? bossText('✓ 今日目標完成','✓ Today’s goal complete',language)
      : bossText(`今天已擊破 ${state.damageToday} / ${state.dailyTarget} 格護甲`,`Armor broken today: ${state.damageToday} / ${state.dailyTarget}`,language)
    : bossText('今天沒有可攻擊的已驗證卡。','No verified cards are ready to attack today.',language);
  const countdown = status === 'active'
    ? state.verified.length ? `${state.daysLeft === 0 ? bossText('今天考試','Exam today',language) : `${state.daysLeft} ${bossText('天後考試','days to exam',language)}`} · ${dailyProgress}` : bossText('先檢查並驗證卡片，才能開始攻擊。','Verify a card before starting the attack.',language)
    : status === 'retreated'
      ? `${state.damagedArmor} / ${state.maxHp} ${bossText('格護甲已擊破','armor broken',language)}`
      : status === 'defeated' ? `${boss.rewardXp || 0} XP · ${bossText('已獲得討伐稱號','Slayer title unlocked',language)}`
        : status === 'abandoned' ? bossText('已放棄這場戰鬥；沒有獲得獎勵。','Battle abandoned; no reward was granted.',language)
          : bossText('先整理並驗證一張卡','Verify a card to begin',language);
  const hpCopy = `${bossText('剩餘護甲','Armor remaining',language)} ${state.hp} / ${state.maxHp}`;
  const healthPercent = state.maxHp ? Math.round(state.hp / state.maxHp * 100) : 0;
  const impossibleNotes = [];
  if (state.unfinishableCards.length) impossibleNotes.push(bossText(
    `有 ${state.unfinishableCards.length} 張已驗證卡需要更多複習日，建議優先複習弱點卡。`,
    `${state.unfinishableCards.length} verified cards need more review days; prioritize weak cards.`,language,
  ));
  if (state.shieldsDueToday?.length) impossibleNotes.push(bossText(
    `有 ${state.shieldsDueToday.length} 張卡今天必須先驗證並答對，否則考前來不及擊破。`,
    `${state.shieldsDueToday.length} cards must be verified and remembered today, or there will not be enough days to defeat them before the exam.`,language,
  ));
  if (state.unfinishableShields.length) impossibleNotes.push(bossText(
    `有 ${state.unfinishableShields.length} 張草稿未驗證，已來不及在考前擊破。`,
    `${state.unfinishableShields.length} drafts are still unverified and cannot be defeated before the exam.`,language,
  ));
  if (state.unresolvedUnavailableCardCount) impossibleNotes.push(bossText(
    `有 ${state.unresolvedUnavailableCardCount} 張卡在擊破前已封存或找不到；Boss 不會因此算作擊敗。請恢復卡片，或放棄這場戰鬥。`,
    `${state.unresolvedUnavailableCardCount} cards were archived or are missing before being defeated. This does not count as a victory; restore them or abandon the battle.`,language,
  ));
  const impossibleNote = impossibleNotes.length ? `<p class="boss-impossible-note">${impossibleNotes.map(escapeHtml).join('<br/>')}</p>` : '';
  return `<article class="panel boss-battle-card ${compact?'is-compact':''} status-${status}"><div class="boss-card-heading">${bossMonster(boss,language,state.maxHp?state.hp/state.maxHp:1)}<div class="boss-heading-copy"><span class="badge ${status==='active'?'badge-warning':'badge-success'}">${escapeHtml(bossStatusLabel(status,language))}</span><h2>${escapeHtml(boss.name)}</h2><small>${escapeHtml(boss.lectures.join(' · ') || bossText('指定類比卡','Selected analogy cards',language))}</small></div><div class="boss-hp-copy"><strong>${escapeHtml(hpCopy)}</strong><small>${escapeHtml(bossText('考試日','Exam date',language))} · ${escapeHtml(boss.deadline)}</small></div></div><div class="boss-health-track" role="progressbar" aria-label="${escapeHtml(bossText('剩餘 Boss 護甲','Remaining boss armor',language))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${healthPercent}" aria-valuetext="${escapeHtml(hpCopy)}"><span style="width:${healthPercent}%"></span></div><div class="boss-battle-meta"><span>${escapeHtml(countdown)}</span>${state.shields.length?`<button type="button" class="boss-shield-count" data-action="expand-boss-shields" data-id="${bossId}">${state.shields.length} ${escapeHtml(bossText('張鎖住護甲','locked armor cards',language))}</button>`:''}<div class="boss-actions">${attackActions}</div></div>${impossibleNote}${state.weakCards.length?`<p class="boss-weak-note">${escapeHtml(bossText('需要補強：','Review these weak points: ',language))}${state.weakCards.map((card)=>escapeHtml(card.concept)).join('、')}</p>`:''}${!compact?`<details class="boss-card-details" id="boss-card-details-${bossId}"><summary>${escapeHtml(bossText('查看講義卡片與攻擊紀錄','Cards and attack history',language))}</summary><ul class="boss-card-list">${cardRows || `<li>${escapeHtml(bossText('目前沒有可用卡片','No active cards',language))}</li>`}</ul><h3>${escapeHtml(bossText('最近攻擊','Recent attacks',language))}</h3><ul class="boss-attack-log">${attackRows || `<li>${escapeHtml(bossText('尚無攻擊紀錄','No attacks yet',language))}</li>`}</ul></details>`:''}</article>`;
}

function renderBossDashboard(data, now, language) {
  const today = dateKey(now, data.profile.timezone);
  const active = (data.bossBattles || []).filter((boss) => getBossState(boss, data.analogies, today).status === 'active');
  if (!active.length) return `<section class="panel boss-empty-cta"><div><strong>${escapeHtml(bossText('考前挑戰','Exam challenge',language))}</strong><p>${escapeHtml(bossText('選講義卡片建立一場 Boss 戰，按天複習、逐格削掉護甲。','Choose lecture cards, then break the boss armor with spaced reviews.',language))}</p></div><a class="button button-secondary" href="#/bosses">${escapeHtml(bossText('準備頭目戰','Set up a boss',language))}</a></section>`;
  return `<section class="boss-dashboard"><div class="section-heading"><div><h2>${escapeHtml(bossText('考前頭目','Exam bosses',language))}</h2><p>${escapeHtml(bossText('每天在不同日子記得一次，削掉一格護甲。','Remember cards on separate days to break armor.',language))}</p></div><a class="text-link" href="#/bosses">${escapeHtml(bossText('查看全部','View all',language))} ${icon('arrow',15)}</a></div>${active.map((boss)=>renderBossCard(boss,data,now,language,true)).join('')}</section>`;
}

function renderBossPage(data, now, language) {
  const today = dateKey(now, data.profile.timezone);
  const battles = data.bossBattles || [];
  const active = battles.filter((boss) => getBossState(boss,data.analogies,today).status === 'active');
  const history = battles.filter((boss) => getBossState(boss,data.analogies,today).status !== 'active');
  const createButton = `<button type="button" class="button button-primary boss-create-button" data-action="new-boss" ${active.length<3?'':'disabled'}>${icon('plus',16)} ${escapeHtml(bossText('建立 Boss','Create a boss',language))}</button>`;
  const intro = bossText('從講義建立固定卡片名單。每張卡一開始就有兩格護甲；要在不同日期各答對一次才能擊破。草稿是護盾，會先佔住血條；檢查並驗證後才能攻擊。','Build a fixed roster from lecture cards. Every card starts with two armor points; remember it on two different days to break them. Drafts are shields that occupy armor from the start; check and verify them before attacking.',language);
  return `${pageHeader(bossText('頭目戰','Boss battles',language),intro,createButton)}<section class="boss-battle-list">${active.length?active.map((boss)=>renderBossCard(boss,data,now,language)).join(''):`<article class="empty-card"><div class="empty-symbol">${icon('trophy',24)}</div><h3>${escapeHtml(bossText('還沒有進行中的 Boss','No active boss battles',language))}</h3><p>${escapeHtml(bossText('挑選一份講義或多份講義，設定考試日期，開始每日攻擊。','Choose one or more lecture groups, set the exam date, and start a daily attack routine.',language))}</p>${createButton}</article>`}</section>${history.length?`<section class="boss-battle-history"><div class="section-heading"><div><h2>${escapeHtml(bossText('討伐紀錄','Battle history',language))}</h2><p>${escapeHtml(bossText('擊敗、撤退和放棄的 Boss 都保存在這裡。','Defeated, retreated, and abandoned bosses stay here.',language))}</p></div></div>${history.map((boss)=>renderBossCard(boss,data,now,language)).join('')}</section>`:''}`;
}

function renderBossCreateBody(data, modal, language) {
  const lectures = [...new Set(data.analogies.filter((card)=>card.status!=='archived'&&card.sourceLecture?.trim()).map((card)=>card.sourceLecture))].sort((a,b)=>a.localeCompare(b));
  const selected = new Set(modal.lectures || []);
  const skills = data.skills.filter((skill)=>!skill.archived);
  const skillIds = new Set(modal.skillIds || []);
  const tags = [...new Set(data.analogies.filter((card)=>card.status!=='archived').flatMap((card)=>card.tags||[]).map((tag)=>String(tag).trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const selectedTags = new Set(modal.tags || []);
  const hasChoices = lectures.some((lecture)=>data.analogies.some((card)=>card.sourceLecture===lecture&&card.status!=='archived'))
    || skills.some((skill)=>data.analogies.some((card)=>card.status!=='archived'&&(card.skillIds||[]).includes(skill.id)))
    || tags.some((tag)=>data.analogies.some((card)=>card.status!=='archived'&&(card.tags||[]).includes(tag)));
  const quizLinks=lectures.map((lecture)=>`<button type="button" class="button button-secondary" data-action="quiz-lecture-cards" data-lecture="${escapeHtml(lecture)}">用「${escapeHtml(lecture)}」的講義卡片出題</button>`).join('');
  return `<div class="boss-create-fields"><label class="field"><span>${escapeHtml(bossText('Boss 名稱','Boss name',language))}<b class="required-mark">*</b></span><input name="name" maxlength="120" required value="${escapeHtml(modal.name||'')}" placeholder="${escapeHtml(bossText('例如：經濟學期中考','e.g. Economics midterm',language))}" /></label><label class="field"><span>${escapeHtml(bossText('考試日期','Exam date',language))}<b class="required-mark">*</b></span><input type="date" name="deadline" min="${escapeHtml(modal.minDate)}" required value="${escapeHtml(modal.deadline||'')}" /></label></div><fieldset class="boss-lecture-picker"><legend>${escapeHtml(bossText('依講義挑選','Select by lecture',language))}</legend>${lectures.length?lectures.map((lecture)=>{const count=data.analogies.filter((card)=>card.sourceLecture===lecture&&card.status!=='archived').length;return `<label class="check-field ${count?'':'is-disabled'}"><input type="checkbox" name="lectures" value="${escapeHtml(lecture)}" ${selected.has(lecture)?'checked':''} ${count?'':'disabled'}/><span><strong>${escapeHtml(lecture)}</strong><small>${count} ${escapeHtml(bossText('張卡片','cards',language))}</small></span></label>`;}).join(''):`<p class="muted-empty">${escapeHtml(bossText('尚無講義分組，可改用技能或標籤挑選。','No lecture groups yet. Select cards by skill or tag instead.',language))}</p>`}</fieldset><div class="boss-lecture-quiz-links">${quizLinks}</div><fieldset class="boss-lecture-picker"><legend>${escapeHtml(bossText('或依技能挑選','Or select by skill',language))}</legend>${skills.map((skill)=>{const count=data.analogies.filter((card)=>card.status!=='archived'&&(card.skillIds||[]).includes(skill.id)).length;return `<label class="check-field ${count?'':'is-disabled'}"><input type="checkbox" name="skillIds" value="${escapeHtml(skill.id)}" ${skillIds.has(skill.id)?'checked':''} ${count?'':'disabled'}/><span><strong>${escapeHtml(skill.name)}</strong><small>${count} ${escapeHtml(bossText('張卡片','cards',language))}</small></span></label>`;}).join('')||`<p class="muted-empty">${escapeHtml(bossText('目前沒有技能。','No skills yet.',language))}</p>`}</fieldset><fieldset class="boss-lecture-picker"><legend>${escapeHtml(bossText('或依標籤挑選','Or select by tag',language))}</legend>${tags.map((tag)=>{const count=data.analogies.filter((card)=>card.status!=='archived'&&(card.tags||[]).includes(tag)).length;return `<label class="check-field ${count?'':'is-disabled'}"><input type="checkbox" name="tags" value="${escapeHtml(tag)}" ${selectedTags.has(tag)?'checked':''} ${count?'':'disabled'}/><span><strong>${escapeHtml(tag)}</strong><small>${count} ${escapeHtml(bossText('張卡片','cards',language))}</small></span></label>`;}).join('')||`<p class="muted-empty">${escapeHtml(bossText('目前沒有標籤。','No tags yet.',language))}</p>`}</fieldset><p class="muted-copy">${escapeHtml(bossText('任何一種選擇都可建立戰鬥；多種條件會合併卡片。建立後名單固定，最多同時進行 3 場。','Choose by any method; selected groups are combined. The roster is fixed at creation. Up to 3 battles can run at once.',language))}</p><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(bossText('取消','Cancel',language))}</button><button type="submit" class="button button-primary" ${hasChoices?'':'disabled'}>${escapeHtml(bossText('建立 Boss','Create boss',language))}</button></div>`;
}

function renderGettingStartedCard(data, language = 'zh-TW', setupState = 'empty', aiAvailable = true) {
  const activeAttributes = data.attributes.filter((item) => !item.archived);
  const activeSkills = data.skills.filter((skill) => !skill.archived);
  const archivedSkillsOnly = data.skills.length > 0 && activeSkills.length === 0;
  const isOptionalSetup=setupState==='no-skills';
  const titleKey=isOptionalSetup?'getting-started-optional-title':'getting-started-title';
  const introKey=isOptionalSetup?'getting-started-optional-intro':'getting-started-intro';
  return `<section class="panel start-using-card"><div class="section-heading"><div><h2>${escapeHtml(t(titleKey,{},language))}</h2><p>${escapeHtml(t(introKey,{},language))}</p>${archivedSkillsOnly?`<p class="muted-copy">${escapeHtml(t('getting-started-archived-skills',{},language))} <a href="#/skills">${escapeHtml(translateText('前往技能樹',language))}</a></p>`:''}</div></div><ol class="getting-started-steps"><li class="${activeAttributes.length?'is-done':''}"><span>${activeAttributes.length?icon('check',15):'1'}</span><strong>${escapeHtml(t('getting-started-area',{},language))}</strong>${activeAttributes.length?`<small>${escapeHtml(t('getting-started-complete',{},language))}</small>`:''}</li><li><span>2</span><strong>${escapeHtml(t('getting-started-skill',{},language))}</strong></li><li><span>3</span><strong>${escapeHtml(t('getting-started-task',{},language))}</strong></li></ol><div class="inline-actions">${button(activeAttributes.length?'start-setup-skill':'start-setup-area',activeAttributes.length?t('getting-started-add-skill',{},language):t('getting-started-create-area',{},language),{kind:isOptionalSetup?'secondary':'primary',iconName:'plus'})}<button type="button" class="button button-secondary" data-action="open-direction-finder" ${aiAvailable?'':'disabled'}>${escapeHtml(t('direction-finder-open',{},language))}</button></div>${aiAvailable?'':`<p class="muted-copy" role="note">${escapeHtml(t('direction-finder-offline',{},language))}</p>`}</section>`;
}

function renderTodayRecommendation(data, top, language, setupState, aiAvailable, onboardingVisible = false) {
  if (setupState === 'no-skills') return onboardingVisible ? '' : renderGettingStartedCard(data,language,setupState,aiAvailable);
  return `<div class="section-heading"><div><h2>${escapeHtml(translateText('今天值得做什麼',language))}</h2><p>${escapeHtml(translateText('依技能狀態與任務安排提供可解釋的建議。',language))}</p></div><a class="text-link" href="#/tasks">${escapeHtml(translateText('查看全部任務',language))} ${icon('arrow', 15)}</a></div>${top ? renderQuestCard(top, data, 0, {}, language) : `<article class="empty-card"><div class="empty-symbol">${icon('tasks', 24)}</div><h3>${escapeHtml(translateText('還沒有待辦任務',language))}</h3><p>${escapeHtml(translateText('建立一項小任務，系統就能依技能狀態提供今日建議。',language))}</p>${button('new-quest',translateText('建立任務',language),{kind:'primary',iconName:'plus'})}</article>`}`;
}

function renderTodayAlternatives(data, alternatives, language, setupState) {
  if (setupState === 'no-skills') return '';
  return `<div class="alternatives-heading"><div><h2>${escapeHtml(translateText('其他適合今天的任務',language))}</h2><p>${escapeHtml(translateText('最多兩項替代選擇',language))}</p></div></div><div class="alternative-grid">${alternatives.length ? alternatives.map((quest,index)=>renderQuestCard(quest,data,index+1,{compact:true},language)).join('') : `<div class="empty-inline">${escapeHtml(translateText('目前沒有其他待辦任務。',language))}${button('new-quest',translateText('新增任務',language),{iconName:'plus'})}</div>`}</div>`;
}

function renderToday(data, now, reminderVisible = false, language = 'zh-TW', guide = '', isGoogleUser = false, storageWarning = false, storagePercent = 0, aiAvailable = true) {
  const stats = buildStats(data, now);
  const recommendations = getRecommendations(data, now, language);
  const today = dateKey(now, data.profile.timezone);
  const todayCount = data.activityLogs.filter((log) => log.localDate === today).length;
  const todayXp = data.activityLogs.filter((log) => log.localDate === today).reduce((sum, log) => sum + (Number(log.xpGained) || 0), 0);
  const dailyXpCap = Math.max(1, Number(data.profile.xpRules?.dailyXpSoftCap) || DEFAULT_XP_RULES.dailyXpSoftCap);
  const dailyXpProgress = Math.min(100, Math.round(todayXp / dailyXpCap * 100));
  const top = recommendations[0];
  const alternatives = recommendations.slice(1, 3);
  const skillRows = stats.activeSkills.slice().sort((a, b) => ({ decaying: 0, warning: 1, active: 2 }[a.status] - ({ decaying: 0, warning: 1, active: 2 }[b.status])) || a.score - b.score);
  const recent = stats.lastSevenLogs.slice(0, 3);
  const dueReviews = getDueAnalogyReviews(data, now);
  const streakNote = todayCount ? t('today-practice-note',{n:todayCount},language) : stats.streakDays ? t('streak-reminder',{n:stats.streakDays+1},language) : translateText('今天練一次，開始累積連續天數',language);
  const greeting=translateText(`${getGreeting(now,data.profile.timezone)}，`,language);
  const setupState = getTodaySetupState(data);
  const storageWarningHtml = storageWarning ? `<aside class="storage-pressure-banner" role="status">${escapeHtml(t('storage-pressure-warning',{percent:storagePercent},language))} <a href="#/settings">${escapeHtml(translateText('前往設定',language))}</a></aside>` : '';
  if (setupState === 'empty') {
    const showOnboarding = isGoogleUser && !data.profile.onboardingDismissedAt;
    const setupContent = showOnboarding ? '' : renderGettingStartedCard(data,language,'empty',aiAvailable);
    return `${pageHeader(`${greeting}${data.profile.displayName}`, '今天也為一項能力留一點練習時間。', `<span class="today-count">${escapeHtml(todayCount ? t('today-practice-count',{n:todayCount},language) : t('today-recommendations',{n:recommendations.length},language))}</span>`, '')}${storageWarningHtml}<section class="stats-grid today-stats">${renderStatCard('history', translateText('連續練習',language), t('day-count',{n:stats.streakDays},language), streakNote, 'mint')}${renderStatCard('spark', translateText('累積經驗值',language), `${stats.totalXp.toLocaleString()} XP`, `${translateText('近 7 日 +',language)}${stats.weekXp} XP`, 'gold')}${renderStatCard('check', translateText('已驗證類比',language), t('card-count',{n:stats.verifiedCount},language), t('verified-this-week',{n:stats.newVerifiedThisWeek},language), 'blue')}</section>${setupContent}<div class="today-setup-extras"><!--TODAY-EXTRAS--></div>`;
  }
  return `${pageHeader(`${greeting}${data.profile.displayName}`, '今天也為一項能力留一點練習時間。', `<span class="today-count">${escapeHtml(todayCount ? t('today-practice-count',{n:todayCount},language) : t('today-recommendations',{n:recommendations.length},language))}</span>`, guide)}${storageWarningHtml}${reminderVisible?`<section class="reminder-banner">${icon('clock',19)}<div><strong>${escapeHtml(translateText('今天的練習提醒',language))}</strong><p>${escapeHtml(translateText('現在可以回到今日任務，完成一小段練習。',language))}</p></div><button class="icon-button" data-action="dismiss-reminder" aria-label="${escapeHtml(translateText('關閉提醒',language))}">×</button></section>`:''}
    <section class="stats-grid today-stats">${renderStatCard('history', translateText('連續練習',language), t('day-count',{n:stats.streakDays},language), streakNote, 'mint')}${renderStatCard('spark', translateText('累積經驗值',language), `${stats.totalXp.toLocaleString()} XP`, `${translateText('近 7 日 +',language)}${stats.weekXp} XP`, 'gold')}${renderStatCard('check', translateText('已驗證類比',language), t('card-count',{n:stats.verifiedCount},language), t('verified-this-week',{n:stats.newVerifiedThisWeek},language), 'blue')}</section><section class="today-xp-meter" aria-label="${escapeHtml(translateText('今日 XP 進度',language))}"><div class="today-xp-meter-heading"><strong>${escapeHtml(translateText('今日 XP',language))}</strong><span>${todayXp.toLocaleString()} / ${dailyXpCap.toLocaleString()} XP</span></div><div class="today-xp-meter-track" role="progressbar" aria-label="${escapeHtml(translateText('今日 XP 進度',language))}" aria-valuemin="0" aria-valuemax="${dailyXpCap}" aria-valuenow="${Math.min(todayXp,dailyXpCap)}"><span style="width:${dailyXpProgress}%"></span></div></section>${renderBossDashboard(data,now,language)}${dueReviews.length?renderDueReviewPanel(dueReviews,language):''}
    <div class="dashboard-grid"><section class="dashboard-main">${renderTodayRecommendation(data,top,language,setupState,aiAvailable,isGoogleUser&&!data.profile.onboardingDismissedAt)}<!--TODAY-EXTRAS-->
      ${renderTodayAlternatives(data,alternatives,language,setupState)}<article class="panel recent-panel"><div class="panel-heading"><div><h2>最近活動</h2><p>${escapeHtml(translateText('每次有效練習都會記下 XP 明細。',language))}</p></div><a class="text-link" href="#/history">${escapeHtml(translateText('查看全部',language))} ${icon('arrow',15)}</a></div>${recent.length ? `<div class="recent-list">${recent.map((log)=>renderRecentLog(log,data,language)).join('')}</div>` : `<p class="muted-empty">${escapeHtml(translateText('完成第一段練習後，紀錄會顯示在這裡。',language))}</p>`}</article>
    </section><aside class="dashboard-side"><article class="panel skill-overview"><div class="panel-heading"><div><h2>${escapeHtml(translateText('技能狀態',language))}</h2><p>${escapeHtml(translateText('近期練習活躍度',language))}</p></div><span class="soft-count">${escapeHtml(t('skill-count',{n:stats.activeSkills.length},language))}</span></div>${skillRows.length ? `<div class="skill-mini-list">${skillRows.slice(0,5).map((skill)=>renderSkillMini(skill,data,now,{clickable:true},language)).join('')}</div>` : `<p class="muted-empty">${escapeHtml(translateText('先建立一項技能，開始追蹤你的練習。',language))}</p>`}<a class="panel-footer-link" href="#/skills">${escapeHtml(translateText('前往技能樹',language))} ${icon('arrow',15)}</a></article>${renderAnalogySpotlight(data,language)}<article class="reminder-card"><div class="reminder-icon">${icon('clock',18)}</div><div><strong>${escapeHtml(translateText('每日站內提醒',language))}</strong><p>${data.profile.reminderEnabled ? `${escapeHtml(t('daily-reminder-description',{time:data.profile.reminderTime},language))}` : escapeHtml(translateText('目前已暫停每日提醒。',language))}</p><a href="#/settings">${escapeHtml(translateText('調整提醒時間',language))}</a></div></article></aside></div>`;
}

function renderDueReviewPanel(items, language = 'zh-TW') {
  return `<section class="panel review-queue-panel"><div class="panel-heading"><div><h2>${escapeHtml(t('today-due-review-count',{n:items.length},language))}</h2><p>${escapeHtml(translateText('先回想，再看參考答案並自評。',language))}</p></div></div><div class="due-review-list">${items.slice(0, 3).map((item) => `<article class="due-review-item"><div><strong>${escapeHtml(item.concept)}</strong><small>${escapeHtml(item.selfCheckQuestion || translateText('回想這張卡的核心概念與限制。',language))}</small></div><button class="button button-secondary" type="button" data-action="start-analogy-review" data-id="${escapeHtml(item.id)}">${escapeHtml(translateText('開始複習',language))}</button></article>`).join('')}</div>${items.length>3?`<a class="text-link due-review-all" href="#/analogies?due=1">${escapeHtml(t('today-due-review-all',{n:items.length},language))}</a>`:''}</section>`;
}

function renderRecentLog(log, data, language = 'zh-TW') {
  const quest = data.quests.find((item) => item.id === log.questId);
  const skill = data.skills.find((item) => item.id === log.skillId);
  const analogy = data.analogies.find((item) => item.id === log.analogyId);
  const when = formatDate(log.createdAt, data.profile.timezone, { year: undefined }, language);
  return `<button class="recent-item" data-action="show-log" data-id="${escapeHtml(log.id)}"><span class="recent-check">${icon('check',16)}</span><span class="recent-details"><strong>${escapeHtml(quest?.title || (analogy ? `${translateText('驗證：',language)}${analogy.concept}` : translateText('練習紀錄',language)))}</strong><small>${escapeHtml(skill?.name || translateText('技能',language))} <i>·</i> ${escapeHtml(t('minutes',{n:log.durationMin},language))} <i>·</i> ${escapeHtml(when)}</small></span><b>+${log.xpGained} XP</b></button>`;
}

function renderAnalogySpotlight(data, language = 'zh-TW') {
  const card = data.analogies.find((item) => item.status === 'verified') || data.analogies.find((item) => item.status === 'organized');
  if (!card) return `<article class="analogy-spotlight"><span class="spotlight-kicker">${escapeHtml(translateText('類比靈感',language))}</span><h3>${escapeHtml(translateText('建立第一張類比卡',language))}</h3><p>${escapeHtml(translateText('把抽象概念連到熟悉的情境，保存後也能連結練習。',language))}</p><a href="#/analogies">${escapeHtml(translateText('前往類比卡庫',language))} ${icon('arrow',15)}</a></article>`;
  const mapping = card.mapping?.[0];
  return `<article class="analogy-spotlight"><div class="spotlight-top"><span class="spotlight-kicker">${escapeHtml(translateText('類比靈感',language))}</span>${badge(translateText(statusLabels[card.status],language),card.status === 'verified'?'success':'neutral')}</div><h3>${escapeHtml(card.concept)}</h3><p>${escapeHtml(card.analogyText)}</p>${mapping ? `<small>${escapeHtml(mapping.conceptElement)} ↔ ${escapeHtml(mapping.familiarElement)}</small>` : ''}<a href="#/analogies">${escapeHtml(translateText('查看類比卡',language))} ${icon('arrow',15)}</a></article>`;
}

function renderSkillPage(data, now, includeArchived = false, language = 'zh-TW') {
  const attributes = [...data.attributes].sort((a,b)=>a.sortOrder-b.sortOrder).filter((item)=>includeArchived || !item.archived);
  const actions = `${button('new-attribute','新增領域',{kind:'secondary',iconName:'plus'})}${button('new-skill','新增技能',{kind:'primary',iconName:'plus'})}`;
  const attributeSections = attributes.map((attribute,index)=>{
    const skills=data.skills.filter((item)=>item.attributeId===attribute.id && (includeArchived||!item.archived));
    const available=skills.filter((skill)=>isSkillUnlocked(skill,data));
    const emptyMessage=skills.length?t('skill-locked-empty',{},language):translateText('這個領域尚無技能。',language);
    return `<section class="attribute-card panel ${attribute.archived?'is-archived':''}"><div class="attribute-heading"><div class="attribute-mark">${icon('skills',20)}</div><div class="attribute-title"><h2>${escapeHtml(attribute.name)} ${attribute.archived?badge(translateText('已封存',language),'neutral'):''}</h2><p>${escapeHtml(attribute.description || translateText('為這個領域累積可持續的練習。',language))}</p></div><div class="attribute-actions"><button class="icon-button" aria-label="${escapeHtml(translateText('向上排序',language))}" data-action="move-attribute" data-id="${attribute.id}" data-direction="-1" ${index===0?'disabled':''}>↑</button><button class="icon-button" aria-label="${escapeHtml(translateText('向下排序',language))}" data-action="move-attribute" data-id="${attribute.id}" data-direction="1" ${index===attributes.length-1?'disabled':''}>↓</button><button class="icon-button" aria-label="${escapeHtml(translateText('編輯領域',language))}" data-action="edit-attribute" data-id="${attribute.id}">${icon('edit',17)}</button><button class="icon-button" aria-label="${escapeHtml(translateText(attribute.archived?'恢復':'封存',language))}${escapeHtml(translateText('領域',language))}" data-action="toggle-attribute" data-id="${attribute.id}" data-archived="${attribute.archived}">${icon(attribute.archived?'check':'archive',17)}</button></div></div><div class="skill-grid">${available.length?available.map((skill)=>renderSkillCard(skill,data,now,language)).join(''):`<div class="empty-inline">${escapeHtml(translateText(emptyMessage,language))}${button('new-skill',translateText('新增技能',language),{iconName:'plus',extra:`data-attribute-id="${attribute.id}"`})}</div>`}</div></section>`;
  }).join('');
  const tree = renderSkillTreeVisualization(attributes.filter((item)=>!item.archived), data, now, language);
  return `${pageHeader('技能樹','把持續練習的能力，整理成看得見的成長。',actions)}<div class="toolbar-row"><label class="toggle-control"><input type="checkbox" data-setting="showArchivedSkills" ${includeArchived?'checked':''}/><span>顯示封存項目</span></label><span class="toolbar-note">XP 永久累積；活躍度只反映近期練習。</span></div>${tree}<div class="attribute-list">${attributeSections||`<article class="panel empty-card"><h2>${escapeHtml(translateText('還沒有領域',language))}</h2><p>${escapeHtml(translateText('新增一個領域，開始整理技能。',language))}</p>${button('new-attribute',translateText('新增領域',language),{kind:'primary',iconName:'plus'})}</article>`}</div>`;
}

function renderSkillTreeVisualization(attributes,data,now,language='zh-TW') {
  const branches=attributes.map((attribute)=>{
    const skills=data.skills.filter((skill)=>skill.attributeId===attribute.id&&!skill.archived);
    const leaves=skills.map((skill)=>{
      const requirement=getSkillUnlockRequirement(skill,data);
      if(requirement&&!requirement.unlocked) {
        const prerequisite=requirement.skill;
        const aria=t('skill-locked-aria',{skill:skill.name,prerequisite:prerequisite?.name||'未知技能',level:requirement.requiredLevel},language);
        return `<button type="button" class="skill-tree-leaf is-locked" data-action="edit-skill" data-id="${escapeHtml(skill.id)}" title="${escapeHtml(aria)}" aria-label="${escapeHtml(aria)}"><span class="skill-tree-bud" aria-hidden="true">✿</span><span class="skill-tree-leaf-name">${escapeHtml(skill.name)}</span><small>${escapeHtml(t('skill-unlock-progress',{skill:prerequisite?.name||'未知技能',current:requirement.currentLevel,level:requirement.requiredLevel},language))}</small></button>`;
      }
      const activity=getActivityStatus(skill,data.profile,now);
      const state=skill.lastActiveAt?activity.status:'unstarted';
      const level=getLevel(skill.totalXp,data.profile.xpRules.levelStepXp);
      const label=state==='unstarted'?'尚無練習紀錄':activityLabels[state];
      return `<button type="button" class="skill-tree-leaf is-${state}" data-action="skill-details" data-id="${escapeHtml(skill.id)}" aria-label="${escapeHtml(`${skill.name}，Lv. ${level}，${translateText(label,language)}`)}"><span class="skill-tree-leaf-shape" aria-hidden="true"></span><span class="skill-tree-leaf-name">${escapeHtml(skill.name)}</span><small>Lv. ${level}</small></button>`;
    });
    const available=skills.filter((skill)=>isSkillUnlocked(skill,data));
    const stateCounts=available.reduce((counts,skill)=>{
      const status=skill.lastActiveAt?getActivityStatus(skill,data.profile,now).status:'unstarted';
      counts[status]=(counts[status]||0)+1;
      return counts;
    },{active:0,warning:0,decaying:0,unstarted:0});
    const branchState=stateCounts.decaying>stateCounts.active?'decaying':stateCounts.active?'active':stateCounts.warning?'warning':'unstarted';
    return `<section class="skill-tree-branch is-${branchState}"><div class="skill-tree-branch-heading"><span class="skill-tree-branch-knot" aria-hidden="true"></span><strong>${escapeHtml(attribute.name)}</strong><small>${skills.length}</small></div><div class="skill-tree-leaves">${leaves.length?leaves.join(''):`<span class="skill-tree-empty">${escapeHtml(translateText('這個領域尚無技能。',language))}</span>`}</div></section>`;
  });
  const availableSkills=getAvailableSkills(data);
  const activeCount=availableSkills.filter((skill)=>skill.lastActiveAt&&getActivityStatus(skill,data.profile,now).status==='active').length;
  const totalXp=data.skills.reduce((sum,skill)=>sum+Number(skill.totalXp||0),(Number(data.profile.bossBonusXp)||0)+(Number(data.profile.quizBonusXp)||0));
  const playerLevel=getLevel(totalXp,data.profile.xpRules.levelStepXp);
  return `<section class="panel skill-tree-visualization"><div class="skill-tree-heading"><div><h2>${escapeHtml(translateText('能力之樹',language))}</h2><p>${escapeHtml(translateText('活躍的枝幹會發光；久未練習的枝葉會轉為暖黃色。XP 與等級仍保留在下方技能卡。',language))}</p></div><div class="skill-tree-player-level"><span>${icon('skills',18)}</span><strong>Lv. ${playerLevel}</strong><small>${totalXp.toLocaleString()} XP</small></div></div>${branches.length?`<div class="skill-tree-map"><div class="skill-tree-trunk" aria-hidden="true"></div><div class="skill-tree-branches">${branches.join('')}</div></div>`:`<div class="skill-tree-empty-state">${icon('skills',24)}<span>${escapeHtml(translateText('建立領域與技能後，成長樹會在這裡展開。',language))}</span></div>`}<div class="skill-tree-legend"><span><i class="is-active"></i>${escapeHtml(translateText('近期穩定',language))} · ${activeCount}</span><span><i class="is-warning"></i>${escapeHtml(translateText('需要練習',language))}</span><span><i class="is-decaying"></i>${escapeHtml(translateText('衰減中',language))}</span><span><i class="is-unstarted"></i>${escapeHtml(translateText('尚無練習紀錄',language))}</span><span><i class="is-locked"></i>${escapeHtml(t('skill-locked-legend',{},language))}</span></div></section>`;
}

function renderSkillCard(skill,data,now,language='zh-TW'){
  const {activity,level,progress,nextLevelXp}=skillProgress(skill,data,now);
  const recent=skill.lastActiveAt?(activity.inactiveDays===0?translateText('最近練習：今天',language):t('practice-recent-days',{n:activity.inactiveDays},language)):translateText('尚無練習紀錄',language);
  return `<article class="skill-card ${skill.archived?'is-archived':''}"><div class="skill-card-head"><div class="skill-card-glyph">${icon('spark',18)}</div><div class="skill-card-menu">${button('skill-details',translateText('詳情',language),{kind:'ghost',id:skill.id})}<button class="icon-button" aria-label="${escapeHtml(translateText('編輯技能',language))}" data-action="edit-skill" data-id="${skill.id}">${icon('edit',16)}</button><button class="icon-button" aria-label="${escapeHtml(translateText(skill.archived?'恢復':'封存',language))}${escapeHtml(translateText('技能',language))}" data-action="toggle-skill" data-id="${skill.id}" data-archived="${skill.archived}">${icon(skill.archived?'check':'archive',16)}</button></div></div><h3>${escapeHtml(skill.name)}</h3><p>${escapeHtml(skill.description||translateText('尚未新增技能描述。',language))}</p><div class="skill-card-metrics"><span>Lv. <b>${level}</b></span><span><b>${Number(skill.totalXp||0).toLocaleString()}</b> XP</span></div><div class="level-meter"><span style="width:${progress}%"></span></div><div class="skill-card-foot"><span class="skill-recent-label">${escapeHtml(recent)}</span>${activity.status!=='active'?badge(translateText(activityLabels[activity.status],language),activityTone(activity.status)):''}<small>${escapeHtml(t('next-level-xp',{n:Math.max(0,nextLevelXp-skill.totalXp).toLocaleString()},language))}</small></div></article>`;
}

function renderAnalogyPage(data, filters, lectureFiles = [], language = 'zh-TW', now = new Date()) {
  const skills=getAvailableSkills(data);
  const q=(filters.analogyQuery||'').trim().toLowerCase();
  const today=dateKey(now,data.profile?.timezone||'Asia/Taipei');
  const lectures=[...new Set(data.analogies.map((item)=>item.sourceLecture).filter(Boolean))].sort((a,b)=>a.localeCompare(b,language));
  const list=data.analogies.filter((item)=>(item.status!=='archived'||filters.analogyStatus==='archived')&&(!filters.analogyStatus||item.status===filters.analogyStatus)).filter((item)=>!filters.analogyDueOnly||(item.status==='verified'&&item.nextReviewAt&&item.nextReviewAt<=today)).filter((item)=>!filters.analogySkill||item.skillIds?.includes(filters.analogySkill)).filter((item)=>!filters.analogyTag||item.tags?.includes(filters.analogyTag)).filter((item)=>!filters.analogyLecture||item.sourceLecture===filters.analogyLecture).filter((item)=>!q||[item.concept,item.summary,item.sourceContext,item.analogyText,item.sourceLecture,...(item.tags||[]),...(item.mapping||[]).flatMap((m)=>[m.conceptElement,m.familiarElement])].join(' ').toLowerCase().includes(q));
  const visibleList=list.slice(0,Math.max(50,Number(filters.analogyLimit)||50));
  const actions=`${button('new-analogy',translateText('手動建立',language),{iconName:'plus'})}${button('generate-analogy',translateText('AI 生成草稿',language),{kind:'secondary',iconName:'spark'})}${button('choose-study-file',translateText('從講義擷取概念',language),{kind:'primary',iconName:'book',extra:'data-origin="analogies"'})}${button('open-lecture-library','管理本機講義')}`;
  const tags=[...new Set(data.analogies.flatMap((item)=>item.tags||[]))].sort((a,b)=>a.localeCompare(b,'zh-TW'));
  const chapterCards=filters.analogyLecture?data.analogies.filter((item)=>item.sourceLecture===filters.analogyLecture&&item.status==='verified'):[];
  const chapterReview=chapterCards.length?`<section class="lecture-chapter-review panel"><div><strong>${escapeHtml(t('lecture-chapter-title',{name:filters.analogyLecture},language))}</strong><small>${escapeHtml(t('lecture-chapter-card-count',{n:chapterCards.length},language))}</small></div><div class="inline-actions"><button type="button" class="button button-secondary" data-action="quiz-lecture-cards" data-lecture="${escapeHtml(filters.analogyLecture)}">用這份講義的卡片出題</button><button type="button" class="button button-primary" data-action="start-lecture-review" data-lecture="${escapeHtml(filters.analogyLecture)}">${escapeHtml(t('lecture-review-chapter',{},language))}</button></div></section>`:'';
  const lectureLibrary=buildLectureLibrary({files:lectureFiles,analogies:data.analogies||[],quizSets:data.quizSets||[]});
  const savedLectureSection=lectureFiles.length?`<section class="panel lecture-source-panel"><div class="section-heading"><div><h2>從已匯入講義建立卡片</h2><p>概念快取可重用，不會再次消耗 AI 額度。</p></div><button type="button" class="button button-secondary" data-action="open-lecture-library">管理本機講義</button></div><ul class="lecture-file-list">${lectureFiles.map((file)=>`<li><div><strong>${escapeHtml(file.lectureName||file.fileName)}</strong><small>${file.conceptCache?.concepts?.length?'已保存概念清單':'尚未擷取概念'} · 有原文（這台裝置）</small></div><button type="button" class="button button-primary" data-action="extract-saved-lecture" data-id="${escapeHtml(file.id)}">${file.conceptCache?.concepts?.length?'查看已擷取概念':'擷取概念並建立卡片'}</button></li>`).join('')}</ul></section>`:'';
  const missingLectureEntries=buildLectureLibrary({files:lectureFiles,analogies:data.analogies||[],quizSets:data.quizSets||[]}).filter((item)=>!item.hasOriginal);
  const missingLectureSection=missingLectureEntries.length?`<section class="panel lecture-source-panel"><h2>從已匯入講義建立卡片</h2><ul class="lecture-file-list">${missingLectureEntries.map((item)=>`<li><div><strong>${escapeHtml(item.lectureName)}</strong><small>這台裝置沒有原文</small></div><button type="button" class="button button-secondary" data-action="reimport-lecture-original" data-origin="analogies" data-lecture="${escapeHtml(item.lectureName)}">重新匯入原文</button></li>`).join('')}</ul></section>`:'';
  const localizedLectureSection=lectureLibrary.length?`<section class="panel lecture-source-panel"><div class="section-heading"><div><h2>${escapeHtml(quizText('quiz-analogy-library-heading',{},language))}</h2><p>${escapeHtml(quizText('quiz-analogy-library-note',{},language))}</p></div><button type="button" class="button button-secondary" data-action="open-lecture-library">${escapeHtml(quizText('quiz-manage-local-action',{},language))}</button></div><ul class="lecture-file-list">${lectureLibrary.map((item)=>`<li><div><strong>${escapeHtml(item.lectureName)}</strong><small>${item.hasOriginal?escapeHtml(quizText('quiz-material-status-local',{},language)):escapeHtml(quizText('quiz-material-status-missing',{},language))}${item.hasOriginal?` · ${escapeHtml(quizText(item.file.conceptCache?.concepts?.length?'quiz-cached-concepts':'quiz-extract-concepts',{},language))}`:''}</small></div>${item.hasOriginal?`<button type="button" class="button button-primary" data-action="extract-saved-lecture" data-id="${escapeHtml(item.file.id)}">${escapeHtml(quizText(item.file.conceptCache?.concepts?.length?'quiz-view-concepts':'quiz-extract-concepts',{},language))}</button>`:`<button type="button" class="button button-secondary" data-action="reimport-lecture-original" data-origin="analogies" data-lecture="${escapeHtml(item.lectureName)}">${escapeHtml(quizText('quiz-reimport-source',{},language))}</button>`}</li>`).join('')}</ul></section>`:'';
  return `${pageHeader('類比卡庫','用熟悉的情境建立理解，也記下比喻的邊界。',actions)}<p class="study-file-disclosure">${escapeHtml(t('study-file-disclosure',{},language))}</p><input type="file" accept="application/pdf,.txt,.md,text/plain,text/markdown" data-study-file hidden /><section class="panel filter-panel"><div class="filter-search">${icon('search',18)}<input type="search" placeholder="${escapeHtml(translateText('搜尋概念、情境或標籤',language))}" value="${escapeHtml(filters.analogyQuery||'')}" data-filter="analogyQuery" /></div><div class="filter-selects">${selectField('狀態','status',filters.analogyStatus||'',[['','全部狀態'],['draft','草稿'],['organized','已整理'],['verified','已驗證'],['archived','已封存']])}${selectField(t('analogy-due-filter-label',{},language),'analogyDueOnly',filters.analogyDueOnly?'1':'',[['',t('analogy-due-all',{},language)],['1',t('analogy-due-only',{},language)]])}${selectField('技能','skill',filters.analogySkill||'',[['','全部技能'],...skills.map((skill)=>[skill.id,skill.name])])}${selectField('標籤','tag',filters.analogyTag||'',[['','全部標籤'],...tags.map((tag)=>[tag,tag])])}${selectField(t('analogy-lecture-filter-label',{},language),'lecture',filters.analogyLecture||'',[['',t('analogy-all-lectures',{},language)],...lectures.map((lecture)=>[lecture,lecture])])}</div></section>${language==='zh-TW'?`${savedLectureSection}${missingLectureSection}`:localizedLectureSection}${chapterReview}<div class="result-count">${escapeHtml(t('card-count',{n:list.length},language))}</div><div class="analogy-grid">${list.length?visibleList.map((item)=>renderAnalogyCard(item,data,language,now)).join(''):`<article class="panel empty-card"><div class="empty-symbol">${icon('book',24)}</div><h3>${escapeHtml(translateText(q?'找不到符合的類比卡':'還沒有類比卡',language))}</h3><p>${escapeHtml(translateText(q?'試試其他關鍵字或清除篩選條件。':'手動建立一張卡，或產生 AI 草稿再自行確認。',language))}</p>${button('new-analogy',translateText('建立類比卡',language),{kind:'primary',iconName:'plus'})}</article>`}</div>${list.length>visibleList.length?`<div class="list-pagination"><button type="button" class="button button-secondary" data-action="show-more" data-page="analogies">${escapeHtml(t('show-more-count',{shown:visibleList.length,total:list.length},language))}</button></div>`:''}`;
}

function renderAnalogyCard(item,data,language='zh-TW',now=new Date()){
  const skillNames=(item.skillIds||[]).map((id)=>data.skills.find((skill)=>skill.id===id)?.name).filter(Boolean);
  const mapping=(item.mapping||[]).slice(0,2);
  const nextReview=item.status==='verified'&&item.nextReviewAt?`<small class="analogy-next-review">${escapeHtml(translateText('下次複習日',language))}：${escapeHtml(item.nextReviewAt)}</small>`:'';
  const dueForReview=item.status==='verified'&&item.nextReviewAt&&item.nextReviewAt<=dateKey(now,data.profile?.timezone||'Asia/Taipei');
  const bossRoster=(data.bossBattles||[]).some((boss)=>(boss.status==='active'||boss.status==='retreated')&&(boss.cardIds||[]).includes(item.id));
  const archiveAction=item.status==='archived'?'':bossRoster
    ?`<span class="boss-roster-lock-label">${escapeHtml(translateText('Boss 戰名單中',language))}</span><button class="icon-button" type="button" aria-label="${escapeHtml(translateText('Boss 戰名單中的卡片無法封存',language))}" title="${escapeHtml(translateText('Boss 戰名單中的卡片無法封存',language))}" disabled>${icon('archive',16)}</button>`
    :`<button class="icon-button" aria-label="${escapeHtml(translateText('封存類比卡',language))}" data-action="archive-analogy" data-id="${escapeHtml(item.id)}">${icon('archive',16)}</button>`;
  return `<article class="analogy-card panel"><div class="analogy-card-top"><div class="analogy-symbol">${icon('book',20)}</div>${badge(translateText(statusLabels[item.status]||'草稿',language),item.status==='verified'?'success':item.status==='draft'?'caution':'neutral')}</div><h2><button class="analogy-title-button" data-action="view-analogy" data-id="${escapeHtml(item.id)}">${escapeHtml(item.concept)}</button></h2><p class="analogy-summary">${escapeHtml(item.summary||item.analogyText)}</p><div class="mapping-box"><span class="mapping-label">${escapeHtml(translateText('情境對應',language))}</span>${mapping.map((row)=>`<div class="mapping-row"><span>${escapeHtml(row.conceptElement)}</span>${icon('arrow',14)}<span>${escapeHtml(row.familiarElement)}</span></div>`).join('')}</div>${item.workedExample||item.selfCheckQuestion||item.memoryHook?`<details class="teaching-card-details"><summary>${escapeHtml(translateText('帶例子練習與記憶提示',language))}</summary>${item.workedExample?`<p><b>${escapeHtml(translateText('帶例子走一次',language))}</b><br/>${escapeHtml(item.workedExample).replace(/\n/g,'<br/>')}</p>`:''}${item.selfCheckQuestion?`<p><b>${escapeHtml(translateText('換你想想',language))}</b><br/>${escapeHtml(item.selfCheckQuestion)}</p>`:''}${item.memoryHook?`<p class="teaching-memory-compact"><b>${escapeHtml(translateText('一句話記住',language))}</b><br/>${escapeHtml(item.memoryHook)}</p>`:''}</details>`:''}<div class="analogy-card-meta">${skillNames.map((name)=>`<span>${escapeHtml(name)}</span>`).join('')||`<span>${escapeHtml(translateText('尚未連結技能',language))}</span>`}${item.sourceLecture?`<span class="analogy-lecture-tag">${escapeHtml(item.sourceLecture)}</span>`:''}${(item.tags||[]).map((tag)=>`<span class="analogy-tag">#${escapeHtml(tag)}</span>`).join('')}<small>${escapeHtml(t('verification-count',{n:item.verifiedCount||0},language))}</small>${nextReview}</div><div class="card-action-row">${dueForReview?button('start-analogy-review',t('start-review',{},language),{kind:'primary',id:item.id}):item.status==='draft'?button('edit-analogy',translateText('檢查草稿',language),{kind:'primary',id:item.id}):item.status==='archived'?button('restore-analogy',translateText('恢復',language),{kind:'secondary',id:item.id}):button('verify-analogy',translateText('記錄驗證',language),{kind:'secondary',id:item.id})}${button('edit-analogy',translateText('編輯',language),{kind:'ghost',id:item.id})}${archiveAction}</div></article>`;
}

function renderTaskPage(data,filters,now=new Date(),language='zh-TW'){
  const skills=getAvailableSkills(data);
  const scope=filters.taskScope||'open';
  const q=(filters.taskQuery||'').trim().toLowerCase();
  const list=data.quests.filter((item)=>{
    if(scope==='open') return item.status==='todo'||item.status==='in_progress';
    if(scope==='completed') return item.status==='completed';
    if(scope==='archived') return item.status==='archived';
    return true;
  }).filter((item)=>!filters.taskSkill||item.skillId===filters.taskSkill).filter((item)=>!q||[item.title,item.description,data.skills.find((skill)=>skill.id===item.skillId)?.name].join(' ').toLowerCase().includes(q)).sort((a,b)=>Number(b.priority||0)-Number(a.priority||0));
  const visibleList=list.slice(0,Math.max(50,Number(filters.taskLimit)||50));
  return `${pageHeader('任務','安排一段今天真的做得到的練習。',button('new-quest',translateText('新增任務',language),{kind:'primary',iconName:'plus'}))}<section class="panel task-toolbar"><div class="task-tabs">${[['open','待辦'],['all','全部'],['completed','已完成'],['archived','封存']].map(([key,label])=>`<button class="task-tab ${scope===key?'active':''}" data-action="task-scope" data-scope="${key}">${escapeHtml(translateText(label,language))}</button>`).join('')}</div><div class="task-filter-controls"><div class="filter-search compact-search">${icon('search',17)}<input type="search" placeholder="${escapeHtml(translateText('搜尋任務或技能',language))}" value="${escapeHtml(filters.taskQuery||'')}" data-filter="taskQuery" /></div>${selectField('技能','taskSkill',filters.taskSkill||'',[['',translateText('全部技能',language)],...skills.map((skill)=>[skill.id,skill.name])])}</div></section><div class="result-count">${escapeHtml(t('task-count',{n:list.length},language))}</div><div class="task-list">${list.length?visibleList.map((quest)=>renderTaskRow(quest,data,now,language)).join(''):`<article class="panel empty-card"><div class="empty-symbol">${icon('tasks',24)}</div><h3>${escapeHtml(translateText('目前沒有這類任務',language))}</h3><p>${escapeHtml(translateText('建立一項練習，或調整上方的任務篩選。',language))}</p>${scope==='open'?button('new-quest',translateText('新增任務',language),{kind:'primary',iconName:'plus'}):''}</article>`}</div>${list.length>visibleList.length?`<div class="list-pagination"><button type="button" class="button button-secondary" data-action="show-more" data-page="tasks">${escapeHtml(t('show-more-count',{shown:visibleList.length,total:list.length},language))}</button></div>`:''}`;
}

function renderTaskRow(quest,data,now=new Date(),language='zh-TW'){
  const skill=data.skills.find((item)=>item.id===quest.skillId);
  const analogy=data.analogies.find((item)=>item.id===quest.analogyId);
  const done=quest.status==='completed';
  const overdue=Boolean(quest.dueAt&&quest.dueAt<dateKey(now,data.profile.timezone)&&!done&&quest.status!=='archived');
  const dueText=quest.dueAt?(overdue?t('overdue-date',{date:quest.dueAt},language):t('due-date',{date:quest.dueAt},language)):'';
  const archivedSkill=Boolean(skill?.archived);
  const skillStatus=archivedSkill?badge(bossText('技能已封存','Skill archived',language),'warning'):'';
  const skillActions=archivedSkill&&quest.status!=='completed'&&quest.status!=='archived'
    ? `${button('edit-quest',bossText('改選技能','Change skill',language),{kind:'secondary',id:quest.id})}${button('reactivate-task-skill',bossText('重新啟用技能','Reactivate skill',language),{kind:'ghost',id:skill.id})}` : '';
  return `<article class="task-row panel ${done?'task-done':''}"><div class="task-check ${done?'checked':''}">${done?icon('check',16):icon('clock',16)}</div><div class="task-row-body"><div class="task-title-line"><h2>${escapeHtml(quest.title)}</h2>${badge(translateText(questStatusLabels[quest.status]||'待辦',language),done?'success':quest.status==='in_progress'?'neutral':'caution')}${skillStatus}${quest.recurrence==='weekly'?badge(translateText('每週重複',language),'neutral'):''}${overdue?badge(translateText('已逾期',language),'warning'):''}${quest.isBlocked?badge(translateText('卡關',language),'warning'):''}</div><p>${escapeHtml(quest.description||'')}</p><div class="metadata-row task-metadata"><span>${icon('skills',14)} ${escapeHtml(skill?.name||translateText('技能已封存',language))}</span><span>${icon('clock',14)} ${escapeHtml(t('estimated-minutes',{n:quest.estimatedDurationMin},language))}</span><span>${escapeHtml(t('difficulty-label',{difficulty:translateText(difficultyLabels[quest.difficulty]||'中等',language)},language))}</span>${quest.dueAt?`<span>${escapeHtml(dueText)}</span>`:''}${analogy?`<span>${icon('book',14)} ${escapeHtml(analogy.concept)}</span>`:''}</div></div><div class="task-row-actions">${!done&&quest.status!=='archived'?button('start-quest',translateText('記錄練習',language),{kind:'primary',id:quest.id}):''}${!done&&quest.status!=='archived'?button('complete-quest',translateText('完成任務',language),{kind:'secondary',id:quest.id}):''}${done?button('log-quest',translateText('再次練習',language),{kind:'secondary',id:quest.id}):''}${skillActions}${button('edit-quest',translateText('編輯',language),{kind:'ghost',id:quest.id})}${quest.status==='archived'?button('restore-quest',translateText('恢復',language),{kind:'ghost',id:quest.id}):button('archive-quest',translateText('封存',language),{kind:'ghost',id:quest.id,iconName:'archive'})}</div></article>`;
}

function renderHistory(data,now,filters={},language='zh-TW',sharedStats=null){
  const stats=sharedStats||measureView('history:stats',()=>buildStats(data,now));
  const reviewStats=measureView('history:review-stats',()=>getAnalogyReviewStats(data));
  const heatmap=measureView('history:heatmap',()=>buildLearningHeatmap(data,now));
  const weeklyReview=measureView('history:weekly-review',()=>buildWeeklyReview(data,now));
  const max=Math.max(30,...stats.activityDays.map((day)=>day.minutes));
  const activeFilters=[filters.historyFrom,filters.historyTo,filters.historySkill,filters.historyQuest].some(Boolean);
  const loggedSkillIds=new Set(data.activityLogs.map((log)=>log.skillId).filter(Boolean));
  const loggedQuestIds=new Set(data.activityLogs.map((log)=>log.questId).filter(Boolean));
  const historySkills=[...getAvailableSkills(data).map((skill)=>[skill.id,skill.name]),...data.skills.filter((skill)=>skill.archived&&loggedSkillIds.has(skill.id)).map((skill)=>[skill.id,`${skill.name}${bossText('（已封存）',' (archived)',language)}`])];
  const historyQuests=[...data.quests.filter((quest)=>quest.status!=='archived'&&!quest.archived).map((quest)=>[quest.id,quest.title]),...data.quests.filter((quest)=>(quest.status==='archived'||quest.archived)&&loggedQuestIds.has(quest.id)).map((quest)=>[quest.id,`${quest.title}${bossText('（已封存）',' (archived)',language)}`])];
  const invalidSkillFilter=Boolean(filters.historySkill&&!historySkills.some(([id])=>id===filters.historySkill));
  const invalidQuestFilter=Boolean(filters.historyQuest&&!historyQuests.some(([id])=>id===filters.historyQuest));
  const activityRows=[...data.activityLogs]
    .filter((log)=>!filters.historyFrom||log.localDate>=filters.historyFrom)
    .filter((log)=>!filters.historyTo||log.localDate<=filters.historyTo)
    .filter((log)=>!filters.historySkill||log.skillId===filters.historySkill)
    .filter((log)=>!filters.historyQuest||log.questId===filters.historyQuest)
    .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const visibleActivityRows=activityRows.slice(0,Math.max(50,Number(filters.historyLimit)||50));
  const historyFilters=`<div class="history-filter-bar">${field('開始日期','historyFrom',filters.historyFrom||'',{type:'date'})}${field('結束日期','historyTo',filters.historyTo||'',{type:'date'})}${selectField('技能','historySkill',filters.historySkill||'',[['','全部技能'],...historySkills])}${selectField('任務','historyQuest',filters.historyQuest||'',[['','全部任務'],...historyQuests])}${activeFilters?`<button class="button button-ghost" type="button" data-action="clear-history-filters">${bossText('清除篩選','Clear filters',language)}</button>`:''}</div>`;
  const filterMissing=invalidSkillFilter||invalidQuestFilter;
  const hasUnarchivedSkills=data.skills.some((skill)=>!skill.archived);
  const noSkillMessage=`<p>${escapeHtml(t('weekly-no-skills',{},language))} <a href="#/skills">${escapeHtml(translateText('前往技能樹',language))}</a></p>`;
  const mostPracticedContent=hasUnarchivedSkills
    ? (weeklyReview.mostPracticedSkills.length
      ? `<ul>${weeklyReview.mostPracticedSkills.map((item)=>`<li>${escapeHtml(item.skill.name)} <b>+${item.xp} XP</b></li>`).join('')}</ul>`
      : `<p>${escapeHtml(t(weeklyReview.period==='current'?'weekly-no-practice-current':'weekly-no-practice-previous',{},language))}</p>`)
    : `<p>${escapeHtml(t('weekly-no-skills',{},language))}</p>`;
  const inactiveSkillsContent=hasUnarchivedSkills
    ? (weeklyReview.inactiveSkills.length
      ? `<ul>${weeklyReview.inactiveSkills.map((skill)=>`<li>${escapeHtml(skill.name)}</li>`).join('')}</ul>`
      : `<p>${escapeHtml(t(weeklyReview.period==='current'?'weekly-no-inactive-current':'weekly-no-inactive-previous',{},language))}</p>`)
    : noSkillMessage;
  const weekSummary=`<section class="panel weekly-review-panel"><div class="panel-heading"><div><h2>${escapeHtml(translateText(weeklyReview.period==='current'?'本週回顧':'上週回顧',language))}</h2><p>${escapeHtml(`${weeklyReview.from} – ${weeklyReview.to}`)}</p></div><span class="soft-count">${escapeHtml(t('day-count',{n:weeklyReview.activeDays},language))}</span></div><div class="weekly-review-stats"><div><strong>${weeklyReview.minutes}</strong><small>${escapeHtml(translateText('分鐘',language))}</small></div><div><strong>${weeklyReview.xp}</strong><small>XP</small></div><div><strong>${weeklyReview.completedTasks}</strong><small>${escapeHtml(translateText('完成任務',language))}</small></div><div><strong>${weeklyReview.newVerifications}</strong><small>${escapeHtml(t('new-verification-label',{},language))}</small></div></div><div class="weekly-review-columns"><div><h3>${escapeHtml(translateText('投入最多的技能',language))}</h3>${mostPracticedContent}</div><div><h3>${escapeHtml(translateText('可以重新開始的技能',language))}</h3>${inactiveSkillsContent}</div></div><form data-form="weekly-review" class="weekly-goal-form"><label class="field"><span>${escapeHtml(translateText('下週想完成什麼？',language))}</span><input name="weeklyReviewGoal" maxlength="200" value="${escapeHtml(weeklyReview.goal)}" placeholder="例如：每天複習一張資料結構類比卡" /></label><button class="button button-secondary" type="submit">${escapeHtml(translateText('保存下週目標',language))}</button></form></section>`;
  const heatmapPanel=`<section class="panel heatmap-panel"><div class="panel-heading"><div><h2>${escapeHtml(translateText('學習熱力圖',language))}</h2><p>${escapeHtml(t('heatmap-summary',{days:heatmap.totalDays,minutes:heatmap.totalMinutes},language))}</p></div><div class="heatmap-legend"><span>${escapeHtml(translateText('少',language))}</span>${[0,1,2,3,4].map((level)=>`<i class="heatmap-cell heat-level-${level}"></i>`).join('')}<span>${escapeHtml(translateText('多',language))}</span></div></div><p class="heatmap-scroll-hint" hidden>${escapeHtml(t('heatmap-scroll-hint',{},language))}</p><div class="heatmap-scroll"><div class="heatmap-grid">${heatmap.weeks.map((week)=>`<div class="heatmap-week">${week.map((day)=>day?`<span class="heatmap-cell heat-level-${day.intensity}" title="${escapeHtml(t('heatmap-tooltip',{date:day.date,count:day.count,minutes:day.minutes,xp:day.xp},language))}" aria-label="${escapeHtml(t('heatmap-aria',{date:day.date,count:day.count,minutes:day.minutes},language))}"></span>`:'<span class="heatmap-cell heat-empty" aria-hidden="true"></span>').join('')}</div>`).join('')}</div></div></section>`;
  const comparison=reviewStats.spacingComparison;
  const comparisonCard=(label,group)=>`<article><span>${escapeHtml(t(label,{},language))}</span><strong>${group.accuracy===null?'—':`${group.accuracy}%`}</strong><small>${escapeHtml(t('review-comparison-sample',{cards:group.cards,reviews:group.reviews},language))}</small></article>`;
  const practice = reviewStats.practiceRatingTotals;
  const reviewPanel = `
    <section class="panel review-outcomes">
      <div class="panel-heading"><div><h2>${escapeHtml(t('review-outcomes-title',{},language))}</h2><p>${escapeHtml(t('review-outcomes-note',{},language))}</p></div><span class="soft-count">${escapeHtml(t('review-outcomes-scope',{n:reviewStats.reviewCount},language))}</span></div>
      <div class="review-outcome-grid">
        <article><span>${escapeHtml(t('review-remembered-rate',{},language))}</span><strong>${reviewStats.accuracy===null?'—':`${reviewStats.accuracy}%`}</strong><small class="review-rating-breakdown">${escapeHtml(t('review-rating-breakdown',{remembered:reviewStats.rememberedCount,fuzzy:reviewStats.fuzzyCount,forgotten:reviewStats.forgottenCount},language))}</small></article>
        <article><span>${escapeHtml(t('review-average-interval',{},language))}</span><strong>${reviewStats.averageIntervalDays===null?'—':`${reviewStats.averageIntervalDays.toFixed(1)} ${escapeHtml(t('days-unit',{},language))}`}</strong></article>
        <article><span>${escapeHtml(t('review-graduated-cards',{},language))}</span><strong>${reviewStats.graduatedCards}</strong></article>
      </div>
      <p class="review-practice-summary">${escapeHtml(t('review-practice-summary',{n:practice.total,remembered:practice.remembered,fuzzy:practice.fuzzy,forgotten:practice.forgotten},language))}</p>
    </section>
    <section class="panel review-comparison"><div class="panel-heading"><div><h2>${escapeHtml(t('review-comparison-title',{},language))}</h2><p>${escapeHtml(t('review-comparison-note',{},language))}</p></div></div><div class="review-comparison-grid">${comparisonCard('review-spaced-group',comparison.spaced)}${comparisonCard('review-not-repeated-group',comparison.notRepeated)}</div></section>`;
  return `${pageHeader('紀錄與覆盤','回顧練習、XP 與技能活躍趨勢。')}${weekSummary}${heatmapPanel}${reviewPanel}<section class="stats-grid history-stats">${renderStatCard('history','近 7 日有效練習',t('day-count',{n:stats.weekActiveDays},language),translateText('每個有完成紀錄的日期計一天',language),'mint')}${renderStatCard('clock','近 7 日練習時間',t('duration-hours-minutes',{h:Math.floor(stats.weekMinutes/60),m:stats.weekMinutes%60},language),t('observation-window',{n:stats.activityDays.length},language),'blue')}${renderStatCard('spark','近 7 日獲得 XP',`${stats.weekXp} XP`,translateText('依保存的結算明細加總',language),'gold')}</section><div class="history-grid"><article class="panel chart-panel"><div class="panel-heading"><div><h2>近七日練習</h2><p>${escapeHtml(translateText('依使用者時區統計實際紀錄時間。',language))}</p></div><span class="soft-count">${escapeHtml(translateText('最近 7 天',language))}</span></div><div class="week-chart">${stats.activityDays.map((day)=>`<div class="chart-day"><div class="chart-track"><span style="height:${Math.max(day.minutes?8:0,Math.min(100,(day.minutes/max)*100))}%" title="${escapeHtml(t('minutes',{n:day.minutes},language))}"></span></div><b>${day.date.slice(5).replace('-','/')}</b><small>${day.minutes?escapeHtml(t('minutes',{n:day.minutes},language)):'—'}</small></div>`).join('')}</div></article><article class="panel balance-panel"><div class="panel-heading"><div><h2>${escapeHtml(translateText('技能活躍比例',language))}</h2><p>${escapeHtml(translateText('封存技能不列入計算。',language))}</p></div></div><div class="ratio-value">${Math.round(stats.activeRatio*100)}<small>%</small></div><div class="activity-meter large-meter"><span class="meter-success" style="width:${stats.activeRatio*100}%"></span></div><p>${stats.activeSkills.filter((skill)=>skill.status!=='active').length?escapeHtml(t('skills-need-attention',{n:stats.activeSkills.filter((skill)=>skill.status!=='active').length},language)):escapeHtml(translateText('目前啟用的技能都在活躍狀態。',language))}</p></article></div><article class="panel log-panel"><div class="panel-heading"><div><h2>${escapeHtml(translateText('練習紀錄',language))}</h2><p>${escapeHtml(translateText('每筆 XP 明細以建立當下規則計算。',language))}</p></div><span class="soft-count">${escapeHtml(t('log-count',{n:activityRows.length},language))}</span></div>${historyFilters}${filterMissing?`<div class="empty-inline" role="alert">${bossText('找不到這個篩選條件','This filter could not be found',language)}</div>`:activityRows.length?`<div class="log-list">${visibleActivityRows.map((log)=>renderLogRow(log,data,language)).join('')}</div>${activityRows.length>visibleActivityRows.length?`<div class="list-pagination"><button type="button" class="button button-secondary" data-action="show-more" data-page="history">${escapeHtml(t('show-more-count',{shown:visibleActivityRows.length,total:activityRows.length},language))}</button></div>`:''}`:`<div class="empty-inline">${escapeHtml(translateText(activeFilters?'沒有符合篩選條件的紀錄，請調整日期、技能或任務。':'完成一段練習後，活動紀錄會顯示在這裡。',language))}</div>`}</article>`;
}

function renderLogRow(log,data,language='zh-TW'){
  const task=data.quests.find((item)=>item.id===log.questId); const skill=data.skills.find((item)=>item.id===log.skillId); const analogy=data.analogies.find((item)=>item.id===log.analogyId);
  return `<button class="log-row" data-action="show-log" data-id="${escapeHtml(log.id)}"><span class="recent-check">${icon('check',15)}</span><span class="log-row-main"><strong>${escapeHtml(task?.title||(analogy?`${translateText('驗證：',language)}${analogy.concept}`:translateText('練習活動',language)))}</strong><small>${escapeHtml(skill?.name||translateText('技能',language))} · ${escapeHtml(log.localDate)} · ${escapeHtml(t('minutes',{n:log.durationMin},language))}${analogy?` · ${escapeHtml(translateText('驗證',language))} “${escapeHtml(analogy.concept)}”`:''}</small></span><span class="log-xp">+${log.xpGained} XP</span>${icon('chevron',16,'muted-icon')}</button>`;
}

function conflictEntityLabel(item) {
  return item?.concept || item?.name || item?.title || item?.result || item?.localDate || item?.id || '未命名項目';
}

export const SYNC_CONFLICT_FIELD_NAMES = {
  name:'名稱', title:'標題', concept:'概念', totalXp:'XP', status:'狀態', description:'說明',
  result:'結果', reflection:'心得', durationMin:'練習時間', dueAt:'截止日期', deadline:'考試日期',
  type:'任務類型', difficulty:'難度', priority:'優先級', estimatedDurationMin:'預估時間', baseXp:'基礎 XP',
  recurrence:'重複頻率', skillId:'關聯技能', attributeId:'所屬領域', decayDays:'衰減起點', archived:'封存狀態',
  isBlocked:'卡關狀態', prerequisiteSkillId:'前置技能', unlockRequiredLevel:'解鎖所需等級', sortOrder:'排序位置',
  verificationEvidence:'驗證證據', verificationType:'驗證方式', verificationRewardGranted:'驗證獎勵', xpGained:'獲得 XP', questId:'關聯任務',
  analogyId:'關聯類比卡', taskCompleted:'任務完成狀態', completedOverdue:'逾期完成', xpBreakdown:'XP 結算明細',
  xpRuleSnapshot:'當時 XP 規則', localDate:'練習日期', levelAfter:'練習後等級', lastActiveAt:'最近練習時間', activityScore:'活躍度分數', activityStatus:'活躍度狀態',
  cardIds:'卡片名單', lectures:'講義', hits:'戰鬥紀錄', attackLog:'戰鬥紀錄', weakCardIds:'弱點卡片',
  scratchCounts:'模糊次數', forgottenCounts:'忘記次數', totalAttacks:'攻擊次數', rewardXp:'獎勵 XP',
  defeatedAt:'擊敗時間', retreatedAt:'撤退時間', abandonedAt:'放棄時間',
  sourceType:'來源類型', sourceFileId:'本機講義檔案', sourceCardIds:'來源卡片', settings:'出題設定', questions:'題目', attempts:'作答紀錄',
  questionCount:'題數', questionTypes:'題型', selectedItemIds:'出題範圍', options:'選項', answer:'答案', question:'題目內容', explanation:'解析', evidence:'原文依據',
  startedAt:'開始時間', finishedAt:'交卷時間', answers:'作答內容', questionId:'題目識別碼', response:'作答', feedback:'批改回饋', selfAssessed:'自行評估', reviewAddedAt:'加入複習時間', reviewCardId:'複習卡片', score:'分數',
  bossBonusXp:'Boss 獎勵 XP', practiceRatings:'額外練習自評', createdAt:'建立時間', sourceLecture:'講義名稱', sourceContext:'熟悉情境', skillIds:'關聯技能',
  summary:'概念摘要', analogyText:'情境化解釋', workedExample:'帶例子走一次', memoryHook:'記憶句',
  selfCheckQuestion:'自我檢查問題', selfCheckAnswer:'自我檢查參考答案', mapping:'知識點與情境元素對應',
  mappingText:'知識點與情境元素對應', limitations:'類比限制', limitationsText:'類比限制',
  confusionPoints:'易混淆點', confusionPointsText:'易混淆點', tags:'標籤', tagsText:'標籤',
  verifiedCount:'驗證次數', firstVerifiedAt:'首次驗證時間', verificationNote:'驗證備註', reviewIntervalDays:'複習間隔',
  nextReviewAt:'下次複習日', lastReviewedAt:'上次複習日', reviewCount:'複習次數', reviewStats:'複習統計',
};

function syncConflictDifferences(local = {}, remote = {}, language = 'zh-TW') {
  const localItems = [];
  const remoteItems = [];
  const collections = [
    ['attributes', '領域'], ['skills', '技能'], ['analogies', '類比卡'],
    ['quests', '任務'], ['activityLogs', '練習紀錄'], ['bossBattles', 'Boss'], ['quizSets','講義測驗'],
  ];
  for (const [key, kind] of collections) {
    const localById = new Map((local[key] || []).map((item) => [item.id, item]));
    const remoteById = new Map((remote[key] || []).map((item) => [item.id, item]));
    for (const [id, item] of localById) {
      const cloudItem = remoteById.get(id);
      const label = `${translateText(kind, language)}「${conflictEntityLabel(item)}」`;
      if (!cloudItem) localItems.push(label);
      else if (!sameSyncedState(item, cloudItem)) {
        const changed = [...new Set([...Object.keys(item || {}), ...Object.keys(cloudItem || {})])]
          .filter((field) => !['updatedAt', 'ownerUid'].includes(field) && !sameSyncedState(item[field], cloudItem[field]))
          .map((field) => translateText(SYNC_CONFLICT_FIELD_NAMES[field] || field, language));
        localItems.push(`${translateText('本機版本', language)}：${label}${changed.length ? `（${changed.join('、')}）` : ''}`);
        remoteItems.push(`${translateText('雲端版本', language)}：${translateText(kind, language)}「${conflictEntityLabel(cloudItem)}」${changed.length ? `（${changed.join('、')}）` : ''}`);
      }
    }
    for (const [id, item] of remoteById) {
      if (!localById.has(id)) remoteItems.push(`${translateText(kind, language)}「${conflictEntityLabel(item)}」`);
    }
  }
  if (!sameSyncedState(local.profile || {}, remote.profile || {})) {
    localItems.push(translateText('個人設定有修改', language));
    remoteItems.push(translateText('個人設定有修改', language));
  }
  const progressDates = new Set([...Object.keys(local.dailyProgress || {}), ...Object.keys(remote.dailyProgress || {})]);
  for (const date of progressDates) {
    const hasLocal = Object.hasOwn(local.dailyProgress || {}, date);
    const hasRemote = Object.hasOwn(remote.dailyProgress || {}, date);
    if (hasLocal && !hasRemote) localItems.push(`${date} ${translateText('練習進度', language)}`);
    else if (hasRemote && !hasLocal) remoteItems.push(`${date} ${translateText('練習進度', language)}`);
    else if (!sameSyncedState(local.dailyProgress[date], remote.dailyProgress[date])) {
      localItems.push(`${date} ${translateText('本機練習進度', language)}`);
      remoteItems.push(`${date} ${translateText('雲端練習進度', language)}`);
    }
  }
  if (!localItems.length && !remoteItems.length) {
    localItems.push(translateText('其他同步設定', language));
    remoteItems.push(translateText('其他同步設定', language));
  }
  return { localItems, remoteItems };
}

function renderSyncBackups(backups = [], language = 'zh-TW') {
  const sideNames = {
    device: translateText('衝突時的本機資料', language),
    cloud: translateText('衝突時的雲端資料', language),
    recovery: translateText('還原前的本機資料', language),
  };
  const entries = backups.map((backup) => `<div class="sync-backup-entry"><div><strong>${escapeHtml(sideNames[backup.side] || backup.side)}</strong><small>${escapeHtml(backup.savedAt ? new Date(backup.savedAt).toLocaleString(language) : '')}</small></div><div class="sync-backup-actions">${button('download-sync-backup',translateText('下載 JSON',language),{id:backup.side,iconName:'download'})}${button('restore-sync-backup',translateText('還原此版本',language),{id:backup.side})}</div></div>`).join('');
  return `<article class="panel data-card sync-backups-card"><h2>${escapeHtml(translateText('同步備份',language))}</h2><p>${escapeHtml(translateText('衝突處理時保存的本機與雲端版本，也會保留最近一次還原前的資料。可下載檢查或還原，還原會取代目前進度。',language))}</p>${entries || `<div class="local-data-notice">${escapeHtml(translateText('目前沒有同步備份。',language))}</div>`}</article>`;
}

function renderStorageUsageBreakdown(usage = {}, language = 'zh-TW') {
  const rows = [
    ['storage-primary-data', usage.primaryChars],
    ['storage-sync-backups', usage.syncBackupChars],
    ['storage-import-snapshots', usage.importSnapshotChars],
    ['storage-yujian-other-data', usage.yujianOtherChars],
    ['storage-other-site-data', usage.otherSiteChars],
  ];
  const outsideShare = (Number(usage.otherSiteChars) || 0) / ESTIMATED_LOCAL_STORAGE_LIMIT_CHARS;
  const outsideNote = outsideShare > 0.2 ? `<p class="storage-other-site-warning" role="note">${escapeHtml(t('storage-other-site-warning',{},language))}</p>` : '';
  return `<ul class="storage-usage-breakdown">${rows.map(([key,chars])=>`<li>${escapeHtml(t(key,{},language))}<span>${escapeHtml(formatStorageChars(chars))}</span></li>`).join('')}</ul>${outsideNote}`;
}

function renderSettings(data, uiPreferences = { theme: 'system', language: 'zh-TW' }, isGoogleUser = false, achievementCatalog = null, equippedAchievement = null, cloudSyncStatus = 'local', cloudSyncMessage = '', canInstallPwa = false, importSnapshot = null, syncBackups = [], lectureFiles = [], lectureStorageEstimate = null, settingsSection = '', storageUsageSummary = null, aiAvailable = true){
  const p=data.profile; const rawRules={...DEFAULT_XP_RULES,...p.xpRules,difficultyBonus:{...DEFAULT_XP_RULES.difficultyBonus,...p.xpRules?.difficultyBonus}}; const xpAdjustments=getXpRuleAdjustments(rawRules); const xpAdjustmentMap=new Map(xpAdjustments.map((item)=>[item.key,item])); const rules=clampXpRules(rawRules); const decay=p.decayDefaults;
  const detectedTimezone=Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const supportedTimeZones=typeof Intl.supportedValuesOf==='function' ? Intl.supportedValuesOf('timeZone') : ['Asia/Taipei','Asia/Tokyo','Asia/Seoul','Asia/Singapore','UTC','Europe/London','Europe/Berlin','America/New_York','America/Los_Angeles'];
  const languageOptions=LANGUAGE_OPTIONS.map(([code,label])=>[code,label]);
  const estimatedStorageChars=JSON.stringify(data).length+'analogy-rpg.mock-data.v1'.length;
  const usage=storageUsageSummary||{primaryChars:estimatedStorageChars,syncBackupChars:0,importSnapshotChars:0,yujianOtherChars:0,otherSiteChars:0,totalChars:estimatedStorageChars};
  const storagePercent=getStorageUsagePercent(usage.totalChars);
  const storageUsage=`<section class="storage-usage ${storagePercent>=80?'storage-warning':''}"><div class="storage-usage-heading"><strong>${escapeHtml(translateText('本機資料使用量估算',uiPreferences.language))} · ${escapeHtml(t('storage-usage-heading',{},uiPreferences.language))}</strong><span>${escapeHtml(t('storage-usage-summary',{percent:storagePercent,used:formatStorageChars(usage.totalChars)},uiPreferences.language))}</span></div><progress value="${storagePercent}" max="110" aria-label="${escapeHtml(t('storage-usage-heading',{},uiPreferences.language))}"></progress>${renderStorageUsageBreakdown(usage,uiPreferences.language)}<small>${escapeHtml(t('storage-usage-note',{},uiPreferences.language))}</small></section>`;
  const importSnapshotPanel=importSnapshot?`<div class="local-data-notice"><strong>匯入前快照已保存</strong><p>${escapeHtml(importSnapshot.savedAt?new Date(importSnapshot.savedAt).toLocaleString():'')}</p>${button('restore-import-snapshot','還原匯入前資料',{iconName:'history'})}</div>`:'';
  const exampleBase=Math.floor(Number(rules.baseXp||0)*Math.min(50/Math.max(1,Number(rules.baseXpBlockMinutes)||25),Math.max(1,Number(rules.baseXpBlockCap)||4)));
  const exampleDuration=Math.min(Math.floor(50/Math.max(1,Number(rules.durationStepMinutes)||15))*Number(rules.durationStepXp||0),Number(rules.durationCap||0));
  const exampleDifficulty=50>=Number(rules.baseXpBlockMinutes||25)?Number(rules.difficultyBonus.medium||0):0;
  const xpExample=t('xp-example',{base:exampleBase,duration:exampleDuration,difficulty:exampleDifficulty,total:exampleBase+exampleDuration+exampleDifficulty},uiPreferences.language);
  const xpRuleDescriptions=buildXpRuleDescriptions({language:uiPreferences.language,xpRules:rules});
  const xpAdjustmentHelp=(key)=>{const adjustment=xpAdjustmentMap.get(key);return adjustment?t('settings-xp-adjusted-help',{original:adjustment.original,min:adjustment.min,max:adjustment.max,value:adjustment.value},uiPreferences.language):'';};
  const xpField=(label,name,value,ruleKey,options={})=>{const range=ruleKey==='difficultyBonus'?XP_RULE_LIMITS.difficultyBonus[options.difficulty]:XP_RULE_LIMITS[ruleKey];const key=ruleKey==='difficultyBonus'?`difficultyBonus.${options.difficulty}`:ruleKey;const help=[options.help,xpAdjustmentHelp(key)].filter(Boolean).join(' ');return field(label,name,value,{...options,help,min:range.min,max:range.max});};
  const xpAdjustmentNotice=xpAdjustments.length?`<p class="local-data-notice" role="status">${escapeHtml(t('settings-xp-adjusted-count',{n:xpAdjustments.length},uiPreferences.language))}</p>`:'';
  const syncCopy = cloudSyncStatus==='loading'?'正在讀取雲端資料…':cloudSyncStatus==='synced'?'Firestore 即時同步已連線；此 Google 帳號的資料會在裝置間同步。':cloudSyncMessage||'尚未同步到 Firestore；目前資料仍保存在此瀏覽器。請先匯出 JSON 備份。';
  const syncBackupPanel = isGoogleUser ? renderSyncBackups(syncBackups, uiPreferences.language) : '';
  const directionProfile=parseLearnerProfile(p.learnerProfile);
  const directionSuggestion=parseDirectionSuggestion(p.directionSuggestion);
  const directionSavedFields=Object.values(directionProfile?.fields||{}).filter((item)=>Array.isArray(item?.value)?item.value.length>0:Boolean(String(item?.value||'').trim())).length;
  const directionPanel=`<article class="panel direction-settings-card"><h2>${escapeHtml(t('direction-finder-settings',{},uiPreferences.language))}</h2><p>${directionSavedFields?escapeHtml(t('direction-finder-saved-count',{n:directionSavedFields},uiPreferences.language)):escapeHtml(t('direction-finder-empty-state',{},uiPreferences.language))}</p><div class="inline-actions"><button type="button" class="button button-secondary" data-action="open-direction-finder">${escapeHtml(t(directionSavedFields?'direction-finder-edit':'direction-finder-open',{},uiPreferences.language))}</button>${directionSuggestion?`<button type="button" class="button button-secondary" data-action="open-direction-finder" data-regenerate="1" ${aiAvailable ? "" : "disabled"}>${escapeHtml(t('direction-finder-regenerate',{},uiPreferences.language))}</button><button type="button" class="button button-secondary" data-action="view-direction-suggestion">${escapeHtml(t('direction-finder-view-last',{},uiPreferences.language))}</button>`:''}<button type="button" class="button button-secondary" data-action="delete-direction-data" ${directionSavedFields||directionSuggestion?'':'disabled'}>${escapeHtml(t('direction-finder-delete',{},uiPreferences.language))}</button></div>${aiAvailable?'':`<p class="muted-copy" role="note">${escapeHtml(t('direction-finder-offline',{},uiPreferences.language))}</p>`}</article>`;
  const lectureFileTotal=(lectureFiles.reduce((sum,file)=>sum+(Number(file.size)||0),0)/1024/1024).toFixed(1);
  const lectureFilePanel = `<article class="panel data-card lecture-file-panel"><h2>${escapeHtml(translateText('本機講義檔案',uiPreferences.language))}</h2><p>${escapeHtml(translateText('講義原文只保存在這台裝置的瀏覽器，不會同步到 Firestore；用原文出題時，內容會傳給 Gemini。',uiPreferences.language))}</p><p class="muted-copy"><span>${escapeHtml(translateText('已保存',uiPreferences.language))}</span> ${lectureFiles.length} <span>${escapeHtml(translateText('個檔案',uiPreferences.language))}</span> · ${lectureFileTotal} MB · <span>${lectureStorageEstimate?.usage===undefined?escapeHtml(translateText('瀏覽器未提供儲存空間用量',uiPreferences.language)):escapeHtml(translateText('瀏覽器用量',uiPreferences.language))}</span>${lectureStorageEstimate?.usage===undefined?'':` ${(lectureStorageEstimate.usage/1024/1024).toFixed(1)} MB${lectureStorageEstimate.quota?` / ${(lectureStorageEstimate.quota/1024/1024).toFixed(1)} MB`:''}`}</p>${lectureFiles.length?`<ul class="lecture-file-list">${lectureFiles.map((file)=>`<li><div><strong>${escapeHtml(file.lectureName||file.fileName)}</strong><small>${escapeHtml(file.fileName)} · ${(Number(file.size||0)/1024/1024).toFixed(2)} MB · ${escapeHtml(new Date(file.savedAt).toLocaleDateString(uiPreferences.language))}</small></div><div class="inline-actions"><button type="button" class="button button-secondary" data-action="quiz-saved-file" data-id="${escapeHtml(file.id)}">${escapeHtml(translateText('用原文出題',uiPreferences.language))}</button><button type="button" class="button button-secondary" data-action="rename-lecture-file" data-id="${escapeHtml(file.id)}">改名</button><button type="button" class="button button-secondary" data-action="delete-lecture-file" data-id="${escapeHtml(file.id)}">${escapeHtml(translateText('刪除',uiPreferences.language))}</button></div></li>`).join('')}</ul>`:`<p class="muted-empty">${escapeHtml(translateText('尚未保存講義原文。',uiPreferences.language))}</p>`}<button type="button" class="button button-secondary" data-action="refresh-lecture-storage">${escapeHtml(translateText('重新檢查空間',uiPreferences.language))}</button></article>`;
  const accountCard = isGoogleUser
    ? `<article class="panel data-card"><h2>Google 帳號資料</h2><p>${cloudSyncStatus==='synced'?'學習資料已連接此 Google 帳號。':'學習資料目前保存在此瀏覽器。'}</p><div class="local-data-notice ${cloudSyncStatus==='synced'?'sync-success':''}">${escapeHtml(syncCopy)}</div>${importSnapshotPanel}${cloudSyncStatus==='synced'?'':button('retry-cloud-sync','重試 Firestore 同步',{iconName:'history'})}${storageUsage}<div class="stacked-actions">${button('export-data','匯出 JSON',{iconName:'download'})}${button('import-data','匯入 JSON',{iconName:'download'})}<input type="file" accept="application/json,.json" data-import-file hidden />${button('delete-cloud-data',t('delete-cloud-button',{},uiPreferences.language),{iconName:'trash',kind:'danger',disabled:cloudSyncStatus==='loading'})}</div></article>${syncBackupPanel}`
    : `<article class="panel data-card"><h2>資料管理</h2><p>匯出或匯入此瀏覽器中的示範資料。</p>${importSnapshotPanel}${storageUsage}<div class="stacked-actions">${button('export-data','匯出 JSON',{iconName:'download'})}${button('import-data','匯入 JSON',{iconName:'download'})}<input type="file" accept="application/json,.json" data-import-file hidden />${button('reset-data','重設示範資料',{iconName:'history'})}${button('delete-demo','清除示範帳號資料',{iconName:'trash',kind:'danger'})}</div></article>`;
  return `${pageHeader('設定','調整提醒、計分與個人偏好。')}<div class="settings-layout"><form class="panel settings-form" data-form="settings"><div class="panel-heading"><div><h2>個人偏好</h2><p>時間與日期會依你的時區呈現。</p></div></div>${xpAdjustmentNotice}<section class="appearance-settings"><div class="panel-heading compact-heading"><div><h2>外觀與語言</h2><p>偏好只保存在這個瀏覽器。</p></div></div><div class="appearance-controls"><label class="field"><span>介面語言</span><select data-ui-language>${languageOptions.map(([code,label])=>`<option value="${code}" ${code===uiPreferences.language?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label><label class="field theme-setting"><span>${escapeHtml(translateText('色彩主題',uiPreferences.language))}</span><select data-ui-theme><option value="system" ${uiPreferences.theme==='system'?'selected':''}>${escapeHtml(translateText('跟隨系統',uiPreferences.language))}</option><option value="light" ${uiPreferences.theme==='light'?'selected':''}>${escapeHtml(translateText('淺色',uiPreferences.language))}</option><option value="dark" ${uiPreferences.theme==='dark'?'selected':''}>${escapeHtml(translateText('深色',uiPreferences.language))}</option></select></label></div></section><section class="panel pwa-settings"><div><h2>安裝與裝置通知</h2><p>${escapeHtml(t('pwa-description',{},uiPreferences.language))}</p></div><div class="pwa-actions">${button('install-pwa',canInstallPwa?'安裝喻見':'加入主畫面',{iconName:'spark'})}${button('test-notification','測試通知',{iconName:'clock'})}</div><p class="muted-copy">${escapeHtml(t('test-notification-description',{},uiPreferences.language))}</p></section><hr/><div class="form-grid">${timezoneField(p.timezone,detectedTimezone,supportedTimeZones,new Date(),uiPreferences.language)}${field('每日提醒時間','reminderTime',p.reminderTime,{type:'time',required:true,help:t('daily-reminder-description',{time:p.reminderTime},uiPreferences.language)})}<label class="check-field full-width"><input type="checkbox" name="reminderEnabled" ${p.reminderEnabled?'checked':''}/><span><strong>啟用站內提醒</strong><small>只有開啟網站時才會顯示提醒。</small></span></label></div><details class="advanced-settings"${settingsSection==='xp-rules'?' open':''}><summary>進階設定：XP 與技能活躍度</summary><p class="xp-rule-example">${escapeHtml(xpExample)}</p><div class="panel-heading compact-heading"><div><h2 id="xp-rules">XP 規則</h2><p>${escapeHtml(xpRuleDescriptions.rangeNote)}</p><h3>${escapeHtml(xpRuleDescriptions.practiceTitle)}</h3><p>${escapeHtml(t('xp-rules-summary',{minutes:rules.baseXpBlockMinutes,cap:rules.dailyXpSoftCap,multiplier:Math.round(rules.dailyXpOverCapMultiplier*100)},uiPreferences.language))}</p></div></div><div class="form-grid three-cols">${xpField('新任務預設 XP','baseXp',rules.baseXp,'baseXp',{type:'number',step:1,required:true})}${xpField('每段基礎 XP 時間（分鐘）','baseXpBlockMinutes',rules.baseXpBlockMinutes,'baseXpBlockMinutes',{type:'number',step:1,required:true})}${xpField('單筆基礎 XP 上限段數','baseXpBlockCap',rules.baseXpBlockCap,'baseXpBlockCap',{type:'number',step:1,required:true})}${xpField('時長加成每幾分鐘','durationStepMinutes',rules.durationStepMinutes,'durationStepMinutes',{type:'number',step:1,required:true})}${xpField('每段時長加成 XP','durationStepXp',rules.durationStepXp,'durationStepXp',{type:'number',step:1,required:true})}${xpField('時長加成上限 XP','durationCap',rules.durationCap,'durationCap',{type:'number',step:1,required:true})}${xpField('每日 XP 軟上限','dailyXpSoftCap',rules.dailyXpSoftCap,'dailyXpSoftCap',{type:'number',step:1,required:true})}${xpField('超過上限後 XP 比例（0–1）','dailyXpOverCapMultiplier',rules.dailyXpOverCapMultiplier,'dailyXpOverCapMultiplier',{type:'number',step:0.05,required:true,help:'預設 0.5，即當日累積超過軟上限後，每點原始 XP 仍給 50%。'})}${xpField('連續日每日加成','streakBonusPerDay',rules.streakBonusPerDay,'streakBonusPerDay',{type:'number',step:1,required:true})}${xpField('連續加成上限','streakBonusCap',rules.streakBonusCap,'streakBonusCap',{type:'number',step:1,required:true})}${xpField('首次類比驗證 XP','analogyVerificationXp',rules.analogyVerificationXp,'analogyVerificationXp',{type:'number',step:1,required:true})}<label class="field"><span>每級 XP 步距</span><input type="number" name="levelStepXp" min="${XP_RULE_LIMITS.levelStepXp.min}" max="${XP_RULE_LIMITS.levelStepXp.max}" step="1" required value="${escapeHtml(rules.levelStepXp)}"/><small>${escapeHtml([t('settings-level-step-help',{step:ACHIEVEMENT_LEVEL_STEP_XP},uiPreferences.language),xpAdjustmentHelp('levelStepXp')].filter(Boolean).join(' '))}</small></label></div><div class="difficulty-settings"><strong>難度加成</strong><div class="form-grid three-cols">${xpField('簡單','easyBonus',rules.difficultyBonus.easy,'difficultyBonus',{difficulty:'easy',type:'number',step:1,required:true})}${xpField('中等','mediumBonus',rules.difficultyBonus.medium,'difficultyBonus',{difficulty:'medium',type:'number',step:1,required:true})}${xpField('困難','hardBonus',rules.difficultyBonus.hard,'difficultyBonus',{difficulty:'hard',type:'number',step:1,required:true})}</div></div><section class="xp-rule-explanation"><h3>${escapeHtml(xpRuleDescriptions.lectureTitle)}</h3><p>${escapeHtml(xpRuleDescriptions.quizFormula)}</p><p>${escapeHtml(xpRuleDescriptions.quizExamples)}</p><p>${escapeHtml(xpRuleDescriptions.quizDailyLimit)}</p><p>${escapeHtml(xpRuleDescriptions.quizRescore)}</p><p>${escapeHtml(xpRuleDescriptions.quizSoftCap)}</p></section><section class="xp-rule-explanation"><h3>${escapeHtml(xpRuleDescriptions.bossTitle)}</h3><p>${escapeHtml(xpRuleDescriptions.bossHealth)}</p><p>${escapeHtml(xpRuleDescriptions.bossReward)}</p><p>${escapeHtml(xpRuleDescriptions.bossRevoke)}</p><p>${escapeHtml(xpRuleDescriptions.bossSoftCap)}</p></section><hr/><div class="panel-heading compact-heading"><div><h2>活躍度衰減</h2><p>各項技能也可設定個別衰減天數。</p></div></div><div class="form-grid three-cols">${field('衰減起點（天）','decayDays',decay.decayDays,{type:'number',min:1,step:1,required:true})}${field('預警提前（天）','warningDays',decay.warningDays,{type:'number',min:0,step:1,required:true})}${field('每日下降分數','dailyLoss',decay.dailyLoss,{type:'number',min:1,step:1,required:true})}${field('活躍度下限','floor',decay.floor,{type:'number',min:0,max:100,step:1,required:true})}</div></details><div class="form-actions"><button class="button button-primary" type="submit">儲存設定</button></div></form><aside class="settings-side">${directionPanel}<article class="panel onboarding-link-card"><h2>${escapeHtml(t('settings-onboarding-title',{},uiPreferences.language))}</h2>${isGoogleUser?`<p>${escapeHtml(t('settings-onboarding-description',{},uiPreferences.language))}</p>${button('restart-onboarding',t('settings-restart-onboarding',{},uiPreferences.language),{iconName:'book'})}`:`<p>${escapeHtml(t('onboarding-google-only',{},uiPreferences.language))}</p>`}</article><article class="panel guide-link-card"><h2>完整使用說明</h2><p>查看喻見的操作流程、類比卡檢查方式、XP 規則與資料備份說明。</p><a class="button button-secondary" href="./喻見類比RPG系統使用說明_v2.docx" download>完整使用說明</a></article><article class="panel achievement-link-card"><h2>稱號與成就</h2><p>你的學習里程碑與佩戴稱號都在獨立頁面查看。</p><a class="button button-secondary" href="#/achievements">查看稱號與成就</a></article><article class="panel account-card"><div class="avatar large-avatar">${escapeHtml((p.displayName||'S').slice(0,1))}</div>${renderPlayerName(p.displayName,equippedAchievement,uiPreferences.language,'account-player-name')}<p>${escapeHtml(p.email||'示範帳號')}</p><span class="demo-ribbon">${isGoogleUser?(cloudSyncStatus==='synced'?'Google 帳號 · Firestore 同步':'Google 帳號 · 本機暫存'):'示範模式 · 資料保存在此瀏覽器'}</span></article>${accountCard}${lectureFilePanel}<article class="panel data-card privacy-policy-card"><h2>${escapeHtml(t('privacy-title',{},uiPreferences.language))}</h2><p>${escapeHtml(t('privacy-storage',{},uiPreferences.language))}</p><p>${escapeHtml(t('ai-data-use',{},uiPreferences.language))}</p></article><article class="info-note">${icon('alert',17)}<p>${isGoogleUser?(cloudSyncStatus==='synced'?'Google 登入、Gemini AI 與 Firestore 同步已連線。':`Google 登入與 Gemini AI 已啟用。${cloudSyncMessage||'Firestore 尚未連線，資料仍暫存在此瀏覽器。'}`):'示範模式使用此瀏覽器的範例資料，不連結 Google 帳號；Gemini AI 草稿功能仍可使用。'}</p></article></aside></div>`;
}

export function renderLogin({ busy = false, error = '', notice = '', language = 'zh-TW' } = {}) {
  return `<main class="login-screen"><div class="login-decoration decoration-one"></div><div class="login-decoration decoration-two"></div><section class="login-card"><div class="brand-lockup"><div class="brand-mark">${icon('spark',24)}</div><div><strong>喻見</strong><small>用你熟悉的世界，遇見新知識。</small></div></div><p class="eyebrow">LEARN BY WHAT YOU KNOW</p><h1>把理解，變成<br/><span>看得見的成長。</span></h1><p class="login-description">登入前先看快速指引，了解如何用熟悉的情境學新知識。</p><section class="login-guide" aria-labelledby="login-guide-title"><div class="login-guide-heading"><span>START HERE</span><h2 id="login-guide-title">使用流程</h2></div><ol><li><span class="guide-step-number">1</span><div><strong>選擇想學的知識點</strong><p>例如一個課堂概念、技術名詞或你卡住的原理。</p></div></li><li><span class="guide-step-number">2</span><div><strong>提供熟悉的情境</strong><p>描述你熟悉的人物、物品、規則或流程，線索越具體越好。</p></div></li><li><span class="guide-step-number">3</span><div><strong>比較相似處與差異</strong><p>AI 會逐項對照，也會說明常見混淆與類比限制；請檢查內容是否合理。</p></div></li><li><span class="guide-step-number">4</span><div><strong>保存卡片並開始練習</strong><p>確認草稿後保存，再建立任務、記錄練習並累積技能經驗。</p></div></li></ol></section><div class="login-auth-actions"><button class="button google-button" data-action="google-login" ${busy?'disabled aria-busy="true"':''}><span class="google-mark">G</span>${busy?'正在開啟 Google 登入…':'使用 Google 帳號登入'}</button><button class="button button-secondary demo-login-button" data-action="demo-login">先以示範模式體驗</button></div><aside class="login-data-warning" role="note">${icon('alert',16)}<p>${escapeHtml(t('login-storage-note',{},language))}</p></aside><aside class="login-data-warning demo-data-notice" role="note">${icon('alert',16)}<p>${escapeHtml(t('demo-login-data-notice',{},language))} ${escapeHtml(t('demo-login-ai-note',{},language))}</p></aside>${notice?`<p class="login-success" role="status">${escapeHtml(notice)}</p>`:''}${error?`<p class="login-error" role="alert">${escapeHtml(error)}</p>`:''}<div class="login-features"><span>${icon('book',16)} 概念類比</span><span>${icon('skills',16)} 技能成長</span><span>${icon('spark',16)} 每日建議</span></div></section><aside class="login-preview"><div class="preview-window"><div class="preview-top"><span></span><span></span><span></span><small>今日儀表板</small></div><div class="preview-stat-row"><div><small>累積經驗值</small><b>1,280 XP</b></div><div><small>連續練習</small><b>4 天</b></div></div><div class="preview-task"><span>今日首選</span><strong>完成登入流程資料模型</strong><small>系統分析 · 預估 25 分鐘</small><div class="preview-progress"><span></span></div></div><div class="preview-bottom"><div><small>技能活躍度</small><b>96 / 100</b></div><span class="preview-ring">Lv. 3</span></div></div><p>理解概念 → 執行任務 → 留下紀錄 → 看見成長</p></aside></main>`;
}

export function renderAppUpdateBanner(language = 'zh-TW') {
  return `<aside class="app-update-banner" role="region" aria-label="${escapeHtml(t('app-update-available',{},language))}" aria-live="polite"><span>${escapeHtml(t('app-update-available',{},language))}</span><div class="app-update-actions">${button('reload-app',t('app-update-reload',{},language),{kind:'primary'})}${button('dismiss-update',t('app-update-later',{},language))}</div></aside>`;
}

export function renderStorageFullDialog(usage = {}, language = 'zh-TW', isDemo = false, { cleanupAttempted = false } = {}) {
  const percent = getStorageUsagePercent(usage.totalChars);
  const used = t('storage-usage-summary',{percent,used:formatStorageChars(usage.totalChars)},language);
  const cleanupMessage = cleanupAttempted ? `<p class="storage-cleanup-insufficient" role="alert">${escapeHtml(t('storage-cleanup-insufficient',{},language))}</p>` : '';
  return `<div class="storage-full-backdrop"><section class="storage-full-dialog" role="alertdialog" aria-modal="true" aria-labelledby="storage-full-title" aria-describedby="storage-full-description" tabindex="-1"><h2 id="storage-full-title">${escapeHtml(t('storage-full-title',{},language))}</h2><p id="storage-full-description">${escapeHtml(t('storage-full-explanation',{used},language))}</p>${renderStorageUsageBreakdown(usage,language)}<small>${escapeHtml(t('storage-usage-note',{},language))}</small>${cleanupMessage}<div class="storage-full-actions"><button type="button" class="button button-secondary" data-action="storage-export">${escapeHtml(t('storage-export-backup',{},language))}</button><button type="button" class="button button-primary" data-action="storage-clean" ${cleanupAttempted?'disabled':''}>${escapeHtml(t(cleanupAttempted?'storage-clean-already':'storage-clean-backups',{},language))}</button>${isDemo?`<button type="button" class="button button-danger" data-action="storage-reset-demo">${escapeHtml(t('storage-reset-demo',{},language))}</button>`:''}<button type="button" class="button button-secondary" data-action="storage-later">${escapeHtml(t('storage-later',{},language))}</button></div></section></div>`;
}

const derivedRenderCache = new Map();
const pageMarkupCache = new Map();
function measureView(name, render) {
  const started = globalThis.performance?.now?.();
  const value = render();
  if (started !== undefined && globalThis.performance?.measure) {
    try { globalThis.performance.measure(`yujian:${name}`, { start:started, end:globalThis.performance.now() }); } catch { /* Diagnostics only. */ }
  }
  return value;
}
function cacheValue(cache, key, factory) {
  if (cache.has(key)) return cache.get(key);
  const value = factory();
  cache.set(key, value);
  while (cache.size > 120) cache.delete(cache.keys().next().value);
  return value;
}

export function renderApp({ page, data, now = new Date(), filters = {}, mobileNavOpen = false, reminderVisible = false, storageWarning = false, storagePercent = 0, storageUsageSummary = null, uiPreferences = { theme: 'system', language: 'zh-TW' }, isGoogleUser = false, offlineSessionState = '', cloudSyncStatus = 'local', cloudSyncMessage = '', canInstallPwa = false, importSnapshot = null, syncBackups = [], lectureFiles = [], lectureStorageEstimate = null, settingsSection = '', revision = null, cacheNamespace = '', aiAvailable = true }) {
  if (!isGoogleUser && uiPreferences.language === 'en') data = { ...localizeDemoData(data, uiPreferences.language), profile: { ...data.profile, displayName: 'Tester' } };
  const [title, description] = page === 'bosses' ? [bossText('頭目戰','Boss battles',uiPreferences.language),bossText('以分日複習擊破考前 Boss。','Break exam bosses through spaced reviews.',uiPreferences.language)] : page==='quizzes' ? [quizText('quiz-page-title',{},uiPreferences.language),quizText('quiz-mobile-description',{},uiPreferences.language)] : (pageMeta[page] || pageMeta.today);
  const todayKey = dateKey(now,data.profile?.timezone||'Asia/Taipei');
  const revisionKey = cacheNamespace && revision !== null ? `${cacheNamespace}:${revision}:${data.profile?.timezone||''}:${uiPreferences.language}:${todayKey}` : '';
  const stats = revisionKey ? cacheValue(derivedRenderCache,`stats:${revisionKey}`,()=>measureView('stats:buildStats',()=>buildStats(data,now))) : measureView('stats:buildStats',()=>buildStats(data,now));
  const hasActiveSkills = data.skills.some((skill) => !skill.archived);
  const achievementCatalog = revisionKey ? cacheValue(derivedRenderCache,`catalog:${revisionKey}`,()=>measureView('achievements:catalog',()=>getAchievementCatalog(data,now))) : measureView('achievements:catalog',()=>getAchievementCatalog(data,now));
  const playerAchievement = revisionKey ? cacheValue(derivedRenderCache,`equipped:${revisionKey}`,()=>measureView('achievements:equipped',()=>getEquippedAchievement(data,now,achievementCatalog))) : measureView('achievements:equipped',()=>getEquippedAchievement(data,now,achievementCatalog));
  const pageCacheKey = revisionKey ? `page:${revisionKey}:${page}:${JSON.stringify(filters)}:${JSON.stringify({reminderVisible,storageWarning,storagePercent,settingsSection,cloudSyncStatus,cloudSyncMessage,canInstallPwa,importSnapshot,syncBackups,lectureFiles:lectureFiles.map((file)=>[file.id,file.savedAt,file.size]),lectureStorageEstimate,aiAvailable})}` : '';
  const cachedMarkup = pageCacheKey ? pageMarkupCache.get(pageCacheKey) : null;
  const content = cachedMarkup || measureView(`page:${page}`,()=> (page === 'today' ? renderToday(data,now,reminderVisible,uiPreferences.language,isGoogleUser ? '' : renderDemoGuide(page,uiPreferences.language),isGoogleUser,storageWarning,storagePercent,aiAvailable)
    : page === 'skills' ? renderSkillPage(data,now,filters.showArchivedSkills,uiPreferences.language)
    : page === 'analogies' ? renderAnalogyPage(data,filters,lectureFiles,uiPreferences.language,now)
    : page === 'tasks' ? renderTaskPage(data,filters,now,uiPreferences.language)
    : page === 'history' ? renderHistory(data,now,filters,uiPreferences.language,stats)
    : page === 'bosses' ? renderBossPage(data,now,uiPreferences.language)
    : page === 'achievements' ? `${pageHeader(...pageMeta.achievements)}<!--PAGE-GUIDE-->${renderAchievementPanel(data,achievementCatalog,playerAchievement,uiPreferences.language)}`
    : page === 'quizzes' ? renderQuizPage(data,now,lectureFiles,uiPreferences.language,{isGoogleUser:Boolean(isGoogleUser),offlineSessionState})
    : renderSettings(data,uiPreferences,isGoogleUser,achievementCatalog,playerAchievement,cloudSyncStatus,cloudSyncMessage,canInstallPwa,importSnapshot,syncBackups,lectureFiles,lectureStorageEstimate,settingsSection,storageUsageSummary,aiAvailable)).replace('<!--PAGE-GUIDE-->', page === 'today' ? '' : (isGoogleUser ? '' : renderDemoGuide(page,uiPreferences.language))).replace('<!--TODAY-EXTRAS-->', page === 'today' ? `${isGoogleUser ? renderOnboarding(data,uiPreferences.language,aiAvailable) + (hasActiveSkills ? renderNextStepCard(data,uiPreferences.language) : '') : ''}${renderPlayerLevel(stats,uiPreferences.language,achievementCatalog.measures.playerLevel)}` : ''));
  if (pageCacheKey && !cachedMarkup) {
    pageMarkupCache.set(pageCacheKey,content);
    while(pageMarkupCache.size>80)pageMarkupCache.delete(pageMarkupCache.keys().next().value);
  }
  const search = filters.searchQuery || '';
  const syncConflictBanner = isGoogleUser && cloudSyncStatus === 'conflict'
    ? `<aside class="sync-conflict-banner" role="alert"><span>${escapeHtml(t('sync-conflict-banner',{},uiPreferences.language))}</span>${button('open-sync-conflict',t('sync-conflict-action',{},uiPreferences.language),{kind:'secondary'})}</aside>`
    : '';
  const offlineNotice = offlineSessionState === 'offline-unconfirmed' ? t('offline-session-unconfirmed',{},uiPreferences.language) : offlineSessionState === 'offline' ? t('offline-session-banner',{},uiPreferences.language) : offlineSessionState === 'checking' ? t('auth-checking-account',{},uiPreferences.language) : '';
  let rendered = `<div class="app-shell ${mobileNavOpen?'mobile-nav-open':''}"><div class="mobile-scrim" data-action="close-nav"></div><aside class="sidebar"><a class="brand" href="#/today"><span class="brand-mark">${icon('spark',21)}</span><span><strong>${uiPreferences.language === 'zh-TW' ? '喻見' : 'Yujian'}</strong><small>${translateText('用你熟悉的世界，遇見新知識。',uiPreferences.language)}</small></span></a><button class="profile-chip" data-action="go-settings"><span class="avatar">${escapeHtml((data.profile.displayName||'S').slice(0,1))}</span><span><strong>${renderPlayerName(data.profile.displayName,playerAchievement,uiPreferences.language)}</strong><small>${isGoogleUser?(cloudSyncStatus==='synced'?(uiPreferences.language==='zh-TW'?'Google 帳號 · Firestore 同步':'Google account · Firestore sync'):(uiPreferences.language==='zh-TW'?'Google 帳號 · 本機暫存':'Google account · Local only')):(uiPreferences.language==='zh-TW'?'學習者 · 示範模式':'Learner · Demo mode')}</small></span><span class="profile-chevron">${icon('chevronDown',15)}</span></button><nav class="main-nav" aria-label="${escapeHtml(translateText('主要導覽',uiPreferences.language))}">${navItems.map(([key,label,iconName])=>`<a class="nav-link ${page===key?'active':''}" href="#/${key}">${icon(iconName,19)}<span>${key==='bosses'?escapeHtml(bossText(label,'Boss battles',uiPreferences.language)):escapeHtml(translateText(label,uiPreferences.language))}</span>${key==='tasks'?`<small>${data.quests.filter((item)=>item.status==='todo'||item.status==='in_progress').length}</small>`:''}</a>`).join('')}</nav><div class="sidebar-bottom"><a class="nav-link ${page==='settings'?'active':''}" href="#/settings">${icon('settings',19)}<span>${escapeHtml(translateText('設定',uiPreferences.language))}</span></a><div class="sidebar-version">${uiPreferences.language === 'zh-TW' ? '版本 1.0 · 個人空間' : 'Version 1.0 · Personal space'}</div><button class="sidebar-logout" data-action="logout">${icon('logout',16)}${isGoogleUser?(uiPreferences.language==='zh-TW'?'登出 Google 帳號':'Sign out of Google'):(uiPreferences.language==='zh-TW'?'結束示範模式':'End demo mode')}</button></div></aside><main class="app-main">${offlineNotice?`<aside class="offline-session-banner" role="status" aria-live="polite">${icon('alert',17)}<span>${escapeHtml(offlineNotice)}</span></aside>`:''}<header class="topbar"><button class="icon-button mobile-menu" data-action="toggle-nav" aria-label="${escapeHtml(translateText('開啟導覽',uiPreferences.language))}">${icon('menu',21)}</button><div class="global-search">${icon('search',18)}<input type="search" value="${escapeHtml(search)}" placeholder="${escapeHtml(translateText('搜尋任務、技能或類比…',uiPreferences.language))}" aria-label="${escapeHtml(translateText('搜尋任務、技能或類比',uiPreferences.language))}" data-filter="searchQuery"/><div id="global-search-results" class="search-results" hidden></div></div><div class="topbar-right"><span class="date-chip">${escapeHtml(formatDate(now,data.profile.timezone,{year:'numeric'},uiPreferences.language))}</span><button class="topbar-user" data-action="go-settings"><span class="avatar">${escapeHtml((data.profile.displayName||'S').slice(0,1))}</span>${renderPlayerName(data.profile.displayName,playerAchievement,uiPreferences.language,'topbar-player-name')}</button></div></header><div class="content-wrap"><div class="mobile-page-context"><span>${escapeHtml(title)}</span><small>${escapeHtml(description)}</small></div>${content}<footer class="app-footer"><span>${uiPreferences.language === 'zh-TW' ? '喻見 · 用你熟悉的世界，遇見新知識。' : 'Yujian · Learn through familiar examples.'}</span><a href="#/settings?section=xp-rules">${escapeHtml(t('all-xp-rules-link',{},uiPreferences.language==='zh-TW'?'zh-TW':'en'))}</a></footer></div></main><div id="modal-root"></div><div id="toast-region" class="toast-region" role="status" aria-live="polite"></div></div>`;
  rendered = rendered.replace('<div class="content-wrap">', `<div class="content-wrap">${syncConflictBanner}`);
  if (isGoogleUser && cloudSyncStatus === 'conflict') rendered = rendered.replaceAll('Google 帳號 · 本機暫存', t('sync-conflict-paused-account',{},uiPreferences.language)).replaceAll('Google account · Local only', t('sync-conflict-paused-account',{},uiPreferences.language));
  return rendered;
}

function lectureBatchBody(modal, language) {
  const progress = modal.progress || { completed:0, total:0 };
  const saved = modal.saved || [];
  const failures = modal.failures || [];
  const remaining=(modal.concepts||[]).filter((item)=>item.status!=='saved').length;
  const statusList=(modal.concepts||[]).map((item)=>`<article class="lecture-status-item lecture-status-${escapeHtml(item.status||'waiting')}"><div class="lecture-status-copy"><strong>${escapeHtml(item.concept)}</strong><span>${escapeHtml(t(`lecture-status-${item.status||'waiting'}`,{},language))}</span>${item.message?`<p>${escapeHtml(item.message)}</p>`:''}</div>${item.status==='failed'?`<button type="button" class="button button-secondary" data-action="retry-lecture-concept" data-key="${escapeHtml(item.key)}" ${modal.running?'disabled':''}>${escapeHtml(t('lecture-retry-one',{},language))}</button>`:''}</article>`).join('');
  return `<section class="lecture-batch-status" role="status" aria-live="polite"><strong>${escapeHtml(t(modal.running?'lecture-batch-progress':'lecture-batch-finished',{done:progress.completed||0,total:progress.total||0},language))}</strong><span>${escapeHtml(t('lecture-batch-saved',{n:saved.length},language))}</span></section>${modal.cancelRequested&&modal.running?`<p class="muted-copy">${escapeHtml(t('lecture-batch-canceling',{},language))}</p>`:''}<section class="lecture-status-list" aria-label="${escapeHtml(t('lecture-batch-status-list',{},language))}">${statusList}</section>${failures.length?`<p class="muted-copy lecture-failure-summary">${escapeHtml(t('lecture-batch-failures',{n:failures.length},language))}</p>`:''}<div class="modal-actions">${modal.running?`<button type="button" class="button button-secondary" data-action="cancel-lecture-batch" ${modal.cancelRequested?'disabled':''}>${escapeHtml(t('lecture-cancel-batch',{},language))}</button><button type="button" class="button button-secondary" data-action="end-lecture-batch">${escapeHtml(t('lecture-batch-end',{},language))}</button><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(translateText('關閉',language))}</button>`:`${remaining?`<button type="button" class="button button-primary" data-action="resume-lecture-batch">${escapeHtml(t('lecture-batch-resume',{n:remaining},language))}</button>`:''}${saved.length?`<button type="button" class="button button-secondary" data-action="view-lecture-drafts">${escapeHtml(t('lecture-view-drafts',{},language))}</button>`:''}<button type="button" class="button button-secondary" data-action="end-lecture-batch">${escapeHtml(t('lecture-batch-end',{},language))}</button><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(translateText('關閉',language))}</button>`}</div>`;
}

export function renderLectureBatchIndicator(batch, language = 'zh-TW') {
  const pending=(batch?.concepts||[]).filter((item)=>item.status==='waiting'||item.status==='generating').length;
  if (!batch || (!batch.running && !batch.failures?.length && !pending)) return '';
  const progress=batch.progress||{completed:0,total:batch.selectedCount||0};
  const label=batch.running
    ? t('lecture-batch-background',{done:progress.completed||0,total:progress.total||0},language)
    : batch.failures?.length
      ? t('lecture-batch-background-failed',{n:batch.failures.length},language)
      : t('lecture-batch-background-resume',{n:pending},language);
  return `<button type="button" class="lecture-batch-floating" data-action="open-lecture-batch"><span class="lecture-batch-floating-indicator ${batch.running?'is-running':'has-errors'}" aria-hidden="true"></span><span>${escapeHtml(label)}</span></button>`;
}

export function renderQuizPage(data, now, lectureFiles, language = 'zh-TW', { isGoogleUser = false, offlineSessionState = '' } = {}) {
  const sets = data.quizSets || [];
  const library=buildLectureLibrary({files:lectureFiles,analogies:data.analogies||[],quizSets:sets});
  const actions=`${button('choose-study-file',quizText('quiz-import-action',{},language),{kind:'primary',iconName:'book',extra:'data-origin="quizzes"'})}${button('open-lecture-library',quizText('quiz-manage-local-action',{},language),{iconName:'history'})}`;
  const description=offlineSessionState==='offline'?quizText('quiz-page-description-offline',{},language):isGoogleUser?quizText('quiz-page-description-account',{},language):quizText('quiz-page-description-demo',{},language);
  const lectureInput=`<p class="study-file-disclosure">${escapeHtml(quizText('quiz-material-privacy',{},language))}</p><input type="file" accept="application/pdf,.txt,.md,text/plain,text/markdown" data-study-file hidden />`;
  const lectureLibrary=library.length?`<section class="panel lecture-source-panel"><div class="section-heading"><div><h2>${escapeHtml(quizText('quiz-library-heading',{},language))}</h2><p>${escapeHtml(quizText('quiz-library-shared-note',{},language))}</p></div></div><ul class="lecture-file-list">${library.map((item)=>`<li><div><strong>${escapeHtml(item.lectureName)}</strong><small>${escapeHtml(quizText(item.hasOriginal?'quiz-material-status-local':!item.cardCount&&item.quizCount?'quiz-only-set-status':'quiz-material-status-missing',{},language))} · ${escapeHtml(quizText(item.draftCardCount===1?'quiz-card-count-one-draft':'quiz-card-count-plural',{available:item.activeCardCount,drafts:item.draftCardCount},language))} · ${escapeHtml(quizText('quiz-library-quiz-count',{n:item.quizCount},language))}</small></div><div class="inline-actions">${item.hasOriginal?`<button type="button" class="button button-primary" data-action="quiz-library-original" data-id="${escapeHtml(item.file.id)}">${escapeHtml(quizText('quiz-use-source',{},language))}</button>`:`<button type="button" class="button button-secondary" data-action="reimport-lecture-original" data-origin="quizzes" data-lecture="${escapeHtml(item.lectureName)}">${escapeHtml(quizText('quiz-reimport-source',{},language))}</button>`}${item.activeCardCount?`<button type="button" class="button button-secondary" data-action="quiz-library-cards" data-lecture="${escapeHtml(item.lectureName)}">${escapeHtml(quizText('quiz-use-cards',{},language))}</button>`:`<button type="button" class="button button-secondary" disabled>${escapeHtml(quizText('quiz-use-cards',{},language))}</button><small>${escapeHtml(quizText('quiz-library-no-cards',{},language))}</small>`}</div></li>`).join('')}</ul></section>`:'';
  const header=`<div class="page-heading"><div><p class="eyebrow">${escapeHtml(quizText('quiz-page-eyebrow',{},language))}</p><h1>${escapeHtml(quizText('quiz-page-title',{},language))}</h1><p class="page-description">${escapeHtml(description)}</p></div><div class="page-heading-actions">${actions}</div></div>`;
  return `${header}${lectureInput}${lectureLibrary}${sets.length?`<div class="quiz-set-list">${sets.map((item)=>{
    const last=[...(item.attempts||[])].filter((attempt)=>attempt.finishedAt).sort((a,b)=>String(b.finishedAt).localeCompare(String(a.finishedAt)))[0];
    const archived=quizSetArchiveStatus(item,data.analogies||[]);
    const missingSource=item.sourceType==='file' && item.sourceFileId && !lectureFiles.some((file)=>file.id===item.sourceFileId);
    return `<article class="panel quiz-set-card"><div><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.sourceLecture||quizText('quiz-page-title',{},language))} · ${escapeHtml(quizText('quiz-question-count-unit',{n:item.questions.length},language))} · ${escapeHtml(quizText(item.sourceType==='file'?'quiz-source-type-file':'quiz-source-type-cards',{},language))}</p>${last?`<small>${escapeHtml(quizText('quiz-recent-score',{score:last.score,date:new Date(last.finishedAt).toLocaleDateString(language==='zh-TW'?'zh-TW':'en')},language))}</small>`:`<small>${escapeHtml(quizText('quiz-not-attempted',{},language))}</small>`}${archived.partial?`<p class="muted-copy">${escapeHtml(quizText('quiz-archived-source-cards',{},language))}</p>`:''}${missingSource?`<p class="muted-copy">${escapeHtml(quizText('quiz-source-missing-note',{},language))}</p>`:''}</div><div class="inline-actions">${last?`<button type="button" class="button button-secondary" data-action="quiz-view-result" data-id="${escapeHtml(item.id)}">${escapeHtml(quizText('quiz-view-last-result',{},language))}</button>`:''}<button type="button" class="button button-primary" data-action="quiz-restart" data-id="${escapeHtml(item.id)}">${escapeHtml(quizText(last?'quiz-restart':'quiz-start',{},language))}</button><button type="button" class="button button-secondary" data-action="quiz-delete" data-id="${escapeHtml(item.id)}">${escapeHtml(quizText('quiz-delete',{},language))}</button></div></article>`;
  }).join('')}</div>`:`<article class="panel empty-card"><h2>${escapeHtml(quizText('quiz-empty-title',{},language))}</h2><p>${escapeHtml(quizText('quiz-empty-description',{},language))}</p></article>`}`;
}

function lectureSkillField(modal, data, language) {
  const skills=getAvailableSkills(data);
  return `<label class="field lecture-skill-field"><span>${escapeHtml(t('lecture-skill-label',{},language))}</span><select data-study-skill><option value="">${escapeHtml(t('lecture-no-skill',{},language))}</option>${skills.map((skill)=>`<option value="${escapeHtml(skill.id)}" ${skill.id===modal.skillId?'selected':''}>${escapeHtml(skill.name)}</option>`).join('')}</select></label>`;
}

function renderLectureConceptOption(item, index, data, language) {
  const duplicate=findExistingConceptCard(item.concept,data.analogies);
  return `<article class="lecture-concept-option"><label class="check-field"><input type="checkbox" data-study-selected="${index}" ${item.selected?'checked':''}/><span><strong>${escapeHtml(t('lecture-concept-select',{},language))}</strong></span></label><label class="field"><span>${escapeHtml(t('lecture-concept-name',{},language))}</span><input type="text" data-study-concept="${index}" maxlength="200" value="${escapeHtml(item.concept)}" /></label><p class="lecture-duplicate-note" data-duplicate-note ${duplicate?'':'hidden'}>${duplicate?escapeHtml(t('lecture-duplicate-existing',{concept:duplicate.concept},language)):''}</p><label class="field"><span>${escapeHtml(t('lecture-summary-label',{},language))}</span><textarea data-study-summary="${index}" rows="3" maxlength="1200">${escapeHtml(item.summary)}</textarea></label><p><b>${escapeHtml(t('lecture-source-evidence',{},language))}</b> ${escapeHtml(item.evidence||'')}</p><label class="field"><span>${escapeHtml(t('lecture-context-label',{},language))}</span><input type="text" data-study-context="${index}" maxlength="500" value="${escapeHtml(item.familiarContext)}" /></label></article>`;
}

function removeDuplicateLectureEvidence(body, concepts, language) {
  const label=escapeHtml(t('lecture-source-evidence',{},language));
  for (const item of concepts||[]) {
    if (!item.evidence?.trim() || item.evidence.trim()!==item.summary?.trim()) continue;
    const row=`<p><b>${label}</b> ${escapeHtml(item.evidence)}</p>`;
    body=body.replace(row,'');
  }
  return body;
}

function renderBossVictory(modal, data, language) {
  const boss = (data.bossBattles || []).find((item) => item.id === modal.bossId);
  if (!boss) return '';
  const timezone = data.profile?.timezone || 'Asia/Taipei';
  const startedAt = new Date(boss.createdAt);
  const defeatedAt = new Date(boss.defeatedAt || boss.updatedAt);
  const battleDays = Number.isNaN(startedAt.getTime()) || Number.isNaN(defeatedAt.getTime())
    ? 1
    : Math.max(1, dayDifference(dateKey(startedAt, timezone), dateKey(defeatedAt, timezone)) + 1);
  const attackLog = boss.attackLog || [];
  const defeatedCards = (boss.cardIds || []).filter((cardId) => {
    const card = data.analogies.find((item) => item.id === cardId);
    return card && card.status !== 'archived' && new Set(boss.hits?.[cardId] || []).size >= 2;
  });
  const forgottenCounts = new Map(Object.entries(boss.forgottenCounts || {}).map(([id,count])=>[id,Number(count)||0]));
  if (!forgottenCounts.size) for (const entry of attackLog) {
    if (entry.rating !== 'forgotten') continue;
    forgottenCounts.set(entry.analogyId, (forgottenCounts.get(entry.analogyId) || 0) + 1);
  }
  const rememberedDateCount = Object.values(boss.hits || {}).reduce((sum, dates)=>sum+new Set(dates||[]).size,0);
  const totalAttacks = Math.max(Number(boss.totalAttacks)||0, attackLog.length, rememberedDateCount);
  const hardestCount = Math.max(0, ...forgottenCounts.values());
  const hardestCards = [...forgottenCounts.entries()]
    .filter(([, count]) => count === hardestCount && count > 0)
    .map(([cardId]) => data.analogies.find((item) => item.id === cardId)?.concept)
    .filter(Boolean);
  const hardestText = hardestCards.length
    ? `${hardestCards.join('、')} · ${bossText(`忘了 ${hardestCount} 次`,`Forgot ${hardestCount} times`,language)}`
    : bossText('沒有答錯紀錄','No wrong answers recorded',language);
  const title = bossText(`${boss.name} 討伐者`,`${boss.name} Slayer`,language);
  const rewardXp = Number(modal.rewardXp ?? boss.rewardXp) || 0;
  const attackBreakdown = `<section class="boss-summary-result"><strong>−${Number(modal.damage)||0} ${escapeHtml(bossText('護甲','armor',language))}</strong><p>${escapeHtml(bossText('本次複習','Reviewed this round',language))} ${Number(modal.total)||0} ${escapeHtml(bossText('張卡','cards',language))}</p>${(modal.fullyBrokenCards||[]).length?`<p><strong>${escapeHtml(bossText('完全擊破：','Fully broken: ',language))}</strong>${modal.fullyBrokenCards.map(escapeHtml).join('、')}</p>`:''}${(modal.weakenedCards||[]).length?`<p><strong>${escapeHtml(bossText('削弱：','Weakened: ',language))}</strong>${modal.weakenedCards.map(escapeHtml).join('、')}</p>`:''}${(modal.needsReinforcement||[]).length?`<p><strong>${escapeHtml(bossText('需要補強：','Needs reinforcement: ',language))}</strong>${modal.needsReinforcement.map(escapeHtml).join('、')}</p>`:''}</section>`;
  const close = `<button class="icon-button boss-victory-close" type="button" data-action="close-modal" aria-label="${escapeHtml(bossText('關閉結算','Close victory summary',language))}">×</button>`;
  return `<div class="boss-victory-backdrop"><section class="boss-victory-screen" role="dialog" aria-modal="true" aria-labelledby="boss-victory-title">${close}<header class="boss-victory-heading"><div class="boss-victory-monster">${bossMonster(boss,language,0)}</div><span class="boss-victory-kicker">${escapeHtml(bossText('討伐成功','VICTORY',language))}</span><h1 id="boss-victory-title">${escapeHtml(boss.name)} ${escapeHtml(bossText('已擊敗！','defeated!',language))}</h1><p>${escapeHtml(bossText('所有護甲都已擊破，這場戰鬥由你獲勝。','Every armor point is broken. You won this battle.',language))}</p></header><section class="boss-victory-stats" aria-label="${escapeHtml(bossText('戰鬥統計','Battle statistics',language))}"><article><span>${escapeHtml(bossText('戰鬥天數','Days in battle',language))}</span><strong>${battleDays} ${escapeHtml(bossText('天','days',language))}</strong></article><article><span>${escapeHtml(bossText('攻擊次數','Attacks',language))}</span><strong>${totalAttacks} ${escapeHtml(bossText('次','attacks',language))}</strong></article><article><span>${escapeHtml(bossText('擊破卡片','Cards defeated',language))}</span><strong>${defeatedCards.length} ${escapeHtml(bossText('張','cards',language))}</strong></article><article class="boss-victory-hardest"><span>${escapeHtml(bossText('最難突破','Toughest card',language))}</span><strong>${escapeHtml(hardestText)}</strong></article></section>${attackBreakdown}<section class="boss-victory-reward"><span>${escapeHtml(bossText('本場獎勵','BATTLE REWARD',language))}</span><strong>+${rewardXp} XP</strong><p>${escapeHtml(bossText('解鎖稱號','Title unlocked',language))} · ${escapeHtml(title)}</p></section><div class="modal-actions boss-victory-actions"><button type="button" class="button button-secondary" data-action="equip-boss-title" data-id="${escapeHtml(boss.id)}">${escapeHtml(bossText('佩戴討伐稱號','Equip slayer title',language))}</button><button type="button" class="button button-primary" data-action="close-modal">${escapeHtml(bossText('完成','Continue',language))}</button></div></section></div>`;
}

function renderDirectionQuestionnaire(modal, language) {
  const saved=parseLearnerProfile(modal.learnerProfile)?.fields||{};
  const entry=(key,label,control)=>{
    const field=saved[key]; const value=field?.value;
    const filled=Array.isArray(value)?value.length>0:Boolean(String(value||'').trim());
    const checked=filled&&field?.includeInAi!==false;
    return `<fieldset class="direction-answer-field"><legend>${escapeHtml(t(label,{},language))} <small>${escapeHtml(t('direction-finder-field-hint',{},language))}</small></legend><label class="check-field direction-share"><input type="checkbox" name="include_${key}" ${checked?'checked':''}/><span>${escapeHtml(t('direction-finder-share',{},language))}</span></label>${control}</fieldset>`;
  };
  const select=(key,options)=>`<select name="answer_${key}"><option value="">—</option>${options.map(([value,label])=>`<option value="${escapeHtml(value)}" ${saved[key]?.value===value?'selected':''}>${escapeHtml(t(label,{},language))}</option>`).join('')}</select>`;
  const text=(key,max,placeholder='')=>`<input name="answer_${key}" maxlength="${max}" value="${escapeHtml(saved[key]?.value||'')}" placeholder="${escapeHtml(placeholder)}"/>`;
  const checkGroup=(key,options)=>`<div class="direction-choice-grid">${options.map(([value,label])=>`<label class="check-field"><input type="checkbox" name="answer_${key}" value="${escapeHtml(value)}" ${(saved[key]?.value||[]).includes(value)?'checked':''}/><span>${escapeHtml(t(label,{},language))}</span></label>`).join('')}</div>`;
  const goals=[['exam','direction-finder-goal-exam'],['certificate','direction-finder-goal-certificate'],['career','direction-finder-goal-career'],['grades','direction-finder-goal-grades'],['hobby','direction-finder-goal-hobby'],['habit','direction-finder-goal-habit'],['other','direction-finder-goal-other']];
  const styles=[['video','direction-finder-style-video'],['reading','direction-finder-style-reading'],['hands-on','direction-finder-style-hands-on'],['discussion','direction-finder-style-discussion'],['quiz','direction-finder-style-quiz']];
  const remaining=Math.max(0,(modal.aiDailyLimit||15)-(modal.aiUsageCount||0));
  const offlineHint=modal.aiAvailable===false?`<p class="muted-copy" role="note">${escapeHtml(t('direction-finder-offline',{},language))}</p>`:'';
  return `<form data-form="direction-profile" class="direction-form"><p class="direction-privacy" role="note">${escapeHtml(t('direction-finder-privacy',{},language))}</p><div class="direction-form-scroll">${entry('ageRange','direction-finder-age',select('ageRange',[['under18','direction-finder-age-under18'],['18-22','direction-finder-age-18-22'],['23-29','direction-finder-age-23-29'],['30-39','direction-finder-age-30-39'],['40-49','direction-finder-age-40-49'],['50plus','direction-finder-age-50plus']]))}${entry('identity','direction-finder-identity',select('identity',[['secondary','direction-finder-identity-secondary'],['university','direction-finder-identity-university'],['graduate','direction-finder-identity-graduate'],['employed','direction-finder-identity-employed'],['job-seeking','direction-finder-identity-job-seeking'],['other','direction-finder-identity-other']]))}${entry('education','direction-finder-education',text('education',40))}${entry('workArea','direction-finder-work-area',text('workArea',60))}${entry('interests','direction-finder-interests',`<input name="answer_interests" maxlength="220" value="${escapeHtml((saved.interests?.value||[]).join('、'))}" placeholder="${escapeHtml(language==='en'?'Drawing, Japanese (up to 10 tags, 20 characters each)':'畫畫、日文（最多 10 個，每個最多 20 字）')}"/>`)}${entry('goals','direction-finder-goals',checkGroup('goals',goals))}${entry('goalNote','direction-finder-goal-note',text('goalNote',120))}${entry('improvement','direction-finder-improvement',text('improvement',120))}${entry('weeklyTime','direction-finder-weekly-time',select('weeklyTime',[['under1','direction-finder-weekly-under1'],['1-3','direction-finder-weekly-1-3'],['3-7','direction-finder-weekly-3-7'],['7plus','direction-finder-weekly-7plus']]))}${entry('learningStyles','direction-finder-learning-style',checkGroup('learningStyles',styles))}${entry('other','direction-finder-other',`<textarea name="answer_other" maxlength="200">${escapeHtml(saved.other?.value||'')}</textarea>`)}</div>${offlineHint}<p class="direction-quota" data-direction-quota>${escapeHtml(t('direction-finder-quota',{count:remaining},language))}</p><p class="direction-status" data-direction-status role="status"></p><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(translateText('取消',language))}</button><button type="submit" class="button button-secondary" name="intent" value="save">${escapeHtml(t('direction-finder-save',{},language))}</button><button type="submit" class="button button-primary" name="intent" value="generate" ${modal.aiAvailable===false?'disabled':''}>${escapeHtml(t(modal.hasPreviousSuggestion?'direction-finder-regenerate':'direction-finder-generate',{},language))}</button></div></form>`;
}

function directionDuplicate(value, items) {
  const key=String(value||'').normalize('NFKC').replace(/[\s\u3000]/g,'').toLocaleLowerCase();
  return (items||[]).find((item)=>String(item.name||item.title||'').normalize('NFKC').replace(/[\s\u3000]/g,'').toLocaleLowerCase()===key);
}

function renderDirectionResult(modal, data, language) {
  const suggestion=parseDirectionSuggestion(modal.suggestion)||modal.suggestion||{}; const content=suggestion.content||{}; const areas=content.areas||[];
  const fromSaved=modal.fromSaved===true;
  let count=0;
  const tree=areas.map((area,ai)=>{
    const existingArea=directionDuplicate(area.name,data.attributes.filter((item)=>!item.archived));
    const skills=(area.skills||[]).map((skill,si)=>{
      const existingSkill=directionDuplicate(skill.name,data.skills.filter((item)=>!item.archived));
      const existingSkillTasks=existingSkill?data.quests.filter((item)=>item.skillId===existingSkill.id):[];
      const tasks=(skill.tasks||[]).map((task,ti)=>{
        const duplicate=existingSkill&&directionDuplicate(task.title,existingSkillTasks);
        if (!duplicate) count+=1;
        return `<li class="direction-task"><label><input type="checkbox" name="task_${ai}_${si}_${ti}" value="1" data-direction-task data-area="${ai}" data-skill="${si}" ${duplicate?'':'checked'}/><span><strong>${escapeHtml(task.title)}</strong>${duplicate?` <small>${escapeHtml(t('direction-finder-existing-task',{},language))}</small>`:''}<small>${escapeHtml(task.description)} · ${task.estimatedDurationMin} ${escapeHtml(t('direction-finder-minutes',{},language))} · ${escapeHtml(t(task.cadence==='weekly'?'direction-finder-weekly-label':'direction-finder-once-label',{},language))}</small></span></label></li>`;
      }).join('');
      if(!existingSkill)count+=1;
      const skillChecked=!(fromSaved&&existingSkill);
      return `<li class="direction-skill"><label><input type="checkbox" name="skill_${ai}_${si}" value="1" data-direction-skill data-area="${ai}" ${skillChecked?'checked':''}/><span><input class="direction-name-input" name="skillName_${ai}_${si}" maxlength="20" value="${escapeHtml(skill.name)}" aria-label="${escapeHtml(t('direction-finder-skill-name',{name:skill.name},language))}"/>${existingSkill?` <small>${escapeHtml(t('direction-finder-existing-skill',{},language))}</small>`:''}<small>${escapeHtml(skill.description)}${skill.reason?` · ${escapeHtml(skill.reason)}`:''}</small></span></label><ul>${tasks}</ul></li>`;
    }).join('');
    if(!existingArea)count+=1;
    const areaChecked=!(fromSaved&&existingArea);
    return `<li class="direction-area"><label><input type="checkbox" name="area_${ai}" value="1" data-direction-area ${areaChecked?'checked':''}/><span><input class="direction-name-input" name="areaName_${ai}" maxlength="20" value="${escapeHtml(area.name)}" aria-label="${escapeHtml(t('direction-finder-area-name',{name:area.name},language))}"/>${existingArea?` <small>${escapeHtml(t('direction-finder-existing-area',{},language))}</small>`:''}<small>${escapeHtml(area.reason)}</small></span></label><ul>${skills}</ul></li>`;
  }).join('');
  const suggestedSkills=areas.flatMap((area,ai)=>(area.skills||[]).map((skill,si)=>({ai,si,name:skill.name})));
  const existingSkills=data.skills.filter((skill)=>!skill.archived);
  const tips=(content.routineTips||[]).map((tip,i)=>`<li><label class="check-field"><input type="checkbox" name="routine_${i}" value="1" ${modal.viewingOnly?'disabled':''}/><span>${escapeHtml(tip)}</span></label><select name="routineSkill_${i}" aria-label="${escapeHtml(t('direction-finder-choose-skill',{},language))}" ${modal.viewingOnly?'disabled':''}><option value="">${escapeHtml(t('direction-finder-choose-skill',{},language))}</option>${existingSkills.map((skill)=>`<option value="${escapeHtml(skill.id)}">${escapeHtml(skill.name)}</option>`).join('')}${suggestedSkills.map((skill)=>`<option value="new:${skill.ai}:${skill.si}">${escapeHtml(skill.name)} · ${escapeHtml(t('direction-finder-suggested-skill',{},language))}</option>`).join('')}</select></li>`).join('');
  const used=(suggestion.usedFields||[]).map((item)=>String(item.label||'').startsWith('direction-finder-')?t(item.label,{},language):item.label).join(language==='en'?', ':'、');
  const generatedDate=String(suggestion.createdAt||'').slice(0,10).replaceAll('-','/');
  const savedSuggestionNote=fromSaved?`<p class="direction-saved-date">${escapeHtml(t('direction-finder-generated-date',{date:generatedDate},language))} <button type="button" class="button button-secondary" data-action="open-direction-finder" ${modal.aiAvailable===false?'disabled':''}>${escapeHtml(t('direction-finder-regenerate-cost',{},language))}</button></p>`:'';
  return `<section class="direction-result">${savedSuggestionNote}<p class="direction-summary"><strong>${escapeHtml(t('direction-finder-summary',{},language))}</strong><br/>${escapeHtml(content.summary||'')}</p><p class="direction-used-fields">${escapeHtml(t('direction-finder-references',{},language))}${escapeHtml(used)}</p><form data-form="direction-create"><div class="direction-tree-scroll"><ul class="direction-tree">${tree}</ul>${tips?`<section class="direction-routine"><h3>${escapeHtml(t('direction-finder-routine-title',{},language))}</h3><ul>${tips}</ul></section>`:''}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="edit-direction-answers">${escapeHtml(t('direction-finder-retry',{},language))}</button><button type="submit" class="button button-primary" data-direction-create-submit ${count?'':'disabled'}>${escapeHtml(t('direction-finder-create',{n:count},language))}</button></div></form></section>`;
}

export function renderModal(modal, data, language = 'zh-TW', lectureFiles = []) {
  if (!modal) return '';
  const quizRelated=['quiz-settings','quiz-attempt','quiz-result','lecture-import-choice','lecture-library-manager','rename-lecture-file','lecture-loading'].includes(modal.type)||['delete-lecture-file','reimport-lecture-file'].includes(modal.operation?.type);
  const q=(key,params={})=>quizText(key,params,language);
  const close = `<button class="icon-button modal-close" type="button" data-action="close-modal" aria-label="${escapeHtml(modal.operation?.type==='import-data'?t('import-data-cancel',{},language):quizRelated?q('quiz-close'): '關閉')}">×</button>`;
  const wrap = (title,subtitle,body,form='')=>{
    const isLectureConcepts=modal.type==='lecture-concepts';
    const content=isLectureConcepts?removeDuplicateLectureEvidence(body,modal.concepts,language):body;
    const skillField=isLectureConcepts?lectureSkillField(modal,data,language):'';
    const verifyingAttribute=form==='activity'&&modal.analogyId?' data-verifying="true"':'';
    return `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1"><div class="modal-heading"><div><h2 id="modal-title">${escapeHtml(title)}</h2><p>${escapeHtml(subtitle||'')}</p></div>${close}</div>${skillField}${form?`<form data-form="${form}"${verifyingAttribute}>${content}</form>`:content}</section></div>`;
  };
  if(modal.type==='direction-finder') return wrap(t('direction-finder-title',{},language),t('direction-finder-privacy',{},language),renderDirectionQuestionnaire(modal,language));
  if(modal.type==='direction-result') return wrap(t('direction-finder-title',{},language),modal.viewingOnly?t('direction-finder-view-last',{},language):'',renderDirectionResult(modal,data,language));
  if(modal.type==='direction-personal-info') {
    const labels={education:'direction-finder-education',workArea:'direction-finder-work-area',interests:'direction-finder-interests',goalNote:'direction-finder-goal-note',improvement:'direction-finder-improvement',other:'direction-finder-other'};
    const fields=(modal.detectedFields||[]).map((key)=>t(labels[key]||key,{},language)).join(language==='en'?', ':'、');
    const typeLabels={'email':'direction-finder-type-email','taiwan-mobile':'direction-finder-type-mobile','taiwan-landline':'direction-finder-type-landline','taiwan-id':'direction-finder-type-id','personal-url':'direction-finder-type-url','social-handle':'direction-finder-type-social'};
    const details=(modal.detectedMatches||[]).map((match)=>{
      const field=t(labels[match.key]||match.key,{},language);
      const fragment=Array.from(String(match.value||'')).slice(0,30).join('')+(Array.from(String(match.value||'')).length>30?'…':'');
      const types=(match.types||[match.type]).map((type)=>t(typeLabels[type]||type,{},language)).join(language==='en'?', ':'、');
      return `<li>${escapeHtml(`${field}：${fragment}（${types}）`)}</li>`;
    }).join('');
    return wrap(t('direction-finder-personal-info-title',{},language),'',`<div class="direction-personal-info"><p role="alert">${escapeHtml(t('direction-finder-personal-info-warning',{fields},language))}</p><ul>${details}</ul><div class="modal-actions"><button type="button" class="button button-primary" data-action="direction-redact-send">${escapeHtml(t('direction-finder-redact-send',{},language))}</button><button type="button" class="button button-secondary" data-action="direction-allow-send">${escapeHtml(t('direction-finder-send-as-is',{},language))}</button><button type="button" class="button button-secondary" data-action="edit-direction-answers">${escapeHtml(t('direction-finder-return-edit',{},language))}</button></div></div>`);
  }
  if(modal.type==='sync-conflict') {
    const local=data||modal.localState||{};const remote=modal.remoteState||{};
    const count=(state)=>['attributes','skills','analogies','quests','activityLogs','bossBattles','quizSets'].reduce((sum,key)=>sum+(state[key]||[]).length,0);
    const differences = syncConflictDifferences(local,remote,language);
    const choicePolicy = getSyncConflictChoicePolicy(local,remote);
    const list = (items) => `<ul>${items.slice(0,8).map((item)=>`<li>${escapeHtml(item)}</li>`).join('')}${items.length>8?`<li>${escapeHtml(t('additional-count',{n:items.length-8},language))}</li>`:''}</ul>`;
    const cloudRecommended = choicePolicy.recommendedChoice === 'cloud';
    const deviceRecommended = choicePolicy.recommendedChoice === 'device';
    const cloudClass = cloudRecommended ? 'button button-primary' : deviceRecommended ? 'button button-secondary' : 'button button-secondary';
    const deviceClass = deviceRecommended ? 'button button-primary' : cloudRecommended ? 'button button-secondary' : 'button button-primary';
    const cloudLabel = `使用雲端資料${cloudRecommended?'（建議）':''}`;
    const deviceLabel = `使用這台裝置的資料${deviceRecommended?'（建議）':''}`;
    return wrap('同步資料需要確認','偵測到這台裝置與 Firestore 的資料不同。選擇前會保留另一份資料備份。若一邊沒有學習紀錄，建議保留有資料的一邊。',`<div class="sync-conflict-summary"><article><strong>這台裝置</strong><span>${count(local)} 筆資料 · ${Object.keys(local.dailyProgress||{}).length} 天進度</span></article><article><strong>Firestore 雲端</strong><span>${count(remote)} 筆資料 · ${Object.keys(remote.dailyProgress||{}).length} 天進度</span></article></div><div class="sync-conflict-differences"><article><h3>${escapeHtml(translateText('這台裝置的不同項目',language))}</h3>${list(differences.localItems)}</article><article><h3>${escapeHtml(translateText('Firestore 的不同項目',language))}</h3>${list(differences.remoteItems)}</article></div><p>選擇使用其中一份後，另一份會保存在設定頁的「同步備份」區，也可以在那裡下載或還原。</p><div class="modal-actions sync-conflict-actions"><button type="button" class="button button-secondary" data-action="export-sync-backups">先匯出兩份備份</button><button type="button" class="${cloudClass}" data-action="resolve-sync-cloud">${escapeHtml(cloudLabel)}</button><button type="button" class="${deviceClass}" data-action="resolve-sync-device">${escapeHtml(deviceLabel)}</button></div>`);
  }
  if(modal.type==='demo-migration') return wrap(bossText('要把自己的進度搬到這個帳號嗎？','Move your personal progress to this account?',language),bossText('只搬移你新增的技能、任務、類比卡和練習紀錄；不會帶入示範 Boss、範例 XP、示範成就或佩戴稱號。維持紀錄關聯所需的技能會保留，但會扣除示範 XP。示範模式資料不會被清除。','Only your skills, tasks, analogy cards, and practice logs are copied. Sample Bosses, sample XP, demo achievements, and equipped titles are excluded. Skills needed to keep your records linked are retained without sample XP. Demo data remains available.',language),`<div class="modal-actions"><button type="button" class="button button-secondary" data-action="skip-demo-transfer">${escapeHtml(bossText('先不要','Not now',language))}</button><button type="button" class="button button-primary" data-action="transfer-demo-data">${escapeHtml(bossText('搬移自建內容','Move my content',language))}</button></div>`);
  if(modal.type==='quest') return wrap(modal.item?'編輯任務':'建立任務','指定一項技能，讓每次練習都能回到成長紀錄。',questForm(modal.item||modal.draft,data,language),'quest');
  if(modal.type==='skill') return wrap(modal.item?'編輯技能':'新增技能','技能會歸屬於一個領域，XP 會永久累積。',skillForm(modal.item,data,modal.attributeId,language),'skill');
  if(modal.type==='attribute') return wrap(modal.item?'編輯領域':'新增領域','整理你的能力分類；封存不會刪除歷史紀錄。',attributeForm(modal.item),'attribute');
  if(modal.type==='analogy') return wrap(modal.item?.id?'編輯類比卡':'建立類比卡',modal.item?.origin==='firebase-ai'?t('ai-draft-saved-note',{},language):modal.item?.origin==='mock-ai'?'舊版模擬草稿；請檢查並編輯內容後再保存。':'保存概念、對應及比喻適用邊界。',analogyForm(modal.item,data,language),'analogy');
  if(modal.type==='analogy-view') return wrap(modal.item?.concept||'類比卡閱讀模式','完整閱讀內容；不會意外修改卡片。',`${renderAnalogyDetail(modal.item,language)}${modal.item?.tags?.length?`<p class="analogy-view-tags">標籤：${modal.item.tags.map((tag)=>`#${escapeHtml(tag)}`).join(' ')}</p>`:''}<div class="modal-actions">${modal.item?.status==='draft'?`<button type="button" class="button button-primary" data-action="edit-analogy" data-id="${escapeHtml(modal.item.id)}">檢查草稿</button>`:modal.item?.status!=='archived'?`<button type="button" class="button button-secondary" data-action="verify-analogy" data-id="${escapeHtml(modal.item.id)}">記錄驗證</button>`:''}<button type="button" class="button button-secondary" data-action="close-modal">關閉</button></div>`);
  if(modal.type==='analogy-review') {
    const hitFeedback = modal.bossHitFeedback
      ? `<div class="boss-hit-feedback ${modal.bossHitFeedback==='break'?'is-break':''}" role="status" aria-live="polite"><strong>${escapeHtml(modal.bossHitFeedback==='break'?bossText('擊破！','Armor broken!',language):bossText('−1 護甲','−1 armor',language))}</strong><span>${escapeHtml(modal.bossHitConcept||'')}</span></div>`
      : '';
    return wrap(modal.bossBattleName?bossText('頭目戰攻擊','Boss attack',language):t('review-analogy-title',{},language),modal.bossBattleName?`${t('lecture-review-progress',modal.sessionProgress||{},language)} · ${modal.item?.concept||''}`:modal.sessionProgress?t('lecture-review-progress',modal.sessionProgress,language):modal.item?.concept||'',`${hitFeedback}<p class="ai-generation-status" data-ai-status aria-live="polite"></p>${analogyReviewForm(modal,language)}`,'analogy-review');
  }
  if(modal.type==='boss-create') return wrap(bossText('建立考前 Boss','Create an exam boss',language),bossText('挑選講義和考試日期；名單建立後固定。','Choose lecture groups and an exam date. The roster is fixed after creation.',language),renderBossCreateBody(data,modal,language),'boss-create');
  if(modal.type==='boss-deadline') return wrap(bossText('修改考試日期','Edit exam date',language),modal.bossName,`<label class="field"><span>${escapeHtml(bossText('新的考試日期','New exam date',language))}</span><input type="date" name="deadline" min="${escapeHtml(modal.minDate)}" value="${escapeHtml(modal.deadline)}" required /></label><input type="hidden" name="id" value="${escapeHtml(modal.id)}"/><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(bossText('取消','Cancel',language))}</button><button type="submit" class="button button-primary">${escapeHtml(bossText('保存日期','Save date',language))}</button></div>`,'boss-deadline');
  if(modal.type==='boss-attack-summary') {
    const defeated=modal.status==='defeated';
    if (defeated) return renderBossVictory(modal,data,language);
    const weak=modal.weakCards||[];
    const fullyBroken=modal.fullyBrokenCards||[];
    const weakened=modal.weakenedCards||[];
    const needsReinforcement=modal.needsReinforcement||[];
    return wrap(defeated?bossText('Boss 擊敗！','Boss defeated!',language):bossText('本次攻擊結算','Attack summary',language),modal.bossName||'',`<section class="boss-summary-result ${defeated?'is-victory':''}"><strong>${defeated?bossText('全部護甲已擊破','All armor broken',language):`−${modal.damage||0} ${bossText('護甲','armor',language)}`}</strong><p>${bossText('本次複習','Reviewed this round',language)} ${modal.total||0} ${bossText('張卡','cards',language)} · ${bossText('記得','Remembered',language)} ${modal.remembered||0} · ${bossText('模糊','Fuzzy',language)} ${modal.fuzzy||0} · ${bossText('忘了','Forgot',language)} ${modal.forgotten||0}</p>${defeated?`<p class="boss-reward-line">+${modal.rewardXp||0} XP · ${escapeHtml(bossText('解鎖討伐稱號','Slayer title unlocked',language))}</p>`:''}${fullyBroken.length?`<p><strong>${escapeHtml(bossText('完全擊破：','Fully broken: ',language))}</strong>${fullyBroken.map(escapeHtml).join('、')}</p>`:''}${weakened.length?`<p><strong>${escapeHtml(bossText('削弱：','Weakened: ',language))}</strong>${weakened.map(escapeHtml).join('、')}</p>`:''}${needsReinforcement.length?`<p><strong>${escapeHtml(bossText('需要補強：','Needs reinforcement: ',language))}</strong>${needsReinforcement.map(escapeHtml).join('、')}</p>`:''}${weak.length?`<p class="boss-weak-note">${escapeHtml(bossText('明天優先補強：','Weak points to review tomorrow: ',language))}${weak.map(escapeHtml).join('、')}</p>`:''}</section><div class="modal-actions">${defeated?`<button type="button" class="button button-secondary" data-action="equip-boss-title" data-id="${escapeHtml(modal.bossId||'')}">${escapeHtml(bossText('佩戴討伐稱號','Equip slayer title',language))}</button>`:''}<a class="button button-primary" href="#/bosses" data-action="close-modal">${escapeHtml(bossText('查看頭目戰','View boss battles',language))}</a></div>`);
  }
  if(modal.type==='lecture-review-summary') return wrap(t('lecture-review-summary-title',{},language),modal.lecture||'',`<section class="lecture-review-result"><strong>${escapeHtml(t('lecture-review-result',{remembered:modal.remembered,total:modal.total},language))}</strong><p>${escapeHtml(t('lecture-review-rating-summary',{fuzzy:modal.fuzzy,forgotten:modal.forgotten},language))}</p></section><div class="modal-actions"><button type="button" class="button button-primary" data-action="close-modal">${escapeHtml(translateText('完成',language))}</button></div>`);
  if(modal.type==='lecture-loading') return wrap(t('lecture-loading-title',{},language),modal.fileName||'',`<div class="lecture-loading-body"><span class="spinner" aria-hidden="true"></span><p data-ai-status aria-live="polite">${escapeHtml(modal.stage==='quiz'?t('lecture-quiz-progress',{batch:1,total:modal.batchCount||1,seconds:0},language):t(modal.stage==='drafts'?'lecture-generating-message':'lecture-extracting-message',{},language))}</p>${modal.stage==='quiz'?`<p class="muted-copy" data-ai-long-wait ${Number(modal.elapsedSeconds||0)>60?'':'hidden'}>${escapeHtml(q('quiz-generated-long-wait'))}</p>`:''}<p class="muted-copy">${escapeHtml(t('study-file-disclosure',{},language))}</p><button type="button" class="button button-secondary" data-action="cancel-lecture">${escapeHtml(q('quiz-cancel'))}</button></div>`);
  if(modal.type==='lecture-import-choice') return wrap(q(modal.saved?'quiz-import-title-saved':'quiz-import-title-ready'),modal.lectureName||modal.fileName,`${modal.error?`<p class="inline-error" role="alert">${escapeHtml(modal.error)}</p>`:''}<p>${escapeHtml(q('quiz-import-shared-note'))} ${escapeHtml(q(modal.saved?'quiz-import-saved-note':'quiz-import-unsaved-note'))}</p><div class="lecture-import-actions"><button type="button" class="button ${modal.defaultAction==='concepts'?'button-primary':'button-secondary'}" data-action="lecture-import-extract">${escapeHtml(q('quiz-import-extract-action'))}</button><button type="button" class="button ${modal.defaultAction==='quiz'?'button-primary':'button-secondary'}" data-action="lecture-import-quiz">${escapeHtml(q('quiz-import-quiz-action'))}</button><button type="button" class="button button-secondary" data-action="lecture-import-save-only">${escapeHtml(q('quiz-import-save-action'))}</button></div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(q('quiz-close'))}</button></div>`);
  if(modal.type==='lecture-library-manager') return wrap(q('quiz-manager-title'),q('quiz-manager-description'),`${lectureFiles.length?`<ul class="lecture-file-list lecture-library-manager-list">${lectureFiles.map((file)=>`<li><div><strong>${escapeHtml(file.lectureName||file.fileName)}</strong><small>${escapeHtml(file.fileName)} · ${(Number(file.size||0)/1024/1024).toFixed(2)} MB · ${escapeHtml(file.savedAt?new Date(file.savedAt).toLocaleDateString(language):'')}</small></div><div class="inline-actions"><button type="button" class="button button-secondary" data-action="rename-lecture-file" data-id="${escapeHtml(file.id)}">${escapeHtml(q('quiz-rename-file'))}</button><button type="button" class="button button-secondary" data-action="delete-lecture-file" data-id="${escapeHtml(file.id)}">${escapeHtml(q('quiz-delete-file'))}</button></div></li>`).join('')}</ul>`:`<p class="muted-empty">${escapeHtml(q('quiz-manager-empty'))}</p>`}<div class="modal-actions"><button type="button" class="button button-primary" data-action="close-modal">${escapeHtml(q('quiz-done'))}</button></div>`);
  if(modal.type==='rename-lecture-file') {
    const cardCount=(data.analogies||[]).filter((item)=>item.sourceLecture===modal.oldName).length;
    const quizCount=(data.quizSets||[]).filter((item)=>item.sourceLecture===modal.oldName).length;
    return wrap(q('quiz-rename-title'),modal.fileName||'',`<label class="field"><span>${escapeHtml(q('quiz-lecture-name'))}</span><input name="lectureName" maxlength="120" required value="${escapeHtml(modal.oldName||'')}" /></label><label class="check-field full-width"><input type="checkbox" name="updateReferences" checked /><span><strong>${escapeHtml(q('quiz-rename-update-references'))}</strong><small>${escapeHtml(q('quiz-rename-count',{cards:cardCount,quizzes:quizCount}))}</small></span></label><input type="hidden" name="id" value="${escapeHtml(modal.id)}" /><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(q('quiz-cancel'))}</button><button type="submit" class="button button-primary">${escapeHtml(q('quiz-rename-save'))}</button></div>`,'rename-lecture-file');
  }
  if(modal.type==='lecture-concepts') return wrap(
    t('lecture-concepts-title',{},language),
    modal.fileName||'',
    `${modal.error?`<p class="inline-error" role="alert">${escapeHtml(modal.error)}</p>`:''}${modal.conceptsFromCache?'<p class="muted-copy">這是上次保存的概念清單，沒有使用 AI 額度；需要更新時可按「重新擷取」。</p>':''}
    <p class="muted-copy">${escapeHtml(t('lecture-concepts-instruction',{},language))}</p>
    <label class="field lecture-name-field"><span>講義名稱（可在「管理本機講義」修改）</span><input type="text" data-study-lecture-name maxlength="120" value="${escapeHtml(modal.lectureName||'')}" readonly /></label>
    <div class="lecture-apply-context"><label class="field"><span>${escapeHtml(t('lecture-apply-all-label',{},language))}</span><input type="text" data-study-apply-all maxlength="500" value="${escapeHtml(modal.applyAllContext||'')}" placeholder="${escapeHtml(t('lecture-context-placeholder',{},language))}" /></label><button type="button" class="button button-secondary" data-action="apply-study-context">${escapeHtml(t('lecture-apply-all-button',{},language))}</button></div>
    <p class="muted-copy lecture-apply-help">${escapeHtml(t('lecture-apply-all-help',{},language))}</p>
    <div class="lecture-concept-list">${(modal.concepts||[]).map((item,index)=>renderLectureConceptOption(item,index,data,language)).join('')}</div>
    <div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(translateText('取消',language))}</button>${modal.sourceFileId?'<button type="button" class="button button-secondary" data-action="reextract-saved-lecture">重新擷取</button>':''}<button type="button" class="button button-secondary" data-action="quiz-from-file">用這份講義出題</button><button type="button" class="button button-primary" data-action="generate-lecture-drafts">${escapeHtml(t('lecture-generate-selected',{},language))}</button></div>`,
  );
  if(modal.type==='quiz-settings') {
    const selected = new Set(modal.selectedItemIds || []);
    const selectedTypes = new Set(modal.questionTypes || ['single','short']);
    const selectedQuestionCount = Number(modal.questionCount) || 10;
    const selectedDifficulty = modal.difficulty || 'standard';
    const scope = (modal.items || []).map((item,index)=>({ item, id:String(item.id || item.concept || index), label:item.concept || item.title || `卡片 ${index+1}` }));
    const savedSource = lectureFiles.find((file)=>file.id===modal.sourceFileId) || lectureFiles.find((file)=>file.lectureName===modal.lectureName);
    const cards = modal.cards || (data.analogies||[]).filter((item)=>item.sourceLecture===modal.lectureName);
    const drafts=cards.filter((item)=>item.status==='draft');
    const selectedCards=cards.filter((item)=>['organized','verified'].includes(item.status)||(modal.includeDrafts&&item.status==='draft'));
    const batchCount=Math.ceil(selectedQuestionCount/5);
    const estimate=q('quiz-wait-estimate',{batches:batchCount,batchUnit:batchCount===1?'batch':'batches'});
    const repeatWarning=selectedQuestionCount>Math.max(0,Number(modal.availableSourceCount)||0)*2?`<small class="quiz-repeat-warning">${escapeHtml(q('quiz-repeat-warning'))}</small>`:'';
    return wrap(q('quiz-settings-title'),modal.lectureName||q('quiz-settings-fallback-subtitle'),`${modal.quizError?`<p class="quiz-generation-error" role="alert">${escapeHtml(modal.quizError)}</p>`:''}<div class="form-grid"><label class="field"><span>${escapeHtml(q('quiz-question-count-label'))}</span><select name="questionCount"><option value="5" ${selectedQuestionCount===5?'selected':''}>${escapeHtml(q('quiz-question-count-option',{n:5}))}</option><option value="10" ${selectedQuestionCount===10?'selected':''}>${escapeHtml(q('quiz-question-count-option',{n:10}))}</option><option value="15" ${selectedQuestionCount===15?'selected':''}>${escapeHtml(q('quiz-question-count-option',{n:15}))}</option></select>${repeatWarning}</label><label class="field"><span>${escapeHtml(q('quiz-difficulty-label'))}</span><select name="difficulty"><option value="basic" ${selectedDifficulty==='basic'?'selected':''}>${escapeHtml(q('quiz-difficulty-basic'))}</option><option value="standard" ${selectedDifficulty==='standard'?'selected':''}>${escapeHtml(q('quiz-difficulty-standard'))}</option><option value="challenge" ${selectedDifficulty==='challenge'?'selected':''}>${escapeHtml(q('quiz-difficulty-challenge'))}</option></select></label></div><fieldset class="quiz-type-picker"><legend>${escapeHtml(q('quiz-question-types-label'))}</legend><label class="check-field"><input type="checkbox" name="questionTypes" value="single" ${selectedTypes.has('single')?'checked':''}/><span>${escapeHtml(q('quiz-type-single'))}</span></label><label class="check-field"><input type="checkbox" name="questionTypes" value="true-false" ${selectedTypes.has('true-false')?'checked':''}/><span>${escapeHtml(q('quiz-type-true-false'))}</span></label><label class="check-field"><input type="checkbox" name="questionTypes" value="short" ${selectedTypes.has('short')?'checked':''}/><span>${escapeHtml(q('quiz-type-short'))}</span></label></fieldset>${modal.sourceType==='cards'&&drafts.length?`<label class="check-field quiz-draft-option"><input type="checkbox" data-include-quiz-drafts ${modal.includeDrafts?'checked':''}/><span><strong>${escapeHtml(q('quiz-include-drafts',{n:drafts.length}))}</strong><small>${escapeHtml(q('quiz-draft-caution'))}</small></span></label>`:''}<fieldset class="quiz-scope-picker"><legend>${escapeHtml(q('quiz-scope-label'))}</legend>${(modal.sourceType==='cards'?selectedCards:modal.items||[]).map((item,index)=>{const id=String(item.id||item.concept||index);return `<label class="check-field"><input type="checkbox" name="scopeIds" value="${escapeHtml(id)}" ${selected.has(id)?'checked':''}/><span>${escapeHtml(item.concept||item.title||q('quiz-scope-item-fallback',{n:index+1}))}</span></label>`;}).join('')}</fieldset><p class="muted-copy">${escapeHtml(q('quiz-quota-guide',{remaining:modal.remainingAiUses??q('quiz-checking-quota')}))}</p><p class="muted-copy quiz-wait-estimate">${escapeHtml(estimate)}</p><div class="quiz-settings-source-actions">${modal.sourceType==='file'&&cards.some((item)=>['organized','verified'].includes(item.status))?`<button type="button" class="button button-secondary" data-action="quiz-switch-cards">${escapeHtml(q('quiz-switch-to-cards'))}</button>`:''}${modal.sourceType==='cards'&&savedSource?`<button type="button" class="button button-secondary" data-action="quiz-use-saved-file" data-id="${escapeHtml(savedSource.id)}">${escapeHtml(q('quiz-use-saved-source'))}</button>`:''}${modal.sourceType==='file'?`<button type="button" class="button button-secondary" data-action="quiz-reupload">${escapeHtml(q('quiz-reupload-action'))}</button>`:''}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(q('quiz-cancel'))}</button><button type="submit" class="button button-primary">${escapeHtml(q('quiz-generate'))}</button></div>`,'quiz-settings');
  }
  if(modal.type==='quiz-attempt') {
    const quizSet=(data.quizSets||[]).find((item)=>item.id===modal.quizSetId);
    const question=quizSet?.questions?.[modal.questionIndex];
    if(!quizSet||!question) return wrap(q('quiz-attempt-missing-title'),q('quiz-attempt-missing-message'),`<a class="button button-primary" href="#/quizzes">${escapeHtml(q('quiz-attempt-back-link'))}</a>`);
    const previous=modal.answers?.[question.id]?.response ?? '';
    const control=question.type==='short'
      ? `<label class="field"><span>${escapeHtml(q('quiz-your-answer'))}</span><textarea name="response" maxlength="500" rows="6">${escapeHtml(previous)}</textarea></label>`
      : `<fieldset class="quiz-answer-options"><legend>${escapeHtml(q('quiz-select-answer'))}</legend>${question.options.map((option,index)=>`<label class="check-field"><input type="radio" name="response" value="${index}" ${String(previous)===String(index)?'checked':''} required/><span>${question.type==='single'?`<b class="quiz-option-label">${QUIZ_OPTION_LETTERS[index]}</b> `:''}${escapeHtml(option)}</span></label>`).join('')}</fieldset>`;
    const missing=missingQuizQuestionTypes(quizSet.questions,allocateQuestionTypes(quizSet.settings.questionCount,quizSet.settings.questionTypes||[]));
    const warning=missing.length?`<p class="quiz-missing-types" role="status">${escapeHtml(q('quiz-no-types-produced',{types:missing.map((type)=>q(`quiz-type-name-${type}`)).join(', ')}))}</p>`:'';
    return wrap(`${escapeHtml(quizSet.title)} · ${escapeHtml(q('quiz-attempt-title',{current:modal.questionIndex+1,total:quizSet.questions.length}))}`,question.concept,`${warning}<form data-form="quiz-attempt"> <p class="quiz-question">${escapeHtml(question.question)}</p>${control}<div class="modal-actions">${modal.questionIndex?`<button type="submit" class="button button-secondary" name="quizNav" value="previous">${escapeHtml(q('quiz-previous'))}</button>`:''}${modal.questionIndex<quizSet.questions.length-1?`<button type="submit" class="button button-primary" name="quizNav" value="next">${escapeHtml(q('quiz-next'))}</button>`:`<button type="submit" class="button button-primary" name="quizNav" value="finish">${escapeHtml(q('quiz-submit'))}</button>`}</div></form>`);
  }
  if(modal.type==='quiz-result') {
    const quizSet=(data.quizSets||[]).find((item)=>item.id===modal.quizSetId);
    if(!quizSet) return wrap(q('quiz-result-title'),q('quiz-result-missing'),`<a class="button button-primary" href="#/quizzes">${escapeHtml(q('quiz-attempt-back-link'))}</a>`);
    const answerMap=new Map(modal.attempt.answers.map((item)=>[item.questionId,item]));
    const details=quizSet.questions.map((question,index)=>{
      const answer=answerMap.get(question.id)||{};
      const correct=question.type==='short'?answer.score===1:Number(answer.response)===question.answer;
      const expected=question.type==='short'?question.answer:question.options[question.answer];
      const card=findCardForQuizConcept(data.analogies||[],question.concept,quizSet.sourceLecture);
      const today=dateKey(new Date(),data.profile?.timezone||'Asia/Taipei');
      const cardReviewedToday=card&&hasQuizReviewForCardToday(data.quizSets||[],card.id,today,data.profile?.timezone||'Asia/Taipei',data.analogies||[]);
      const options=question.type==='single'?`<ol class="quiz-result-options">${question.options.map((option,optionIndex)=>`<li><b class="quiz-option-label">${QUIZ_OPTION_LETTERS[optionIndex]}</b> ${escapeHtml(option)}</li>`).join('')}</ol>`:'';
      const reviewAction=!correct&&card?.status==='verified'?cardReviewedToday?`<button type="button" class="button button-secondary" disabled>${escapeHtml(q('quiz-review-added-today'))}</button>`:`<button type="button" class="button button-secondary" data-action="quiz-add-review" data-id="${escapeHtml(card.id)}" data-question-id="${escapeHtml(question.id)}">${escapeHtml(q('quiz-review-add'))}</button>`:!correct&&card?.status==='organized'?`<div class="quiz-review-guidance"><button type="button" class="button button-secondary" data-action="verify-analogy" data-id="${escapeHtml(card.id)}">${escapeHtml(q('quiz-review-verify'))}</button><small>${escapeHtml(q('quiz-review-verify-note'))}</small></div>`:!correct&&card?.status==='draft'?`<div class="quiz-review-guidance"><button type="button" class="button button-secondary" data-action="quiz-edit-draft" data-id="${escapeHtml(card.id)}">${escapeHtml(q('quiz-review-check-draft'))}</button><small>${escapeHtml(q('quiz-review-check-draft-note'))}</small></div>`:!correct?`<button type="button" class="button button-secondary" data-action="quiz-create-card" data-concept="${escapeHtml(question.concept)}" data-lecture="${escapeHtml(quizSet.sourceLecture||'')}">${escapeHtml(q('quiz-create-card'))}</button>`:'';
      return `<article class="quiz-result-item"><h3>${index+1}. ${escapeHtml(question.question)}</h3><p><strong>${correct?q('quiz-correct'):q('quiz-review-again')}${answer.selfAssessed?` · ${q('quiz-self-assessed')}`:''}</strong></p>${options}<p>${escapeHtml(q('quiz-your-answer'))}: ${escapeHtml(formatQuizAnswerResponse(question,answer.response))}</p><p>${escapeHtml(q('quiz-reference-answer'))}: ${escapeHtml(String(expected))}</p>${answer.feedback?`<p>${escapeHtml(answer.feedback)}</p>`:''}<p>${escapeHtml(question.explanation)}</p><blockquote>${escapeHtml(question.evidence)}</blockquote>${answer.selfAssessed&&answer.score===null?`<div class="inline-actions" aria-label="${escapeHtml(q('quiz-self-assessed'))}"><span>${escapeHtml(q('quiz-self-rate-prompt'))}</span><button type="button" class="button button-secondary" data-action="quiz-self-rate" data-id="${escapeHtml(question.id)}" data-score="1">${escapeHtml(q('quiz-self-rate-mastered'))}</button><button type="button" class="button button-secondary" data-action="quiz-self-rate" data-id="${escapeHtml(question.id)}" data-score="0.5">${escapeHtml(q('quiz-self-rate-partial'))}</button><button type="button" class="button button-secondary" data-action="quiz-self-rate" data-id="${escapeHtml(question.id)}" data-score="0">${escapeHtml(q('quiz-self-rate-not-yet'))}</button></div>`:''}${reviewAction}</article>`;
    }).join('');
    const mastery=(modal.mastery||[]).map((item)=>`<span class="soft-count">${escapeHtml(item.concept)} ${item.mastery}%</span>`).join('');
    const missing=missingQuizQuestionTypes(quizSet.questions,allocateQuestionTypes(quizSet.settings.questionCount,quizSet.settings.questionTypes||[]));
    const warning=missing.length?`<p class="quiz-missing-types" role="status">${escapeHtml(q('quiz-no-types-produced',{types:missing.map((type)=>q(`quiz-type-name-${type}`)).join(', ')}))}</p>`:'';
    return wrap(q('quiz-result-title'),quizSet.title,`${warning}<section class="quiz-result-summary"><strong>${modal.score.score}%</strong><span>${escapeHtml(q('quiz-score-total',{correct:modal.score.correct,total:modal.score.total}))}</span><small>${escapeHtml(q('quiz-earned-xp',{xp:modal.attempt.xpGained||0}))}</small></section><div class="quiz-mastery-list">${mastery}</div><div class="quiz-result-list">${details}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">${escapeHtml(q('quiz-result-done'))}</button><button type="button" class="button button-primary" data-action="quiz-restart" data-id="${escapeHtml(quizSet.id)}">${escapeHtml(q('quiz-restart'))}</button></div>`);
  }
  if(modal.type==='lecture-batch') return wrap(t('lecture-batch-title',{},language),modal.fileName||'',lectureBatchBody(modal,language));
  if(modal.type==='ai') return wrap('生成類比草稿','Gemini 會先分析知識點的核心機制，再用熟悉情境中的元素做逐項對照，並說明相似處與差異。',aiForm(modal,language),'ai');
  if(modal.type==='activity') return wrap(modal.analogyId?'記錄類比驗證':modal.markComplete?'完成任務並記錄練習':'記錄一次練習',modal.analogyId?'先記錄這張類比卡的驗證方式與證據；任務可選填。':'記錄本次投入時間；除非勾選完成選項，任務會繼續保留。',activityForm(modal,data,language),'activity');
  if(modal.type==='skill-detail') return wrap(modal.item?.name||'技能詳情','查看累積成長及關聯資料。',skillDetail(modal.item,data));
  if(modal.type==='log-detail') return wrap('練習結算明細','這筆紀錄依當時保存的 XP 規則計算。',logDetail(modal.item,data));
  if(modal.type==='confirm') {
    const demoClearOption=modal.operation?.type==='end-demo'?`<label class="check-field full-width"><input type="checkbox" data-demo-clear checked/><span><strong>${escapeHtml(t('demo-clear-label',{},language))}</strong><small>${escapeHtml(`${t('demo-clear-help',{},language)} ${t('demo-clear-ai-usage-note',{},language)} ${quizText('quiz-demo-source-warning',{},language)}`)}</small></span></label>`:'';
    const aiDraftClose=modal.operation?.type==='close-ai-draft';
    const cancelLabel=aiDraftClose?t('ai-draft-continue-editing',{},language):modal.operation?.type==='delete-direction-data'?t('direction-finder-cancel',{},language):modal.operation?.type==='import-data'?t('import-data-cancel',{},language):quizRelated?q('quiz-cancel'):'取消';
    const confirmLabel=aiDraftClose?t('ai-draft-close-button',{},language):modal.operation?.type==='delete-direction-data'?t('direction-finder-confirm-delete',{},language):modal.operation?.type==='end-demo'?t('demo-end-confirm',{},language):modal.operation?.type==='import-data'?t('import-data-confirm-action',{},language):modal.operation?.type==='discard-quiz-attempt'?'離開測驗':quizRelated?q('quiz-confirm'):'確認';
    return wrap(modal.title||'請確認操作',modal.message||'',modal.operation?`${demoClearOption}<div class="modal-actions"><button class="button button-secondary" data-action="close-modal">${escapeHtml(cancelLabel)}</button><button class="button button-danger" data-action="confirm-operation">${escapeHtml(confirmLabel)}</button></div>`:`<p class="ai-generation-status" role="status">${escapeHtml(modal.message||'')}</p>`);
  }
  return '';
}

function questForm(item,data,language='zh-TW'){
  const skills=getAvailableSkills(data);
  const archivedCurrentSkill=item?.skillId?data.skills.find((skill)=>skill.id===item.skillId&&skill.archived):null;
  if(archivedCurrentSkill) skills.push(archivedCurrentSkill);
  const skillOptions=skills.map((skill)=>[skill.id,`${skill.name}${skill.archived?bossText('（已封存）',' (archived)',language):''} · ${data.attributes.find((a)=>a.id===skill.attributeId)?.name||''}`]);
  if(!skills.length) return `<div class="empty-inline setup-required-message" role="status"><strong>${escapeHtml(translateText('還沒有技能',language))}</strong><p>${escapeHtml(translateText('建立任務前，請先新增一項技能。',language))}</p>${button('create-required-skill',translateText('新增技能',language),{kind:'primary',iconName:'plus'})}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button></div>`;
  const analogies=data.analogies.filter((analogy)=>analogy.status!=='archived').map((analogy)=>[analogy.id,analogy.concept]);
  const taskBaseXpRange=XP_RULE_LIMITS.taskBaseXp;
  const originalBaseXp=item?.baseXp==null?data.profile.xpRules.baseXp:Number(item.baseXp);
  const legacyBaseXp=Number.isFinite(originalBaseXp)&&originalBaseXp>taskBaseXpRange.max;
  const displayBaseXp=legacyBaseXp?taskBaseXpRange.max:clampXpValue(originalBaseXp,'taskBaseXp',taskBaseXpRange.max);
  const baseXpHelp=legacyBaseXp?t('task-base-xp-legacy-warning',{max:taskBaseXpRange.max},language):t('task-base-xp-help',{},language);
  const dueDateMin=item?'':` min="${dateKey(new Date(),data.profile.timezone)}"`;
  return `<div class="form-grid">${field('任務標題','title',item?.title||'',{required:true,placeholder:'例如：整理一張類比卡'})}${selectField('關聯技能','skillId',item?.skillId||skills[0]?.id||'',skillOptions,{required:true})}${field('任務說明','description',item?.description||'',{type:'textarea',placeholder:'這項練習希望完成什麼？'})}${selectField('任務類型','type',item?.type||'practice',[['practice','一般練習'],['review','複習'],['milestone','里程碑']])}${selectField('難度','difficulty',item?.difficulty||'medium',[['easy','簡單'],['medium','中等'],['hard','困難']],{required:true})}${field('預估時間（分鐘）','estimatedDurationMin',item?.estimatedDurationMin||20,{type:'number',min:1,step:1,required:true})}${field(`每段（${data.profile.xpRules.baseXpBlockMinutes || 25} 分鐘）基礎 XP`,'baseXp',displayBaseXp,{type:'number',min:taskBaseXpRange.min,max:taskBaseXpRange.max,step:1,required:true,help:baseXpHelp})}${selectField('優先級','priority',String(item?.priority??3),[['1','低'],['2','一般'],['3','中'],['4','高'],['5','最高']])}<label class="field"><span>截止日期</span><input type="date" name="dueAt" value="${escapeHtml(item?.dueAt||'')}"${dueDateMin}/></label>${selectField('重複方式','recurrence',item?.recurrence||'none',[['none','單次'],['weekly','每週']])}${selectField('關聯類比卡','analogyId',item?.analogyId||'',[['','不指定'],...analogies])}<label class="check-field full-width"><input type="checkbox" name="isBlocked" ${item?.isBlocked?'checked':''}/><span><strong>標記為卡關</strong><small>推薦時會優先提示可拆解的小步驟。</small></span></label></div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button><button type="submit" class="button button-primary">${item?'儲存變更':'建立任務'}</button></div><input type="hidden" name="id" value="${escapeHtml(item?.id||'')}"/>`;
}

function skillForm(item,data,attributeId='',language='zh-TW'){
  const attrs=data.attributes.filter((attribute)=>!attribute.archived).map((attribute)=>[attribute.id,attribute.name]);
  if(!attrs.length) return `<div class="empty-inline setup-required-message" role="status"><strong>${escapeHtml(translateText('還沒有領域',language))}</strong><p>${escapeHtml(translateText('建立技能前，請先新增一個領域。',language))}</p>${button('new-attribute',translateText('新增領域',language),{kind:'primary',iconName:'plus'})}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button></div>`;
  const parentOptions=data.skills.filter((skill)=>(!skill.archived||skill.id===item?.prerequisiteSkillId)&&skill.id!==item?.id).map((skill)=>[skill.id,`${skill.name} · Lv. ${getLevel(skill.totalXp,data.profile.xpRules.levelStepXp)}`]);
  const decayDays=Number(item?.decayDays??data.profile.decayDefaults.decayDays);
  const warningDays=Number(data.profile.decayDefaults.warningDays);
  const decayHelp=item&&decayDays<=warningDays
    ?t('skill-decay-advisory',{days:warningDays},language)
    :t('skill-decay-general-help',{},language);
  return `<div class="form-grid">${field('技能名稱','name',item?.name||'',{required:true,placeholder:'例如：React'})}${selectField('所屬領域','attributeId',item?.attributeId||attributeId||attrs[0]?.[0]||'',attrs,{required:true})}${selectField(t('skill-prerequisite-label',{},language),'prerequisiteSkillId',item?.prerequisiteSkillId||'',[['',t('skill-prerequisite-none',{},language)],...parentOptions])}${field(t('skill-unlock-level-label',{},language),'unlockRequiredLevel',item?.unlockRequiredLevel||5,{type:'number',min:2,max:100,step:1,help:t('skill-prerequisite-help',{},language)})}${field('技能描述','description',item?.description||'',{type:'textarea'})}${field('衰減起點（天）','decayDays',decayDays,{type:'number',min:1,step:1,required:true,help:decayHelp})}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button><button type="submit" class="button button-primary">${item?'儲存變更':'新增技能'}</button></div><input type="hidden" name="id" value="${escapeHtml(item?.id||'')}"/>`;
}

function attributeForm(item){return `<div class="form-grid">${field('領域名稱','name',item?.name||'',{required:true})}${field('領域描述','description',item?.description||'',{type:'textarea'})}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button><button type="submit" class="button button-primary">${item?'儲存變更':'新增領域'}</button></div><input type="hidden" name="id" value="${escapeHtml(item?.id||'')}"/>`;}

function aiForm(modal={},language='zh-TW'){const suggestions=modal.suggestions||[];return `<div class="form-grid">${field('想學習的知識點','concept',modal.concept||'',{required:true,placeholder:'例如：奈許均衡'})}${field('你的興趣或熟悉領域（選填）','interests',modal.interests||'',{placeholder:'例如：籃球、煮飯、策略遊戲'})}<div class="context-recommender full-width"><button type="button" class="button button-secondary" data-action="recommend-contexts">${icon('spark',15)} 推薦三種熟悉情境</button>${suggestions.length?`<div class="context-suggestions">${suggestions.map((item)=>`<button type="button" class="context-suggestion" data-action="choose-context" data-context="${escapeHtml(`${item.title}：${item.description}`)}"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.description)}</small></button>`).join('')}</div>`:''}</div>${field('你熟悉的情境與其中元素','sourceContext',modal.sourceContext||'',{type:'textarea',required:true,placeholder:'例如：籃球比賽；球員、隊友、對手、傳球、投籃、得分',help:'描述你熟悉的人物、物品、規則或流程。Gemini 會根據這些資訊找出功能上合理的對照。'})}</div><div class="privacy-hint">${icon('alert',16)}<span>${escapeHtml(t('ai-generation-disclosure',{},language))}</span></div><p class="muted-copy" data-ai-usage-note>${escapeHtml(modal.isGoogleUser ? t('ai-account-usage-note',{count:modal.aiUsageCount ?? '…'},language) : t('ai-demo-usage-note',{},language))}</p><p class="ai-generation-status" data-ai-status aria-live="polite">系統會先說明知識點，再整理情境中的相似處、差異與限制。</p><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button><button type="button" class="button button-secondary" data-action="ai-cancel" hidden>取消生成</button><button type="submit" class="button button-primary">${icon('spark',16)} 生成教學草稿</button></div>`;}

function analogyReviewForm(modal,language='zh-TW'){
  const item=modal.item||{};const grade=modal.gradeResult;
  const answerHint=item.selfCheckAnswer?'AI 會依這張卡的參考答案提供回饋。':'卡片沒有參考答案時，AI 會依卡片摘要與對應點提供暫定回饋。';
  const locked=modal.revealed?`<p class="review-answer-locked" role="status">${escapeHtml(bossText('已顯示參考答案，回答已鎖定','The reference answer is shown; your response is locked',language))}</p>`:'';
  return `<div class="review-learning-card"><span>先不看答案，試著用自己的話回答</span><h3>${escapeHtml(item.selfCheckQuestion||`請說明「${item.concept||'這個概念'}」的核心原理與一項限制。`)}</h3></div><label class="field"><span>你的回答<b class="required-mark">*</b></span><textarea name="answer" rows="4" required ${modal.revealed?'readonly':''}>${escapeHtml(modal.answer||'')}</textarea></label>${locked}${modal.revealed?`<details class="review-reference" open><summary>參考答案</summary><p>${escapeHtml(item.selfCheckAnswer||'這張卡還沒有參考答案，請依卡片中的概念摘要與對應點自我檢查。')}</p></details><p class="review-grade-hint">${escapeHtml(translateText(answerHint,language))}</p><p class="privacy-hint">${icon('alert',16)}<span>${escapeHtml(t('ai-grade-disclosure',{},language))}</span></p><button type="button" class="button button-secondary" data-action="grade-review-answer">✦ AI 批改我的回答</button>${grade?`<section class="ai-grade-result"><div class="ai-grade-score">${grade.score}<small>/100</small></div><div><strong>${escapeHtml(grade.feedback)}</strong>${grade.strengths.length?`<p>掌握到：${grade.strengths.map(escapeHtml).join('；')}</p>`:''}${grade.missingPoints.length?`<p>可補充：${grade.missingPoints.map(escapeHtml).join('；')}</p>`:''}</div></section>`:''}<fieldset class="review-rating"><legend>看完後，這次記得多少？</legend><button type="submit" name="rating" value="remembered">記得 · 拉長複習間隔</button><button type="submit" name="rating" value="fuzzy">有點模糊 · 維持短間隔</button><button type="submit" name="rating" value="forgotten">忘了 · 明天再練一次</button></fieldset>`:`<button type="button" class="button button-primary" data-action="reveal-review-answer">看參考答案並自評</button>`}<input type="hidden" name="id" value="${escapeHtml(item.id||'')}"/>`;
}

function renderTeachingPreview(item){
  if(!item)return '';
  const steps=String(item.workedExample||'').split('\n').filter(Boolean);
  const hasHeading=steps.length>0&&!/^\d+[.)、]\s*/.test(steps[0]);
  const heading=hasHeading?steps[0]:'帶著情境走一次';
  const stepLines=(hasHeading?steps.slice(1):steps).map((line)=>line.replace(/^\d+[.)、]\s*/,''));
  const mappingRows=(item.mapping||[]).map((row)=>`<div class="teaching-map-row"><b>${escapeHtml(row.conceptElement)}</b><span>${escapeHtml(row.familiarElement)}</span><p>${escapeHtml(row.relationship)}</p></div>`).join('');
  return `<section class="teaching-preview"><div class="teaching-preview-heading"><span>知識點 × 熟悉情境</span><h3>${escapeHtml(item.concept||'')}</h3><p>${escapeHtml(item.sourceContext||'')}</p></div>${item.summary?`<div class="teaching-preview-block"><h4>先釐清知識點</h4><p>${escapeHtml(item.summary)}</p></div>`:''}${item.analogyText?`<div class="teaching-preview-block"><h4>用熟悉情境對比</h4><p>${escapeHtml(item.analogyText)}</p></div>`:''}${mappingRows?`<div class="teaching-preview-block"><h4>逐項對照</h4><div class="teaching-map-table"><div class="teaching-map-header"><span>概念中的角色</span><span>情境元素</span><span>相似的功能或關係</span></div>${mappingRows}</div></div>`:''}${steps.length?`<div class="worked-example-block"><h4>${escapeHtml(heading)}</h4><ol>${stepLines.map((line)=>`<li>${escapeHtml(line)}</li>`).join('')}</ol></div>`:''}${item.confusionPoints?.length?`<div class="teaching-caution"><h4>容易混淆</h4><ul>${item.confusionPoints.map((point)=>`<li>${escapeHtml(point)}</li>`).join('')}</ul></div>`:''}${item.limitations?.length?`<div class="teaching-caution"><h4>類比限制</h4><ul>${item.limitations.map((point)=>`<li>${escapeHtml(point)}</li>`).join('')}</ul></div>`:''}${item.selfCheckQuestion?`<details class="teaching-self-check"><summary><b>換你想想</b></summary><p>${escapeHtml(item.selfCheckQuestion)}</p>${item.selfCheckAnswer?`<details class="self-check-answer"><summary>看參考答案</summary><p>${escapeHtml(item.selfCheckAnswer)}</p></details>`:''}</details>`:''}${item.memoryHook?`<div class="teaching-memory"><b>一句話記住</b><p>${escapeHtml(item.memoryHook)}</p></div>`:''}</section>`;
}

function renderAnalogyDetail(item,language='zh-TW'){
  const nextReview=item?.nextReviewAt?`<p class="analogy-next-review">${escapeHtml(translateText('下次複習日',language))}：${escapeHtml(item.nextReviewAt)}</p>`:'';
  return `${renderTeachingPreview(item)}${nextReview}`;
}

function analogyForm(item,data,language='zh-TW'){
  const mapText=(item?.mapping||[]).map((row)=>`${row.conceptElement} → ${row.familiarElement}：${row.relationship}`).join('\n');
  const skills=getAvailableSkills(data);
  return `<p class="form-validation-error" data-analogy-validation-error role="alert" hidden></p><div class="ai-draft-alert">${icon('spark',16)}<span>${item?.origin==='firebase-ai'?'Gemini 已分析知識點並整理情境對照；草稿已自動保存。請核對概念定義、每組對應和類比限制，再決定是否整理。':item?.origin==='mock-ai'?'舊版模擬草稿；請檢查每個元素是否真的能解釋該知識點。':'整理對應點，並記下比喻不適用的地方。'}</span></div>${renderTeachingPreview(item)}<div class="form-grid">${field('想學習的知識點','concept',item?.concept||'',{required:true})}${field(t('analogy-lecture-group-label',{},language),'sourceLecture',item?.sourceLecture||'',{placeholder:t('analogy-lecture-group-placeholder',{},language)})}${field('熟悉的情境','sourceContext',item?.sourceContext||'',{type:'textarea'})}${field('概念摘要','summary',item?.summary||'',{type:'textarea'})}${field('情境化解釋','analogyText',item?.analogyText||'',{type:'textarea',required:true})}${field('帶例子走一次','workedExample',item?.workedExample||'',{type:'textarea'})}${field('一句話記住','memoryHook',item?.memoryHook||'')}${field('自我檢查問題','selfCheckQuestion',item?.selfCheckQuestion||'',{type:'textarea'})}${field('參考答案（閱讀時預設收合）','selfCheckAnswer',item?.selfCheckAnswer||'',{type:'textarea'})}${field('知識點與情境元素對應（每行一組）','mappingText',mapText,{type:'textarea',placeholder:'知識點角色 → 情境中的人物／物品／步驟：對應關係'})}${field('類比限制（每行一項）','limitationsText',(item?.limitations||[]).join('\n'),{type:'textarea'})}${field('易混淆點（每行一項）','confusionPointsText',(item?.confusionPoints||[]).join('\n'),{type:'textarea'})}${field('標籤（以逗號分隔）','tagsText',(item?.tags||[]).join('，'))}<fieldset class="skill-checkboxes full-width"><legend>關聯技能</legend>${skills.map((skill)=>`<label class="check-field"><input type="checkbox" name="skillIds" value="${escapeHtml(skill.id)}" ${(item?.skillIds||[]).includes(skill.id)?'checked':''}/><span>${escapeHtml(skill.name)}</span></label>`).join('')||'<small>目前沒有可連結的技能。</small>'}</fieldset></div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button><button type="submit" name="intent" value="draft" formnovalidate class="button button-secondary">儲存草稿</button><button type="submit" name="intent" value="confirm" data-action="confirm-analogy-save" class="button button-primary">確認並保存</button></div><input type="hidden" name="id" value="${escapeHtml(item?.id||'')}"/><input type="hidden" name="status" value="${escapeHtml(item?.status||'draft')}"/><input type="hidden" name="origin" value="${escapeHtml(item?.origin||'manual')}"/>`;
}

function activityForm(modal,data,language='zh-TW'){
  const availableSkills=getAvailableSkills(data);
  const activeQuests=data.quests.filter((quest)=>quest.status!=='archived'&&(availableSkills.some((skill)=>skill.id===quest.skillId)||quest.id===modal.questId));
  const questOptions=activeQuests.map((quest)=>[quest.id,quest.title]);
  const analogy=modal.analogyId||'';
  const selectedAnalogy=data.analogies.find((item)=>item.id===analogy);
  const selectedQuest=modal.questId||'';
  const selectedQuestRecord=data.quests.find((quest)=>quest.id===selectedQuest);
  const taskSkill=data.skills.find((skill)=>skill.id===selectedQuestRecord?.skillId);
  const selectedTaskArchivedSkill=taskSkill?.archived?taskSkill:null;
  const taskSkills=selectedTaskArchivedSkill?[...availableSkills,selectedTaskArchivedSkill]:availableSkills;
  const activeSkills=selectedAnalogy?getAnalogyVerificationSkills(availableSkills,selectedAnalogy):taskSkills;
  const analogyOptions=data.analogies.filter((item)=>item.status!=='archived'&&item.status!=='draft').map((item)=>[item.id,item.concept]);
  const verifying=Boolean(analogy);
  const directAnalogy=Boolean(modal.analogyId&&!modal.questId);
  const selectedSkill=modal.skillId||'';
  const skillOptions=[['',bossText('請選擇技能','Select a skill',language)],...activeSkills.map((skill)=>[skill.id,`${skill.name}${skill.archived?bossText('（已封存）',' (archived)',language):''}`])];
  const taskField=selectField(verifying?'關聯任務（選填）':'任務','questId',selectedQuest,[['',verifying?'不關聯任務':'選擇任務'],...questOptions],{required:!verifying});
  const skillHelp=activeSkills.length?selectedAnalogy&&!selectedAnalogy.skillIds?.some((id)=>activeSkills.some((skill)=>skill.id===id))?'這張卡尚未關聯技能，請選擇這次驗證所屬技能。':'選擇這次驗證所屬技能。':'目前沒有可用技能，請先建立技能後再驗證。';
  const analogyFields=`<section data-analogy-options ${verifying?'':'hidden'}><div class="form-grid">${selectField('關聯類比卡','analogyId',analogy,[['','選擇要用的類比卡'],...analogyOptions],{required:verifying})}<div data-no-task-skill ${selectedQuest||!directAnalogy?'hidden':''}>${selectField('類比卡關聯技能','skillId',selectedSkill,[['','先選擇關聯技能'],...skillOptions],{help:skillHelp})}</div>${selectField('驗證方式','verificationType',verifying?'explanation':'',[['','選擇驗證方式'],['problem-solving','解題'],['implementation','實作'],['explanation','講解'],['quiz','測驗'],['other','自訂方式']],{required:verifying})}<label class="field" data-verification-custom hidden><span>自訂驗證方式<b class="required-mark">*</b></span><input name="verificationTypeOther" value="" placeholder="例如：口頭演示" disabled /></label>${field('驗證證據摘要','verificationEvidence','',{type:'textarea',placeholder:'例如：我用卡片中的對應關係說明了這個知識點。'})}<label class="check-field full-width" data-direct-analogy-option ${!verifying?'hidden':''}><input type="checkbox" name="directAnalogy" value="true" ${directAnalogy?'checked':''}/><span><strong>不選任務，直接記錄類比驗證</strong><small>把這次驗證記到類比卡關聯的技能；不會建立或完成任務。</small></span></label></div></section>`;
  const useAnalogyControl=verifying?`<input type="checkbox" name="useAnalogy" checked hidden/>`:`<label class="check-field activity-analogy-toggle"><input type="checkbox" name="useAnalogy"/><span><strong>我有用類比卡驗證</strong><small>只有這次練習用卡片學習或驗證知識時才展開。</small></span></label>`;
  return `<div class="activity-core">${verifying?analogyFields:''}<div class="form-grid">${taskField}${field('實際練習時間（分鐘）','durationMin','',{type:'number',min:1,max:MAX_ACTIVITY_MINUTES,step:1,required:true,placeholder:'例如：25',help:`單筆最多 ${MAX_ACTIVITY_MINUTES} 分鐘；每日合計最多 24 小時`})}</div>${!verifying?`${useAnalogyControl}${analogyFields}`:''}<div class="xp-preview-note" data-xp-preview aria-live="polite"><span>填入分鐘數後，這裡會即時顯示 XP 預估。</span></div><details class="activity-more-options"><summary>更多選項</summary><div class="form-grid">${field('練習結果（選填）','result','',{placeholder:'可以簡短記下完成內容。'})}${field('心得（選填）','reflection','',{type:'textarea',placeholder:'可以記下困難、收穫或下一步。'})}</div></details>${modal.questId?`<label class="check-field activity-complete-toggle"><input type="checkbox" name="markComplete" value="true" ${modal.markComplete?'checked':''}/><span><strong>這次完成了這項任務</strong><small>未勾選時只新增一次練習紀錄，任務會保留在待辦中。</small></span></label>`:''}</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">取消</button><button type="submit" class="button button-primary">${modal.markComplete?'保存紀錄並完成任務':'保存練習紀錄'}</button></div>`;
}

function skillDetail(skill,data){
  if(!skill)return '<p>找不到這項技能。</p>';
  const linkedQuests=data.quests.filter((quest)=>quest.skillId===skill.id&&!quest.archived);
  const linkedAnalogy=data.analogies.filter((item)=>item.skillIds?.includes(skill.id)&&item.status!=='archived');
  const status=getActivityStatus(skill,data.profile);
  const recent=skill.lastActiveAt?(status.inactiveDays===0?'最近練習：今天':`最近練習：${status.inactiveDays} 天前`):'尚無練習紀錄';
  return `<div class="detail-summary"><div class="detail-level">Lv. ${getLevel(skill.totalXp,data.profile.xpRules.levelStepXp)}</div><div><strong>${Number(skill.totalXp||0).toLocaleString()} XP</strong><small>累積 XP 永久保留</small></div>${status.status!=='active'?badge(activityLabels[status.status],activityTone(status.status)):''}</div><p>${escapeHtml(skill.description||'尚未新增技能描述。')}</p><div class="detail-section"><h3>最近練習</h3><p>${recent} · ${status.status==='active'?'近期穩定':activityLabels[status.status]} · 衰減起點 ${status.decayDays} 天</p></div><div class="detail-section"><h3>關聯任務</h3>${linkedQuests.length?linkedQuests.map((quest)=>`<p class="detail-list-item">${icon('tasks',15)} ${escapeHtml(quest.title)} ${badge(questStatusLabels[quest.status]||quest.status,'neutral')}</p>`).join(''):'<p class="muted-empty">尚無關聯任務。</p>'}</div><div class="detail-section"><h3>關聯類比</h3>${linkedAnalogy.length?linkedAnalogy.map((item)=>`<p class="detail-list-item">${icon('book',15)} ${escapeHtml(item.concept)} ${badge(statusLabels[item.status],'neutral')}</p>`).join(''):'<p class="muted-empty">尚無關聯類比。</p>'}</div>`;
}

function logDetail(log,data){
  if(!log)return '<p>找不到這筆活動。</p>';
  const breakdown=log.xpBreakdown||{};
  const lines=[['任務基礎 XP',breakdown.baseXp],['時長加成',breakdown.durationBonus],['難度加成',breakdown.difficultyBonus],['同任務當日遞減',breakdown.repeatTaskReduction],['連續練習加成',breakdown.streakBonus],['首次類比驗證',breakdown.analogyBonus],['每日 XP 軟上限調整',breakdown.dailySoftCapReduction]];
  const task=data.quests.find((item)=>item.id===log.questId); const skill=data.skills.find((item)=>item.id===log.skillId); const analogy=data.analogies.find((item)=>item.id===log.analogyId);
  const breakdownRows=lines.filter(([,value])=>Number(value||0)!==0).map(([label,value])=>`<div><span>${label}</span><b>${Number(value)>0?'+':''}${Number(value||0)} XP</b></div>`).join('');
  const undo=log.id===getLatestActivityLog(data.activityLogs)?.id&&log.undoSnapshot?`<div class="modal-actions"><button type="button" class="button button-danger" data-action="undo-log" data-id="${escapeHtml(log.id)}">撤銷這筆練習紀錄</button></div><p class="muted-empty">撤銷紀錄只開放最新一筆，且資料未被後續修改時才能安全還原。</p>`:'';
  return `<div class="detail-summary"><div class="detail-level">+${log.xpGained}</div><div><strong>XP</strong><small>${escapeHtml(log.localDate)} · ${log.durationMin} 分鐘</small></div></div><div class="detail-section"><h3>練習內容</h3><p><b>${escapeHtml(task?.title||(analogy?`類比驗證：${analogy.concept}`:'練習活動'))}</b><br/>${escapeHtml(skill?.name||'技能')}</p><p>${escapeHtml(log.result||'')}</p>${log.reflection?`<blockquote>${escapeHtml(log.reflection)}</blockquote>`:''}${analogy?`<p>驗證類比：${escapeHtml(analogy.concept)} · ${escapeHtml(log.verificationType)}</p><small>${escapeHtml(log.verificationEvidence||'')}</small>`:''}</div><div class="detail-section"><h3>XP 結算明細</h3><div class="xp-breakdown">${breakdownRows}<div class="xp-total"><span>本次合計</span><b>+${log.xpGained} XP</b></div></div></div>${undo}`;
}

export function renderSearchResults(query,data,language='zh-TW'){
  const q=query.trim().toLowerCase(); if(q.length<2)return '';
  const matches=[];
  data.quests.filter((item)=>`${item.title} ${item.description}`.toLowerCase().includes(q)).slice(0,3).forEach((item)=>matches.push({kind:quizText('global-search-kind-quest',{},language),title:item.title,page:'tasks'}));
  getAvailableSkills(data).filter((item)=>item.name.toLowerCase().includes(q)).slice(0,3).forEach((item)=>matches.push({kind:quizText('global-search-kind-skill',{},language),title:item.name,page:'skills'}));
  data.analogies.filter((item)=>`${item.concept} ${item.sourceContext} ${item.analogyText}`.toLowerCase().includes(q)).slice(0,3).forEach((item)=>matches.push({kind:quizText('global-search-kind-analogy',{},language),title:item.concept,page:'analogies'}));
  return matches.length?matches.map((item)=>`<a href="#/${item.page}" class="search-result">${icon(item.page==='tasks'?'tasks':item.page==='skills'?'skills':'book',16)}<span>${escapeHtml(item.title)}</span><small>${item.kind}</small></a>`).join(''):`<div class="search-no-results">${escapeHtml(quizText('quiz-global-search-empty',{},language))}</div>`;
}

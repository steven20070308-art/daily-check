const LIMITS = {
  education:40, workArea:60, interests:20, goalNote:120, improvement:120, other:200,
  summary:200, areaName:20, areaReason:100, skillName:20, skillDescription:80,
  skillReason:80, taskTitle:30, taskDescription:100, routineTip:60,
};

const FIELD_LABELS = {
  ageRange:'年齡區間', identity:'目前身分', education:'學歷或年級', workArea:'科系或工作領域',
  interests:'興趣', goals:'想達成的目標', goalNote:'目標補充說明', improvement:'想改善的事',
  weeklyTime:'每週可投入時間', learningStyles:'偏好的學習方式', other:'其他想讓 AI 知道的事',
};
export const PERSONAL_PAGE_URL_RULES = Object.freeze([
  { domain:'instagram.com', path:'^/[^/?#]+' },
  { domain:'facebook.com', path:'^/[^/?#]+' },
  { domain:'fb.com', path:'^/[^/?#]+' },
  { domain:'threads.net', path:'^/@[^/?#]+' },
  { domain:'x.com', path:'^/[^/?#]+' },
  { domain:'twitter.com', path:'^/[^/?#]+' },
  { domain:'tiktok.com', path:'^/@[^/?#]+' },
  { domain:'linkedin.com', path:'^/in/[^/?#]+' },
  { domain:'github.com', path:'^/[^/?#]+' },
  { domain:'youtube.com', path:'^/(?:@[^/?#]+|channel/[^/?#]+)' },
  { domain:'line.me', path:'^/ti/[^/?#]+' },
  { domain:'lin.ee', path:'^/[^/?#]+' },
  { domain:'t.me', path:'^/[^/?#]+' },
  { domain:'discord.gg', path:'^/[^/?#]+' },
  { domain:'dcard.tw', path:'^/@[^/?#]+' },
]);
export const PERSONAL_URL_SHORTENER_DOMAINS = Object.freeze(['bit.ly','reurl.cc','tinyurl.com']);

const PERSONAL_TEXT_FIELDS = new Set(['education','workArea','interests','goalNote','improvement','other']);
const USED_FIELD_SEPARATOR = '|';
const MAX_LEARNER_PROFILE_JSON_CHARS = 4000;
const MAX_DIRECTION_CONTENT_JSON_CHARS = 12000;

export function cleanLearnerProfile(input = {}, now = new Date().toISOString()) {
  const source = input?.fields && typeof input.fields === 'object' ? input.fields : input;
  const fields = {};
  for (const [key, limit] of Object.entries(LIMITS)) {
    if (!['education','workArea','interests','goalNote','improvement','other'].includes(key)) continue;
    const field = source?.[key];
    if (!field || typeof field !== 'object') continue;
    const raw = Array.isArray(field.value) ? field.value : [field.value];
    const max = key === 'interests' ? 10 : 1;
    const values = raw.map((item) => String(item ?? '').replace(/<[^>]*>/g,'').trim().slice(0,limit)).filter(Boolean).slice(0,max);
    const value = key === 'interests' ? values : (values[0] || '');
    fields[key] = { value, includeInAi: field.includeInAi !== false };
  }
  for (const key of ['ageRange','identity','weeklyTime']) {
    const field = source?.[key];
    if (field && typeof field === 'object') fields[key] = { value:String(field.value || '').replace(/<[^>]*>/g,'').trim().slice(0,40), includeInAi:field.includeInAi !== false };
  }
  for (const key of ['goals','learningStyles']) {
    const field = source?.[key];
    if (field && typeof field === 'object') {
      const value = (Array.isArray(field.value) ? field.value : []).map((item)=>String(item).trim().slice(0,40)).filter(Boolean).slice(0,10);
      fields[key] = { value, includeInAi:field.includeInAi !== false };
    }
  }
  return { fields, updatedAt:String(input?.updatedAt || now) };
}

export function buildDirectionInput(learnerProfile) {
  const fields = learnerProfile?.fields || {};
  const input = {};
  const usedFields = [];
  for (const [key, field] of Object.entries(fields)) {
    const value = field?.value;
    const hasValue = Array.isArray(value) ? value.length > 0 : Boolean(String(value ?? '').trim());
    if (field?.includeInAi !== true || !hasValue || !FIELD_LABELS[key]) continue;
    input[key] = Array.isArray(value) ? [...value] : String(value).trim();
    usedFields.push({ key, label:FIELD_LABELS[key] });
  }
  return { input, usedFields };
}

export function detectPersonalInfo(value) {
  const textValue=String(value??'');
  const patterns=[
    ['email',/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
    ['taiwan-mobile',/(?<!\d)09(?:[\s-]?\d){8}(?!\d)/g],
    ['taiwan-landline',/(?<!\d)0[2-8](?:[\s-]?\d){7,8}(?!\d)/g],
    ['taiwan-id',/(?<![A-Z0-9])[A-Z]\d{9}(?!\d)/gi],
    ['url-candidate',/\b(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s<>"']*)?/gi],
  ];
  const matches=[];
  for(const [type,pattern] of patterns) for(const match of textValue.matchAll(pattern)) {
    if(type==='url-candidate') {
      const trimmed=match[0].replace(/[.,;!?，。；！）》】]+$/u,'');
      const urlStart=match.index;
      const urlEnd=urlStart+trimmed.length;
      let parsed;
      try { parsed=new URL(/^https?:\/\//i.test(trimmed)?trimmed:`https://${trimmed}`); } catch { continue; }
      const host=parsed.hostname.toLowerCase().replace(/^www\./,'');
      const hasPersonalQuery=[...parsed.searchParams.keys()].some((key)=>['id','uid','user','profile','email','phone','token','invite'].includes(key.toLowerCase()));
      const shortener=PERSONAL_URL_SHORTENER_DOMAINS.includes(host)&&parsed.pathname.length>1;
      const personalPage=PERSONAL_PAGE_URL_RULES.some((rule)=>host===rule.domain&&new RegExp(rule.path,'i').test(parsed.pathname));
      if(hasPersonalQuery||shortener||personalPage)matches.push({type:'personal-url',types:['personal-url'],start:urlStart,end:urlEnd,value:trimmed});
      continue;
    }
    matches.push({type,start:match.index,end:match.index+match[0].length,value:match[0]});
  }
  const socialNames='(?:IG|Instagram|Threads|Twitter|X|TikTok|FB|Facebook|Line|LINE|Discord|Dcard)';
  const handle='@[\\p{L}\\p{N}_.-]+';
  const namedHandle='[\\p{L}\\p{N}_.-]+#\\d{4}';
  const plainHandle='[\\p{L}\\p{N}_.-]+';
  const socialPattern=new RegExp(
    `\\b${socialNames}\\b(?:\\s*(?:帳號(?:名稱)?|ID)\\s*[:：]?\\s*(${handle}|${plainHandle})|\\s*[:：]\\s*(${handle}|${namedHandle}|${plainHandle})|\\s+(?:是|為)\\s*[:：]?\\s*(${handle})|\\s+(${handle}|${namedHandle}))`,
    'giu',
  );
  for(const match of textValue.matchAll(socialPattern)) {
    const accountValue=match.slice(1).find(Boolean);
    const start=match.index+match[0].lastIndexOf(accountValue);
    matches.push({type:'social-handle',types:['social-handle'],start,end:start+accountValue.length,value:accountValue});
  }
  matches.sort((a,b)=>a.start-b.start||b.end-a.end);
  const merged=[];
  for(const match of matches) {
    const previous=merged.at(-1);
    if(previous&&match.start<=previous.end) {
      previous.end=Math.max(previous.end,match.end);
      previous.value=textValue.slice(previous.start,previous.end);
      if(!previous.types.includes(match.type))previous.types.push(match.type);
    } else merged.push({...match,types:[match.type]});
  }
  return merged;
}

export function buildDirectionPrivacyCheck(learnerProfile) {
  const built=buildDirectionInput(learnerProfile);
  const textFields=new Set(['education','workArea','interests','goalNote','improvement','other']);
  const detectedMatches=[];
  for(const [key,value] of Object.entries(built.input)) {
    if(!textFields.has(key))continue;
    for(const item of (Array.isArray(value)?value:[value])) {
      for(const match of detectPersonalInfo(item))detectedMatches.push({key,...match});
    }
  }
  return { ...built, detectedMatches, detectedFields:[...new Set(detectedMatches.map((item)=>item.key))] };
}

function replaceMatches(value,matches,marker='〔已移除〕') {
  let result=String(value??'');
  for(const match of [...matches].sort((a,b)=>b.start-a.start)) result=`${result.slice(0,match.start)}${marker}${result.slice(match.end)}`;
  return result;
}

export function redactDirectionProfilePersonalInfo(learnerProfile,{marker='〔已移除〕'}={}) {
  const profile=cleanLearnerProfile(learnerProfile);
  for(const [key,field] of Object.entries(profile.fields)) {
    if(!PERSONAL_TEXT_FIELDS.has(key)||field.includeInAi!==true)continue;
    const values=Array.isArray(field.value)?field.value:[field.value];
    const cleaned=values.map((value)=>replaceMatches(value,detectPersonalInfo(value),marker).trim());
    field.value=Array.isArray(field.value)?cleaned:cleaned[0];
  }
  profile.updatedAt=new Date().toISOString();
  return profile;
}

export function serializeLearnerProfile(input) {
  if(input===null)return null;
  const profile=parseLearnerProfile(input);
  if(!profile)throw new Error('學習方向問卷格式不正確。');
  const fieldsJson=JSON.stringify(profile.fields);
  if(fieldsJson.length>MAX_LEARNER_PROFILE_JSON_CHARS)throw new Error('學習方向問卷資料超過允許大小。');
  return {updatedAt:String(profile.updatedAt||new Date().toISOString()).slice(0,40),fieldsJson};
}

export function parseLearnerProfile(value) {
  if(value===null||!value||typeof value!=='object'||Array.isArray(value))return null;
  try {
    const allowedProfileKeys=typeof value.fieldsJson==='string'?['updatedAt','fieldsJson']:['updatedAt','fields'];
    if(Object.keys(value).some((key)=>!allowedProfileKeys.includes(key)))return null;
    if(value.updatedAt!==undefined&&(typeof value.updatedAt!=='string'||value.updatedAt.length>40))return null;
    if(typeof value.fieldsJson==='string'&&value.fieldsJson.length>MAX_LEARNER_PROFILE_JSON_CHARS)return null;
    const fields=typeof value.fieldsJson==='string'?JSON.parse(value.fieldsJson):value.fields;
    if(!fields||typeof fields!=='object'||Array.isArray(fields))return null;
    const cleaned=cleanLearnerProfile({fields,updatedAt:value.updatedAt});
    if(JSON.stringify(cleaned.fields).length>MAX_LEARNER_PROFILE_JSON_CHARS)return null;
    return cleaned;
  } catch { return null; }
}

function text(value, max) { return String(value ?? '').replace(/<[^>]*>/g,'').trim().slice(0,max); }
function list(value, maxCount, maxLength) { return (Array.isArray(value) ? value : []).slice(0,maxCount).map((item)=>text(item,maxLength)).filter(Boolean); }

export function validateDirectionSuggestion(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.areas)) throw new Error('AI 建議格式不正確。');
  const requireString=(item)=>typeof item==='string';
  const areas = value.areas.slice(0,3).map((area) => {
    if (!area || typeof area !== 'object' || !requireString(area.name) || !requireString(area.reason) || !Array.isArray(area.skills)) throw new Error('AI 建議格式不正確。');
    const skills = area.skills.slice(0,3).map((skill) => {
      if (!skill || typeof skill !== 'object' || !requireString(skill.name) || !requireString(skill.description) || !requireString(skill.reason)) throw new Error('AI 建議格式不正確。');
      if(!Array.isArray(skill.tasks)) throw new Error('AI 建議任務格式不正確。');
      const tasks = skill.tasks.slice(0,3).map((task) => {
        if (!task || typeof task !== 'object' || !requireString(task.title) || !requireString(task.description)) throw new Error('AI 建議格式不正確。');
        const duration = Number(task.estimatedDurationMin);
        if(typeof task.estimatedDurationMin!=='number'||!Number.isFinite(duration)) throw new Error('AI 建議任務時間格式不正確。');
        return {
          title:text(task.title,LIMITS.taskTitle), description:text(task.description,LIMITS.taskDescription),
          estimatedDurationMin:Number.isFinite(duration) ? Math.max(5,Math.min(60,Math.round(duration))) : 15,
          difficulty:['easy','medium','hard'].includes(task.difficulty) ? task.difficulty : 'medium',
          cadence:['once','weekly'].includes(task.cadence) ? task.cadence : 'once',
        };
      }).filter((task)=>task.title);
      if(!tasks.length) throw new Error('AI 建議技能缺少可用任務。');
      return { name:text(skill.name,LIMITS.skillName), description:text(skill.description,LIMITS.skillDescription), reason:text(skill.reason,LIMITS.skillReason), tasks };
    }).filter((skill)=>skill.name);
    if(!skills.length) throw new Error('AI 建議領域缺少可用技能。');
    return { name:text(area.name,LIMITS.areaName), reason:text(area.reason,LIMITS.areaReason), skills };
  }).filter((area)=>area.name && area.skills.length);
  if (!areas.length) throw new Error('AI 建議中沒有可用的學習領域。');
  if(!requireString(value.summary)) throw new Error('AI 建議摘要格式不正確。');
  if(!Array.isArray(value.routineTips)||value.routineTips.some((item)=>!requireString(item))) throw new Error('AI 日常建議格式不正確。');
  return { summary:text(value.summary,LIMITS.summary), areas, routineTips:list(value.routineTips,3,LIMITS.routineTip) };
}

export function serializeDirectionSuggestion(value) {
  if(value===null)return null;
  const parsed=parseDirectionSuggestion(value);
  if(!parsed)throw new Error('學習方向建議格式不正確。');
  const usedFields=parsed.usedFields;
  const packed=usedFields.length<=10?usedFields:[
    ...usedFields.slice(0,9),
    {key:usedFields.slice(9).map((item)=>item.key).join(USED_FIELD_SEPARATOR),label:usedFields.slice(9).map((item)=>item.label).join(USED_FIELD_SEPARATOR)},
  ];
  const contentJson=JSON.stringify(parsed.content);
  if(contentJson.length>MAX_DIRECTION_CONTENT_JSON_CHARS)throw new Error('學習方向建議超過允許大小。');
  return {createdAt:String(parsed.createdAt||'').slice(0,40),usedFields:packed,contentJson};
}

export function parseDirectionSuggestion(value) {
  if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.createdAt!=='string'||!Array.isArray(value.usedFields))return null;
  try {
    const compact=Object.hasOwn(value,'contentJson');
    const allowedKeys=compact?['createdAt','usedFields','contentJson']:['createdAt','usedFields','content'];
    if(Object.keys(value).some((key)=>!allowedKeys.includes(key)))return null;
    if(value.createdAt.length>40||value.usedFields.length>(typeof value.contentJson==='string'?10:11))return null;
    if(typeof value.contentJson==='string'&&value.contentJson.length>MAX_DIRECTION_CONTENT_JSON_CHARS)return null;
    const rawContent=typeof value.contentJson==='string'?JSON.parse(value.contentJson):value.content;
    const content=validateDirectionSuggestion(rawContent);
    const usedFields=[];
    for(const item of value.usedFields) {
      if(!item||typeof item.key!=='string'||typeof item.label!=='string'||Object.keys(item).some((key)=>!['key','label'].includes(key)))return null;
      const keys=item.key.split(USED_FIELD_SEPARATOR);
      const labels=item.label.split(USED_FIELD_SEPARATOR);
      if(keys.length!==labels.length)return null;
      keys.forEach((key,index)=>usedFields.push({key:key.slice(0,40),label:labels[index].slice(0,40)}));
    }
    if(usedFields.length>11)return null;
    return {createdAt:value.createdAt.slice(0,40),usedFields,content};
  } catch { return null; }
}

export const DIRECTION_PROFILE_FIELD_LABELS = FIELD_LABELS;

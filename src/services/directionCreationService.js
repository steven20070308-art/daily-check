import { repository } from '../data/mockRepository.js';
import { clampXpValue } from '../domain/xpEngine.js';

const makeId=(prefix)=>`${prefix}-${globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
const normalize=(value)=>String(value||'').normalize('NFKC').replace(/[\s\u3000]/g,'').toLocaleLowerCase();

export function createDirectionSelection(selection, dataRepository=repository, now=new Date()) {
  const created={ attributes:[], skills:[], quests:[] };
  const timestamp=now.toISOString();
  const skillTargets=new Map();
  const result=dataRepository.transact((state)=>{
    const selectedAreas=Array.isArray(selection?.areas)?selection.areas:[];
    for (let ai=0;ai<selectedAreas.length;ai+=1) {
      const areaChoice=selectedAreas[ai];
      if (!areaChoice?.selected) continue;
      const areaName=String(areaChoice.name||'').trim().slice(0,40);
      if (!areaName) throw new Error(`第 ${ai+1} 個領域名稱不可空白。`);
      let area=state.attributes.find((item)=>!item.archived&&normalize(item.name)===normalize(areaName));
      if (!area) {
        area={id:makeId('attr'),name:areaName,description:String(areaChoice.reason||'').trim().slice(0,120),sortOrder:state.attributes.length,archived:false,createdAt:timestamp,updatedAt:timestamp};
        state.attributes.push(area); created.attributes.push(area.id);
      }
      for (let si=0;si<(areaChoice.skills||[]).length;si+=1) {
        const skillChoice=areaChoice.skills[si];
        if (!skillChoice?.selected) continue;
        const skillName=String(skillChoice.name||'').trim().slice(0,20);
        if (!skillName) throw new Error(`「${areaName}」中的第 ${si+1} 項技能名稱不可空白。`);
        let skill=state.skills.find((item)=>!item.archived&&normalize(item.name)===normalize(skillName));
        if (!skill) {
          const decayDays=Number(state.profile.decayDefaults.decayDays);
          const warningDays=Number(state.profile.decayDefaults.warningDays);
          if(!Number.isFinite(decayDays)||!Number.isFinite(warningDays)||decayDays<=warningDays) throw new Error(`「${skillName}」的衰減天數必須大於全域警告天數。`);
          skill={id:makeId('skill'),attributeId:area.id,name:skillName,description:String(skillChoice.description||'').trim().slice(0,80),decayDays,prerequisiteSkillId:'',unlockRequiredLevel:0,totalXp:0,lastActiveAt:'',activityScore:100,activityStatus:'active',archived:false,createdAt:timestamp,updatedAt:timestamp};
          state.skills.push(skill); created.skills.push(skill.id);
        }
        skillTargets.set(`${ai}:${si}`,skill.id);
        for (let ti=0;ti<(skillChoice.tasks||[]).length;ti+=1) {
          const taskChoice=skillChoice.tasks[ti];
          if (!taskChoice?.selected) continue;
          const title=String(taskChoice.title||'').trim().slice(0,30);
          if (!title) throw new Error(`「${skillName}」中的第 ${ti+1} 個任務不可空白。`);
          const duplicate=state.quests.some((quest)=>quest.skillId===skill.id&&normalize(quest.title)===normalize(title));
          if (duplicate) continue;
          const baseXp=clampXpValue(state.profile.xpRules.baseXp,'taskBaseXp');
          const duration=Math.max(5,Math.min(60,Number(taskChoice.estimatedDurationMin)||15));
          const quest={id:makeId('quest'),skillId:skill.id,title,description:String(taskChoice.description||'').trim().slice(0,100),estimatedDurationMin:duration,baseXp,difficulty:['easy','medium','hard'].includes(taskChoice.difficulty)?taskChoice.difficulty:'medium',priority:3,dueAt:'',recurrence:taskChoice.cadence==='weekly'?'weekly':'none',isBlocked:false,status:'todo',createdAt:timestamp,updatedAt:timestamp};
          state.quests.unshift(quest); created.quests.push(quest.id);
        }
      }
    }
    const routineTips=selection?.routineTips||[];
    for(let i=0;i<routineTips.length;i+=1) {
      const tip=routineTips[i];
      if (!tip?.selected) continue;
      const rawSkillId=String(tip.skillId||'');
      const suggested=rawSkillId.match(/^new:(\d+):(\d+)$/);
      const skillId=suggested?skillTargets.get(`${suggested[1]}:${suggested[2]}`)||'':rawSkillId;
      const skill=state.skills.find((item)=>item.id===skillId&&!item.archived);
      if (!skill) throw new Error(`請為「${String(tip.title||'日常建議')}」選擇有效技能。`);
      const title=String(tip.title||'').trim().slice(0,30);
      if (!title) throw new Error('日常任務名稱不可空白。');
      if(state.quests.some((quest)=>quest.skillId===skill.id&&normalize(quest.title)===normalize(title))) continue;
      const quest={id:makeId('quest'),skillId:skill.id,title,description:'',estimatedDurationMin:15,baseXp:clampXpValue(state.profile.xpRules.baseXp,'taskBaseXp'),difficulty:'medium',priority:3,dueAt:'',recurrence:'weekly',isBlocked:false,status:'todo',createdAt:timestamp,updatedAt:timestamp};
      state.quests.unshift(quest); created.quests.push(quest.id);
    }
    return { attributes:created.attributes.length, skills:created.skills.length, quests:created.quests.length, ids:structuredClone(created) };
  });
  return { ...result.result, ids:created };
}

export function undoDirectionCreation(ids, dataRepository=repository) {
  const safe=ids||{};
  return dataRepository.transact((state)=>{
    const attributeIds=new Set(safe.attributes||[]), skillIds=new Set(safe.skills||[]), questIds=new Set(safe.quests||[]);
    state.quests=state.quests.filter((item)=>!questIds.has(item.id));
    state.skills=state.skills.filter((item)=>!skillIds.has(item.id));
    state.attributes=state.attributes.filter((item)=>!attributeIds.has(item.id));
  }).state;
}

export function normalizedDirectionName(value) { return normalize(value); }

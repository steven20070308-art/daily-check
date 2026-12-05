function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanList(value, limit = 8) {
  if (!Array.isArray(value)) return [];
  return value.map(cleanString).filter(Boolean).slice(0, limit);
}

export function validateAnalogyInput({ concept, sourceContext }) {
  const cleanConcept = cleanString(concept);
  const cleanContext = cleanString(sourceContext);
  if (!cleanConcept) throw new Error('請先輸入想學習的知識點。');
  if (!cleanContext) throw new Error('請描述一個你熟悉的情境。');
  if (cleanConcept.length > 200) throw new Error('知識點請控制在 200 字以內。');
  if (cleanContext.length > 1200) throw new Error('熟悉情境請控制在 1,200 字以內。');
  return { concept: cleanConcept, sourceContext: cleanContext };
}

export function createAnalogyDraft({ concept, sourceContext, generated, now = new Date() }) {
  const input = validateAnalogyInput({ concept, sourceContext });
  if (!generated || typeof generated !== 'object') throw new Error('Gemini 沒有回傳可用的教學內容，請再試一次。');

  const mapping = (Array.isArray(generated.mapping) ? generated.mapping : [])
    .map((row) => ({
      conceptElement: cleanString(row?.conceptElement),
      familiarElement: cleanString(row?.familiarElement),
      relationship: cleanString(row?.relationship),
    }))
    .filter((row) => row.conceptElement && row.familiarElement && row.relationship)
    .slice(0, 8);

  if (mapping.length < 2) throw new Error('這次生成的概念對照不足，請調整情境描述後再試一次。');

  const requiredFields = ['summary', 'analogyText', 'workedExample', 'memoryHook', 'selfCheckQuestion', 'selfCheckAnswer'];
  const missingField = requiredFields.find((key) => !cleanString(generated[key]));
  if (missingField) throw new Error('這次生成的教學草稿不完整，請再試一次。');

  const createdAt = now.toISOString();
  return {
    id: `analogy-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`,
    concept: input.concept,
    sourceContext: input.sourceContext,
    summary: cleanString(generated.summary),
    analogyText: cleanString(generated.analogyText),
    mapping,
    workedExample: cleanString(generated.workedExample),
    confusionPoints: cleanList(generated.confusionPoints, 5),
    selfCheckQuestion: cleanString(generated.selfCheckQuestion),
    selfCheckAnswer: cleanString(generated.selfCheckAnswer),
    memoryHook: cleanString(generated.memoryHook),
    limitations: cleanList(generated.limitations, 5),
    tags: cleanList(generated.tags, 6),
    skillIds: [],
    status: 'draft',
    verifiedCount: 0,
    verificationNote: '',
    verificationRewardGranted: false,
    origin: 'firebase-ai',
    createdAt,
    updatedAt: createdAt,
  };
}

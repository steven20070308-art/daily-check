export function parseStructuredJson(text) {
  const source = String(text ?? '').trim();
  const withoutFence = source
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();

  try {
    return requireObject(JSON.parse(withoutFence));
  } catch (error) {
    if (error instanceof TypeError) throw error;
  }

  const start = withoutFence.indexOf('{');
  if (start >= 0) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < withoutFence.length; index += 1) {
      const character = withoutFence[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (character === '\\') escaped = true;
        else if (character === '"') inString = false;
        continue;
      }
      if (character === '"') inString = true;
      else if (character === '{') depth += 1;
      else if (character === '}') {
        depth -= 1;
        if (depth === 0) {
          return requireObject(JSON.parse(withoutFence.slice(start, index + 1)));
        }
      }
    }
  }

  const error = new Error('Gemini 回傳的內容不是完整 JSON，請再試一次。');
  error.code = 'AI_INCOMPLETE_JSON';
  throw error;
}

function requireObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Gemini 回傳內容格式不正確，請再試一次。');
  }
  return value;
}

function errorDetails(error) {
  try { return `${error?.status ?? ''} ${error?.statusCode ?? ''} ${error?.code ?? ''} ${error?.message ?? ''} ${JSON.stringify(error?.details ?? '')}`; }
  catch { return String(error?.message || error || ''); }
}

function retrySeconds(error, details) {
  const candidates = [error?.retryDelay, error?.retryAfter, error?.details?.retryDelay];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object') {
      const seconds = Number(candidate.seconds ?? candidate.retryDelaySeconds);
      if (Number.isFinite(seconds) && seconds > 0) return Math.max(1, Math.ceil(seconds));
      const milliseconds = Number(candidate.milliseconds ?? candidate.retryDelayMs);
      if (Number.isFinite(milliseconds) && milliseconds > 0) return Math.max(1, Math.ceil(milliseconds / 1000));
    }
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return Math.max(1, Math.ceil(candidate > 300 ? candidate / 1000 : candidate));
    if (typeof candidate === 'string') {
      const match = candidate.match(/(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds?)?/i);
      if (match) return Math.max(1, Math.ceil(Number(match[1]) * (/^ms$/i.test(match[2] || '') ? 0.001 : 1)));
    }
  }
  const match = details.match(/retry(?:\s+in|\s+after|Delay)?\s*["':=]?\s*(\d+(?:\.\d+)?)\s*(ms|s|seconds?)?/i);
  if (!match) return 30;
  return Math.max(1, Math.ceil(Number(match[1]) * (/^ms$/i.test(match[2] || '') ? 0.001 : 1)));
}

export function friendlyAiError(error, language = 'zh-TW') {
  const details = errorDetails(error);
  const english = language === 'en';
  if (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(details)) {
    const seconds = retrySeconds(error, details);
    return english
      ? `Many people are using AI right now. Please try again in about ${seconds} seconds. This attempt will not use an AI request.`
      : `目前使用的人比較多，請約 ${seconds} 秒後再試。這次不會扣 AI 次數。`;
  }
  if (/\b503\b|UNAVAILABLE|overloaded|service unavailable/i.test(details)) return english
    ? 'AI is busy right now. Please try again later.'
    : 'AI 目前忙碌，請稍後再試。';
  if (/app.?check|re.?captcha/i.test(details)) return english
    ? 'Security verification failed. Refresh the page and try again; if you are using private browsing or an ad blocker, pause it first.'
    : '安全驗證沒有通過，請重新整理頁面再試；若使用無痕或擋廣告外掛，請先暫停。';
  if (/network|failed to fetch|fetch failed|timeout|timed out|deadline-exceeded|err_network|econn/i.test(details)) return english
    ? 'The connection is unstable. Check your network and try again.'
    : '連線不穩，請確認網路後再試。';
  return english ? 'AI cannot respond right now. Please try again later.' : 'AI 暫時無法回應，請稍後再試。';
}

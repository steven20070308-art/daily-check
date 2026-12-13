function scanJavaScriptTokens(source) {
  const tokens = [];
  let index = 0;
  const identifierStart = (char) => /[A-Za-z_$]/.test(char || '');
  const identifierPart = (char) => /[\w$]/.test(char || '');
  const canStartRegex = (previous) => !previous
    || (previous.type === 'punct' && ['(', '[', '{', '=', ':', ',', ';', '!', '?', '&', '|', '+', '-', '*', '%', '^', '~', '<', '>'].includes(previous.value))
    || (previous.type === 'identifier' && ['return', 'throw', 'case', 'delete', 'void', 'typeof', 'instanceof', 'in', 'of', 'yield', 'await'].includes(previous.value));

  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) { index += 1; continue; }
    if (char === '/' && source[index + 1] === '/') {
      index += 2;
      while (index < source.length && source[index] !== '\n' && source[index] !== '\r') index += 1;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index += 1;
      index = Math.min(source.length, index + 2);
      continue;
    }
    if (char === '/' && canStartRegex(tokens.at(-1))) {
      index += 1;
      let inCharacterClass = false;
      while (index < source.length) {
        if (source[index] === '\\') { index += 2; continue; }
        if (source[index] === '[') inCharacterClass = true;
        else if (source[index] === ']') inCharacterClass = false;
        else if (source[index] === '/' && !inCharacterClass) {
          index += 1;
          while (/[A-Za-z]/.test(source[index] || '')) index += 1;
          break;
        } else if (source[index] === '\n' || source[index] === '\r') break;
        index += 1;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      const start = index;
      const quote = char;
      index += 1;
      while (index < source.length) {
        if (source[index] === '\\') { index += 2; continue; }
        if (source[index] === quote) { index += 1; break; }
        index += 1;
      }
      tokens.push({ type:'string', start, end:index, quote, raw:source.slice(start + 1, index - 1) });
      continue;
    }
    if (char === '`') {
      const start = index;
      index += 1;
      let hasExpression = false;
      while (index < source.length) {
        if (source[index] === '\\') { index += 2; continue; }
        if (source[index] === '$' && source[index + 1] === '{') hasExpression = true;
        if (source[index] === '`') { index += 1; break; }
        index += 1;
      }
      tokens.push({ type:'template', start, end:index, quote:'`', raw:source.slice(start + 1, index - 1), hasExpression });
      continue;
    }
    if (identifierStart(char)) {
      const start = index++;
      while (identifierPart(source[index])) index += 1;
      tokens.push({ type:'identifier', value:source.slice(start, index), start, end:index });
      continue;
    }
    tokens.push({ type:'punct', value:char, start:index, end:index + 1 });
    index += 1;
  }
  return tokens;
}

function moduleSpecifierTokens(source) {
  const tokens = scanJavaScriptTokens(source);
  const specifiers = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type !== 'identifier' || !['import', 'export'].includes(token.value)) continue;
    const previous = tokens[index - 1];
    const next = tokens[index + 1];
    if (token.value === 'import' && (previous?.value === '.' || (next?.value === '.' && tokens[index + 2]?.value === 'meta'))) continue;
    if (token.value === 'import' && next?.value === '(') {
      const argument = tokens[index + 2];
      if (argument?.type === 'string' || (argument?.type === 'template' && !argument.hasExpression)) specifiers.push(argument);
      continue;
    }
    if (token.value === 'import' && (next?.type === 'string' || (next?.type === 'template' && !next.hasExpression))) {
      specifiers.push(next);
      continue;
    }
    if (token.value === 'export' && !['*', '{'].includes(next?.value)) continue;

    let depth = 0;
    for (let cursor = index + 1; cursor < tokens.length; cursor += 1) {
      const current = tokens[cursor];
      if (current.value === ';' && depth === 0) break;
      if (current.value === '}' || current.value === ')' || current.value === ']') depth = Math.max(0, depth - 1);
      if (current.value === 'from' && depth === 0) {
        const specifier = tokens[cursor + 1];
        if (specifier?.type === 'string' || (specifier?.type === 'template' && !specifier.hasExpression)) specifiers.push(specifier);
        break;
      }
      if (current.value === '{' || current.value === '(' || current.value === '[') depth += 1;
    }
  }
  return specifiers;
}

export function getModuleImportSpecifiers(source) {
  return moduleSpecifierTokens(source).map((token) => token.raw);
}

export function versionModuleImports(source, version) {
  if (!/^[a-f0-9]{7,40}$/i.test(String(version || ''))) throw new Error('A valid deployment SHA is required to version module imports.');
  const edits = [];
  for (const token of moduleSpecifierTokens(source)) {
    const specifier = token.raw;
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) continue;
    if (token.type === 'template' && token.hasExpression) continue;
    const hashIndex = specifier.indexOf('#');
    const pathAndQuery = hashIndex < 0 ? specifier : specifier.slice(0, hashIndex);
    if (pathAndQuery.includes('?')) continue;
    const insertAt = hashIndex < 0 ? specifier.length : hashIndex;
    const nextSpecifier = `${specifier.slice(0, insertAt)}?v=${version}${specifier.slice(insertAt)}`;
    edits.push({ start:token.start, end:token.end, text:`${token.quote}${nextSpecifier}${token.quote}` });
  }
  let output = source;
  for (const edit of edits.sort((left, right) => right.start - left.start)) {
    output = `${output.slice(0, edit.start)}${edit.text}${output.slice(edit.end)}`;
  }
  return output;
}

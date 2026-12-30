export function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function sanitizeUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;

  // Reject control characters or embedded whitespace tricks (e.g. "java\tscript:")
  const compact = trimmed.replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!compact) return null;

  if (/^(javascript|vbscript|data|file):/i.test(compact)) {
    return null;
  }

  // Safe relative paths
  if (compact.startsWith('/') && !compact.startsWith('//')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_URL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

const DANGEROUS_CONTAINER_TAGS =
  /<\s*(script|iframe|object|embed|svg|math|style|template|noscript|textarea|title)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DANGEROUS_SELF_CLOSING_TAGS =
  /<\s*(script|iframe|object|embed|svg|math|style|link|meta|base|form|input|button|textarea|select|img|video|audio|source)\b[^>]*\/?>/gi;
const ALLOWED_HTML_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'code',
  'pre',
  'br',
  'p',
  'ul',
  'ol',
  'li',
  'a',
  'blockquote',
]);

export function sanitizeHtml(rawHtml: string): string {
  let cleaned = String(rawHtml ?? '');
  if (!cleaned) return '';

  // Remove HTML comments
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');
  // Remove dangerous containers with bodies first
  cleaned = cleaned.replace(DANGEROUS_CONTAINER_TAGS, '');
  // Remove standalone dangerous / void tags (including <img onerror=...>)
  cleaned = cleaned.replace(DANGEROUS_SELF_CLOSING_TAGS, '');

  // Filter remaining tags against strict allowlist
  cleaned = cleaned.replace(
    /<\s*(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>/g,
    (_full, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_HTML_TAGS.has(tag)) {
        return '';
      }
      if (slash === '/') {
        return `</${tag}>`;
      }
      if (tag === 'br') {
        return '<br />';
      }
      if (tag === 'a') {
        const hrefMatch = rawAttrs.match(
          /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i
        );
        const rawHref = hrefMatch ? hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '' : '';
        const safeHref = sanitizeUrl(rawHref);
        if (!safeHref) {
          return '<a>';
        }
        return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">`;
      }
      return `<${tag}>`;
    }
  );

  // Strip any lingering inline event handlers or javascript: fragments
  cleaned = cleaned.replace(/\bon[a-z]+\s*=/gi, '');
  cleaned = cleaned.replace(/javascript\s*:/gi, '');

  return cleaned;
}

export type SafeInlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type SafeBlock =
  | { type: 'paragraph'; tokens: SafeInlineToken[] }
  | { type: 'list'; items: SafeInlineToken[][] }
  | { type: 'codeblock'; value: string };

function stripUnsafeRawHtmlTags(text: string): string {
  // Remove dangerous containers AND standalone raw HTML tags so AI HTML never executes or leaks attributes
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(DANGEROUS_CONTAINER_TAGS, '')
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>/g, '');
}

export function parseSafeInlineTokens(input: string): SafeInlineToken[] {
  const sanitizedInput = stripUnsafeRawHtmlTags(String(input ?? ''));
  const tokens: SafeInlineToken[] = [];
  const pattern =
    /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(\*\*([^*\n]+)\*\*)|(\*([^*\n]+)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(sanitizedInput)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: sanitizedInput.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      tokens.push({ type: 'code', value: match[1].slice(1, -1) });
    } else if (match[2]) {
      const label = match[3] || '';
      const safeHref = sanitizeUrl(match[4] || '');
      if (safeHref) {
        tokens.push({ type: 'link', label, href: safeHref });
      } else {
        // Disallowed protocol (e.g. javascript:) rendered inert as plain text
        tokens.push({ type: 'text', value: label });
      }
    } else if (match[5]) {
      tokens.push({ type: 'bold', value: match[6] || '' });
    } else if (match[7]) {
      tokens.push({ type: 'italic', value: match[8] || '' });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < sanitizedInput.length) {
    tokens.push({ type: 'text', value: sanitizedInput.slice(lastIndex) });
  }

  return tokens;
}

export function parseSafeNovaBlocks(rawText: string): SafeBlock[] {
  const normalized = String(rawText ?? '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) return [];

  const blocks: SafeBlock[] = [];
  const codeFencePattern = /```[\w-]*\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushPlainSection = (section: string) => {
    const lines = section.split('\n');
    let listItems: SafeInlineToken[][] = [];
    let paraLines: string[] = [];

    const flushList = () => {
      if (listItems.length > 0) {
        blocks.push({ type: 'list', items: listItems });
        listItems = [];
      }
    };

    const flushPara = () => {
      if (paraLines.length > 0) {
        const joined = paraLines.join('\n').trim();
        if (joined) {
          blocks.push({ type: 'paragraph', tokens: parseSafeInlineTokens(joined) });
        }
        paraLines = [];
      }
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        flushPara();
        continue;
      }
      const bulletMatch = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)$/);
      if (bulletMatch) {
        flushPara();
        listItems.push(parseSafeInlineTokens(bulletMatch[1]));
      } else {
        flushList();
        paraLines.push(line);
      }
    }

    flushList();
    flushPara();
  };

  while ((match = codeFencePattern.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      pushPlainSection(normalized.slice(lastIndex, match.index));
    }
    const codeText = stripUnsafeRawHtmlTags(match[1] ?? '').trimEnd();
    if (codeText) {
      blocks.push({ type: 'codeblock', value: codeText });
    }
    lastIndex = codeFencePattern.lastIndex;
  }

  if (lastIndex < normalized.length) {
    pushPlainSection(normalized.slice(lastIndex));
  }

  return blocks;
}

import { useEffect, useMemo, useRef } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
  asHtml?: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeHtml(rawHtml: string): string {
  // Strip script/style/iframe and inline event handlers while preserving safe TipTap tags
  return rawHtml
    .replace(/<\s*(script|style|iframe|object|embed|form)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

/**
 * Render KaTeX formulas in a single text segment (never crossing HTML tags).
 * Protects currency strings like "R$ 50,00", "R$ 500,00 ... R$ 100,00", "US$ 20" or "$50"
 * using Pandoc/GitHub math delimiter rules:
 * - Opening `$` cannot be preceded by `\`, `R`, `US`, or a digit, and cannot be followed by whitespace.
 * - Closing `$` cannot be preceded by whitespace and cannot be followed by a digit.
 * - Inline math cannot cross newlines or HTML tags.
 */
function renderLatexInPlainSegment(segment: string): string {
  if (!segment.includes('$')) return segment;

  // 1. Block math: $$...$$
  let out = segment.replace(/(?<!\\)\$\$([^$]+?)\$\$/g, (_match, expr: string) => {
    const trimmed = expr.trim();
    if (!trimmed) return _match;
    try {
      return katex.renderToString(trimmed, { displayMode: true, throwOnError: false });
    } catch {
      return _match;
    }
  });

  // 2. Inline math: $...$ (strict boundaries so currency R$ / US$ / $50 never matches)
  out = out.replace(
    /(?<![\\\w])\$(?!\s)([^$\n<>]+?)(?<!\s)\$(?!\d)/g,
    (match, expr: string) => {
      // Extra guard: if expression looks like plain currency/prose containing "R$" or only numbers+comma
      if (/^\d[\d.,\s]*$/.test(expr.trim())) return match;
      try {
        return katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false });
      } catch {
        return match;
      }
    },
  );

  return out;
}

/**
 * Apply KaTeX rendering ONLY to text nodes outside HTML tags and outside <pre>/<code> blocks,
 * so HTML structure (tables, headings, lists) and code blocks ($HOME, $1) are never corrupted.
 */
function renderLatexSafelyInHtml(html: string): string {
  if (!html.includes('$')) return html;

  const tokens = html.split(/(<[^>]+>)/g);
  let codeDepth = 0;
  let preDepth = 0;

  return tokens
    .map((token) => {
      if (!token) return '';
      if (token.startsWith('<') && token.endsWith('>')) {
        if (/^<pre(\s|>)/i.test(token)) preDepth += 1;
        else if (/^<\/pre>/i.test(token)) preDepth = Math.max(0, preDepth - 1);
        else if (/^<code(\s|>)/i.test(token)) codeDepth += 1;
        else if (/^<\/code>/i.test(token)) codeDepth = Math.max(0, codeDepth - 1);
        return token;
      }
      if (preDepth > 0 || codeDepth > 0) {
        return token;
      }
      return renderLatexInPlainSegment(token);
    })
    .join('');
}

export function MathText({ text, className, asHtml = false }: MathTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const html = useMemo(() => {
    const base = asHtml ? sanitizeSafeHtml(text || '') : escapeHtml(text || '');
    return asHtml ? renderLatexSafelyInHtml(base) : renderLatexInPlainSegment(base);
  }, [text, asHtml]);

  // Enhance <pre><code> blocks in student/preview HTML with a copy button
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !asHtml) return;
    const pres = root.querySelectorAll('pre');
    pres.forEach((pre) => {
      if (pre.dataset.copyAttached === '1') return;
      pre.dataset.copyAttached = '1';
      pre.style.position = 'relative';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Copiar';
      btn.setAttribute('aria-label', 'Copiar código');
      btn.className =
        'absolute right-2 top-2 rounded-lg border border-slate-600/40 bg-slate-800/90 px-2 py-1 text-[11px] font-bold text-slate-100 hover:bg-slate-700 cursor-pointer';
      btn.addEventListener('click', () => {
        const codeText = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
        void navigator.clipboard?.writeText(codeText.replace(/Copiar$|Copiado!$/, '').trim());
        btn.textContent = 'Copiado!';
        window.setTimeout(() => {
          btn.textContent = 'Copiar';
        }, 1600);
      });
      pre.appendChild(btn);
    });
  }, [html, asHtml]);

  return (
    <div
      ref={containerRef}
      className={asHtml ? `rich-content ${className ?? ''}`.trim() : className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

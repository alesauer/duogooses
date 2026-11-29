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
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function renderLatexSegments(input: string): string {
  // Block math $$...$$
  let out = input.replace(/\$\$([\s\S]+?)\$\$/g, (_match, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false });
    } catch {
      return expr;
    }
  });
  // Inline math $...$
  out = out.replace(/(?<!\\)\$([^$\n]+?)\$/g, (_match, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false });
    } catch {
      return expr;
    }
  });
  return out;
}

export function MathText({ text, className, asHtml = false }: MathTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const html = useMemo(() => {
    const base = asHtml ? sanitizeSafeHtml(text || '') : escapeHtml(text || '');
    return renderLatexSegments(base);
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

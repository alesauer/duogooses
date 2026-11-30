/**
 * Safe HTML sanitization & trusted video embed normalization for lessons.
 *
 * Allows rich educational HTML plus iframes strictly from trusted video providers
 * (YouTube, YouTube NoCookie, Vimeo, Loom, Google Drive preview) while stripping
 * scripts, event handlers, javascript: URLs, and untrusted iframes.
 */

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
const VIMEO_ID_RE = /^\d{5,15}$/;
const LOOM_ID_RE = /^[a-zA-Z0-9]{16,40}$/;
const GDRIVE_ID_RE = /^[a-zA-Z0-9_-]{15,80}$/;

function escapeAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validate and normalize a video URL into a safe HTTPS embed URL.
 * Returns null for any untrusted or malformed URL.
 */
export function toTrustedVideoEmbedUrl(rawUrl: string): string | null {
  const cleaned = (rawUrl || '').trim().replace(/&amp;/gi, '&');
  if (!cleaned) return null;

  let parsed: URL;
  try {
    parsed = new URL(cleaned.startsWith('//') ? `https:${cleaned}` : cleaned);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube (embed, watch, shorts, live, youtu.be, youtube-nocookie)
  if (
    host === 'www.youtube.com' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'www.youtube-nocookie.com' ||
    host === 'youtube-nocookie.com'
  ) {
    let videoId: string | null = null;
    if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] ?? null;
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.split('/')[2] ?? null;
    }
    if (videoId && YOUTUBE_ID_RE.test(videoId)) {
      const embedHost = host.includes('nocookie')
        ? 'https://www.youtube-nocookie.com'
        : 'https://www.youtube.com';
      const start = parsed.searchParams.get('start') || parsed.searchParams.get('t');
      const startSec = start ? Number.parseInt(start, 10) : NaN;
      const qs = Number.isFinite(startSec) && startSec > 0 ? `?start=${startSec}` : '';
      return `${embedHost}/embed/${videoId}${qs}`;
    }
    return null;
  }

  if (host === 'youtu.be') {
    const videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
    if (YOUTUBE_ID_RE.test(videoId)) {
      const start = parsed.searchParams.get('t') || parsed.searchParams.get('start');
      const startSec = start ? Number.parseInt(start, 10) : NaN;
      const qs = Number.isFinite(startSec) && startSec > 0 ? `?start=${startSec}` : '';
      return `https://www.youtube.com/embed/${videoId}${qs}`;
    }
    return null;
  }

  // Vimeo
  if (host === 'player.vimeo.com' || host === 'vimeo.com' || host === 'www.vimeo.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const id = parts[0] === 'video' ? parts[1] : parts[0];
    if (id && VIMEO_ID_RE.test(id)) {
      return `https://player.vimeo.com/video/${id}`;
    }
    return null;
  }

  // Loom
  if (host === 'www.loom.com' || host === 'loom.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'embed' || parts[0] === 'share') && parts[1] && LOOM_ID_RE.test(parts[1])) {
      return `https://www.loom.com/embed/${parts[1]}`;
    }
    return null;
  }

  // Google Drive preview
  if (host === 'drive.google.com') {
    const match = parsed.pathname.match(/^\/file\/d\/([^/]+)\/(preview|view)/);
    if (match && GDRIVE_ID_RE.test(match[1])) {
      return `https://drive.google.com/file/d/${match[1]}/preview`;
    }
    return null;
  }

  return null;
}

function buildSafeIframeTag(attrsRaw: string): string {
  const srcMatch =
    attrsRaw.match(/\bsrc\s*=\s*"([^"]+)"/i) ||
    attrsRaw.match(/\bsrc\s*=\s*'([^']+)'/i) ||
    attrsRaw.match(/\bsrc\s*=\s*([^\s>]+)/i);
  if (!srcMatch) return '';

  const safeSrc = toTrustedVideoEmbedUrl(srcMatch[1]);
  if (!safeSrc) return '';

  const titleMatch =
    attrsRaw.match(/\btitle\s*=\s*"([^"]*)"/i) || attrsRaw.match(/\btitle\s*=\s*'([^']*)'/i);
  const safeTitle = escapeAttr((titleMatch?.[1] || 'Vídeo incorporado').trim());

  return `<iframe src="${escapeAttr(safeSrc)}" title="${safeTitle}" allowfullscreen="true" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"></iframe>`;
}

/**
 * Sanitize lesson HTML while preserving trusted video iframes (YouTube/Vimeo/Loom/Drive).
 */
export function sanitizeLessonHtml(raw: string): string {
  let html = (raw || '').trim();
  if (!html) return '';

  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    html = bodyMatch[1].trim();
  }

  // Strip dangerous block tags first
  html = html
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(
      /<\s*(script|style|object|embed|form|head|meta|link)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    )
    .replace(/<\s*(script|style|object|embed|meta|link)\b[^>]*\/?>/gi, '');

  // Rewrite or drop every <iframe> based on strict domain allowlist
  html = html
    .replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (_m, attrs: string) =>
      buildSafeIframeTag(attrs),
    )
    .replace(/<iframe\b([^>]*)\/>/gi, (_m, attrs: string) => buildSafeIframeTag(attrs));

  // Strip inline event handlers and dangerous URI schemes
  return html
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/data:\s*text\/html/gi, '')
    .trim();
}

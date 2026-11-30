import { useState } from 'react';

export interface PresetIllustration {
  key: string;
  label: string;
  category: 'Mascote' | 'Tecnologia' | 'Acadêmico';
  bgClass: string;
}

export const PRESET_MODULE_ILLUSTRATIONS: PresetIllustration[] = [
  { key: 'goose-study', label: 'Ganso Estudioso', category: 'Mascote', bgClass: 'bg-emerald-50' },
  { key: 'goose-coder', label: 'Ganso Programador', category: 'Mascote', bgClass: 'bg-sky-50' },
  { key: 'goose-qa', label: 'Ganso QA & Testes', category: 'Mascote', bgClass: 'bg-lime-50' },
  { key: 'goose-rocket', label: 'Ganso Foguete', category: 'Mascote', bgClass: 'bg-amber-50' },
  { key: 'goose-trophy', label: 'Ganso Campeão', category: 'Mascote', bgClass: 'bg-yellow-50' },
  { key: 'goose-scientist', label: 'Ganso Cientista', category: 'Mascote', bgClass: 'bg-teal-50' },
  { key: 'badge-code', label: 'Código & Algoritmos', category: 'Tecnologia', bgClass: 'bg-slate-100' },
  { key: 'badge-database', label: 'Banco de Dados', category: 'Tecnologia', bgClass: 'bg-blue-50' },
  { key: 'badge-qa', label: 'Qualidade & Escudo', category: 'Tecnologia', bgClass: 'bg-emerald-50' },
  { key: 'badge-math', label: 'Cálculo & Lógica', category: 'Acadêmico', bgClass: 'bg-violet-50' },
  { key: 'badge-science', label: 'Laboratório & Ciência', category: 'Acadêmico', bgClass: 'bg-cyan-50' },
  { key: 'badge-law', label: 'Direito & Ética', category: 'Acadêmico', bgClass: 'bg-indigo-50' },
  { key: 'badge-business', label: 'Gestão & Finanças', category: 'Acadêmico', bgClass: 'bg-amber-50' },
  { key: 'badge-health', label: 'Saúde & Biologia', category: 'Acadêmico', bgClass: 'bg-rose-50' },
  { key: 'badge-design', label: 'Design & Criatividade', category: 'Acadêmico', bgClass: 'bg-fuchsia-50' },
  { key: 'badge-globe', label: 'Mundo & Sociedade', category: 'Acadêmico', bgClass: 'bg-sky-50' },
];

export const PRESET_MODULE_EMOJIS: Array<{ category: string; items: string[] }> = [
  { category: 'Estudo & Ciência', items: ['📚', '🎓', '🧪', '🔬', '📐', '🧠', '💡', '📝'] },
  { category: 'Tecnologia & QA', items: ['💻', '🐛', '✅', '🚀', '⚙️', '🗄️', '🔐', '🤖'] },
  { category: 'Conquista & Ritmo', items: ['🏆', '⭐', '🎯', '🔥', '⚡', '🧭', '🏅', '🎉'] },
  { category: 'Negócios & Humanas', items: ['📊', '⚖️', '🏛️', '💼', '🌍', '🎨', '🩺', '🤝'] },
];

export const FREE_IMAGE_BANKS = [
  {
    name: 'OpenMoji',
    description: 'Emojis e ícones educacionais em SVG/PNG abertos (CC BY-SA 4.0).',
    url: 'https://openmoji.org/library/',
  },
  {
    name: 'unDraw',
    description: 'Ilustrações vetoriais modernas e gratuitas personalizáveis por cor.',
    url: 'https://undraw.co/illustrations',
  },
  {
    name: 'Storyset',
    description: 'Ilustrações temáticas de tecnologia, ciência, negócios e educação.',
    url: 'https://storyset.com/',
  },
  {
    name: 'Unsplash',
    description: 'Banco gratuito de fotografias e imagens em alta resolução.',
    url: 'https://unsplash.com/',
  },
  {
    name: 'Pexels',
    description: 'Imagens gratuitas livres de royalties para uso educacional.',
    url: 'https://www.pexels.com/',
  },
];

function GooseBase({ accent = '#58CC02' }: { accent?: string }) {
  return (
    <>
      <circle cx="60" cy="62" r="44" fill={accent} opacity="0.16" />
      {/* Body */}
      <ellipse cx="60" cy="78" rx="28" ry="24" fill="#FFFFFF" stroke="#0F172A" strokeWidth="3.5" />
      {/* Head */}
      <circle cx="60" cy="48" r="21" fill="#FFFFFF" stroke="#0F172A" strokeWidth="3.5" />
      {/* Cute tuft */}
      <path d="M55 28 Q60 18 65 28" fill="none" stroke="#58CC02" strokeWidth="4" strokeLinecap="round" />
      {/* Eyes */}
      <circle cx="52" cy="46" r="3.4" fill="#0F172A" />
      <circle cx="68" cy="46" r="3.4" fill="#0F172A" />
      <circle cx="53.2" cy="44.8" r="1.1" fill="#FFFFFF" />
      <circle cx="69.2" cy="44.8" r="1.1" fill="#FFFFFF" />
      {/* Cheeks */}
      <ellipse cx="45" cy="52" rx="3.8" ry="2.3" fill="#FF9F9F" opacity="0.7" />
      <ellipse cx="75" cy="52" rx="3.8" ry="2.3" fill="#FF9F9F" opacity="0.7" />
      {/* Beak */}
      <ellipse cx="60" cy="55" rx="8.5" ry="5" fill="#FF9600" stroke="#0F172A" strokeWidth="2.5" />
    </>
  );
}

export function PresetIllustrationSvg({
  illustrationKey,
  className = 'h-full w-full',
}: {
  illustrationKey: string;
  className?: string;
}) {
  switch (illustrationKey) {
    case 'goose-study':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <GooseBase accent="#58CC02" />
          {/* Graduation cap */}
          <polygon points="60,16 86,25 60,34 34,25" fill="#1E293B" stroke="#0F172A" strokeWidth="2.5" />
          <path d="M84 26 V37" stroke="#FFC800" strokeWidth="3" strokeLinecap="round" />
          <circle cx="84" cy="39" r="3" fill="#FFC800" />
          {/* Open book */}
          <path d="M35 80 Q48 75 60 82 Q72 75 85 80 V97 Q72 92 60 99 Q48 92 35 97 Z" fill="#58CC02" stroke="#0F172A" strokeWidth="3" />
          <line x1="60" y1="82" x2="60" y2="99" stroke="#0F172A" strokeWidth="2.5" />
        </svg>
      );
    case 'goose-coder':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <GooseBase accent="#1CB0F6" />
          {/* Glasses */}
          <rect x="44" y="40" width="14" height="11" rx="4" fill="none" stroke="#1CB0F6" strokeWidth="3" />
          <rect x="62" y="40" width="14" height="11" rx="4" fill="none" stroke="#1CB0F6" strokeWidth="3" />
          <line x1="58" y1="45" x2="62" y2="45" stroke="#1CB0F6" strokeWidth="3" />
          {/* Laptop */}
          <rect x="36" y="75" width="48" height="26" rx="5" fill="#0F172A" stroke="#0F172A" strokeWidth="2.5" />
          <text x="60" y="92" textAnchor="middle" fill="#58CC02" fontSize="13" fontWeight="900" fontFamily="monospace">
            &lt;/&gt;
          </text>
        </svg>
      );
    case 'goose-qa':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <GooseBase accent="#58CC02" />
          {/* Shield with checkmark */}
          <path d="M74 64 L96 70 V84 C96 95 85 102 85 102 C85 102 74 95 74 84 Z" fill="#58CC02" stroke="#0F172A" strokeWidth="3" />
          <path d="M80 83 L84 87 L91 78" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          {/* Magnifier */}
          <circle cx="34" cy="78" r="10" fill="#E0F2FE" stroke="#0F172A" strokeWidth="3" />
          <line x1="27" y1="86" x2="20" y2="95" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'goose-rocket':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <GooseBase accent="#FFC800" />
          {/* Stars */}
          <circle cx="24" cy="30" r="4" fill="#FFC800" />
          <circle cx="96" cy="28" r="5" fill="#1CB0F6" />
          <circle cx="98" cy="74" r="3.5" fill="#FF9600" />
          {/* Rocket badge */}
          <path d="M84 44 C94 46 98 58 92 70 L78 56 C78 50 80 46 84 44 Z" fill="#FF6B6B" stroke="#0F172A" strokeWidth="2.5" />
          <path d="M74 62 L84 72 L70 76 Z" fill="#FFC800" />
        </svg>
      );
    case 'goose-trophy':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <GooseBase accent="#FFC800" />
          {/* Trophy */}
          <path d="M75 68 H97 V79 C97 86 92 91 86 91 C80 91 75 86 75 79 Z" fill="#FFC800" stroke="#0F172A" strokeWidth="2.8" />
          <line x1="86" y1="91" x2="86" y2="99" stroke="#0F172A" strokeWidth="3" />
          <rect x="78" y="99" width="16" height="5" rx="2" fill="#D9A700" stroke="#0F172A" strokeWidth="2.2" />
          <circle cx="28" cy="32" r="4" fill="#FFC800" />
          <circle cx="92" cy="34" r="4" fill="#58CC02" />
        </svg>
      );
    case 'goose-scientist':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <GooseBase accent="#14B8A6" />
          {/* Flask */}
          <path d="M82 64 H92 V74 L100 94 C101 97 99 100 96 100 H78 C75 100 73 97 74 94 L82 74 Z" fill="#2DD4BF" stroke="#0F172A" strokeWidth="2.8" />
          <circle cx="87" cy="56" r="3" fill="#14B8A6" />
          <circle cx="93" cy="50" r="2.2" fill="#1CB0F6" />
        </svg>
      );
    case 'badge-code':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <rect x="16" y="22" width="88" height="76" rx="18" fill="#0F172A" stroke="#334155" strokeWidth="4" />
          <circle cx="32" cy="36" r="4" fill="#FF6B6B" />
          <circle cx="44" cy="36" r="4" fill="#FFC800" />
          <circle cx="56" cy="36" r="4" fill="#58CC02" />
          <text x="60" y="72" textAnchor="middle" fill="#58CC02" fontSize="28" fontWeight="900" fontFamily="monospace">
            &lt;/&gt;
          </text>
          <rect x="30" y="82" width="60" height="5" rx="2.5" fill="#1CB0F6" opacity="0.8" />
        </svg>
      );
    case 'badge-database':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <ellipse cx="60" cy="34" rx="34" ry="12" fill="#38BDF8" stroke="#0F172A" strokeWidth="3.5" />
          <path d="M26 34 V58 C26 65 41 70 60 70 C79 70 94 65 94 58 V34" fill="#0284C7" stroke="#0F172A" strokeWidth="3.5" />
          <path d="M26 58 V82 C26 89 41 94 60 94 C79 94 94 89 94 82 V58" fill="#0369A1" stroke="#0F172A" strokeWidth="3.5" />
          <ellipse cx="60" cy="34" rx="34" ry="12" fill="#7DD3FC" stroke="#0F172A" strokeWidth="3.5" />
          <circle cx="82" cy="54" r="3.5" fill="#58CC02" />
          <circle cx="82" cy="78" r="3.5" fill="#FFC800" />
        </svg>
      );
    case 'badge-qa':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <path d="M60 16 L98 28 V60 C98 84 78 99 60 106 C42 99 22 84 22 60 V28 Z" fill="#58CC02" stroke="#0F172A" strokeWidth="4" />
          <path d="M43 60 L55 72 L78 46" fill="none" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'badge-math':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <rect x="16" y="18" width="88" height="84" rx="22" fill="#7C3AED" stroke="#0F172A" strokeWidth="4" />
          <text x="60" y="72" textAnchor="middle" fill="#FFFFFF" fontSize="48" fontWeight="900">
            ∑
          </text>
          <text x="86" y="42" textAnchor="middle" fill="#FDE047" fontSize="18" fontWeight="900">
            π
          </text>
        </svg>
      );
    case 'badge-science':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <circle cx="60" cy="60" r="44" fill="#ECFEFF" stroke="#0891B2" strokeWidth="4" />
          <ellipse cx="60" cy="60" rx="32" ry="13" fill="none" stroke="#0891B2" strokeWidth="4" transform="rotate(30 60 60)" />
          <ellipse cx="60" cy="60" rx="32" ry="13" fill="none" stroke="#06B6D4" strokeWidth="4" transform="rotate(-30 60 60)" />
          <ellipse cx="60" cy="60" rx="32" ry="13" fill="none" stroke="#0E7490" strokeWidth="4" transform="rotate(90 60 60)" />
          <circle cx="60" cy="60" r="8" fill="#58CC02" stroke="#0F172A" strokeWidth="3" />
        </svg>
      );
    case 'badge-law':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <circle cx="60" cy="60" r="44" fill="#1E3A8A" stroke="#0F172A" strokeWidth="4" />
          <line x1="60" y1="30" x2="60" y2="88" stroke="#FFC800" strokeWidth="5" strokeLinecap="round" />
          <line x1="34" y1="42" x2="86" y2="42" stroke="#FFC800" strokeWidth="5" strokeLinecap="round" />
          <path d="M26 62 Q34 74 42 62 Z" fill="#FDE047" />
          <path d="M78 62 Q86 74 94 62 Z" fill="#FDE047" />
          <line x1="34" y1="42" x2="28" y2="62" stroke="#FDE047" strokeWidth="2.5" />
          <line x1="34" y1="42" x2="40" y2="62" stroke="#FDE047" strokeWidth="2.5" />
          <line x1="86" y1="42" x2="80" y2="62" stroke="#FDE047" strokeWidth="2.5" />
          <line x1="86" y1="42" x2="92" y2="62" stroke="#FDE047" strokeWidth="2.5" />
          <rect x="44" y="86" width="32" height="7" rx="3.5" fill="#FFC800" />
        </svg>
      );
    case 'badge-business':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <rect x="16" y="18" width="88" height="84" rx="22" fill="#FEF3C7" stroke="#D97706" strokeWidth="4" />
          <rect x="30" y="68" width="14" height="22" rx="4" fill="#1CB0F6" />
          <rect x="53" y="52" width="14" height="38" rx="4" fill="#58CC02" />
          <rect x="76" y="34" width="14" height="56" rx="4" fill="#F59E0B" />
          <path d="M28 52 L54 38 L86 24" fill="none" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'badge-health':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <path d="M60 98 C28 78 20 56 26 40 C32 24 50 24 60 38 C70 24 88 24 94 40 C100 56 92 78 60 98 Z" fill="#FB7185" stroke="#0F172A" strokeWidth="4" />
          <path d="M36 58 H48 L54 44 L64 72 L70 58 H84" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'badge-design':
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <path d="M60 18 C34 18 16 36 16 60 C16 84 36 102 60 102 C69 102 74 96 74 89 C74 84 71 81 74 77 C78 73 84 75 91 75 C100 75 104 68 104 58 C104 35 85 18 60 18 Z" fill="#FDF2F8" stroke="#0F172A" strokeWidth="4" />
          <circle cx="42" cy="46" r="7" fill="#FF6B6B" />
          <circle cx="64" cy="36" r="7" fill="#FFC800" />
          <circle cx="84" cy="50" r="7" fill="#1CB0F6" />
          <circle cx="42" cy="70" r="7" fill="#58CC02" />
        </svg>
      );
    case 'badge-globe':
    default:
      return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
          <circle cx="60" cy="60" r="42" fill="#38BDF8" stroke="#0F172A" strokeWidth="4" />
          <path d="M34 46 Q48 34 62 44 Q74 52 88 42 Q94 62 78 78 Q62 88 44 76 Q30 66 34 46 Z" fill="#58CC02" />
          <ellipse cx="60" cy="60" rx="22" ry="42" fill="none" stroke="#0F172A" strokeWidth="2.5" opacity="0.35" />
          <line x1="18" y1="60" x2="102" y2="60" stroke="#0F172A" strokeWidth="2.5" opacity="0.35" />
        </svg>
      );
  }
}

export interface ModuleVisualProps {
  emoji?: string | null;
  illustrationKey?: string | null;
  imageUrl?: string | null;
  title?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ModuleVisualProps['size']>, { box: string; emoji: string }> = {
  sm: { box: 'h-9 w-9 rounded-xl', emoji: 'text-xl' },
  md: { box: 'h-14 w-14 rounded-2xl', emoji: 'text-3xl' },
  lg: { box: 'h-20 w-20 sm:h-28 sm:w-28 rounded-3xl', emoji: 'text-4xl sm:text-5xl' },
  xl: { box: 'h-24 w-24 sm:h-28 sm:w-28 rounded-3xl', emoji: 'text-5xl sm:text-6xl' },
};

export function hasModuleVisual(mod: {
  emoji?: string | null;
  illustration_key?: string | null;
  image_url?: string | null;
}): boolean {
  return Boolean(mod.image_url?.trim() || mod.illustration_key?.trim() || mod.emoji?.trim());
}

export function ModuleVisual({
  emoji,
  illustrationKey,
  imageUrl,
  title,
  size = 'md',
  className = '',
}: ModuleVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const sz = SIZE_CLASSES[size];

  const cleanImg = imageUrl?.trim() || '';
  const cleanKey = illustrationKey?.trim() || '';
  const cleanEmoji = emoji?.trim() || '';

  if (cleanImg && !imgFailed) {
    return (
      <div
        className={`overflow-hidden border-2 border-slate-200/90 bg-white shadow-xs ${sz.box} ${className}`}
      >
        <img
          src={cleanImg}
          alt={title || 'Ilustração do módulo'}
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  if (cleanKey) {
    const preset = PRESET_MODULE_ILLUSTRATIONS.find((p) => p.key === cleanKey);
    return (
      <div
        className={`flex items-center justify-center border-2 border-slate-200/80 p-1 shadow-xs ${preset?.bgClass || 'bg-emerald-50'} ${sz.box} ${className}`}
      >
        <PresetIllustrationSvg illustrationKey={cleanKey} />
      </div>
    );
  }

  if (cleanEmoji) {
    return (
      <div
        className={`flex items-center justify-center border-2 border-slate-200/80 bg-gradient-to-br from-white to-slate-50 shadow-xs ${sz.box} ${className}`}
        aria-label={title ? `Ícone de ${title}` : 'Emoji do módulo'}
      >
        <span className={`leading-none select-none ${sz.emoji}`} role="img">
          {cleanEmoji}
        </span>
      </div>
    );
  }

  return null;
}

import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ExternalLink, Image as ImageIcon, Smile, Sparkles, Star, Trash2, X } from 'lucide-react';
import {
  FREE_IMAGE_BANKS,
  ModuleVisual,
  PRESET_MODULE_EMOJIS,
  PRESET_MODULE_ILLUSTRATIONS,
  PresetIllustrationSvg,
} from '@/components/learning-ui/ModuleVisual';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export interface ModuleVisualValue {
  emoji: string;
  illustration_key: string;
  image_url: string;
}

interface ModuleVisualModalProps {
  open: boolean;
  moduleTitle: string;
  initial: ModuleVisualValue;
  onClose: () => void;
  onSave: (value: ModuleVisualValue) => Promise<void>;
}

type PickerTab = 'illustrations' | 'emojis' | 'url';

export function ModuleVisualModal({
  open,
  moduleTitle,
  initial,
  onClose,
  onSave,
}: ModuleVisualModalProps) {
  const [tab, setTab] = useState<PickerTab>('illustrations');
  const [emoji, setEmoji] = useState(initial.emoji || '');
  const [illustrationKey, setIllustrationKey] = useState(initial.illustration_key || '');
  const [imageUrl, setImageUrl] = useState(initial.image_url || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmoji(initial.emoji || '');
    setIllustrationKey(initial.illustration_key || '');
    setImageUrl(initial.image_url || '');
    setError(null);
    if (initial.image_url) setTab('url');
    else if (initial.emoji && !initial.illustration_key) setTab('emojis');
    else setTab('illustrations');
  }, [open, initial.emoji, initial.illustration_key, initial.image_url]);

  const selectIllustration = (key: string) => {
    setIllustrationKey(key);
    setEmoji('');
    setImageUrl('');
    setError(null);
  };

  const selectEmoji = (em: string) => {
    setEmoji(em);
    setIllustrationKey('');
    setImageUrl('');
    setError(null);
  };

  const handleUrlChange = (val: string) => {
    setImageUrl(val);
    if (val.trim()) {
      setIllustrationKey('');
      setEmoji('');
    }
    setError(null);
  };

  const clearVisual = () => {
    setEmoji('');
    setIllustrationKey('');
    setImageUrl('');
    setError(null);
  };

  const handleConfirm = async () => {
    const cleanUrl = imageUrl.trim();
    if (cleanUrl && !/^https?:\/\/.+/i.test(cleanUrl)) {
      setError('A URL da imagem deve iniciar com http:// ou https://.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        emoji: emoji.trim(),
        illustration_key: illustrationKey.trim(),
        image_url: cleanUrl,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar visual do módulo.');
    } finally {
      setSaving(false);
    }
  };

  const hasSelection = Boolean(emoji.trim() || illustrationKey.trim() || imageUrl.trim());

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[95vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Dialog.Title className="text-base font-black text-slate-900">
                Visual do módulo na trilha
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs font-semibold text-slate-500">
                Escolha uma ilustração, emoji ou imagem para aparecer ao lado das lições de{' '}
                <strong className="text-slate-800">&quot;{moduleTitle}&quot;</strong> (estilo trilha
                gamificada).
              </Dialog.Description>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Fechar"
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Live Duolingo-style Trail Preview */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-[#F7F8F5] px-5 py-3.5">
            <div className="flex items-center gap-5">
              {/* Mini lesson path nodes */}
              <div className="flex flex-col items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#89E219] bg-[#58CC02] text-white shadow-[0_3px_0_#46A302]">
                  <Star className="h-4 w-4 fill-current" />
                </div>
                <div className="translate-x-3 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#5AC8FA] bg-[#1CB0F6] text-[10px] font-black text-white shadow-[0_3px_0_#148BC4]">
                  02
                </div>
              </div>

              {/* Selected visual floating beside lessons */}
              <div className="flex items-center gap-3">
                {hasSelection ? (
                  <ModuleVisual
                    emoji={emoji}
                    illustrationKey={illustrationKey}
                    imageUrl={imageUrl}
                    title={moduleTitle}
                    size="md"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white text-[11px] font-bold text-slate-400">
                    Padrão
                  </div>
                )}
                <div>
                  <p className="text-xs font-black text-slate-800">Prévia na trilha do aluno</p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {hasSelection
                      ? 'Exibido ao lado das lições deste módulo.'
                      : 'Nenhum visual personalizado selecionado.'}
                  </p>
                </div>
              </div>
            </div>

            {hasSelection && (
              <button
                type="button"
                onClick={clearVisual}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:border-rose-200 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remover visual
              </button>
            )}
          </div>

          {/* Tabs */}
          <div className="mt-4 flex gap-1.5 border-b border-slate-100 pb-3">
            {(
              [
                { id: 'illustrations', label: 'Ilustrações prontas', icon: Sparkles },
                { id: 'emojis', label: 'Emojis', icon: Smile },
                { id: 'url', label: 'Imagem por URL', icon: ImageIcon },
              ] as Array<{ id: PickerTab; label: string; icon: typeof Sparkles }>
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                    tab === t.id
                      ? 'bg-[#58CC02]/15 text-[#2E7200]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {t.label}
                </button>
              );
            })}
          </div>

          {/* Tab 1: Original Preset SVG Illustrations */}
          {tab === 'illustrations' && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {PRESET_MODULE_ILLUSTRATIONS.map((item) => {
                const active = illustrationKey === item.key && !imageUrl;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectIllustration(item.key)}
                    className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 text-center transition cursor-pointer ${
                      active
                        ? 'border-[#58CC02] bg-[#58CC02]/8 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`flex h-16 w-16 items-center justify-center rounded-2xl p-1 ${item.bgClass}`}
                    >
                      <PresetIllustrationSvg illustrationKey={item.key} />
                    </div>
                    <span className="text-[11px] font-extrabold text-slate-800">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Tab 2: Curated Emojis + Custom Emoji */}
          {tab === 'emojis' && (
            <div className="mt-4 space-y-4">
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  Digitar ou colar qualquer emoji
                </span>
                <Input
                  value={emoji}
                  maxLength={16}
                  onChange={(e) => selectEmoji(e.target.value)}
                  placeholder="Ex.: 🚀 ou 🧠 ou 💻"
                />
              </label>

              {PRESET_MODULE_EMOJIS.map((group) => (
                <div key={group.category} className="space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    {group.category}
                  </p>
                  <div className="grid grid-cols-8 gap-1.5">
                    {group.items.map((em) => {
                      const active = emoji === em && !illustrationKey && !imageUrl;
                      return (
                        <button
                          key={`${group.category}-${em}`}
                          type="button"
                          onClick={() => selectEmoji(em)}
                          className={`flex h-11 items-center justify-center rounded-xl border-2 text-2xl transition cursor-pointer ${
                            active
                              ? 'border-[#58CC02] bg-[#58CC02]/12 scale-105'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {em}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Tab 3: Custom Image URL + Suggested Free Image Libraries */}
          {tab === 'url' && (
            <div className="mt-4 space-y-4">
              <label className="block space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">
                  URL da imagem (PNG, JPG, SVG ou WebP)
                </span>
                <Input
                  type="url"
                  value={imageUrl}
                  onChange={(e) => handleUrlChange(e.target.value)}
                  placeholder="https://..."
                />
              </label>

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <p className="text-xs font-black text-slate-800">
                  Sugestões de bancos de imagens e ilustrações gratuitas
                </p>
                <p className="text-[11px] font-semibold text-slate-500">
                  Copie o endereço (URL) de uma imagem de qualquer base confiável abaixo e cole no
                  campo acima:
                </p>
                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                  {FREE_IMAGE_BANKS.map((bank) => (
                    <a
                      key={bank.name}
                      href={bank.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 transition hover:border-[#58CC02]"
                    >
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">{bank.name}</p>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                          {bank.description}
                        </p>
                      </div>
                      <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="mt-3 text-xs font-bold text-rose-600">
              {error}
            </p>
          )}

          <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="brand" size="sm" disabled={saving} onClick={() => void handleConfirm()}>
              {saving ? 'Salvando...' : 'Salvar visual do módulo'}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

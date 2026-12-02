import { useId, useRef, useState } from 'react';
import { Image as ImageIcon, Link2, Loader2, Trash2, Upload } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function errMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}

interface LogoUploaderProps {
  label?: string;
  value: string;
  onChange: (nextUrl: string) => void;
  helperText?: string;
}

export function LogoUploader({
  label = 'Logotipo',
  value,
  onChange,
  helperText = 'PNG, JPG, WebP ou GIF até 2 MB.',
}: LogoUploaderProps) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUrlField, setShowUrlField] = useState(false);

  const processFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);

    if (file.type && !ALLOWED_MIME.has(file.type)) {
      setError('Formato inválido. Envie uma imagem PNG, JPG, WebP ou GIF.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('A imagem ultrapassa o limite de 2 MB.');
      return;
    }

    setUploading(true);
    try {
      const uploaded = await api.adminUploadLogo(file);
      onChange(uploaded.url);
    } catch (err) {
      setError(errMsg(err, 'Erro ao enviar o logotipo. Tente novamente.'));
    } finally {
      setUploading(false);
      if (fileRef.current) {
        fileRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold uppercase text-slate-600">{label}</span>
        <button
          type="button"
          onClick={() => setShowUrlField((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0C6E9E] hover:underline cursor-pointer"
        >
          <Link2 className="h-3 w-3" aria-hidden="true" />
          {showUrlField ? 'Ocultar campo de URL' : 'Ou informar URL externa'}
        </button>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          void processFile(dropped);
        }}
        className={`flex flex-col gap-3 rounded-2xl border-2 border-dashed p-3 transition sm:flex-row sm:items-center ${
          dragActive
            ? 'border-[#1CB0F6] bg-[#1CB0F6]/10'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        {/* Preview box */}
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {value ? (
            <img
              src={value}
              alt="Pré-visualização do logotipo"
              className="h-full w-full object-contain p-1"
            />
          ) : (
            <ImageIcon className="h-6 w-6 text-slate-400" aria-hidden="true" />
          )}
        </div>

        {/* Upload actions */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <input
            ref={fileRef}
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            aria-label={`Selecionar arquivo de ${label}`}
            onChange={(e) => void processFile(e.target.files?.[0])}
            className="sr-only"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {uploading ? 'Enviando...' : value ? 'Trocar logotipo' : 'Enviar logotipo'}
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploading}
                onClick={() => onChange('')}
                className="text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remover
              </Button>
            )}
          </div>
          <p className="text-[11px] font-semibold text-slate-500">
            {helperText} Arraste a imagem aqui ou toque para escolher do dispositivo.
          </p>
        </div>
      </div>

      {showUrlField && (
        <Input
          type="text"
          aria-label="URL externa do logotipo"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://exemplo.com/logo.png"
          className="text-xs"
        />
      )}

      {error && (
        <p role="alert" className="text-xs font-extrabold text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

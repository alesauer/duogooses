import { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  Code2,
  FileDown,
  Heading2,
  Heading3,
  Headphones,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Sigma,
  Table2,
  Video,
} from 'lucide-react';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

export function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const [showInsert, setShowInsert] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder:
          placeholder ||
          'Escreva em blocos como no Notion... Use $x^2$ para fórmulas KaTeX ou clique em "+ Bloco".',
      }),
      Image.configure({ inline: false, allowBase64: false }),
      Link.configure({ openOnClick: false, autolink: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: value || '',
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
    editorProps: {
      attributes: {
        class:
          'min-h-[260px] px-5 py-4 text-sm font-medium leading-relaxed text-slate-800 focus:outline-none prose prose-slate max-w-none',
      },
    },
  });

  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value || '', false);
    }
  }, [value, editor]);

  if (!editor) return null;

  const insertImage = () => {
    const url = window.prompt('URL da imagem (https://...):');
    if (!url?.trim()) return;
    const alt = window.prompt('Texto alternativo (acessibilidade):', '') || '';
    editor.chain().focus().setImage({ src: url.trim(), alt }).run();
    setShowInsert(false);
  };

  const insertLink = () => {
    const url = window.prompt('URL do link ou material complementar (https://...):');
    if (!url?.trim()) return;
    const label = window.prompt('Texto do link:', url.trim()) || url.trim();
    editor
      .chain()
      .focus()
      .insertContent(`<a href="${url.trim()}" target="_blank" rel="noopener noreferrer">${label}</a> `)
      .run();
    setShowInsert(false);
  };

  const insertVideo = () => {
    const url = window.prompt('URL do vídeo (YouTube, Vimeo ou MP4):');
    if (!url?.trim()) return;
    editor
      .chain()
      .focus()
      .insertContent(
        `<blockquote><p><strong>Vídeo recomendado:</strong> <a href="${url.trim()}" target="_blank" rel="noopener noreferrer">${url.trim()}</a></p></blockquote>`,
      )
      .run();
    setShowInsert(false);
  };

  const insertFormula = () => {
    const expr = window.prompt('Fórmula em LaTeX (ex.: \\\\int_a^b f(x)\\,dx):', 'f(x) = x^2');
    if (!expr?.trim()) return;
    editor.chain().focus().insertContent(` $$${expr.trim()}$$ `).run();
    setShowInsert(false);
  };

  const insertAudio = () => {
    const url = window.prompt('URL do áudio (MP3, podcast, etc.):');
    if (!url || !/^https?:\/\//i.test(url.trim())) return;
    const title = window.prompt('Título do áudio:', 'Áudio complementar') || 'Áudio complementar';
    editor
      .chain()
      .focus()
      .insertContent(
        `<blockquote><p><strong>🎧 ${title}:</strong> <a href="${url.trim()}" target="_blank" rel="noopener noreferrer">${url.trim()}</a></p></blockquote>`,
      )
      .run();
    setShowInsert(false);
  };

  const insertMaterial = () => {
    const url = window.prompt('URL do material complementar (PDF, slides, artigo):');
    if (!url || !/^https?:\/\//i.test(url.trim())) return;
    const title =
      window.prompt('Título do material:', 'Material complementar (PDF)') ||
      'Material complementar';
    editor
      .chain()
      .focus()
      .insertContent(
        `<blockquote><p><strong>📎 Material complementar:</strong> <a href="${url.trim()}" target="_blank" rel="noopener noreferrer">${title}</a></p></blockquote>`,
      )
      .run();
    setShowInsert(false);
  };

  const insertCallout = () => {
    editor
      .chain()
      .focus()
      .insertContent('<blockquote><p><strong>Ponto-chave:</strong> Destaque aqui um conceito essencial.</p></blockquote>')
      .run();
    setShowInsert(false);
  };

  const toolbar = [
    {
      label: 'Negrito',
      icon: Bold,
      active: editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'Itálico',
      icon: Italic,
      active: editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: 'Título H2',
      icon: Heading2,
      active: editor.isActive('heading', { level: 2 }),
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: 'Subtítulo H3',
      icon: Heading3,
      active: editor.isActive('heading', { level: 3 }),
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      label: 'Lista',
      icon: List,
      active: editor.isActive('bulletList'),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: 'Lista numerada',
      icon: ListOrdered,
      active: editor.isActive('orderedList'),
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      label: 'Bloco de destaque',
      icon: Quote,
      active: editor.isActive('blockquote'),
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      label: 'Bloco de código',
      icon: Code2,
      active: editor.isActive('codeBlock'),
      run: () => editor.chain().focus().toggleCodeBlock().run(),
    },
  ];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs focus-within:border-[#58CC02]">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/90 px-2.5 py-1.5">
        {toolbar.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.label}
              type="button"
              onClick={t.run}
              aria-label={t.label}
              title={t.label}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer ${t.active
                  ? 'bg-[#58CC02] text-white'
                  : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </button>
          );
        })}

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowInsert((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-extrabold text-slate-700 hover:border-[#58CC02] hover:text-[#2E7200] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Bloco
          </button>

          {showInsert && (
            <div className="absolute left-0 top-9 z-40 grid w-56 gap-0.5 rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-lg">
              <button
                type="button"
                onClick={insertCallout}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <Quote className="h-3.5 w-3.5 text-amber-600" /> Destaque / Callout
              </button>
              <button
                type="button"
                onClick={insertImage}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5 text-emerald-600" /> Imagem (URL)
              </button>
              <button
                type="button"
                onClick={insertVideo}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <Video className="h-3.5 w-3.5 text-sky-600" /> Vídeo / Aula
              </button>
              <button
                type="button"
                onClick={insertAudio}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <Headphones className="h-3.5 w-3.5 text-indigo-600" /> Áudio / Podcast
              </button>
              <button
                type="button"
                onClick={insertMaterial}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5 text-teal-600" /> Material complementar
              </button>
              <button
                type="button"
                onClick={insertLink}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5 text-indigo-600" /> Link / Material
              </button>
              <button
                type="button"
                onClick={insertFormula}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <Sigma className="h-3.5 w-3.5 text-violet-600" /> Fórmula KaTeX
              </button>
              <button
                type="button"
                onClick={() => {
                  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
                  setShowInsert(false);
                }}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <Table2 className="h-3.5 w-3.5 text-slate-600" /> Tabela 3×3
              </button>
              <button
                type="button"
                onClick={() => {
                  editor.chain().focus().setHorizontalRule().run();
                  setShowInsert(false);
                }}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5 text-slate-500" /> Divisor horizontal
              </button>
            </div>
          )}
        </div>

        <span className="ml-auto hidden pr-2 text-[11px] font-bold text-slate-400 sm:inline">
          KaTeX: $x^2$ ou $$...$$
        </span>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

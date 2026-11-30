import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { TextSelection } from '@tiptap/pm/state';
import { EditorContent, Node, mergeAttributes, useEditor } from '@tiptap/react';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import StarterKit from '@tiptap/starter-kit';
import katex from 'katex';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Code,
  Code2,
  Columns3,
  Copy,
  CornerDownLeft,
  Eye,
  FileCode2,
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
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  Rows3,
  Sigma,
  Strikethrough,
  Table2,
  Trash2,
  Undo2,
  Video,
  X,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { sanitizeLessonHtml, toTrustedVideoEmbedUrl } from '@/utils/safeHtml';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

type BlockDialogKind =
  | null
  | 'image'
  | 'video'
  | 'audio'
  | 'material'
  | 'link'
  | 'formula'
  | 'code'
  | 'html';

const CODE_LANGUAGES = [
  { value: 'python', label: 'Python' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'sql', label: 'SQL' },
  { value: 'java', label: 'Java' },
  { value: 'c', label: 'C / C++' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'bash', label: 'Shell / Bash' },
  { value: 'json', label: 'JSON' },
  { value: 'plaintext', label: 'Texto simples' },
];

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\/.+/i.test(url.trim());
}

const VideoEmbed = Node.create({
  name: 'videoEmbed',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      title: { default: 'Vídeo incorporado' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'iframe[src]',
        getAttrs: (el) => {
          const dom = el as HTMLElement;
          const safeSrc = toTrustedVideoEmbedUrl(dom.getAttribute('src') || '');
          if (!safeSrc) return false;
          return {
            src: safeSrc,
            title: dom.getAttribute('title') || 'Vídeo incorporado',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const safeSrc = toTrustedVideoEmbedUrl(String(HTMLAttributes.src || ''));
    if (!safeSrc) {
      return ['p', {}, ''];
    }
    return [
      'iframe',
      mergeAttributes({
        src: safeSrc,
        title: String(HTMLAttributes.title || 'Vídeo incorporado'),
        allowfullscreen: 'true',
        loading: 'lazy',
        referrerpolicy: 'strict-origin-when-cross-origin',
        allow:
          'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
      }),
    ];
  },
});

function formatHtmlForEditing(html: string): string {
  if (!html) return '';
  return html
    .replace(
      /(<\/(?:h[1-6]|p|ul|ol|li|blockquote|pre|table|thead|tbody|tr|div|iframe)>|<hr\s*\/?>)/gi,
      '$1\n',
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const [viewMode, setViewMode] = useState<'visual' | 'html'>('visual');
  const [rawHtml, setRawHtml] = useState('');
  const [showHtmlPreview, setShowHtmlPreview] = useState(true);
  const [dialogKind, setDialogKind] = useState<BlockDialogKind>(null);
  const [formUrl, setFormUrl] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formAlt, setFormAlt] = useState('');
  const [formCaption, setFormCaption] = useState('');
  const [formImageSize, setFormImageSize] = useState<'sm' | 'md' | 'lg' | 'full'>('lg');
  const [formFormula, setFormFormula] = useState('f(x) = x^2');
  const [formFormulaDisplay, setFormFormulaDisplay] = useState<'block' | 'inline'>('block');
  const [formCodeLang, setFormCodeLang] = useState('python');
  const [formCodeBody, setFormCodeBody] = useState('');
  const [formHtmlSnippet, setFormHtmlSnippet] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [, setEditorTick] = useState(0);

  // Track last HTML emitted by the editor itself so parent re-renders never wipe undo history
  const lastEmittedRef = useRef<string>(value || '');
  const savedSelectionRef = useRef<{ from: number; to: number } | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder:
          placeholder ||
          'Escreva o conteúdo da lição aqui... Use os botões acima, $x^2$ para fórmulas KaTeX ou clique em "+ Bloco".',
      }),
      Image.configure({ inline: false, allowBase64: false }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      VideoEmbed,
    ],
    content: value || '',
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      lastEmittedRef.current = html;
      onChange(html);
    },
    onSelectionUpdate: () => {
      setEditorTick((t) => t + 1);
    },
    onTransaction: () => {
      setEditorTick((t) => t + 1);
    },
    editorProps: {
      attributes: {
        class: 'rich-content min-h-[320px] px-5 py-4 focus:outline-none',
      },
    },
  });

  // Sync only when `value` changes externally (e.g. switched lesson, restored draft, reloaded server)
  useEffect(() => {
    if (!editor) return;
    const incoming = value || '';
    if (incoming !== lastEmittedRef.current && incoming !== editor.getHTML()) {
      lastEmittedRef.current = incoming;
      editor.commands.setContent(incoming, false);
    }
  }, [value, editor]);

  const formulaPreview = useMemo(() => {
    if (dialogKind !== 'formula' || !formFormula.trim()) {
      return { html: '', error: null as string | null };
    }
    try {
      const html = katex.renderToString(formFormula.trim(), {
        displayMode: formFormulaDisplay === 'block',
        throwOnError: true,
      });
      return { html, error: null as string | null };
    } catch (err) {
      return {
        html: '',
        error: err instanceof Error ? err.message : 'Sintaxe LaTeX inválida.',
      };
    }
  }, [dialogKind, formFormula, formFormulaDisplay]);

  if (!editor) return null;

  const preventFocusSteal = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const openDialog = (kind: BlockDialogKind) => {
    const { from, to } = editor.state.selection;
    savedSelectionRef.current = { from, to };
    setFormError(null);
    setFormUrl('');
    setFormTitle('');
    setFormAlt('');
    setFormCaption('');
    setFormImageSize('lg');
    setFormFormula('f(x) = \\int_a^b g(t)\\,dt');
    setFormFormulaDisplay('block');
    setFormCodeLang('python');
    setFormCodeBody('');
    setFormHtmlSnippet('');
    // Open dialog on next tick so Radix DropdownMenu closes cleanly without fighting focus
    window.setTimeout(() => setDialogKind(kind), 0);
  };

  const switchToHtmlMode = () => {
    setRawHtml(formatHtmlForEditing(editor.getHTML()));
    setViewMode('html');
  };

  const applyRawHtmlToVisual = (switchBack = true) => {
    const safe = sanitizeLessonHtml(rawHtml);
    editor.commands.setContent(safe || '', false);
    const normalized = editor.getHTML();
    lastEmittedRef.current = normalized;
    onChange(normalized);
    if (switchBack) {
      setViewMode('visual');
      window.setTimeout(() => {
        if (!editor.isDestroyed) editor.commands.focus('end');
      }, 20);
    }
  };

  const handleRawHtmlChange = (nextRaw: string) => {
    setRawHtml(nextRaw);
    const safe = sanitizeLessonHtml(nextRaw);
    lastEmittedRef.current = safe;
    onChange(safe);
  };

  const handleConvertHtmlSnippet = (mode: 'insert' | 'replace') => {
    const safe = sanitizeLessonHtml(formHtmlSnippet);
    if (!safe) {
      setFormError('Cole ou digite um trecho de código HTML válido.');
      return;
    }
    if (mode === 'replace') {
      setDialogKind(null);
      setFormError(null);
      window.setTimeout(() => {
        editor.commands.setContent(safe, false);
        const normalized = editor.getHTML();
        lastEmittedRef.current = normalized;
        onChange(normalized);
        setViewMode('visual');
        editor.commands.focus('end');
      }, 20);
      return;
    }
    runAfterDialogClose(() => {
      editor.chain().focus().insertContent(safe).run();
    });
  };

  const closeDialog = () => {
    setDialogKind(null);
    setFormError(null);
    window.setTimeout(() => editor.commands.focus(), 20);
  };

  const runAfterDialogClose = (fn: () => void) => {
    setDialogKind(null);
    setFormError(null);
    window.setTimeout(() => {
      const saved = savedSelectionRef.current;
      if (saved) {
        const maxPos = editor.state.doc.content.size;
        const from = Math.min(saved.from, maxPos);
        const to = Math.min(saved.to, maxPos);
        editor.chain().focus().setTextSelection({ from, to }).run();
      } else {
        editor.commands.focus('end');
      }
      fn();
    }, 30);
  };

  const submitDialog = () => {
    setFormError(null);

    if (dialogKind === 'image') {
      if (!isSafeHttpUrl(formUrl)) {
        setFormError('Informe uma URL válida iniciando com http:// ou https://.');
        return;
      }
      const sizeWidth =
        formImageSize === 'sm'
          ? '320px'
          : formImageSize === 'md'
            ? '520px'
            : formImageSize === 'lg'
              ? '720px'
              : '100%';
      const src = formUrl.trim();
      const alt = formAlt.trim() || 'Ilustração da lição';
      const caption = formCaption.trim();
      runAfterDialogClose(() => {
        const nodes: Array<Record<string, unknown>> = [
          { type: 'image', attrs: { src, alt, title: sizeWidth } },
        ];
        if (caption) {
          nodes.push({
            type: 'paragraph',
            content: [{ type: 'text', marks: [{ type: 'italic' }], text: caption }],
          });
        }
        nodes.push({ type: 'paragraph' });
        editor.chain().focus().insertContent(nodes).run();
      });
      return;
    }

    if (dialogKind === 'video') {
      if (!isSafeHttpUrl(formUrl)) {
        setFormError('Informe uma URL válida do vídeo (YouTube, Vimeo, Loom ou MP4).');
        return;
      }
      const title = formTitle.trim() || 'Vídeo complementar';
      const url = formUrl.trim();
      const desc = formCaption.trim();
      const embedUrl = toTrustedVideoEmbedUrl(url);
      runAfterDialogClose(() => {
        if (embedUrl) {
          const nodes: Array<Record<string, unknown>> = [
            { type: 'videoEmbed', attrs: { src: embedUrl, title } },
          ];
          if (desc) {
            nodes.push({
              type: 'paragraph',
              content: [{ type: 'text', marks: [{ type: 'italic' }], text: desc }],
            });
          }
          nodes.push({ type: 'paragraph' });
          editor.chain().focus().insertContent(nodes).run();
          return;
        }
        const inline: Array<Record<string, unknown>> = [
          { type: 'text', marks: [{ type: 'bold' }], text: `Vídeo: ${title}` },
          { type: 'text', text: ' — ' },
          {
            type: 'text',
            marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }],
            text: url,
          },
        ];
        if (desc) {
          inline.push({ type: 'hardBreak' });
          inline.push({ type: 'text', text: desc });
        }
        editor
          .chain()
          .focus()
          .insertContent([
            {
              type: 'blockquote',
              content: [{ type: 'paragraph', content: inline }],
            },
            { type: 'paragraph' },
          ])
          .run();
      });
      return;
    }

    if (dialogKind === 'audio') {
      if (!isSafeHttpUrl(formUrl)) {
        setFormError('Informe uma URL válida de áudio (http:// ou https://).');
        return;
      }
      const title = formTitle.trim() || 'Áudio complementar';
      const url = formUrl.trim();
      runAfterDialogClose(() => {
        editor
          .chain()
          .focus()
          .insertContent([
            {
              type: 'blockquote',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', marks: [{ type: 'bold' }], text: `Áudio: ${title}` },
                    { type: 'text', text: ' — ' },
                    {
                      type: 'text',
                      marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }],
                      text: url,
                    },
                  ],
                },
              ],
            },
            { type: 'paragraph' },
          ])
          .run();
      });
      return;
    }

    if (dialogKind === 'material') {
      if (!isSafeHttpUrl(formUrl)) {
        setFormError('Informe uma URL válida para o material complementar.');
        return;
      }
      const title = formTitle.trim() || 'Material complementar (PDF)';
      const url = formUrl.trim();
      runAfterDialogClose(() => {
        editor
          .chain()
          .focus()
          .insertContent([
            {
              type: 'blockquote',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', marks: [{ type: 'bold' }], text: 'Material complementar: ' },
                    {
                      type: 'text',
                      marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }],
                      text: title,
                    },
                  ],
                },
              ],
            },
            { type: 'paragraph' },
          ])
          .run();
      });
      return;
    }

    if (dialogKind === 'link') {
      if (!isSafeHttpUrl(formUrl)) {
        setFormError('Informe uma URL válida iniciando com http:// ou https://.');
        return;
      }
      const url = formUrl.trim();
      const label = formTitle.trim() || url;
      runAfterDialogClose(() => {
        editor
          .chain()
          .focus()
          .insertContent([
            {
              type: 'text',
              marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }],
              text: label,
            },
            { type: 'text', text: ' ' },
          ])
          .run();
      });
      return;
    }

    if (dialogKind === 'formula') {
      const expr = formFormula.trim();
      if (!expr) {
        setFormError('Digite uma expressão matemática em LaTeX.');
        return;
      }
      if (formulaPreview.error) {
        setFormError(`Corrija a sintaxe LaTeX: ${formulaPreview.error}`);
        return;
      }
      const display = formFormulaDisplay;
      runAfterDialogClose(() => {
        if (display === 'block') {
          editor
            .chain()
            .focus()
            .insertContent([
              { type: 'paragraph', content: [{ type: 'text', text: `$$${expr}$$` }] },
              { type: 'paragraph' },
            ])
            .run();
        } else {
          editor.chain().focus().insertContent(` $${expr}$ `).run();
        }
      });
      return;
    }

    if (dialogKind === 'code') {
      const codeText = formCodeBody.trim() ? formCodeBody : '// Escreva seu código aqui';
      const language = formCodeLang;
      runAfterDialogClose(() => {
        editor
          .chain()
          .focus()
          .insertContent([
            {
              type: 'codeBlock',
              attrs: { language },
              content: [{ type: 'text', text: codeText }],
            },
            { type: 'paragraph' },
          ])
          .run();
      });
    }
  };

  // Top-level ProseMirror block manipulation helpers
  const getActiveTopBlock = () => {
    const { state } = editor;
    const { $from } = state.selection;
    if ($from.depth < 1) return null;
    const index = $from.index(0);
    const node = state.doc.child(index);
    const pos = $from.before(1);
    return { index, node, pos, end: pos + node.nodeSize };
  };

  const duplicateCurrentBlock = () => {
    const blk = getActiveTopBlock();
    if (!blk) return;
    const { state, view } = editor;
    const copy = blk.node.type.create(blk.node.attrs, blk.node.content, blk.node.marks);
    const tr = state.tr.insert(blk.end, copy);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(blk.end + 1, tr.doc.content.size))));
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
  };

  const moveCurrentBlock = (direction: -1 | 1) => {
    const blk = getActiveTopBlock();
    if (!blk) return;
    const { state, view } = editor;
    const targetIdx = blk.index + direction;
    if (targetIdx < 0 || targetIdx >= state.doc.childCount) return;

    const targetNode = state.doc.child(targetIdx);
    const tr = state.tr;
    let newNodeStart = blk.pos;
    if (direction === -1) {
      const targetPos = blk.pos - targetNode.nodeSize;
      tr.delete(blk.pos, blk.end);
      tr.insert(targetPos, blk.node);
      newNodeStart = targetPos;
    } else {
      const targetEnd = blk.end + targetNode.nodeSize;
      tr.insert(targetEnd, blk.node);
      tr.delete(blk.pos, blk.end);
      newNodeStart = blk.pos + targetNode.nodeSize;
    }
    tr.setSelection(
      TextSelection.near(tr.doc.resolve(Math.min(newNodeStart + 1, tr.doc.content.size))),
    );
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
  };

  const deleteCurrentBlock = () => {
    const blk = getActiveTopBlock();
    if (!blk) return;
    const { state, view } = editor;
    if (state.doc.childCount <= 1) {
      editor.commands.clearContent(true);
      editor.commands.focus();
      return;
    }
    const tr = state.tr.delete(blk.pos, blk.end);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(blk.pos, tr.doc.content.size))));
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
  };

  const insertParagraphBelow = () => {
    const blk = getActiveTopBlock();
    if (!blk) {
      editor.chain().focus('end').insertContent({ type: 'paragraph' }).run();
      return;
    }
    const { state, view } = editor;
    const pNode = state.schema.nodes.paragraph.create();
    const tr = state.tr.insert(blk.end, pNode);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(blk.end + 1, tr.doc.content.size))));
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
  };

  const insertCallout = () => {
    window.setTimeout(() => {
      editor
        .chain()
        .focus()
        .insertContent([
          {
            type: 'blockquote',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', marks: [{ type: 'bold' }], text: 'Ponto-chave: ' },
                  { type: 'text', text: 'Destaque aqui um conceito essencial.' },
                ],
              },
            ],
          },
          { type: 'paragraph' },
        ])
        .run();
    }, 20);
  };

  const toolbar = [
    {
      label: 'Negrito (Ctrl+B)',
      icon: Bold,
      active: editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'Itálico (Ctrl+I)',
      icon: Italic,
      active: editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: 'Tachado',
      icon: Strikethrough,
      active: editor.isActive('strike'),
      run: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      label: 'Código inline',
      icon: Code,
      active: editor.isActive('code'),
      run: () => editor.chain().focus().toggleCode().run(),
    },
    {
      label: 'Parágrafo normal',
      icon: Pilcrow,
      active:
        editor.isActive('paragraph') &&
        !editor.isActive('blockquote') &&
        !editor.isActive('bulletList') &&
        !editor.isActive('orderedList'),
      run: () => editor.chain().focus().setParagraph().run(),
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
      label: 'Lista com marcadores',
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

  const inTable = editor.isActive('table');
  const inCodeBlock = editor.isActive('codeBlock');
  const activeCodeLang =
    (editor.getAttributes('codeBlock')?.language as string | undefined) || 'plaintext';
  const activeBlk = getActiveTopBlock();
  const canMoveUp = Boolean(activeBlk && activeBlk.index > 0);
  const canMoveDown = Boolean(activeBlk && activeBlk.index < editor.state.doc.childCount - 1);

  return (
    <div className="relative rounded-2xl border border-slate-200 bg-white shadow-xs focus-within:border-[#58CC02]">
      {/* Primary formatting & block toolbar */}
      <div className="flex flex-wrap items-center gap-1 rounded-t-2xl border-b border-slate-200 bg-slate-50/90 px-2.5 py-1.5">
        {/* Undo / Redo */}
        <button
          type="button"
          onMouseDown={preventFocusSteal}
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          aria-label="Desfazer"
          title="Desfazer (Ctrl+Z)"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onMouseDown={preventFocusSteal}
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          aria-label="Refazer"
          title="Refazer (Ctrl+Shift+Z)"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
        >
          <Redo2 className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        {toolbar.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.label}
              type="button"
              onMouseDown={preventFocusSteal}
              onClick={t.run}
              aria-label={t.label}
              aria-pressed={t.active}
              title={t.label}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer ${
                t.active
                  ? 'bg-[#58CC02] text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </button>
          );
        })}

        <div className="mx-1 h-5 w-px bg-slate-200" />

        {/* Portaled Radix DropdownMenu for "+ Bloco" — never clipped by overflow! */}
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label="Inserir bloco"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-extrabold text-slate-700 hover:border-[#58CC02] hover:text-[#2E7200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58CC02] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Bloco
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="start"
              sideOffset={6}
              collisionPadding={12}
              className="z-50 w-64 rounded-2xl border border-slate-200 bg-white p-1.5 text-xs font-bold text-slate-700 shadow-xl"
            >
              <DropdownMenu.Item
                onSelect={insertCallout}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Quote className="h-3.5 w-3.5 text-amber-600" /> Destaque / Callout
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openDialog('image')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5 text-emerald-600" /> Imagem (com legenda e alt)
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openDialog('video')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Video className="h-3.5 w-3.5 text-sky-600" /> Vídeo / Aula
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openDialog('audio')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Headphones className="h-3.5 w-3.5 text-indigo-600" /> Áudio / Podcast
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openDialog('material')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5 text-teal-600" /> Material complementar
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openDialog('link')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5 text-indigo-600" /> Link externo
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
              <DropdownMenu.Item
                onSelect={() => openDialog('formula')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Sigma className="h-3.5 w-3.5 text-violet-600" /> Fórmula matemática (KaTeX)
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openDialog('code')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Code2 className="h-3.5 w-3.5 text-slate-700" /> Bloco de código (com linguagem)
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() =>
                  window.setTimeout(() => {
                    editor
                      .chain()
                      .focus()
                      .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                      .run();
                  }, 20)
                }
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Table2 className="h-3.5 w-3.5 text-slate-600" /> Tabela 3×3
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() =>
                  window.setTimeout(() => {
                    editor.chain().focus().setHorizontalRule().run();
                  }, 20)
                }
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-slate-100 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5 text-slate-500" /> Divisor horizontal
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
              <DropdownMenu.Item
                onSelect={() => openDialog('html')}
                className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[#2E7200] outline-none data-[highlighted]:bg-[#58CC02]/10 cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5 text-[#58CC02]" /> Colar / Converter HTML
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        {/* Block manipulation controls */}
        <div
          className="inline-flex items-center gap-0.5"
          role="group"
          aria-label="Ações do bloco atual"
        >
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => moveCurrentBlock(-1)}
            disabled={!canMoveUp}
            aria-label="Mover bloco para cima"
            title="Mover bloco para cima"
            className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => moveCurrentBlock(1)}
            disabled={!canMoveDown}
            aria-label="Mover bloco para baixo"
            title="Mover bloco para baixo"
            className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={duplicateCurrentBlock}
            aria-label="Duplicar bloco atual"
            title="Duplicar bloco atual"
            className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={insertParagraphBelow}
            aria-label="Novo parágrafo abaixo"
            title="Novo parágrafo abaixo do bloco atual"
            className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <CornerDownLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={deleteCurrentBlock}
            aria-label="Excluir bloco atual"
            title="Excluir bloco atual"
            className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Visual vs HTML mode switcher */}
        <div
          className="ml-auto inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5"
          role="group"
          aria-label="Modo do editor"
        >
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'html') applyRawHtmlToVisual(true);
            }}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-extrabold transition cursor-pointer ${
              viewMode === 'visual'
                ? 'bg-[#58CC02] text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Eye className="h-3 w-3" /> Visual
          </button>
          <button
            type="button"
            onClick={switchToHtmlMode}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-extrabold transition cursor-pointer ${
              viewMode === 'html'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileCode2 className="h-3 w-3" /> HTML
          </button>
        </div>
      </div>

      {/* Contextual Code Block bar */}
      {viewMode === 'visual' && inCodeBlock && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200">
          <span className="inline-flex items-center gap-1 text-emerald-400">
            <Code2 className="h-3.5 w-3.5" /> Bloco de código:
          </span>
          <select
            aria-label="Linguagem do bloco de código"
            value={activeCodeLang}
            onChange={(e) =>
              editor
                .chain()
                .focus()
                .updateAttributes('codeBlock', { language: e.target.value })
                .run()
            }
            className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-100 focus:border-[#58CC02] focus:outline-none"
          >
            {CODE_LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={insertParagraphBelow}
            className="ml-auto inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <CornerDownLeft className="h-3 w-3" /> Sair do código (novo parágrafo)
          </button>
        </div>
      )}

      {/* Contextual Table editing bar */}
      {viewMode === 'visual' && inTable && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-sky-50/70 px-3 py-1.5 text-[11px] font-bold text-sky-900">
          <span className="inline-flex items-center gap-1 text-sky-700">
            <Table2 className="h-3.5 w-3.5" /> Tabela:
          </span>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-0.5 hover:bg-sky-100 cursor-pointer"
          >
            <Rows3 className="h-3 w-3" /> + Linha
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-0.5 hover:bg-sky-100 cursor-pointer"
          >
            - Linha
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-0.5 hover:bg-sky-100 cursor-pointer"
          >
            <Columns3 className="h-3 w-3" /> + Coluna
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => editor.chain().focus().deleteColumn().run()}
            className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-0.5 hover:bg-sky-100 cursor-pointer"
          >
            - Coluna
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="ml-auto inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-0.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" /> Excluir tabela
          </button>
        </div>
      )}

      {viewMode === 'html' ? (
        <div className="space-y-3 rounded-b-2xl bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-300">
              Cole ou edite código HTML abaixo. Tags inseguras (como &lt;script&gt;) são removidas
              automaticamente.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHtmlPreview((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                {showHtmlPreview ? 'Ocultar prévia' : 'Mostrar prévia'}
              </button>
              <button
                type="button"
                onClick={() => applyRawHtmlToVisual(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#58CC02] px-3.5 text-xs font-extrabold text-white hover:bg-[#4cb402] cursor-pointer"
              >
                Converter para Visual
              </button>
            </div>
          </div>

          <div
            className={`grid gap-3 ${showHtmlPreview ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}
          >
            <textarea
              aria-label="Código HTML da lição"
              rows={14}
              value={rawHtml}
              onChange={(e) => handleRawHtmlChange(e.target.value)}
              placeholder="<h2>Título da seção</h2>&#10;<p>Escreva seu parágrafo com <strong>negrito</strong> e <em>itálico</em>.</p>&#10;<ul>&#10;  <li>Primeiro item</li>&#10;  <li>Segundo item</li>&#10;</ul>"
              className="min-h-[300px] w-full rounded-xl border border-slate-700 bg-slate-900 p-3.5 font-mono text-xs leading-relaxed text-emerald-100 placeholder:text-slate-500 focus:border-[#58CC02] focus:outline-none"
              spellCheck={false}
            />
            {showHtmlPreview && (
              <div className="min-h-[300px] max-h-[420px] overflow-y-auto rounded-xl border border-slate-700 bg-white p-4">
                <p className="mb-2 border-b border-slate-100 pb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Pré-visualização convertida em tempo real
                </p>
                {sanitizeLessonHtml(rawHtml) ? (
                  <MathText text={sanitizeLessonHtml(rawHtml)} asHtml />
                ) : (
                  <p className="text-xs font-semibold text-slate-400">
                    Cole código HTML ao lado para visualizar o resultado convertido aqui.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          className="min-h-[320px] cursor-text rounded-b-2xl"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              editor.commands.focus('end');
            }
          }}
        >
          <EditorContent editor={editor} />
        </div>
      )}

      {/* Block Insert Modal (replaces window.prompt) */}
      <Dialog.Root open={dialogKind !== null} onOpenChange={(o) => !o && closeDialog()}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs" />
          <Dialog.Content
            className={`fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[94vw] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl ${
              dialogKind === 'html' ? 'max-w-2xl' : 'max-w-lg'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <Dialog.Title className="text-base font-black text-slate-900">
                {dialogKind === 'image' && 'Inserir imagem'}
                {dialogKind === 'video' && 'Inserir vídeo / aula'}
                {dialogKind === 'audio' && 'Inserir áudio / podcast'}
                {dialogKind === 'material' && 'Inserir material complementar'}
                {dialogKind === 'link' && 'Inserir link externo'}
                {dialogKind === 'formula' && 'Inserir fórmula matemática (KaTeX)'}
                {dialogKind === 'code' && 'Inserir bloco de código'}
                {dialogKind === 'html' && 'Colar e converter código HTML'}
              </Dialog.Title>
              <button
                type="button"
                onClick={closeDialog}
                aria-label="Fechar"
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {(dialogKind === 'image' ||
                dialogKind === 'video' ||
                dialogKind === 'audio' ||
                dialogKind === 'material' ||
                dialogKind === 'link') && (
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    URL (https://...)
                  </span>
                  <Input
                    type="url"
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    placeholder="https://..."
                    autoFocus
                  />
                </label>
              )}

              {dialogKind === 'image' && (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Texto alternativo (acessibilidade)
                    </span>
                    <Input
                      value={formAlt}
                      onChange={(e) => setFormAlt(e.target.value)}
                      placeholder="Descreva o conteúdo da imagem para leitores de tela"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Legenda (opcional)
                    </span>
                    <Input
                      value={formCaption}
                      onChange={(e) => setFormCaption(e.target.value)}
                      placeholder="Ex.: Figura 1 — Fluxo do processo"
                    />
                  </label>
                  <div className="space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Tamanho de exibição
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'sm', label: 'Pequena' },
                          { id: 'md', label: 'Média' },
                          { id: 'lg', label: 'Grande' },
                          { id: 'full', label: 'Total' },
                        ] as const
                      ).map((sz) => (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => setFormImageSize(sz.id)}
                          className={`rounded-xl border py-1.5 text-xs font-bold cursor-pointer ${
                            formImageSize === sz.id
                              ? 'border-[#58CC02] bg-[#58CC02]/10 text-[#2E7200]'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {(dialogKind === 'video' ||
                dialogKind === 'audio' ||
                dialogKind === 'material' ||
                dialogKind === 'link') && (
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    {dialogKind === 'link' ? 'Texto do link' : 'Título'}
                  </span>
                  <Input
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={
                      dialogKind === 'video'
                        ? 'Ex.: Aula 01 — Demonstração prática'
                        : dialogKind === 'material'
                          ? 'Ex.: Apostila em PDF (Unidade 1)'
                          : 'Título de exibição'
                    }
                  />
                </label>
              )}

              {dialogKind === 'video' && (
                <label className="block space-y-1">
                  <span className="text-xs font-extrabold uppercase text-slate-600">
                    Descrição (opcional)
                  </span>
                  <Input
                    value={formCaption}
                    onChange={(e) => setFormCaption(e.target.value)}
                    placeholder="Breve contexto do que observar no vídeo"
                  />
                </label>
              )}

              {dialogKind === 'formula' && (
                <>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormFormulaDisplay('block')}
                      className={`flex-1 rounded-xl border py-1.5 text-xs font-bold cursor-pointer ${
                        formFormulaDisplay === 'block'
                          ? 'border-[#58CC02] bg-[#58CC02]/10 text-[#2E7200]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Bloco centralizado ($$...$$)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormFormulaDisplay('inline')}
                      className={`flex-1 rounded-xl border py-1.5 text-xs font-bold cursor-pointer ${
                        formFormulaDisplay === 'inline'
                          ? 'border-[#58CC02] bg-[#58CC02]/10 text-[#2E7200]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Na linha ($...$)
                    </button>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Expressão LaTeX
                    </span>
                    <textarea
                      rows={3}
                      value={formFormula}
                      onChange={(e) => setFormFormula(e.target.value)}
                      className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm focus:border-[#58CC02] focus:outline-none"
                      autoFocus
                    />
                  </label>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="mb-2 text-[11px] font-extrabold uppercase text-slate-400">
                      Pré-visualização em tempo real
                    </p>
                    {formulaPreview.error ? (
                      <p className="text-xs font-bold text-rose-600">{formulaPreview.error}</p>
                    ) : (
                      <div
                        className="overflow-x-auto text-center text-slate-900"
                        dangerouslySetInnerHTML={{ __html: formulaPreview.html }}
                      />
                    )}
                  </div>
                </>
              )}

              {dialogKind === 'code' && (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Linguagem
                    </span>
                    <select
                      value={formCodeLang}
                      onChange={(e) => setFormCodeLang(e.target.value)}
                      className="min-h-10 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
                    >
                      {CODE_LANGUAGES.map((l) => (
                        <option key={l.value} value={l.value}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Código
                    </span>
                    <textarea
                      rows={6}
                      value={formCodeBody}
                      onChange={(e) => setFormCodeBody(e.target.value)}
                      placeholder="def exemplo(x):&#10;    return x * 2"
                      className="w-full rounded-2xl border-2 border-slate-200 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-[#58CC02] focus:outline-none"
                      autoFocus
                    />
                  </label>
                </>
              )}

              {dialogKind === 'html' && (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold uppercase text-slate-600">
                      Cole seu código HTML
                    </span>
                    <textarea
                      rows={7}
                      value={formHtmlSnippet}
                      onChange={(e) => setFormHtmlSnippet(e.target.value)}
                      placeholder="<h2>Conceito Principal</h2>&#10;<p>Texto explicativo com <strong>destaque</strong>.</p>&#10;<ul><li>Ponto 1</li><li>Ponto 2</li></ul>"
                      className="w-full rounded-2xl border-2 border-slate-200 bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-emerald-100 placeholder:text-slate-500 focus:border-[#58CC02] focus:outline-none"
                      spellCheck={false}
                      autoFocus
                    />
                  </label>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="mb-2 text-[11px] font-extrabold uppercase text-slate-400">
                      Pré-visualização convertida
                    </p>
                    <div className="max-h-48 overflow-y-auto rounded-xl bg-white p-3">
                      {sanitizeLessonHtml(formHtmlSnippet) ? (
                        <MathText text={sanitizeLessonHtml(formHtmlSnippet)} asHtml />
                      ) : (
                        <p className="text-xs font-semibold text-slate-400">
                          A pré-visualização aparecerá aqui assim que você colar o HTML.
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}

              {formError && (
                <p role="alert" className="text-xs font-bold text-rose-600">
                  {formError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={closeDialog}>
                  Cancelar
                </Button>
                {dialogKind === 'html' ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleConvertHtmlSnippet('replace')}
                    >
                      Substituir conteúdo todo
                    </Button>
                    <Button
                      variant="brand"
                      size="sm"
                      onClick={() => handleConvertHtmlSnippet('insert')}
                    >
                      Converter e inserir no cursor
                    </Button>
                  </>
                ) : (
                  <Button variant="brand" size="sm" onClick={submitDialog}>
                    Inserir bloco
                  </Button>
                )}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

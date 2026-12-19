import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Search } from 'lucide-react';
import type { GeneratedFile, ProjectFileCategory } from '../core/types';
import { downloadTextFile } from '../utils/download';
import { copyTextToClipboard } from '../utils/clipboard';

interface CodeExplorerViewProps {
  files: GeneratedFile[];
}

const CATEGORY_LABELS: { id: 'all' | ProjectFileCategory; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'java', label: 'Java' },
  { id: 'config', label: 'Gradle' },
  { id: 'res', label: 'XML' },
  { id: 'scripts', label: 'Скрипты' },
  { id: 'profiles', label: 'Профили' },
  { id: 'docs', label: 'Доки' },
];

export function CodeExplorerView({ files }: CodeExplorerViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | ProjectFileCategory>('all');
  const [selectedPath, setSelectedPath] = useState<string>(
    files.find((f) => f.path.endsWith('UniversalVpnService.java'))?.path || files[0]?.path || '',
  );
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((file) => {
      if (category !== 'all' && file.category !== category) return false;
      if (!q) return true;
      return file.path.toLowerCase().includes(q) || file.description.toLowerCase().includes(q);
    });
  }, [files, search, category]);

  const activeFile = useMemo(
    () =>
      filteredFiles.find((f) => f.path === selectedPath) ||
      files.find((f) => f.path === selectedPath) ||
      filteredFiles[0] ||
      files[0],
    [files, filteredFiles, selectedPath],
  );

  const lines = useMemo(() => (activeFile ? activeFile.content.split('\n') : []), [activeFile]);

  async function handleCopy() {
    if (!activeFile) return;
    const didCopy = await copyTextToClipboard(activeFile.content);
    if (!didCopy) {
      setCopied(false);
      setCopyError('Не удалось скопировать файл. Скачайте его или выделите текст вручную.');
      return;
    }
    setCopyError(null);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  function handleDownload() {
    if (!activeFile) return;
    const baseName = activeFile.path.split('/').pop() || 'file.txt';
    downloadTextFile(baseName, activeFile.content);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 border-b border-[#1E212A] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F9FAFB] md:text-3xl">
            Исходный код Android 4.4.4 проекта
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#9CA3AF]">
            Полный проект на Java 7 / Gradle 6.7.1 / API 19 с интерфейсом в стиле Happ на нативных XML drawable.
          </p>
        </div>
        <span className="text-xs text-[#8B93A4] tabular-nums shrink-0">
          Файлов в проекте: {files.length}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        {/* Sidebar file list */}
        <aside className="min-w-0 overflow-hidden rounded-2xl border border-[#23262F] bg-[#14161B]">
          <div className="space-y-3 border-b border-[#23262F] p-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Найти файл..."
                aria-label="Поиск файла в проекте"
                className="h-9 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] pr-2.5 pl-8 text-xs text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#2F7CF6] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {CATEGORY_LABELS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    category === cat.id
                      ? 'bg-[#2F7CF6] text-white'
                      : 'bg-[#1B1E26] text-[#8B93A4] hover:text-[#F3F4F6]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <ul className="code-scroll max-h-[540px] divide-y divide-[#1D2028] overflow-y-auto">
            {filteredFiles.length === 0 ? (
              <li className="px-3 py-6 text-center text-xs text-[#6B7280]">
                Файлы не найдены
              </li>
            ) : (
              filteredFiles.map((file) => {
                const isActive = activeFile?.path === file.path;
                const fileName = file.path.split('/').pop() || file.path;
                const dir = file.path.includes('/')
                  ? file.path.slice(0, file.path.lastIndexOf('/'))
                  : '';
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors ${
                        isActive ? 'bg-[#162338] text-[#60A5FA]' : 'text-[#E5E7EB] hover:bg-[#1B1E26]'
                      }`}
                    >
                      <FileCode2
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-[#60A5FA]' : 'text-[#6B7280]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-xs font-medium">
                          {fileName}
                        </span>
                        {dir && (
                          <span className="block truncate text-[11px] text-[#6B7280]">
                            {dir}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </aside>

        {/* Code viewer */}
        {activeFile && (
          <section className="min-w-0 overflow-hidden rounded-2xl border border-[#23262F] bg-[#14161B]">
            <div className="flex flex-col gap-3 border-b border-[#23262F] bg-[#181B22] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-semibold text-[#F9FAFB]">
                  {activeFile.path}
                </div>
                <div className="mt-0.5 text-xs text-[#8B93A4]">
                  {activeFile.description} ·{' '}
                  <span className="tabular-nums">{lines.length} строк</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#2C313E] bg-[#1B1E26] px-3 py-1.5 text-xs font-medium text-[#E5E7EB] hover:bg-[#232733] whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
                      Скопировано
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Копировать
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#2C313E] bg-[#1B1E26] px-3 py-1.5 text-xs font-medium text-[#E5E7EB] hover:bg-[#232733] whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Скачать файл
                </button>
              </div>
            </div>
            {copyError && (
              <p role="alert" className="border-b border-[#23262F] bg-[#2B1215] px-4 py-2 text-xs text-[#FCA5A5]">
                {copyError}
              </p>
            )}

            <div className="code-scroll max-h-[600px] overflow-auto bg-[#0E1015] p-4">
              <table className="w-full border-collapse font-mono text-xs leading-5">
                <tbody>
                  {lines.map((line, idx) => (
                    <tr key={idx}>
                      <td className="w-10 select-none pr-4 text-right align-top text-[#4B5563] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre text-[#E2E8F0]">{line || ' '}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

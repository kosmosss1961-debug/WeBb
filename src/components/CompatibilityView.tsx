import { useDeferredValue, useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { VpnProfile } from '../core/types';
import {
  PROTOCOL_LABELS,
  PROTOCOL_SUPPORT_MATRIX,
  SAMPLE_CONFIGS,
  analyzeKitKatCompatibility,
  exportProfileConfig,
  parseVpnInput,
} from '../core/vpnParser';
import { downloadTextFile } from '../utils/download';
import { copyTextToClipboard } from '../utils/clipboard';
import { SeverityLabel } from './SeverityLabel';

const MAX_CONFIG_CHARS = 2 * 1024 * 1024;

interface CompatibilityViewProps {
  profiles: VpnProfile[];
  selectedProfileId: string | null;
  onSelectProfile: (id: string) => void;
}

export function CompatibilityView({
  profiles,
  selectedProfileId,
  onSelectProfile,
}: CompatibilityViewProps) {
  const [mode, setMode] = useState<'saved' | 'paste'>(profiles.length > 0 ? 'saved' : 'paste');
  const [adhocInput, setAdhocInput] = useState(SAMPLE_CONFIGS[0].raw);
  const [inputError, setInputError] = useState<string | null>(null);
  const deferredAdhocInput = useDeferredValue(adhocInput);
  const [copiedExport, setCopiedExport] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const activeSaved = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) || profiles[0] || null,
    [profiles, selectedProfileId],
  );

  const auditResult = useMemo(() => {
    if (mode === 'saved' && activeSaved) {
      return {
        profile: activeSaved,
        error: null,
        checks: analyzeKitKatCompatibility(activeSaved),
      };
    }
    if (mode === 'paste' && inputError) {
      return { profile: null, error: inputError, checks: [] };
    }
    return parseVpnInput(deferredAdhocInput, 'Проверка');
  }, [mode, activeSaved, deferredAdhocInput, inputError]);

  const exported = useMemo(
    () => (auditResult.profile ? exportProfileConfig(auditResult.profile) : null),
    [auditResult.profile],
  );

  async function handleCopyExport() {
    if (!exported) return;
    const didCopy = await copyTextToClipboard(exported.content);
    if (!didCopy) {
      setCopiedExport(false);
      setCopyError('Не удалось скопировать конфигурацию. Скачайте её или выделите текст вручную.');
      return;
    }
    setCopyError(null);
    setCopiedExport(true);
    window.setTimeout(() => setCopiedExport(false), 1500);
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-[#1E212A] pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F9FAFB] md:text-3xl">
          Диагностика совместимости Android 4.4.4
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-[#9CA3AF]">
          Проверяйте конкретные ограничения Android 4.4.4 KitKat (API 19): отсутствие kernel WireGuard,
          отключённый по умолчанию TLS 1.2 в OpenSSL 1.0.1e, истёкший корневой сертификат DST Root CA X3,
          шифры и формат ключей.
        </p>
      </div>

      {/* Analyzer panel */}
      <section className="rounded-2xl border border-[#23262F] bg-[#14161B] p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-[#23262F] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-xl border border-[#23262F] bg-[#0E1015] p-1 self-start">
            <button
              type="button"
              onClick={() => setMode('saved')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'saved'
                  ? 'bg-[#232733] text-[#F9FAFB]'
                  : 'text-[#8B93A4] hover:text-[#E5E7EB]'
              }`}
            >
              Из профилей ({profiles.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('paste')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'paste'
                  ? 'bg-[#232733] text-[#F9FAFB]'
                  : 'text-[#8B93A4] hover:text-[#E5E7EB]'
              }`}
            >
              Вставить для проверки
            </button>
          </div>

          {mode === 'saved' && profiles.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="audit-profile-select" className="text-xs font-medium text-[#9CA3AF] whitespace-nowrap">
                Профиль:
              </label>
              <select
                id="audit-profile-select"
                value={activeSaved?.id || ''}
                onChange={(e) => onSelectProfile(e.target.value)}
                className="h-9 min-w-0 rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-2.5 text-sm text-[#F3F4F6] focus:border-[#2F7CF6] focus:outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({PROTOCOL_LABELS[p.protocol]})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {copyError && (
          <p role="alert" className="mt-3 rounded-lg border border-[#7F1D1D] bg-[#2B1215] px-3 py-2 text-xs text-[#FCA5A5]">
            {copyError}
          </p>
        )}

        {mode === 'paste' && (
          <div className="mt-4 space-y-2">
            <label htmlFor="adhoc-config" className="block text-xs font-medium text-[#CBD5E1]">
              Конфигурация для мгновенного анализа
            </label>
            <textarea
              id="adhoc-config"
              rows={5}
              maxLength={MAX_CONFIG_CHARS}
              value={adhocInput}
              onChange={(e) => {
                const next = e.target.value;
                if (next.length > MAX_CONFIG_CHARS) {
                  setInputError('Конфигурация слишком большая. Максимальный размер — 2 МБ.');
                  return;
                }
                setInputError(null);
                setAdhocInput(next);
              }}
              className="w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-[#E5E7EB] focus:border-[#2F7CF6] focus:outline-none"
            />
            <div className="flex flex-wrap gap-3 text-xs">
              {SAMPLE_CONFIGS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setInputError(null);
                    setAdhocInput(s.raw);
                  }}
                  className="font-medium text-[#60A5FA] hover:underline whitespace-nowrap"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'saved' && !activeSaved ? (
          <p className="mt-6 text-sm text-[#8B93A4]">
            Нет сохранённых профилей. Переключитесь на «Вставить для проверки» или добавьте профиль во вкладке «Профили».
          </p>
        ) : auditResult.error ? (
          <div role="alert" className="mt-4 rounded-xl border border-[#7F1D1D] bg-[#2B1215] px-4 py-3 text-sm text-[#FCA5A5]">
            {auditResult.error}
          </div>
        ) : auditResult.profile ? (
          <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {/* Checks list */}
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-[#8B93A4]">
                <span className="font-semibold text-[#F9FAFB]">{PROTOCOL_LABELS[auditResult.profile.protocol]}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono break-all">{auditResult.profile.server}:{auditResult.profile.port}</span>
                <span aria-hidden="true">·</span>
                <span>Транспорт: {auditResult.profile.transport.toUpperCase()}</span>
              </div>

              <div className="divide-y divide-[#23262F] border-t border-b border-[#23262F]">
                {auditResult.checks.map((check) => (
                  <div key={check.id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-sm font-medium text-[#F3F4F6]">{check.title}</span>
                      <SeverityLabel
                        severity={check.severity}
                        text={
                          check.severity === 'ok'
                            ? 'Норма'
                            : check.severity === 'warning'
                              ? 'Нужен патч'
                              : 'Ошибка'
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">{check.detail}</p>
                    {check.recommendation && (
                      <p className="mt-1 text-xs leading-relaxed text-[#E5E7EB]">
                        Рекомендация: <span className="text-[#9CA3AF]">{check.recommendation}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Generated config output */}
            {exported && (
              <div className="flex min-w-0 flex-col">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="truncate font-mono text-xs font-medium text-[#CBD5E1]">
                    {exported.filename}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyExport}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C313E] bg-[#1B1E26] px-2.5 py-1 text-xs font-medium text-[#E5E7EB] hover:bg-[#232733] whitespace-nowrap"
                    >
                      {copiedExport ? (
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
                      onClick={() => downloadTextFile(exported.filename, exported.content)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C313E] bg-[#1B1E26] px-2.5 py-1 text-xs font-medium text-[#E5E7EB] hover:bg-[#232733] whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Скачать
                    </button>
                  </div>
                </div>
                <pre className="code-scroll max-h-[360px] flex-1 overflow-auto rounded-xl border border-[#23262F] bg-[#0E1015] p-3.5 font-mono text-xs leading-relaxed text-[#D1D5DB]">
                  {exported.content}
                </pre>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Protocol support matrix */}
      <section>
        <h2 className="font-display text-lg font-semibold text-[#F9FAFB]">
          Матрица поддержки протоколов на Android 4.4.4 (API 19)
        </h2>
        <p className="mt-1 text-sm text-[#8B93A4]">
          Реальные технические требования для запуска каждого протокола на устройствах с ядром Linux 3.4 / 3.10.
        </p>

        <div className="mt-4 overflow-hidden rounded-2xl border border-[#23262F] bg-[#14161B]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#23262F] bg-[#181B22] text-xs font-medium text-[#8B93A4]">
                  <th className="px-4 py-3">Протокол</th>
                  <th className="px-4 py-3">Статус</th>
                  <th className="px-4 py-3">Нативный движок</th>
                  <th className="px-4 py-3">Ядро и TLS</th>
                  <th className="px-4 py-3 text-right">ОЗУ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23262F]">
                {PROTOCOL_SUPPORT_MATRIX.map((item) => (
                  <tr key={item.protocol} className="align-top transition-colors hover:bg-[#1A1D24]">
                    <td className="px-4 py-3 font-medium text-[#F3F4F6] whitespace-nowrap">
                      {item.label}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <SeverityLabel
                        severity={item.api19Status}
                        text={
                          item.api19Status === 'ok'
                            ? 'Нативно'
                            : item.api19Status === 'error'
                              ? 'Не подключается'
                              : 'С условиями'
                        }
                      />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#CBD5E1]">
                      {item.engineBinary}
                    </td>
                    <td className="px-4 py-3 text-xs leading-relaxed text-[#9CA3AF]">
                      <div>{item.kernelNote}</div>
                      <div className="mt-1 text-[#6B7280]">{item.tlsNote}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#CBD5E1] tabular-nums whitespace-nowrap">
                      {item.ramEstimateMb}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

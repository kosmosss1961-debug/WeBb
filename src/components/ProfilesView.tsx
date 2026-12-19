import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileUp,
  Plus,
  Search,
  Server,
  Shield,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { AndroidBuildConfig, VpnProfile, VpnProtocol } from '../core/types';
import {
  PROTOCOL_LABELS,
  SAMPLE_CONFIGS,
  analyzeKitKatCompatibility,
  exportProfileConfig,
  parseVpnInput,
} from '../core/vpnParser';
import { downloadTextFile } from '../utils/download';
import { copyTextToClipboard } from '../utils/clipboard';
import { SeverityLabel } from './SeverityLabel';

interface ProfilesViewProps {
  profiles: VpnProfile[];
  selectedProfileId: string | null;
  buildConfig: AndroidBuildConfig;
  fileCount: number;
  isExporting: boolean;
  onSelectProfile: (id: string) => void;
  onAddProfile: (profile: VpnProfile) => void;
  onDeleteProfile: (id: string) => void;
  onInspectProfile: (id: string) => void;
  onDownloadZip: () => void;
  onOpenBuildSettings: () => void;
}

type ProtocolFilter = 'all' | VpnProtocol;

const MAX_CONFIG_SIZE_BYTES = 2 * 1024 * 1024;

const SHORT_PROTO: Record<VpnProtocol, string> = {
  openvpn: 'OVPN',
  shadowsocks: 'SS',
  socks5: 'S5',
  wireguard: 'WG',
  vless: 'VL',
  trojan: 'TR',
  vmess: 'VM',
  l2tp_ipsec: 'L2',
};

export function ProfilesView({
  profiles,
  selectedProfileId,
  buildConfig,
  fileCount,
  isExporting,
  onSelectProfile,
  onAddProfile,
  onDeleteProfile,
  onInspectProfile,
  onDownloadZip,
  onOpenBuildSettings,
}: ProfilesViewProps) {
  const [search, setSearch] = useState('');
  const [protocolFilter, setProtocolFilter] = useState<ProtocolFilter>('all');
  const [showEditor, setShowEditor] = useState(profiles.length === 0);
  const [editorMode, setEditorMode] = useState<'import' | 'l2tp'>('import');

  // Import state
  const [customName, setCustomName] = useState('');
  const [rawInput, setRawInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Manual L2TP/IPsec state
  const [l2tpName, setL2tpName] = useState('');
  const [l2tpServer, setL2tpServer] = useState('');
  const [l2tpPsk, setL2tpPsk] = useState('');
  const [l2tpUser, setL2tpUser] = useState('');
  const [l2tpPass, setL2tpPass] = useState('');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) || profiles[0] || null,
    [profiles, selectedProfileId],
  );

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (protocolFilter !== 'all' && p.protocol !== protocolFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.server.toLowerCase().includes(q) ||
        PROTOCOL_LABELS[p.protocol].toLowerCase().includes(q)
      );
    });
  }, [profiles, search, protocolFilter]);

  const filterButtons: { id: ProtocolFilter; label: string }[] = [
    { id: 'all', label: 'Все' },
    { id: 'openvpn', label: 'OpenVPN' },
    { id: 'shadowsocks', label: 'Shadowsocks' },
    { id: 'wireguard', label: 'WireGuard' },
    { id: 'vless', label: 'VLESS' },
    { id: 'trojan', label: 'Trojan' },
    { id: 'vmess', label: 'VMess' },
    { id: 'socks5', label: 'SOCKS5' },
    { id: 'l2tp_ipsec', label: 'L2TP/IPsec' },
  ];

  function handleParseAndAdd(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (rawInput.length > MAX_CONFIG_SIZE_BYTES) {
      setFormError('Конфигурация слишком большая. Максимальный размер — 2 МБ.');
      return;
    }
    const res = parseVpnInput(rawInput, customName);
    if (!res.profile) {
      setFormError(res.error || 'Не удалось разобрать конфигурацию.');
      return;
    }
    onAddProfile(res.profile);
    setCustomName('');
    setRawInput('');
    setFormError(null);
    setShowEditor(false);
  }

  function handleAddL2tp(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!l2tpServer.trim()) {
      setFormError('Укажите адрес сервера L2TP/IPsec.');
      return;
    }
    if (!l2tpPsk.trim()) {
      setFormError('Укажите общий ключ IPsec PSK.');
      return;
    }
    const profile: VpnProfile = {
      id: `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: l2tpName.trim() || `L2TP ${l2tpServer.trim()}`,
      protocol: 'l2tp_ipsec',
      server: l2tpServer.trim(),
      port: 1701,
      transport: 'ipsec',
      ipsecPsk: l2tpPsk.trim(),
      username: l2tpUser.trim(),
      password: l2tpPass.trim(),
      rawConfig: `L2TP/IPsec PSK\nserver=${l2tpServer.trim()}\npsk=${l2tpPsk.trim()}\nuser=${l2tpUser.trim()}`,
      sourceKind: 'imported',
      createdAt: new Date().toISOString(),
    };
    if (analyzeKitKatCompatibility(profile).some((check) => check.id === 'invalid-host')) {
      setFormError('Укажите корректный IPv4-, IPv6-адрес или домен без пробелов.');
      return;
    }
    onAddProfile(profile);
    setL2tpName('');
    setL2tpServer('');
    setL2tpPsk('');
    setL2tpUser('');
    setL2tpPass('');
    setShowEditor(false);
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    if (file.size > MAX_CONFIG_SIZE_BYTES) {
      setFormError('Файл слишком большой. Максимальный размер конфигурации — 2 МБ.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content) {
        setFormError('Файл пуст или не удалось прочитать его как текст.');
        return;
      }
      setRawInput(content);
      if (!customName.trim()) {
        setCustomName(file.name.replace(/\.(ovpn|conf|txt)$/i, ''));
      }
      setFormError(null);
    };
    reader.onerror = () => {
      setFormError('Не удалось прочитать файл. Попробуйте выбрать его ещё раз.');
    };
    reader.onabort = () => {
      setFormError('Чтение файла было отменено. Попробуйте ещё раз.');
    };
    try {
      reader.readAsText(file);
    } catch {
      setFormError('Не удалось открыть файл. Проверьте формат и попробуйте ещё раз.');
    }
  }

  async function handleCopyConfig(profile: VpnProfile) {
    const exported = exportProfileConfig(profile);
    const copied = await copyTextToClipboard(exported.content);
    if (!copied) {
      setCopiedId(null);
      setCopyError('Не удалось скопировать конфигурацию. Используйте кнопку скачивания файла.');
      return;
    }
    setCopyError(null);
    setCopiedId(profile.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === profile.id ? null : prev)), 1500);
  }

  function handleDownloadConfig(profile: VpnProfile) {
    const exported = exportProfileConfig(profile);
    downloadTextFile(exported.filename, exported.content);
  }

  function summarizeCompatibility(profile: VpnProfile) {
    const checks = analyzeKitKatCompatibility(profile);
    const errors = checks.filter((c) => c.severity === 'error').length;
    const warnings = checks.filter((c) => c.severity === 'warning').length;
    if (errors > 0) return { severity: 'error' as const, text: `Ошибок: ${errors}` };
    if (warnings > 0) return { severity: 'warning' as const, text: `Нюансов: ${warnings}` };
    return { severity: 'ok' as const, text: 'Совместим' };
  }

  const activeSummary = activeProfile ? summarizeCompatibility(activeProfile) : null;

  return (
    <div className="space-y-6">
      {profiles.length > 0 && (
        <p role="note" className="rounded-xl border border-[#7F1D1D] bg-[#2B1215] px-4 py-3 text-xs leading-relaxed text-[#FCA5A5]">
          Экспорт ZIP включает все профили, в том числе пароли и ключи, в незашифрованный проект и APK. Не публикуйте архив с реальными учётными данными.
        </p>
      )}

      {/* Happ-inspired Hero Split: Center Circular Action Hub + Active Node List */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-stretch">
        {/* Left: Happ-style dark circular action card */}
        <section
          aria-label="Активный профиль и экспорт проекта"
          className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#23262F] bg-[#14161B] p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-lg font-bold tracking-tight text-[#F9FAFB]">
              {buildConfig.appName}
            </h1>
            <button
              type="button"
              onClick={onOpenBuildSettings}
              aria-label="Открыть настройки сборки APK"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#262A34] bg-[#1B1E26] text-[#9CA3AF] transition-colors hover:border-[#3A4152] hover:text-[#F9FAFB]"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Iconic Happ circular center button (executes a real action — zero fake connection!) */}
          <div className="my-8 flex flex-col items-center text-center">
            <button
              type="button"
              onClick={activeProfile ? onDownloadZip : () => setShowEditor(true)}
              disabled={isExporting}
              className={`group relative flex h-40 w-40 flex-col items-center justify-center rounded-full border transition-all duration-200 focus-visible:ring-2 focus-visible:ring-[#2F7CF6] focus-visible:outline-none disabled:opacity-60 ${
                activeProfile
                  ? 'border-[#2F7CF6]/55 bg-[#111927] text-[#F9FAFB] shadow-[0_0_0_10px_rgba(47,124,246,0.08)] hover:border-[#2F7CF6] hover:bg-[#132036] hover:shadow-[0_0_0_14px_rgba(47,124,246,0.12)]'
                  : 'border-[#2D323E] bg-[#191C23] text-[#E5E7EB] shadow-[0_0_0_10px_rgba(255,255,255,0.03)] hover:border-[#2F7CF6]/60 hover:bg-[#161D2A]'
              }`}
            >
              {activeProfile ? (
                <>
                  <Download
                    className="h-10 w-10 text-[#4B91FF] transition-transform duration-200 group-hover:scale-105"
                    aria-hidden="true"
                  />
                  <span className="mt-2.5 text-xs font-semibold text-[#E5E7EB]">
                    {isExporting ? 'Сборка ZIP...' : 'Скачать ZIP'}
                  </span>
                </>
              ) : (
                <>
                  <Plus
                    className="h-10 w-10 text-[#9CA3AF] transition-colors duration-200 group-hover:text-[#4B91FF]"
                    aria-hidden="true"
                  />
                  <span className="mt-2.5 text-xs font-semibold text-[#D1D5DB]">
                    Добавить профиль
                  </span>
                </>
              )}
            </button>

            <div className="mt-6 max-w-full">
              <div className="truncate font-display text-base font-semibold text-[#F9FAFB]">
                {activeProfile ? activeProfile.name : 'Нет выбранного узла'}
              </div>
              <div className="mt-1 truncate font-mono text-xs text-[#8B93A4]">
                {activeProfile
                  ? `${PROTOCOL_LABELS[activeProfile.protocol]} · ${activeProfile.server}:${activeProfile.port}`
                  : 'Импортируйте конфиг под Android 4.4.4'}
              </div>
              {activeSummary && (
                <div className="mt-2.5 flex justify-center">
                  <SeverityLabel severity={activeSummary.severity} text={activeSummary.text} />
                </div>
              )}
            </div>
          </div>

          {/* Bottom compact Happ-style summary strip */}
          <div className="grid grid-cols-2 divide-x divide-[#23262F] border-t border-[#23262F] pt-4 text-xs">
            <div className="pr-3">
              <div className="text-[#6B7280]">Платформа</div>
              <div className="mt-0.5 font-mono font-medium text-[#E5E7EB] tabular-nums">
                API {buildConfig.minSdkVersion} · {buildConfig.targetAbi}
              </div>
            </div>
            <div className="pl-3 text-right">
              <div className="text-[#6B7280]">В проекте</div>
              <div className="mt-0.5 font-mono font-medium text-[#E5E7EB] tabular-nums">
                {profiles.length} проф. · {fileCount} ф.
              </div>
            </div>
          </div>
        </section>

        {/* Right: Happ-style server selector & profile manager */}
        <section
          aria-label="Список серверов и конфигураций"
          className="flex min-w-0 flex-col rounded-2xl border border-[#23262F] bg-[#14161B] p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-[#F9FAFB]">
                Серверы и конфигурации
              </h2>
              <p className="mt-0.5 text-xs text-[#8B93A4]">
                Нажмите на узел, чтобы выбрать его для экспорта в APK-проект Android 4.4.4.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowEditor((v) => !v);
                setFormError(null);
              }}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#2F7CF6] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1F6BE3] whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {showEditor ? (
                <>
                  <X className="h-4 w-4" aria-hidden="true" />
                  Закрыть форму
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Добавить профиль
                </>
              )}
            </button>
          </div>

          {/* Search & segmented protocol filter */}
          <div className="mt-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="relative w-full xl:max-w-[260px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6B7280]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск сервера..."
                aria-label="Поиск профилей VPN"
                className="h-10 w-full rounded-xl border border-[#262A34] bg-[#0E1015] pr-3 pl-9 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#2F7CF6] focus:outline-none"
              />
            </div>

            <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-[#0E1015] p-1 border border-[#20232C] sm:flex-wrap">
              {filterButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setProtocolFilter(btn.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    protocolFilter === btn.id
                      ? 'bg-[#232733] text-[#F9FAFB]'
                      : 'text-[#8B93A4] hover:text-[#E5E7EB]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          {copyError && (
            <div role="alert" className="mt-3 rounded-lg border border-[#7F1D1D] bg-[#2B1215] px-3 py-2 text-xs text-[#FCA5A5]">
              {copyError}
            </div>
          )}

          {/* Happ-style dark server node rows */}
          <div className="mt-4 flex-1">
            {filteredProfiles.length === 0 ? (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-[#2A2F3B] bg-[#0E1015] px-6 py-10 text-center">
                <Shield className="h-8 w-8 text-[#4B5563]" aria-hidden="true" />
                <h3 className="mt-3 font-display text-base font-semibold text-[#E5E7EB]">
                  {profiles.length === 0
                    ? 'Пока нет добавленных профилей VPN'
                    : 'Ничего не найдено по фильтру'}
                </h3>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-[#8B93A4]">
                  {profiles.length === 0
                    ? 'Вставьте реальный конфиг (.ovpn, WireGuard .conf, ss://, vless://, trojan://, socks5://) — он проверится под Android 4.4.4 и встроится в проект.'
                    : 'Сбросьте строку поиска или выберите другой протокол.'}
                </p>
                {profiles.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowEditor(true)}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#2F7CF6] px-4 py-2 text-sm font-medium text-white hover:bg-[#1F6BE3]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Добавить первый профиль
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setProtocolFilter('all');
                    }}
                    className="mt-4 min-h-[40px] rounded-xl border border-[#2C313E] bg-[#1B1E26] px-4 py-2 text-sm font-medium text-[#E5E7EB] hover:bg-[#232733]"
                  >
                    Сбросить фильтр
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-2.5">
                {filteredProfiles.map((profile) => {
                  const summary = summarizeCompatibility(profile);
                  const isSelected = activeProfile?.id === profile.id;
                  return (
                    <li
                      key={profile.id}
                      className={`flex flex-col gap-3 rounded-xl border px-3.5 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        isSelected
                          ? 'border-[#2F7CF6]/70 bg-[#152033]'
                          : 'border-[#23262F] bg-[#1B1E26] hover:border-[#323847]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectProfile(profile.id)}
                        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-semibold ${
                            isSelected
                              ? 'bg-[#2F7CF6] text-white'
                              : 'bg-[#252A36] text-[#CBD5E1]'
                          }`}
                        >
                          {SHORT_PROTO[profile.protocol]}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-[#F9FAFB]">
                              {profile.name}
                            </span>
                            {isSelected && (
                              <span className="text-[11px] font-medium text-[#60A5FA] whitespace-nowrap">
                                Выбран
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-[#8B93A4]">
                            <span>{PROTOCOL_LABELS[profile.protocol]}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate tabular-nums">
                              {profile.server}:{profile.port}
                            </span>
                          </span>
                        </span>
                      </button>

                      <div className="flex items-center justify-between gap-3 border-t border-[#262B36] pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0 shrink-0">
                        <SeverityLabel severity={summary.severity} text={summary.text} />
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onInspectProfile(profile.id)}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#60A5FA] hover:bg-[#2F7CF6]/15 whitespace-nowrap"
                          >
                            Анализ
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyConfig(profile)}
                            aria-label={`Копировать конфиг "${profile.name}"`}
                            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#282D3A] hover:text-[#F9FAFB]"
                          >
                            {copiedId === profile.id ? (
                              <Check className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
                            ) : (
                              <Copy className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadConfig(profile)}
                            aria-label={`Скачать конфиг "${profile.name}"`}
                            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#282D3A] hover:text-[#F9FAFB]"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProfile(profile.id)}
                            aria-label={`Удалить профиль "${profile.name}"`}
                            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#3A1C1F] hover:text-[#F87171]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Import / Add configuration panel */}
      {showEditor && (
        <section
          aria-label="Импорт или создание VPN-профиля"
          className="rounded-2xl border border-[#23262F] bg-[#14161B] p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-[#23262F] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1B1E26] text-[#60A5FA]">
                <Server className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-[#F9FAFB]">
                  Добавить конфигурацию
                </h2>
                <p className="mt-0.5 text-xs text-[#8B93A4]">
                  Импортируйте реальный файл или URI. Шаблоны используют тестовые адреса RFC 5737 (example.org).
                </p>
                <p className="mt-1 text-xs text-[#FBBF24]">
                  Пароли и ключи хранятся в localStorage браузера без шифрования; не используйте общие устройства.
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-xl border border-[#23262F] bg-[#0E1015] p-1 self-start">
              <button
                type="button"
                onClick={() => {
                  setEditorMode('import');
                  setFormError(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  editorMode === 'import'
                    ? 'bg-[#232733] text-[#F9FAFB]'
                    : 'text-[#8B93A4] hover:text-[#E5E7EB]'
                }`}
              >
                Импорт URI / файла
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditorMode('l2tp');
                  setFormError(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  editorMode === 'l2tp'
                    ? 'bg-[#232733] text-[#F9FAFB]'
                    : 'text-[#8B93A4] hover:text-[#E5E7EB]'
                }`}
              >
                L2TP / IPsec
              </button>
            </div>
          </div>

          {editorMode === 'import' ? (
            <form onSubmit={handleParseAndAdd} className="mt-4 space-y-4">
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                <div className="min-w-0">
                  <label
                    htmlFor="profile-name-input"
                    className="mb-1.5 block text-xs font-medium text-[#CBD5E1]"
                  >
                    Название профиля (необязательно)
                  </label>
                  <input
                    id="profile-name-input"
                    type="text"
                    maxLength={80}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Например, Домашний OpenVPN"
                    className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#2F7CF6] focus:outline-none"
                  />
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".ovpn,.conf,.txt"
                    onChange={handleFileSelected}
                    className="hidden"
                    aria-label="Загрузить файл конфигурации VPN"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#2C313E] bg-[#1B1E26] px-4 text-sm font-medium text-[#E5E7EB] transition-colors hover:bg-[#232733] whitespace-nowrap md:w-auto"
                  >
                    <FileUp className="h-4 w-4 text-[#9CA3AF]" aria-hidden="true" />
                    Загрузить .ovpn / .conf
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-raw-input"
                  className="mb-1.5 block text-xs font-medium text-[#CBD5E1]"
                >
                  Конфигурация или ссылка URI
                </label>
                <textarea
                  id="profile-raw-input"
                  rows={5}
                  maxLength={MAX_CONFIG_SIZE_BYTES}
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  placeholder="Вставьте ss://, vless://, trojan://, vmess://, socks5:// или текст .ovpn / WireGuard .conf"
                  className="w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2F7CF6] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#8B93A4]">
                <span>Подставить шаблон формата:</span>
                {SAMPLE_CONFIGS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setRawInput(sample.raw);
                      setCustomName(`Пример ${sample.label}`);
                      setFormError(null);
                    }}
                    className="font-medium text-[#60A5FA] underline-offset-2 hover:underline whitespace-nowrap"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#7F1D1D] bg-[#2B1215] px-3.5 py-2.5 text-sm text-[#FCA5A5]"
                >
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="min-h-[40px] rounded-xl px-4 py-2 text-sm font-medium text-[#9CA3AF] hover:text-[#F3F4F6]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[#2F7CF6] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1F6BE3] whitespace-nowrap"
                >
                  Разобрать и добавить
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAddL2tp} className="mt-4 space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="l2tp-name" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                    Название профиля
                  </label>
                  <input
                    id="l2tp-name"
                    type="text"
                    maxLength={80}
                    value={l2tpName}
                    onChange={(e) => setL2tpName(e.target.value)}
                    placeholder="Офисный L2TP"
                    className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#2F7CF6] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="l2tp-server" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                    Сервер (IP или домен)
                  </label>
                  <input
                    id="l2tp-server"
                    type="text"
                    maxLength={253}
                    autoCapitalize="none"
                    spellCheck={false}
                    value={l2tpServer}
                    onChange={(e) => setL2tpServer(e.target.value)}
                    placeholder="vpn.example.org"
                    className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#2F7CF6] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="l2tp-psk" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                    Общий ключ IPsec (PSK)
                  </label>
                  <input
                    id="l2tp-psk"
                    type="password"
                    maxLength={512}
                    autoComplete="new-password"
                    value={l2tpPsk}
                    onChange={(e) => setL2tpPsk(e.target.value)}
                    placeholder="Секретный ключ"
                    className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 font-mono text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#2F7CF6] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="l2tp-user" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                      Логин
                    </label>
                    <input
                      id="l2tp-user"
                      type="text"
                      maxLength={256}
                      autoComplete="off"
                      value={l2tpUser}
                      onChange={(e) => setL2tpUser(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] focus:border-[#2F7CF6] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="l2tp-pass" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                      Пароль
                    </label>
                    <input
                      id="l2tp-pass"
                      type="password"
                      maxLength={512}
                      autoComplete="new-password"
                      value={l2tpPass}
                      onChange={(e) => setL2tpPass(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] focus:border-[#2F7CF6] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <div role="alert" className="rounded-xl border border-[#7F1D1D] bg-[#2B1215] px-3.5 py-2.5 text-sm text-[#FCA5A5]">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="min-h-[40px] rounded-xl px-4 py-2 text-sm font-medium text-[#9CA3AF] hover:text-[#F3F4F6]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[#2F7CF6] px-5 py-2 text-sm font-medium text-white hover:bg-[#1F6BE3] whitespace-nowrap"
                >
                  Сохранить профиль
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}

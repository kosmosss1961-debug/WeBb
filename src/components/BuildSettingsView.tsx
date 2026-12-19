import { useState } from 'react';
import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import type { AndroidBuildConfig, TargetAbi } from '../core/types';
import {
  DEFAULT_BUILD_CONFIG,
  validateBuildConfig,
  validateIpv4,
  validatePackageName,
} from '../core/androidProjectGenerator';
import { copyTextToClipboard } from '../utils/clipboard';

interface BuildSettingsViewProps {
  config: AndroidBuildConfig;
  profileCount: number;
  fileCount: number;
  isExporting: boolean;
  onChange: (next: AndroidBuildConfig) => void;
  onDownloadZip: () => void;
}

export function BuildSettingsView({
  config,
  profileCount,
  fileCount,
  isExporting,
  onChange,
  onDownloadZip,
}: BuildSettingsViewProps) {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  function pluralRu(n: number, one: string, few: string, many: string): string {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  const packageError = validatePackageName(config.packageName);
  const buildErrors = validateBuildConfig(config);
  const dns1Error = !validateIpv4(config.defaultDnsPrimary)
    ? 'Укажите корректный IPv4-адрес (например, 1.1.1.1).'
    : null;
  const dns2Error = !validateIpv4(config.defaultDnsSecondary)
    ? 'Укажите корректный IPv4-адрес (например, 8.8.8.8).'
    : null;

  function update<K extends keyof AndroidBuildConfig>(key: K, value: AndroidBuildConfig[K]) {
    onChange({ ...config, [key]: value });
  }

  function toggleProtocol(key: keyof AndroidBuildConfig['includeProtocols']) {
    onChange({
      ...config,
      includeProtocols: {
        ...config.includeProtocols,
        [key]: !config.includeProtocols[key],
      },
    });
  }

  async function copyCommand(id: string, cmd: string) {
    const copied = await copyTextToClipboard(cmd);
    if (!copied) {
      setCopiedCmd(null);
      setCopyError('Не удалось скопировать команду. Выделите её и скопируйте вручную.');
      return;
    }
    setCopyError(null);
    setCopiedCmd(id);
    window.setTimeout(() => setCopiedCmd((prev) => (prev === id ? null : prev)), 1500);
  }

  const buildCommands = [
    {
      id: 'native',
      label: '1. Собрать доступные native engines и скачать cacert.pem',
      command:
        'export ANDROID_NDK_HOME=/путь/к/android-ndk\ngo version\nchmod +x scripts/build-native.sh scripts/build-apk.sh\n./scripts/build-native.sh',
    },
    {
      id: 'apk',
      label: '2. Скомпилировать APK для Android 4.4.4',
      command: 'export ANDROID_HOME=/путь/к/android-sdk\n./scripts/build-apk.sh',
    },
    {
      id: 'install',
      label: '3. Установить APK на устройство через USB (adb)',
      command: 'adb install -r app/build/outputs/apk/debug/app-debug.apk',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#1E212A] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F9FAFB] md:text-3xl">
            Параметры сборки APK (API 19)
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#9CA3AF]">
            Настройки сразу обновляют <span className="font-mono text-xs text-[#CBD5E1] whitespace-nowrap">build.gradle</span>,{' '}
            <span className="font-mono text-xs text-[#CBD5E1] whitespace-nowrap">AndroidManifest.xml</span>, Java-исходники и{' '}
            <span className="font-mono text-xs text-[#CBD5E1] whitespace-nowrap">scripts/build-native.sh</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onChange(DEFAULT_BUILD_CONFIG)}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-[#2C313E] bg-[#1B1E26] px-3.5 py-1.5 text-xs font-medium text-[#E5E7EB] hover:bg-[#232733] whitespace-nowrap self-start md:self-auto"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Сбросить параметры
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)] lg:items-start">
        {/* Form */}
        <section className="min-w-0 max-w-full space-y-6 rounded-2xl border border-[#23262F] bg-[#14161B] p-4 sm:p-5 md:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="cfg-app-name" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Название приложения
              </label>
              <input
                id="cfg-app-name"
                type="text"
                maxLength={80}
                value={config.appName}
                onChange={(e) => update('appName', e.target.value)}
                className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] focus:border-[#2F7CF6] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="cfg-package" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Java-пакет (applicationId)
              </label>
              <input
                id="cfg-package"
                type="text"
                maxLength={255}
                value={config.packageName}
                onChange={(e) => update('packageName', e.target.value)}
                className={`h-10 w-full rounded-xl border bg-[#0E1015] px-3 font-mono text-xs text-[#F3F4F6] focus:outline-none ${
                  packageError
                    ? 'border-[#EF4444] focus:border-[#EF4444]'
                    : 'border-[#2A2F3B] focus:border-[#2F7CF6]'
                }`}
              />
              {packageError && (
                <p className="mt-1 text-xs text-[#F87171]">{packageError}</p>
              )}
            </div>

            <div className="min-w-0">
              <label htmlFor="cfg-version" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Версия приложения (versionName)
              </label>
              <input
                id="cfg-version"
                type="text"
                maxLength={64}
                value={config.versionName}
                onChange={(e) => update('versionName', e.target.value)}
                className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 font-mono text-sm text-[#F3F4F6] focus:border-[#2F7CF6] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="cfg-abi" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Архитектура процессора (ABI)
              </label>
              <select
                id="cfg-abi"
                value={config.targetAbi}
                onChange={(e) => update('targetAbi', e.target.value as TargetAbi)}
                className="h-10 w-full min-w-0 rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] focus:border-[#2F7CF6] focus:outline-none"
              >
                <option value="armeabi-v7a">armeabi-v7a (большинство Android 4.4.4)</option>
                <option value="x86">x86 (планшеты Intel / эмулятор)</option>
                <option value="both">armeabi-v7a + x86 (универсальный APK)</option>
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="cfg-dns1" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Основной DNS
              </label>
              <input
                id="cfg-dns1"
                type="text"
                value={config.defaultDnsPrimary}
                onChange={(e) => update('defaultDnsPrimary', e.target.value)}
                className={`h-10 w-full rounded-xl border bg-[#0E1015] px-3 font-mono text-sm text-[#F3F4F6] focus:outline-none ${
                  dns1Error ? 'border-[#EF4444]' : 'border-[#2A2F3B] focus:border-[#2F7CF6]'
                }`}
              />
              {dns1Error && <p className="mt-1 text-xs text-[#F87171]">{dns1Error}</p>}
            </div>

            <div className="min-w-0">
              <label htmlFor="cfg-dns2" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Резервный DNS
              </label>
              <input
                id="cfg-dns2"
                type="text"
                value={config.defaultDnsSecondary}
                onChange={(e) => update('defaultDnsSecondary', e.target.value)}
                className={`h-10 w-full rounded-xl border bg-[#0E1015] px-3 font-mono text-sm text-[#F3F4F6] focus:outline-none ${
                  dns2Error ? 'border-[#EF4444]' : 'border-[#2A2F3B] focus:border-[#2F7CF6]'
                }`}
              />
              {dns2Error && <p className="mt-1 text-xs text-[#F87171]">{dns2Error}</p>}
            </div>

            <div className="min-w-0">
              <label htmlFor="cfg-mtu" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                MTU туннеля (байт)
              </label>
              <input
                id="cfg-mtu"
                type="number"
                min={576}
                max={1500}
                value={config.defaultMtu}
                onChange={(e) =>
                  update('defaultMtu', Math.min(1500, Math.max(576, Number(e.target.value) || 1280)))
                }
                className="h-10 w-full rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 font-mono text-sm text-[#F3F4F6] tabular-nums focus:border-[#2F7CF6] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="cfg-target-sdk" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                targetSdkVersion
              </label>
              <select
                id="cfg-target-sdk"
                value={config.targetSdkVersion}
                onChange={(e) => update('targetSdkVersion', Number(e.target.value))}
                className="h-10 w-full min-w-0 rounded-xl border border-[#2A2F3B] bg-[#0E1015] px-3 text-sm text-[#F3F4F6] focus:border-[#2F7CF6] focus:outline-none"
              >
                <option value={19}>19 (строго Android 4.4.4 KitKat)</option>
                <option value={28}>28 (совместимо с KitKat и Android 9)</option>
              </select>
            </div>
          </div>

          {buildErrors.length > 0 && (
            <div role="alert" className="rounded-xl border border-[#7F1D1D] bg-[#2B1215] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
              <p className="font-semibold">Исправьте ошибки перед экспортом проекта:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {buildErrors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            </div>
          )}

          <div className="border-t border-[#23262F] pt-5">
            <h2 className="text-sm font-semibold text-[#F9FAFB]">
              Системные исправления для Android 4.4.4
            </h2>
            <div className="mt-3 space-y-2.5 text-sm text-[#D1D5DB]">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={config.enableTls12Patch}
                  onChange={(e) => update('enableTls12Patch', e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2F7CF6]"
                />
                <span>
                  <span className="font-medium text-[#F3F4F6]">Включить TLS 1.2 (SslCompatHelper)</span>
                  <span className="block text-xs text-[#8B93A4]">
                    Включает TLS 1.2 для Java HTTPS-клиентов; не меняет TLS внутри Go/Xray, WireGuard или внешнего OpenVPN backend.
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={config.bundleMozillaCa}
                  onChange={(e) => update('bundleMozillaCa', e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2F7CF6]"
                />
                <span>
                  <span className="font-medium text-[#F3F4F6]">Загрузить актуальный Mozilla cacert.pem</span>
                  <span className="block text-xs text-[#8B93A4]">
                    Обходит истёкший корневой сертификат DST Root CA X3 (Let’s Encrypt) в Android 4.4.4.
                  </span>
                </span>
              </label>

              <p className="text-xs leading-relaxed text-[#8B93A4]">
                Android 4.4.4 API 19 не даёт стороннему приложению включить системный VPN lockdown; при остановке VPN ОС может вернуть трафик в обычную сеть.
              </p>

              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={config.enableReconnectBackoff}
                  onChange={(e) => update('enableReconnectBackoff', e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2F7CF6]"
                />
                <span>
                  <span className="font-medium text-[#F3F4F6]">Автопереподключение при обрыве</span>
                  <span className="block text-xs text-[#8B93A4]">
                    Экспоненциальная пауза от 2 до 30 секунд (до 5 попыток).
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={config.enableBootAutoStart}
                  onChange={(e) => update('enableBootAutoStart', e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2F7CF6]"
                />
                <span>
                  <span className="font-medium text-[#F3F4F6]">Добавить BootReceiver (автозапуск)</span>
                  <span className="block text-xs text-[#8B93A4]">
                    Добавляет разрешение RECEIVE_BOOT_COMPLETED и класс receiver/BootReceiver.java.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="border-t border-[#23262F] pt-5">
            <h2 className="text-sm font-semibold text-[#F9FAFB]">
              Нативные модули в scripts/build-native.sh
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 text-sm text-[#D1D5DB]">
              {(
                [
                  ['openvpn', 'OpenVPN adapter (not included)'],
                  ['tun2socks', 'HEV SOCKS5 tunnel (libhev-socks5-tunnel.so)'],
                  ['wireguard', 'WireGuard Android JNI (libwg-go.so)'],
                  ['xray', 'Xray-core (не входит в сборку API 19 / 32-bit)'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={config.includeProtocols[key]}
                    onChange={() => toggleProtocol(key)}
                    disabled={key === 'openvpn' || key === 'xray'}
                    className="h-4 w-4 accent-[#2F7CF6] disabled:opacity-40"
                  />
                  <span className="text-xs font-medium text-[#E5E7EB]">{label}</span>
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#8B93A4]">
              OpenVPN не имеет Android TUN/protect adapter и не подключается. Xray-core выключен: сборка API 19 использует только 32-битные ABI, для которых upstream Xray не подтверждает Android target; импорт профиля не означает поддержку подключения. WireGuard требует native build и проверки на целевом устройстве. L2TP/IPsec настраивается вручную в системных настройках.
            </p>
          </div>
        </section>

        {/* Honest build checklist & commands */}
        <aside className="min-w-0 space-y-5">
          <div className="min-w-0 rounded-2xl border border-[#23262F] bg-[#14161B] p-4 sm:p-5">
            <h2 className="font-display text-lg font-semibold text-[#F9FAFB]">
              Экспорт реального проекта
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#9CA3AF]">
              В браузере невозможно скомпилировать подписанный бинарный APK без Android SDK и NDK.
              Скачайте готовый архив проекта — в нём{' '}
              <span className="tabular-nums font-medium text-[#F3F4F6]">{fileCount}</span>{' '}
              {pluralRu(fileCount, 'файл', 'файла', 'файлов')} и{' '}
              <span className="tabular-nums font-medium text-[#F3F4F6]">{profileCount}</span>{' '}
              {pluralRu(profileCount, 'профиль', 'профиля', 'профилей')}.
            </p>
            {profileCount > 0 && (
              <p className="mt-2 rounded-lg border border-[#7F1D1D] bg-[#2B1215] px-3 py-2 text-xs text-[#FCA5A5]">
                Профили и секреты включаются в assets проекта и APK без шифрования. Не публикуйте архив или APK с реальными учётными данными.
              </p>
            )}
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={isExporting || buildErrors.length > 0}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2F7CF6] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1F6BE3] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {isExporting ? 'Формирование ZIP...' : 'Скачать Android-проект (.zip)'}
            </button>
          </div>

          <div className="rounded-2xl border border-[#23262F] bg-[#14161B] p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-[#F9FAFB]">
              Требуемое окружение для компиляции APK
            </h2>
            <dl className="mt-3 divide-y divide-[#23262F] text-xs">
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#8B93A4]">Android Gradle Plugin</dt>
                <dd className="font-mono font-medium text-[#F3F4F6]">4.2.2</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#8B93A4]">Gradle Wrapper</dt>
                <dd className="font-mono font-medium text-[#F3F4F6]">6.7.1</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#8B93A4]">Android NDK</dt>
                <dd className="font-mono font-medium text-[#F3F4F6]">r21e (поддержка API 19)</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#8B93A4]">JDK / Уровень байткода</dt>
                <dd className="font-mono font-medium text-[#F3F4F6]">JDK 8/11 · Java 1.7</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#8B93A4]">Go (для Xray / WireGuard)</dt>
                <dd className="font-mono font-medium text-[#F3F4F6]">1.20+ (GOARM=7)</dd>
              </div>
            </dl>
          </div>

          <div className="space-y-3 rounded-2xl border border-[#23262F] bg-[#14161B] p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-[#F9FAFB]">
              Команды сборки в терминале
            </h2>
            {copyError && (
              <p role="alert" className="rounded-lg border border-[#7F1D1D] bg-[#2B1215] px-3 py-2 text-xs text-[#FCA5A5]">
                {copyError}
              </p>
            )}
            {buildCommands.map((item) => (
              <div key={item.id}>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#CBD5E1]">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => copyCommand(item.id, item.command)}
                    aria-label={`Скопировать команду: ${item.label}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] hover:underline whitespace-nowrap"
                  >
                    {copiedCmd === item.id ? (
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
                </div>
                <pre className="code-scroll overflow-x-auto rounded-xl border border-[#23262F] bg-[#0E1015] p-2.5 font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
                  {item.command}
                </pre>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

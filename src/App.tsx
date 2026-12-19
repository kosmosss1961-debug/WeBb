import { useEffect, useMemo, useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import type { AndroidBuildConfig, VpnProfile } from './core/types';
import { generateAndroidProject, validateBuildConfig } from './core/androidProjectGenerator';
import { downloadProjectZip } from './utils/download';
import {
  loadBuildConfig,
  loadSavedProfiles,
  saveBuildConfig,
  saveProfiles,
} from './utils/storage';
import { ProfilesView } from './components/ProfilesView';
import { CompatibilityView } from './components/CompatibilityView';
import { CodeExplorerView } from './components/CodeExplorerView';
import { BuildSettingsView } from './components/BuildSettingsView';

type TabId = 'profiles' | 'compatibility' | 'code' | 'build';

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: 'profiles', label: 'Профили' },
  { id: 'compatibility', label: 'Совместимость' },
  { id: 'code', label: 'Код проекта' },
  { id: 'build', label: 'Сборка APK' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('profiles');
  const [profiles, setProfiles] = useState<VpnProfile[]>(() => loadSavedProfiles());
  const [buildConfig, setBuildConfig] = useState<AndroidBuildConfig>(() => loadBuildConfig());
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(() => {
    const initial = loadSavedProfiles();
    return initial[0]?.id ?? null;
  });
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  useEffect(() => {
    const profilesSaved = saveProfiles(profiles);
    const configSaved = saveBuildConfig(buildConfig);
    setStorageWarning(
      profilesSaved && configSaved
        ? null
        : 'Браузер не смог сохранить изменения. Они доступны в этой сессии, но могут исчезнуть после перезагрузки; скачайте архив или освободите место в хранилище.',
    );
  }, [profiles, buildConfig]);

  const projectFiles = useMemo(
    () => generateAndroidProject(buildConfig, profiles),
    [buildConfig, profiles],
  );

  function handleAddProfile(profile: VpnProfile) {
    setProfiles((prev) => [profile, ...prev]);
    setSelectedProfileId(profile.id);
  }

  function handleDeleteProfile(id: string) {
    setProfiles((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (selectedProfileId === id) {
        setSelectedProfileId(next[0]?.id ?? null);
      }
      return next;
    });
  }

  function handleInspectProfile(id: string) {
    setSelectedProfileId(id);
    setActiveTab('compatibility');
  }

  async function handleDownloadZip() {
    if (validateBuildConfig(buildConfig).length > 0) {
      setExportError(null);
      setActiveTab('build');
      return;
    }
    setIsExporting(true);
    setExportNotice(null);
    setExportError(null);
    try {
      const slug =
        buildConfig.appName
          .toLowerCase()
          .replace(/[^a-z0-9]+/gi, '-')
          .replace(/^-+|-+$/g, '') || 'kitkat-vpn';
      const zipName = `${slug}-android-4.4.4-api19.zip`;
      await downloadProjectZip(zipName, projectFiles);
      setExportNotice(`Архив ${zipName} (${projectFiles.length} файлов) готов.`);
      window.setTimeout(() => setExportNotice(null), 4500);
    } catch {
      setExportError('Не удалось сформировать ZIP. Проверьте свободную память браузера и попробуйте ещё раз.');
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#F3F4F6] flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-20 border-b border-[#1E212A] bg-[#0F1116]">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#profiles"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('profiles');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#F9FAFB] whitespace-nowrap shrink-0"
          >
            KitKatVPN Studio
          </a>

          {/* Zone 2: 4 concise single-line nav links (desktop) */}
          <nav
            aria-label="Основная навигация"
            className="hidden md:flex items-center gap-6"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#F9FAFB]'
                      : 'text-[#8B93A4] hover:text-[#E5E7EB]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 bottom-0 left-0 h-0.5 bg-[#2F7CF6]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={isExporting}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#2F7CF6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1F6BE3] disabled:opacity-50 whitespace-nowrap shrink-0 sm:text-sm"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isExporting ? 'Сборка...' : 'Скачать ZIP'}</span>
          </button>
        </div>

        {/* Compact mobile tab strip */}
        <nav
          aria-label="Навигация для мобильных устройств"
          className="flex md:hidden border-t border-[#1E212A] bg-[#0F1116] overflow-x-auto px-2"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex-1 min-w-fit px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-[#F9FAFB]' : 'text-[#8B93A4]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute right-2 bottom-0 left-2 h-0.5 bg-[#2F7CF6]"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {exportNotice && (
          <div
            role="status"
            className="mb-5 flex items-center gap-2 rounded-lg border border-[#1E462D] bg-[#0E2417] px-4 py-2.5 text-sm text-[#4ADE80]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{exportNotice}</span>
          </div>
        )}
        {exportError && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-[#7F1D1D] bg-[#2B1215] px-4 py-2.5 text-sm text-[#FCA5A5]"
          >
            {exportError}
          </div>
        )}
        {storageWarning && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-[#7F1D1D] bg-[#2B1215] px-4 py-2.5 text-sm text-[#FCA5A5]"
          >
            {storageWarning}
          </div>
        )}

        {activeTab === 'profiles' && (
          <ProfilesView
            profiles={profiles}
            selectedProfileId={selectedProfileId}
            buildConfig={buildConfig}
            fileCount={projectFiles.length}
            isExporting={isExporting}
            onSelectProfile={setSelectedProfileId}
            onAddProfile={handleAddProfile}
            onDeleteProfile={handleDeleteProfile}
            onInspectProfile={handleInspectProfile}
            onDownloadZip={handleDownloadZip}
            onOpenBuildSettings={() => setActiveTab('build')}
          />
        )}

        {activeTab === 'compatibility' && (
          <CompatibilityView
            profiles={profiles}
            selectedProfileId={selectedProfileId}
            onSelectProfile={setSelectedProfileId}
          />
        )}

        {activeTab === 'code' && <CodeExplorerView files={projectFiles} />}

        {activeTab === 'build' && (
          <BuildSettingsView
            config={buildConfig}
            profileCount={profiles.length}
            fileCount={projectFiles.length}
            isExporting={isExporting}
            onChange={setBuildConfig}
            onDownloadZip={handleDownloadZip}
          />
        )}
      </main>

      <footer className="border-t border-[#1E212A] bg-[#0F1116]">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-2 px-4 py-4 text-xs text-[#8B93A4] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>
            KitKatVPN Studio · Конструктор Android-проекта для KitKat (API 19)
          </span>
          <span>
            Профили и секреты хранятся в localStorage без шифрования · не используйте на общих устройствах · без симуляции туннелей
          </span>
        </div>
      </footer>
    </div>
  );
}

import type { AndroidBuildConfig, VpnProfile } from '../core/types';
import { DEFAULT_BUILD_CONFIG } from '../core/androidProjectGenerator';

const PROFILES_KEY = 'kitkatvpn_profiles_v1';
const BUILD_CONFIG_KEY = 'kitkatvpn_build_config_v1';

export function loadSavedProfiles(): VpnProfile[] {
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VpnProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveProfiles(profiles: VpnProfile[]): void {
  try {
    window.localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore quota errors
  }
}

export function loadBuildConfig(): AndroidBuildConfig {
  try {
    const raw = window.localStorage.getItem(BUILD_CONFIG_KEY);
    if (!raw) return DEFAULT_BUILD_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AndroidBuildConfig>;
    return {
      ...DEFAULT_BUILD_CONFIG,
      ...parsed,
      includeProtocols: {
        ...DEFAULT_BUILD_CONFIG.includeProtocols,
        ...(parsed.includeProtocols || {}),
        xray: false,
      },
    };
  } catch {
    return DEFAULT_BUILD_CONFIG;
  }
}

export function saveBuildConfig(config: AndroidBuildConfig): void {
  try {
    window.localStorage.setItem(BUILD_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}

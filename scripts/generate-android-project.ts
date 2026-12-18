import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { cwd, env } from 'node:process';
import { generateAndroidProject, DEFAULT_BUILD_CONFIG } from '../src/core/androidProjectGenerator.ts';

const repoRoot = cwd();
const outputRoot = resolve(repoRoot, 'build/android-release');
const buildRoot = resolve(repoRoot, 'build') + sep;

if (!outputRoot.startsWith(buildRoot)) {
  throw new Error(`Refusing to generate Android project outside ${buildRoot}`);
}

const versionCode = Number(env.KITKAT_ANDROID_VERSION_CODE || DEFAULT_BUILD_CONFIG.versionCode);
if (!Number.isInteger(versionCode) || versionCode < 1) {
  throw new Error('KITKAT_ANDROID_VERSION_CODE must be a positive integer.');
}

const config = {
  ...DEFAULT_BUILD_CONFIG,
  appName: 'KitKat VPN',
  packageName: 'com.kitkatvpn.client',
  versionName: env.KITKAT_ANDROID_VERSION || DEFAULT_BUILD_CONFIG.versionName,
  versionCode,
  targetAbi: 'both' as const,
};

await rm(outputRoot, { recursive: true, force: true });

for (const file of generateAndroidProject(config, [])) {
  const outputPath = resolve(outputRoot, file.path);
  if (!outputPath.startsWith(`${outputRoot}${sep}`)) {
    throw new Error(`Generated path escapes the output directory: ${file.path}`);
  }
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, file.content, 'utf8');
}

console.log(`Generated Android API 19 project at ${relative(repoRoot, outputRoot)} (${config.targetAbi}).`);

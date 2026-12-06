#!/usr/bin/env node
// Heval builder — wraps morphe.mjs for heval99/Heval-Morphe-Patches (Truecaller).
// Patches: https://github.com/heval99/Heval-Morphe-Patches

import {
  applyDefaultPatchArgs,
  builderRoot,
  env,
  generateReleaseNotes,
  isMainScript,
  runMorphe,
} from "./builder-common.mjs";
import { externalPatchAppConfigs } from "./morphe.mjs";

const root = builderRoot(import.meta.url);
const command = process.argv[2] || "build";
const args = process.argv.slice(3);
const isMain = isMainScript(import.meta.url);

if (isMain && command === "release-notes") {
  generateReleaseNotes({
    root,
    heading: "Heval Truecaller Patched Release",
    patchesRepo: "heval99/Heval-Morphe-Patches",
  });
  process.exit(0);
}

export const HEVAL_APPS = {
  truecaller: { packageName: "com.truecaller", label: "Truecaller" },
};

export const appConfigs = externalPatchAppConfigs([
  [
    "truecaller",
    "Truecaller",
    "com.truecaller",
    {
      apkmirrorOrg: "true-software-scandinavia-ab",
      apkmirrorRepo: "truecaller-caller-id-block",
      apkmirrorSlug: "truecaller-spam-call-blocker",
      apkmirrorType: "bundle",
      apkmirrorArch: "arm64-v8a",
      apkmirrorFallbackArch: "universal",
      apkmirrorDpi: "any",
      apkpureSlug: "truecaller-caller-id-block-for-android-2024",
      apkpurePage: "https://apkpure.com/truecaller-caller-id-block-for-android-2024/com.truecaller",
      uptodownSlug: "truecaller",
      divxlandSlug: "truecaller",
    },
  ],
]);

if (isMain) {
  const childEnv = {
    ...process.env,
    MORPHE_BUILDER: "heval",
    BUILD_TARGETS: env("BUILD_TARGETS") || "truecaller",
    APK_SOURCE: env("APK_SOURCE") || "apkmirror,apkpure,uptodown,divxland",
    APK_VERSION_SOURCE: env("APK_VERSION_SOURCE") || "recommended",
    APK_LATEST_COMPATIBLE_ONLY: env("APK_LATEST_COMPATIBLE_ONLY"),
    APK_FALLBACK_TO_LATEST: env("APK_FALLBACK_TO_LATEST") || "false",
    MORPHE_ALLOW_UNIVERSAL_APKS_FOR_ABI: env("MORPHE_ALLOW_UNIVERSAL_APKS_FOR_ABI") || "1",
    MORPHE_PATCHES_REPO: env("HEVAL_PATCHES_REPO") || env("MORPHE_PATCHES_REPO") || "heval99/Heval-Morphe-Patches",
    MORPHE_PATCHES_VERSION: env("HEVAL_PATCHES_VERSION") || env("MORPHE_PATCHES_VERSION") || "stable",
    MORPHE_CREATE_DEFAULT_OPTIONS: env("MORPHE_CREATE_DEFAULT_OPTIONS") || "1",
    MORPHE_DISABLE_PACKAGE_RENAME_OPTIONS: env("MORPHE_DISABLE_PACKAGE_RENAME_OPTIONS") || "1",
    TRUECALLER_OPTIONS: env("TRUECALLER_OPTIONS") || "config/heval/truecaller-options.json",
  };

  applyDefaultPatchArgs(childEnv, command, { forcePatch: false, continueOnError: true, optionsUpdate: true });
  runMorphe({ root, command, args, childEnv, builderName: "heval" });
}

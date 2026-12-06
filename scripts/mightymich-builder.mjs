#!/usr/bin/env node
// MightyMichs builder — wraps morphe.mjs for mich111discord/MightyMichs-Patches (InShot).
// Patches: https://github.com/mich111discord/MightyMichs-Patches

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
    heading: "MightyMichs InShot Patched Release",
    patchesRepo: "mich111discord/MightyMichs-Patches",
  });
  process.exit(0);
}

export const MIGHTYMICH_APPS = {
  inshot: { packageName: "com.camerasideas.instashot", label: "InShot" },
};

export const appConfigs = externalPatchAppConfigs([
  [
    "inshot",
    "InShot",
    "com.camerasideas.instashot",
    {
      apkmirrorOrg: "inshot-inc",
      apkmirrorRepo: "inshot-video-editor-photo-editor",
      apkmirrorSlug: "video-editor-maker-inshot",
      apkmirrorType: "apk",
      apkmirrorArch: "arm64-v8a",
      apkmirrorFallbackArch: "universal",
      apkmirrorDpi: "any",
      apkpureSlug: "inshot-video-editor",
      apkpurePage: "https://apkpure.com/inshot-video-editor/com.camerasideas.instashot",
      uptodownSlug: "inshot-editor",
      divxlandSlug: "inshot",
    },
  ],
]);

if (isMain) {
  const childEnv = {
    ...process.env,
    MORPHE_BUILDER: "mightymich",
    BUILD_TARGETS: env("BUILD_TARGETS") || "inshot",
    APK_SOURCE: env("APK_SOURCE") || "apkmirror,apkpure,uptodown,divxland",
    APK_VERSION_SOURCE: env("APK_VERSION_SOURCE") || "recommended",
    APK_LATEST_COMPATIBLE_ONLY: env("APK_LATEST_COMPATIBLE_ONLY"),
    APK_FALLBACK_TO_LATEST: env("APK_FALLBACK_TO_LATEST") || "false",
    MORPHE_ALLOW_UNIVERSAL_APKS_FOR_ABI: env("MORPHE_ALLOW_UNIVERSAL_APKS_FOR_ABI") || "1",
    MORPHE_PATCHES_REPO: env("MIGHTYMICH_PATCHES_REPO") || env("MORPHE_PATCHES_REPO") || "mich111discord/MightyMichs-Patches",
    MORPHE_PATCHES_VERSION: env("MIGHTYMICH_PATCHES_VERSION") || env("MORPHE_PATCHES_VERSION") || "stable",
    MORPHE_CREATE_DEFAULT_OPTIONS: env("MORPHE_CREATE_DEFAULT_OPTIONS") || "1",
    MORPHE_DISABLE_PACKAGE_RENAME_OPTIONS: env("MORPHE_DISABLE_PACKAGE_RENAME_OPTIONS") || "1",
    INSHOT_OPTIONS: env("INSHOT_OPTIONS") || "config/mightymich/inshot-options.json",
  };

  applyDefaultPatchArgs(childEnv, command, { forcePatch: false, continueOnError: true, optionsUpdate: true });
  runMorphe({ root, command, args, childEnv, builderName: "mightymich" });
}

#!/usr/bin/env node
// De-Vanced builder — wraps morphe.mjs for the RookieEnough/De-Vanced patch repo (Google Photos).
// Patches: https://github.com/RookieEnough/De-Vanced

import {
  applyDefaultPatchArgs,
  builderRoot,
  env,
  generateReleaseNotes,
  isMainScript,
  runMorphe,
} from "./builder-common.mjs";
import { envPath, packageNameOptionsDisabled } from "./morphe.mjs";

const root = builderRoot(import.meta.url);
const command = process.argv[2] || "build";
const args = process.argv.slice(3);
const isMain = isMainScript(import.meta.url);

if (isMain && command === "release-notes") {
  generateReleaseNotes({ root, heading: "De-Vanced Patched Release", patchesRepo: "RookieEnough/De-Vanced" });
  process.exit(0);
}

export const DEVANCED_APPS = {
  "google-photos": { packageName: "com.google.android.apps.photos", label: "Google Photos" },
};

export const appConfigs = {
  "google-photos": {
    id: "google-photos",
    label: "Google Photos",
    apkpureName: "Google Photos",
    packageName: "com.google.android.apps.photos",
    apkpureSlug: "google-photos",
    apkpurePage: "https://apkpure.com/google-photos/com.google.android.apps.photos",
    uptodownSlug: "google-photos",
    divxlandSlug: "google-photos",
    apkmirrorOrg: "google-inc",
    apkmirrorRepo: "google-photos",
    apkmirrorType: env("GOOGLE_PHOTOS_APKMIRROR_TYPE") || env("APKMIRROR_TYPE") || "bundle",
    apkmirrorArch: env("GOOGLE_PHOTOS_APKMIRROR_ARCH") || env("APKMIRROR_ARCH") || "arm64-v8a",
    apkmirrorFallbackArch: env("GOOGLE_PHOTOS_APKMIRROR_FALLBACK_ARCH") || env("APKMIRROR_FALLBACK_ARCH") || "universal",
    apkmirrorDpi: env("GOOGLE_PHOTOS_APKMIRROR_DPI") || env("APKMIRROR_DPI") || "120-640dpi",
    patchedPackageName: packageNameOptionsDisabled ? "" : env("GOOGLE_PHOTOS_PATCHED_PACKAGE_NAME"),
    requestedVersion: env("GOOGLE_PHOTOS_APK_VERSION"),
    input: envPath("GOOGLE_PHOTOS_APK", "input/google-photos.apk"),
    url: env("GOOGLE_PHOTOS_APK_URL"),
    output: envPath("GOOGLE_PHOTOS_OUT", "output/google-photos-patched.apk"),
    options: envPath("GOOGLE_PHOTOS_OPTIONS", "config/devanced/google-photos-options.json"),
    result: envPath("GOOGLE_PHOTOS_RESULT", "output/google-photos-result.json"),
  },
};

if (isMain) {
  const childEnv = {
    ...process.env,
    MORPHE_BUILDER: "devanced",
    BUILD_TARGETS: env("BUILD_TARGETS") || "google-photos",
    APK_SOURCE: env("APK_SOURCE") || "apkmirror,apkpure",
    APK_VERSION_SOURCE: env("APK_VERSION_SOURCE") || "recommended",
    APK_LATEST_COMPATIBLE_ONLY: env("APK_LATEST_COMPATIBLE_ONLY"),
    APK_FALLBACK_TO_LATEST: env("APK_FALLBACK_TO_LATEST") || "false",
    MORPHE_ALLOW_UNIVERSAL_APKS_FOR_ABI: env("MORPHE_ALLOW_UNIVERSAL_APKS_FOR_ABI") || "1",
    MORPHE_PATCHES_REPO: env("DEVANCED_PATCHES_REPO") || "RookieEnough/De-Vanced",
    MORPHE_PATCHES_VERSION: env("DEVANCED_PATCHES_VERSION") || env("MORPHE_PATCHES_VERSION") || "stable",
    MORPHE_CREATE_DEFAULT_OPTIONS: env("MORPHE_CREATE_DEFAULT_OPTIONS") || "1",
    MORPHE_DISABLE_PACKAGE_RENAME_OPTIONS: env("MORPHE_DISABLE_PACKAGE_RENAME_OPTIONS") || "1",
    GOOGLE_PHOTOS_OPTIONS: env("GOOGLE_PHOTOS_OPTIONS") || "config/devanced/google-photos-options.json",
  };

  applyDefaultPatchArgs(childEnv, command, { optionsUpdate: true });
  runMorphe({ root, command, args, childEnv, builderName: "devanced" });
}

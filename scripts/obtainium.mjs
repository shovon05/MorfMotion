#!/usr/bin/env node
// Generates Obtainium deep links and JSON configs for MorfMotion's unified
// `auto-release` Track A artifacts so Android users can track updates seamlessly.

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TRACK_A_OBTAINIUM_APPS = [
  {
    id: "com.google.android.youtube",
    name: "YouTube (MorfMotion)",
    apkFilterRegEx: "^youtube_.*\\.apk$",
  },
  {
    id: "com.google.android.apps.youtube.music",
    name: "YouTube Music (MorfMotion)",
    apkFilterRegEx: "^youtube-music_.*\\.apk$",
  },
  {
    id: "com.reddit.frontpage",
    name: "Reddit (MorfMotion)",
    apkFilterRegEx: "^reddit_.*\\.apk$",
  },
  {
    id: "com.google.android.apps.photos",
    name: "Google Photos (MorfMotion)",
    apkFilterRegEx: "^google-photos_.*\\.apk$",
  },
  {
    id: "com.truecaller",
    name: "Truecaller (MorfMotion)",
    apkFilterRegEx: "^truecaller_.*\\.apk$",
  },
  {
    id: "com.camerasideas.instashot",
    name: "InShot (MorfMotion)",
    apkFilterRegEx: "^inshot_.*\\.apk$",
  },
  {
    id: "app.revanced.android.gms",
    name: "MicroG-RE (MorfMotion)",
    apkFilterRegEx: "^microg-re_.*\\.apk$",
  },
];

export function buildObtainiumAppConfig(app, { repo = "shovon05/MorfMotion", releaseTag = "auto-release" } = {}) {
  const [author] = repo.split("/");
  return {
    id: app.id,
    url: `https://github.com/${repo}/releases`,
    author,
    name: app.name,
    preferredApkIndex: 0,
    additionalSettings: JSON.stringify({
      includePrereleases: false,
      fallbackToOlderReleases: true,
      filterReleaseTitlesByRegEx: "",
      filterReleaseNotesByRegEx: "",
      verifyLatestTag: false,
      sortMethodChoice: "date",
      useLatestAssetDateAsReleaseDate: false,
      releaseTitleAsVersion: false,
      trackOnly: false,
      versionExtractionRegEx: "(\\d+(?:\\.\\d+)+)",
      matchGroupToUse: "$1",
      versionDetection: true,
      releaseDateAsVersion: false,
      useVersionCodeAsOSVersion: false,
      apkFilterRegEx: app.apkFilterRegEx,
      invertAPKFilter: false,
      autoApkFilterByArch: false,
      appName: app.name,
      appAuthor: author,
      shizukuPretendToBeGooglePlay: false,
      allowInsecure: false,
      exemptFromBackgroundUpdates: false,
      skipUpdateNotifications: false,
      about: `Tracked from ${repo} (${releaseTag})`,
      refreshBeforeDownload: false,
      includeZips: false,
      zippedApkFilterRegEx: "",
    }),
  };
}

export function buildObtainiumRedirectUrl(app, opts = {}) {
  const config = buildObtainiumAppConfig(app, opts);
  const deepLink = `obtainium://app/${encodeURIComponent(JSON.stringify(config))}`;
  return `https://apps.obtainium.imranr.dev/redirect?r=${deepLink}`;
}

export function renderObtainiumMarkdownTable(opts = {}) {
  const lines = [
    "| App | Package | Asset Filter | Obtainium |",
    "| :--- | :--- | :--- | :---: |",
  ];
  for (const app of TRACK_A_OBTAINIUM_APPS) {
    const url = buildObtainiumRedirectUrl(app, opts);
    lines.push(
      `| **${app.name.replace(" (MorfMotion)", "")}** | \`${app.id}\` | \`${app.apkFilterRegEx}\` | [Add to Obtainium](${url}) |`,
    );
  }
  return lines.join("\n");
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  const format = process.argv.includes("--json") ? "json" : "markdown";
  const repo = process.env.GITHUB_REPOSITORY || "shovon05/MorfMotion";
  if (format === "json") {
    console.log(JSON.stringify(TRACK_A_OBTAINIUM_APPS.map((app) => buildObtainiumAppConfig(app, { repo })), null, 2));
  } else {
    console.log(renderObtainiumMarkdownTable({ repo }));
  }
}

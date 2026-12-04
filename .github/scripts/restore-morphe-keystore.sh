#!/usr/bin/env bash
set -euo pipefail

B64="${KEYSTORE_B64:-${APK_KEYSTORE_B64:-}}"
PASSWORD="${KEYSTORE_PASSWORD:-${APK_KEYSTORE_PASSWORD:-}}"
ALIAS="${KEYSTORE_ALIAS:-${APK_KEYSTORE_ALIAS:-}}"
ENTRY_PASSWORD="${KEYSTORE_ENTRY_PASSWORD:-${APK_KEYSTORE_ENTRY_PASSWORD:-$PASSWORD}}"
REQUIRE_KEYSTORE="${REQUIRE_KEYSTORE:-0}"

if [ -z "$B64" ]; then
  if [ "$REQUIRE_KEYSTORE" = "1" ]; then
    echo "::error::KEYSTORE_B64 secret is missing; refusing to build APKs without the release signing keystore."
    exit 1
  fi
  exit 0
fi

export CONVERT_KEYSTORE_PASSWORD="$PASSWORD"
export CONVERT_KEYSTORE_ENTRY_PASSWORD="$ENTRY_PASSWORD"
export CONVERT_KEYSTORE_ALIAS="$ALIAS"

mkdir -p .secrets
chmod 700 .secrets
printf '%s' "$B64" | tr -d '[:space:]' | base64 -d > .secrets/release-source.keystore

cat > .secrets/ConvertKeystore.java <<'JAVA'
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.Key;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.Provider;
import java.security.Security;
import java.security.cert.Certificate;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

public final class ConvertKeystore {
  private record LoadedStore(KeyStore store, String type) {}

  public static void main(String[] args) throws Exception {
    Path input = Path.of(args[0]);
    Path output = Path.of(args[1]);
    Path aliasOut = Path.of(args[2]);
    Path fpOut = Path.of(args[3]);

    String rawStorePassword = envOr("CONVERT_KEYSTORE_PASSWORD", "");
    String rawEntryPassword = envOr("CONVERT_KEYSTORE_ENTRY_PASSWORD", rawStorePassword);
    String requestedAlias = System.getenv("CONVERT_KEYSTORE_ALIAS");

    Provider bc = new BouncyCastleProvider();
    if (Security.getProvider(bc.getName()) == null) Security.addProvider(bc);

    Set<String> storePasswordCandidates = new LinkedHashSet<>();
    if (!rawStorePassword.isEmpty()) storePasswordCandidates.add(rawStorePassword);
    storePasswordCandidates.add("");
    if (!rawEntryPassword.isEmpty()) storePasswordCandidates.add(rawEntryPassword);
    storePasswordCandidates.add("Morphe");

    LoadedStore loaded = loadStore(input, storePasswordCandidates);
    String alias = resolveAlias(loaded.store(), loaded.type(), requestedAlias);

    Set<String> entryPasswordCandidates = new LinkedHashSet<>();
    if (!rawEntryPassword.isEmpty()) entryPasswordCandidates.add(rawEntryPassword);
    if (!rawStorePassword.isEmpty()) entryPasswordCandidates.add(rawStorePassword);
    entryPasswordCandidates.add("");
    entryPasswordCandidates.add("Morphe");

    Key key = null;
    char[] resolvedEntryPassword = rawEntryPassword.toCharArray();
    Exception keyError = null;
    for (String candidate : entryPasswordCandidates) {
      try {
        char[] pw = candidate.toCharArray();
        Key k = loaded.store().getKey(alias, pw);
        if (k != null) {
          key = k;
          resolvedEntryPassword = pw;
          break;
        }
      } catch (Exception e) {
        keyError = e;
      }
    }
    if (key == null) {
      throw new IllegalStateException("Could not unlock signing key alias '" + alias + "' in " + loaded.type() + " keystore.", keyError);
    }

    Certificate[] chain = loaded.store().getCertificateChain(alias);
    if (chain == null || chain.length == 0) {
      Certificate certificate = loaded.store().getCertificate(alias);
      if (certificate == null) {
        throw new IllegalStateException("No certificate found for signing key alias: " + alias);
      }
      chain = new Certificate[] { certificate };
    }

    // morphe-cli falls back to entryPassword when --keystore-password is omitted
    char[] outStorePassword = !rawStorePassword.isEmpty()
      ? rawStorePassword.toCharArray()
      : resolvedEntryPassword;

    KeyStore bks = KeyStore.getInstance("BKS", "BC");
    bks.load(null, outStorePassword);
    bks.setKeyEntry(alias, key, resolvedEntryPassword, chain);

    try (OutputStream stream = Files.newOutputStream(output)) {
      bks.store(stream, outStorePassword);
    }
    Files.writeString(aliasOut, alias);

    byte[] digest = MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
    StringBuilder hex = new StringBuilder();
    for (int i = 0; i < digest.length; i++) {
      if (i > 0) hex.append(':');
      hex.append(String.format("%02X", digest[i]));
    }
    Files.writeString(fpOut, hex.toString());
  }

  private static String resolveAlias(KeyStore store, String type, String requested) throws Exception {
    List<String> keyAliases = new ArrayList<>();
    Enumeration<String> all = store.aliases();
    while (all.hasMoreElements()) {
      String candidate = all.nextElement();
      if (store.isKeyEntry(candidate)) {
        keyAliases.add(candidate);
      }
    }

    if (requested != null && !requested.isEmpty()) {
      if (store.containsAlias(requested) && store.isKeyEntry(requested)) {
        return requested;
      }
      for (String candidate : keyAliases) {
        if (candidate.equalsIgnoreCase(requested)) {
          return candidate;
        }
      }
      throw new IllegalStateException(
        "Signing key alias '" + requested + "' not found in " + type + " keystore. Available key aliases: " + keyAliases
      );
    }

    if (keyAliases.size() == 1) {
      return keyAliases.get(0);
    }
    throw new IllegalStateException(
      "KEYSTORE_ALIAS is not set and " + type + " keystore has " + keyAliases.size() + " key entries: " + keyAliases
    );
  }

  private static LoadedStore loadStore(Path path, Set<String> passwordCandidates) throws Exception {
    Exception last = null;
    for (String type : new String[] { "BKS", "PKCS12", "JKS" }) {
      for (String candidate : passwordCandidates) {
        try {
          KeyStore store = "BKS".equals(type)
            ? KeyStore.getInstance(type, "BC")
            : KeyStore.getInstance(type);
          try (InputStream stream = Files.newInputStream(path)) {
            store.load(stream, candidate.toCharArray());
          }
          return new LoadedStore(store, type);
        } catch (Exception error) {
          last = error;
        }
      }
    }

    throw new IllegalStateException("Could not load signing keystore as BKS, PKCS12, or JKS.", last);
  }

  private static String envOr(String name, String fallback) {
    String value = System.getenv(name);
    return value == null || value.isEmpty() ? fallback : value;
  }
}
JAVA

javac -cp .cache/tools/morphe-cli.jar .secrets/ConvertKeystore.java
java -cp ".cache/tools/morphe-cli.jar:.secrets" ConvertKeystore \
  .secrets/release-source.keystore \
  .secrets/release.bks \
  .secrets/resolved-alias.txt \
  .secrets/cert-sha256.txt

chmod 600 .secrets/release-source.keystore .secrets/release.bks
RESOLVED_ALIAS="$(cat .secrets/resolved-alias.txt)"
CERT_SHA256="$(cat .secrets/cert-sha256.txt)"
{
  echo "KEYSTORE_FILE=.secrets/release.bks"
  echo "RESOLVED_KEYSTORE_ALIAS=$RESOLVED_ALIAS"
  echo "KEYSTORE_CERT_SHA256=$CERT_SHA256"
} >> "$GITHUB_ENV"
echo "Restored private signing keystore (.secrets/release.bks) [cert SHA-256: $CERT_SHA256]."

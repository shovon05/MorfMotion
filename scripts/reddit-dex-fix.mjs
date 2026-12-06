#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function ensureRedditLoginOptionsData(parsed) {
  const isArray = Array.isArray(parsed);
  const rawBundles = isArray ? parsed : [parsed];
  const bundles = rawBundles.filter((entry) => entry && typeof entry === "object");

  if (!bundles.length) {
    throw new Error("Reddit options JSON does not contain a valid bundle object.");
  }

  let changed = false;

  // Consolidate legacy multi-bundle options arrays into the latest bundle entry
  // if an older snapshot (e.g. 1.39.1) was left ahead of patches.mpp.
  const targetBundle = bundles[bundles.length - 1];
  if (bundles.length > 1) {
    changed = true;
  }

  if (!targetBundle.patches || typeof targetBundle.patches !== "object") {
    targetBundle.patches = {};
    changed = true;
  }

  const installerPatch = targetBundle.patches["Change installer source"];
  if (!installerPatch || typeof installerPatch !== "object") {
    targetBundle.patches["Change installer source"] = {
      enabled: true,
      options: { packageInstallerName: "com.android.vending" },
    };
    changed = true;
  } else {
    if (installerPatch.enabled !== true) {
      installerPatch.enabled = true;
      changed = true;
    }
    if (!installerPatch.options || typeof installerPatch.options !== "object") {
      installerPatch.options = { packageInstallerName: "com.android.vending" };
      changed = true;
    } else if (installerPatch.options.packageInstallerName !== "com.android.vending") {
      installerPatch.options.packageInstallerName = "com.android.vending";
      changed = true;
    }
  }

  const spoofPatch = targetBundle.patches["Spoof signature"];
  if (!spoofPatch || typeof spoofPatch !== "object") {
    targetBundle.patches["Spoof signature"] = { enabled: true };
    changed = true;
  } else if (spoofPatch.enabled !== true) {
    spoofPatch.enabled = true;
    changed = true;
  }

  const normalized = isArray ? [targetBundle] : targetBundle;
  return { data: normalized, changed };
}

export function ensureRedditLoginOptionsFile(optionsPath) {
  if (!optionsPath || !existsSync(optionsPath)) return false;

  const parsed = JSON.parse(readFileSync(optionsPath, "utf8"));
  const { data, changed } = ensureRedditLoginOptionsData(parsed);
  if (!changed) return false;

  writeFileSync(optionsPath, `${JSON.stringify(data, null, 4)}\n`, "utf8");
  return true;
}

export function javacCommand(javaBin = "java") {
  const candidates = [];
  if (javaBin && (javaBin.includes("/") || javaBin.includes("\\"))) {
    const ext = extname(javaBin);
    const sibling = join(dirname(javaBin), ext ? `javac${ext}` : "javac");
    candidates.push(sibling);
  }
  const cachedJdkJavac = join(
    root,
    ".cache/tools/jdk-21",
    process.platform === "win32" ? "bin/javac.exe" : "bin/javac",
  );
  candidates.push(cachedJdkJavac);
  if (process.env.JAVA_HOME) {
    candidates.push(
      join(process.env.JAVA_HOME, process.platform === "win32" ? "bin/javac.exe" : "bin/javac"),
    );
  }
  candidates.push("javac");

  for (const candidate of candidates) {
    if (candidate !== "javac" && !existsSync(candidate)) continue;
    const probe = spawnSync(candidate, ["-version"], { stdio: "ignore" });
    if (!probe.error && probe.status === 0) {
      return candidate;
    }
  }
  throw new Error("javac (JDK 17+) is required to apply the Reddit Play Integrity DEX fix.");
}

export function redditDexFixJavaSource() {
  return String.raw`import app.morphe.patcher.apk.ApkUtils;
import com.android.apksig.ApkVerifier;
import com.android.tools.build.apkzlib.zip.CompressionMethod;
import com.android.tools.build.apkzlib.zip.StoredEntry;
import com.android.tools.build.apkzlib.zip.ZFile;
import com.android.tools.smali.dexlib2.DexFileFactory;
import com.android.tools.smali.dexlib2.Opcode;
import com.android.tools.smali.dexlib2.iface.ClassDef;
import com.android.tools.smali.dexlib2.iface.DexFile;
import com.android.tools.smali.dexlib2.iface.Method;
import com.android.tools.smali.dexlib2.iface.MethodImplementation;
import com.android.tools.smali.dexlib2.iface.MultiDexContainer;
import com.android.tools.smali.dexlib2.iface.instruction.Instruction;
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.formats.Instruction11n;
import com.android.tools.smali.dexlib2.iface.instruction.formats.Instruction11x;
import com.android.tools.smali.dexlib2.iface.reference.MethodReference;
import com.android.tools.smali.dexlib2.iface.reference.StringReference;
import com.android.tools.smali.dexlib2.immutable.ImmutableMethod;
import com.android.tools.smali.dexlib2.immutable.ImmutableMethodImplementation;
import com.android.tools.smali.dexlib2.immutable.instruction.ImmutableInstruction11n;
import com.android.tools.smali.dexlib2.immutable.instruction.ImmutableInstruction11x;
import com.android.tools.smali.dexlib2.rewriter.DexRewriter;
import com.android.tools.smali.dexlib2.rewriter.MethodRewriter;
import com.android.tools.smali.dexlib2.rewriter.Rewriter;
import com.android.tools.smali.dexlib2.rewriter.RewriterModule;
import com.android.tools.smali.dexlib2.rewriter.Rewriters;
import com.android.tools.smali.dexlib2.util.MethodUtil;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.Provider;
import java.security.Security;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

public final class RedditPlayIntegrityFix {
  private static final Pattern V1_SIG_ENTRY = Pattern.compile(
    "^META-INF/(?:MANIFEST\\.MF|[^/]+\\.(?:SF|RSA|DSA|EC)|SIG-[^/]*)$",
    Pattern.CASE_INSENSITIVE
  );

  public static void main(String[] args) throws Exception {
    if (args.length < 3) {
      throw new IllegalArgumentException("Usage: RedditPlayIntegrityFix <input.apk> <output.apk> <--sign|--unsigned>");
    }

    Path inputApk = Path.of(args[0]).toAbsolutePath();
    Path outputApk = Path.of(args[1]).toAbsolutePath();
    boolean sign = "--sign".equals(args[2]);
    if (!sign && !"--unsigned".equals(args[2])) {
      throw new IllegalArgumentException("Expected --sign or --unsigned, got: " + args[2]);
    }

    Path tempDir = Files.createTempDirectory(outputApk.getParent(), "reddit-dex-fix-");
    try {
      Path workApk = tempDir.resolve("work.apk");
      Files.copy(inputApk, workApk, StandardCopyOption.REPLACE_EXISTING);

      Map<String, Path> rewrittenDexFiles = new LinkedHashMap<>();
      Set<String> patchedSignatures = new LinkedHashSet<>();

      MultiDexContainer<? extends DexFile> container = DexFileFactory.loadDexContainer(inputApk.toFile(), null);
      for (String entryName : container.getDexEntryNames()) {
        DexFile dexFile = container.getEntry(entryName).getDexFile();
        Set<String> targetsInDex = new LinkedHashSet<>();

        for (ClassDef cd : dexFile.getClasses()) {
          for (Method method : cd.getMethods()) {
            if (isUnpatchedPlayIntegrityStoreCheck(method)) {
              targetsInDex.add(methodKey(method));
            }
          }
        }

        if (targetsInDex.isEmpty()) {
          continue;
        }

        DexRewriter rewriter = new DexRewriter(new RewriterModule() {
          @Override
          public Rewriter<Method> getMethodRewriter(Rewriters rewriters) {
            return new MethodRewriter(rewriters) {
              @Override
              public Method rewrite(Method value) {
                Method rewritten = super.rewrite(value);
                if (!targetsInDex.contains(methodKey(value))) {
                  return rewritten;
                }
                int paramRegs = MethodUtil.getParameterRegisterCount(value);
                int regCount = Math.max(2, paramRegs + 1);
                ImmutableMethodImplementation impl = new ImmutableMethodImplementation(
                  regCount,
                  Arrays.asList(
                    new ImmutableInstruction11n(Opcode.CONST_4, 0, 0),
                    new ImmutableInstruction11x(Opcode.RETURN, 0)
                  ),
                  Collections.emptyList(),
                  Collections.emptyList()
                );
                return new ImmutableMethod(
                  rewritten.getDefiningClass(),
                  rewritten.getName(),
                  rewritten.getParameters(),
                  rewritten.getReturnType(),
                  rewritten.getAccessFlags(),
                  rewritten.getAnnotations(),
                  rewritten.getHiddenApiRestrictions(),
                  impl
                );
              }
            };
          }
        });

        DexFile rewrittenDex = rewriter.getDexFileRewriter().rewrite(dexFile);
        Path patchedDexPath = tempDir.resolve(entryName);
        DexFileFactory.writeDexFile(patchedDexPath.toString(), rewrittenDex);
        rewrittenDexFiles.put(entryName, patchedDexPath);
        patchedSignatures.addAll(targetsInDex);
      }

      if (!rewrittenDexFiles.isEmpty()) {
        try (ZFile zFile = ZFile.openReadWrite(workApk.toFile(), ApkUtils.INSTANCE.getZFileOptions$morphe_patcher())) {
          if (sign) {
            List<StoredEntry> staleSigEntries = new ArrayList<>();
            for (StoredEntry entry : zFile.entries()) {
              if (V1_SIG_ENTRY.matcher(entry.getCentralDirectoryHeader().getName()).matches()) {
                staleSigEntries.add(entry);
              }
            }
            for (StoredEntry entry : staleSigEntries) {
              entry.delete();
            }
          }

          for (Map.Entry<String, Path> entry : rewrittenDexFiles.entrySet()) {
            String dexName = entry.getKey();
            StoredEntry existing = zFile.get(dexName);
            boolean compress = existing == null
              || existing.getCentralDirectoryHeader().getCompressionInfoWithWait().getMethod() != CompressionMethod.STORE;
            try (InputStream stream = Files.newInputStream(entry.getValue())) {
              zFile.add(dexName, stream, compress);
            }
          }
        }
      }

      Path stagedOut = tempDir.resolve("out.apk");
      if (sign) {
        String rawKeystore = env("REDDIT_FIX_KEYSTORE");
        File keystoreFile;
        if (!rawKeystore.isEmpty()) {
          keystoreFile = new File(rawKeystore);
          if (!keystoreFile.exists()) {
            throw new IllegalStateException("Keystore file does not exist: " + keystoreFile);
          }
        } else {
          keystoreFile = tempDir.resolve("ephemeral.keystore").toFile();
        }

        String storePassword = System.getenv("REDDIT_FIX_KEYSTORE_PASSWORD");
        if (storePassword == null) storePassword = "";
        String entryPassword = System.getenv("REDDIT_FIX_ENTRY_PASSWORD");
        if (entryPassword == null || entryPassword.isEmpty()) entryPassword = storePassword;
        String alias = env("REDDIT_FIX_ALIAS");
        if (alias.isEmpty() && keystoreFile.exists()) {
          alias = resolveSingleAlias(keystoreFile, storePassword, entryPassword);
        }
        if (alias.isEmpty()) {
          alias = "Morphe";
        }
        String signerName = env("REDDIT_FIX_SIGNER");
        if (signerName.isEmpty()) {
          signerName = "MorfMotion";
        }

        ApkUtils.KeyStoreDetails details = new ApkUtils.KeyStoreDetails(
          keystoreFile,
          storePassword,
          alias,
          entryPassword
        );
        ApkUtils.INSTANCE.signApk(workApk.toFile(), stagedOut.toFile(), signerName, details);

        ApkVerifier.Result verifyResult = new ApkVerifier.Builder(stagedOut.toFile()).build().verify();
        if (!verifyResult.isVerified()) {
          throw new IllegalStateException("Re-signed Reddit APK failed ApkVerifier: " + verifyResult.getAllErrors());
        }
        List<X509Certificate> certs = verifyResult.getSignerCertificates();
        String certSha256 = certs.isEmpty() ? "none" : sha256Hex(certs.get(0).getEncoded());
        System.out.println(
          "Reddit signature verified (v1=" + verifyResult.isVerifiedUsingV1Scheme()
            + ", v2=" + verifyResult.isVerifiedUsingV2Scheme()
            + ", v3=" + verifyResult.isVerifiedUsingV3Scheme()
            + ", certSha256=" + certSha256 + ")"
        );
      } else {
        Files.copy(workApk, stagedOut, StandardCopyOption.REPLACE_EXISTING);
      }

      verifyOutputDex(stagedOut.toFile(), patchedSignatures);
      Files.move(stagedOut, outputApk, StandardCopyOption.REPLACE_EXISTING);
      System.out.println(
        "Reddit Play Integrity DEX fix complete: patched " + patchedSignatures.size()
          + " method(s) " + patchedSignatures
      );
    } finally {
      deleteRecursive(tempDir);
    }
  }

  private static boolean isUnpatchedPlayIntegrityStoreCheck(Method method) {
    if (!"I".equals(method.getReturnType())) return false;
    List<? extends CharSequence> params = method.getParameterTypes();
    if (params.size() != 1 || !"Landroid/content/Context;".equals(params.get(0).toString())) {
      return false;
    }
    MethodImplementation impl = method.getImplementation();
    if (impl == null) return false;

    boolean hasVendingString = false;
    boolean hasGetPackageInfo = false;
    for (Instruction insn : impl.getInstructions()) {
      if (insn instanceof ReferenceInstruction ri) {
        if (ri.getReference() instanceof StringReference sr && "com.android.vending".equals(sr.getString())) {
          hasVendingString = true;
        } else if (ri.getReference() instanceof MethodReference mr
          && "getPackageInfo".equals(mr.getName())
          && "Landroid/content/pm/PackageManager;".equals(mr.getDefiningClass())) {
          hasGetPackageInfo = true;
        }
      }
      if (hasVendingString && hasGetPackageInfo) {
        return true;
      }
    }
    return false;
  }

  private static boolean isPhoneskyClass(ClassDef cd) {
    for (Method method : cd.getMethods()) {
      MethodImplementation impl = method.getImplementation();
      if (impl == null) continue;
      for (Instruction insn : impl.getInstructions()) {
        if (insn instanceof ReferenceInstruction ri && ri.getReference() instanceof StringReference sr) {
          if ("PhoneskyVerificationUtils".equals(sr.getString())) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private static boolean isReturnZero(Method method) {
    MethodImplementation impl = method.getImplementation();
    if (impl == null) return false;
    List<Instruction> insns = new ArrayList<>();
    for (Instruction insn : impl.getInstructions()) {
      insns.add(insn);
      if (insns.size() > 2) break;
    }
    if (insns.size() != 2) return false;
    Instruction first = insns.get(0);
    Instruction second = insns.get(1);
    return first.getOpcode() == Opcode.CONST_4
      && first instanceof Instruction11n n11
      && n11.getRegisterA() == 0
      && n11.getNarrowLiteral() == 0
      && second.getOpcode() == Opcode.RETURN
      && second instanceof Instruction11x x11
      && x11.getRegisterA() == 0;
  }

  private static void verifyOutputDex(File apkFile, Set<String> expectedPatched) throws Exception {
    MultiDexContainer<? extends DexFile> verified = DexFileFactory.loadDexContainer(apkFile, null);
    Set<String> verifiedMatches = new LinkedHashSet<>();

    for (String entryName : verified.getDexEntryNames()) {
      DexFile dex = verified.getEntry(entryName).getDexFile();
      for (ClassDef cd : dex.getClasses()) {
        boolean phoneskyClass = isPhoneskyClass(cd);
        for (Method m : cd.getMethods()) {
          if (isUnpatchedPlayIntegrityStoreCheck(m)) {
            throw new IllegalStateException("Unpatched Play Store integrity check remains in " + entryName + ": " + methodKey(m));
          }
          String key = methodKey(m);
          if (expectedPatched.contains(key) || (phoneskyClass
            && "I".equals(m.getReturnType())
            && m.getParameterTypes().size() == 1
            && "Landroid/content/Context;".equals(m.getParameterTypes().get(0).toString())
            && m.getImplementation() != null)) {
            if (!isReturnZero(m)) {
              throw new IllegalStateException("Expected early return 0 in " + key + " after patching");
            }
            verifiedMatches.add(key);
          }
        }
      }
    }

    if (verifiedMatches.isEmpty()) {
      throw new IllegalStateException("Could not verify any Play Integrity Play Store check method returning 0 in patched Reddit APK");
    }
  }

  private static String resolveSingleAlias(File keystoreFile, String storePassword, String entryPassword) throws Exception {
    Provider bc = new BouncyCastleProvider();
    if (Security.getProvider(bc.getName()) == null) {
      Security.addProvider(bc);
    }

    List<String> passwords = new ArrayList<>();
    if (!storePassword.isEmpty()) passwords.add(storePassword);
    if (!entryPassword.isEmpty() && !passwords.contains(entryPassword)) passwords.add(entryPassword);
    passwords.add("");
    passwords.add("Morphe");

    for (String type : new String[] { "BKS", "PKCS12", "JKS" }) {
      for (String candidate : passwords) {
        try {
          KeyStore ks = "BKS".equals(type) ? KeyStore.getInstance(type, "BC") : KeyStore.getInstance(type);
          try (InputStream in = Files.newInputStream(keystoreFile.toPath())) {
            ks.load(in, candidate.toCharArray());
          }
          List<String> aliases = new ArrayList<>();
          Enumeration<String> en = ks.aliases();
          while (en.hasMoreElements()) {
            String a = en.nextElement();
            if (ks.isKeyEntry(a)) aliases.add(a);
          }
          if (aliases.size() == 1) {
            return aliases.get(0);
          }
        } catch (Exception ignored) {
          // Try next type/password candidate.
        }
      }
    }
    return "";
  }

  private static String methodKey(Method method) {
    StringBuilder sb = new StringBuilder();
    sb.append(method.getDefiningClass()).append("->").append(method.getName()).append('(');
    for (CharSequence p : method.getParameterTypes()) {
      sb.append(p);
    }
    sb.append(')').append(method.getReturnType());
    return sb.toString();
  }

  private static String sha256Hex(byte[] bytes) throws Exception {
    byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < digest.length; i++) {
      if (i > 0) sb.append(':');
      sb.append(String.format(Locale.ROOT, "%02X", digest[i]));
    }
    return sb.toString();
  }

  private static String env(String name) {
    String value = System.getenv(name);
    return value == null ? "" : value.trim();
  }

  private static void deleteRecursive(Path path) {
    try {
      if (!Files.exists(path)) return;
      Files.walk(path)
        .sorted((a, b) -> b.compareTo(a))
        .forEach(p -> {
          try {
            Files.deleteIfExists(p);
          } catch (Exception ignored) {}
        });
    } catch (Exception ignored) {}
  }
}
`;
}

export function applyRedditLoginDexFix({
  apkPath,
  outPath = apkPath,
  cliJarPath = join(root, ".cache/tools/morphe-cli.jar"),
  workDir = join(root, ".cache/tmp/reddit-dex-fix"),
  javaBin = "java",
  javacBin = javacCommand(javaBin),
  keystoreFile = "",
  keystorePassword = "",
  keystoreAlias = "",
  keystoreEntryPassword = "",
  signerName = "MorfMotion",
  unsigned = false,
} = {}) {
  if (!apkPath || !existsSync(apkPath)) {
    throw new Error(`Reddit APK not found: ${apkPath}`);
  }
  if (!existsSync(cliJarPath)) {
    throw new Error(`Morphe CLI jar not found for DEX fix: ${cliJarPath}`);
  }

  const resolvedApk = resolve(apkPath);
  const resolvedOut = resolve(outPath || apkPath);
  mkdirSync(workDir, { recursive: true });
  mkdirSync(dirname(resolvedOut), { recursive: true });

  const javaFile = join(workDir, "RedditPlayIntegrityFix.java");
  writeFileSync(javaFile, redditDexFixJavaSource(), "utf8");

  const compileRes = spawnSync(javacBin, ["-cp", cliJarPath, "-d", workDir, javaFile], {
    cwd: root,
    encoding: "utf8",
  });
  if (compileRes.error) throw compileRes.error;
  if (compileRes.status !== 0) {
    throw new Error(`javac failed compiling RedditPlayIntegrityFix: ${compileRes.stderr || compileRes.stdout}`);
  }

  const classpath = `${cliJarPath}${process.platform === "win32" ? ";" : ":"}${workDir}`;
  const stagedOut = `${resolvedOut}.dexfix.tmp`;
  rmSync(stagedOut, { force: true });

  const childEnv = {
    ...process.env,
    REDDIT_FIX_KEYSTORE: keystoreFile ? resolve(keystoreFile) : "",
    REDDIT_FIX_KEYSTORE_PASSWORD: keystorePassword || "",
    REDDIT_FIX_ALIAS: keystoreAlias || "",
    REDDIT_FIX_ENTRY_PASSWORD: keystoreEntryPassword || "",
    REDDIT_FIX_SIGNER: signerName || "MorfMotion",
  };

  const runRes = spawnSync(
    javaBin,
    ["-cp", classpath, "RedditPlayIntegrityFix", resolvedApk, stagedOut, unsigned ? "--unsigned" : "--sign"],
    {
      cwd: root,
      env: childEnv,
      encoding: "utf8",
      maxBuffer: 1024 * 1024 * 10,
    },
  );
  if (runRes.stdout) process.stdout.write(runRes.stdout);
  if (runRes.stderr) process.stderr.write(runRes.stderr);
  if (runRes.error) {
    rmSync(stagedOut, { force: true });
    throw runRes.error;
  }
  if (runRes.status !== 0) {
    rmSync(stagedOut, { force: true });
    throw new Error(`RedditPlayIntegrityFix failed with status ${runRes.status}`);
  }

  renameSync(stagedOut, resolvedOut);
  return {
    outputPath: resolvedOut,
    stdout: runRes.stdout || "",
  };
}

function parseCliArgs(argv) {
  const opts = { unsigned: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apk" && argv[i + 1]) opts.apkPath = argv[++i];
    else if (arg === "--out" && argv[i + 1]) opts.outPath = argv[++i];
    else if (arg === "--cli" && argv[i + 1]) opts.cliJarPath = argv[++i];
    else if (arg === "--keystore" && argv[i + 1]) opts.keystoreFile = argv[++i];
    else if (arg === "--alias" && argv[i + 1]) opts.keystoreAlias = argv[++i];
    else if (arg === "--signer" && argv[i + 1]) opts.signerName = argv[++i];
    else if (arg === "--unsigned") opts.unsigned = true;
  }
  return opts;
}

const isMain = process.argv[1] && (
  resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.apkPath) {
    console.error("Usage: node scripts/reddit-dex-fix.mjs --apk <path> [--out <path>] [--cli <morphe-cli.jar>] [--unsigned]");
    process.exit(1);
  }
  applyRedditLoginDexFix({
    ...opts,
    keystoreFile: opts.keystoreFile || process.env.KEYSTORE_FILE || process.env.KEYSTORE_PATH || "",
    keystorePassword: process.env.KEYSTORE_PASSWORD || "",
    keystoreAlias: opts.keystoreAlias || process.env.KEYSTORE_ALIAS || "",
    keystoreEntryPassword: process.env.KEYSTORE_ENTRY_PASSWORD || "",
    signerName: opts.signerName || process.env.SIGNER_NAME || "MorfMotion",
  });
}

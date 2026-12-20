#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const TRUECALLER_REQUIRED_ENABLED_PATCHES = [
  "GmsCore support",
  "Spoof signature",
  "Enable Premium",
  "Disable ads",
  "Patch settings",
  "Disable nags",
  "Hide promotions",
  "Hide Premium tab",
  "Hide subscription offers",
  "Hide profile menu items",
  "Hide Assistant tab",
  "Hide family button",
  "Disable Who viewed me",
];

export function ensureTruecallerOptionsData(parsed) {
  const isArray = Array.isArray(parsed);
  const rawBundles = isArray ? parsed : [parsed];
  const bundles = rawBundles.filter((entry) => entry && typeof entry === "object");

  if (!bundles.length) {
    throw new Error("Truecaller options JSON does not contain a valid bundle object.");
  }

  let changed = bundles.length > 1;
  const targetBundle = bundles[bundles.length - 1];

  if (!targetBundle.patches || typeof targetBundle.patches !== "object") {
    targetBundle.patches = {};
    changed = true;
  }

  for (const patchName of TRUECALLER_REQUIRED_ENABLED_PATCHES) {
    const existing = targetBundle.patches[patchName];
    if (!existing || typeof existing !== "object") {
      targetBundle.patches[patchName] = { enabled: true };
      changed = true;
    } else if (existing.enabled !== true) {
      existing.enabled = true;
      changed = true;
    }
  }

  const normalized = isArray ? [targetBundle] : targetBundle;
  return { data: normalized, changed };
}

export function ensureTruecallerOptionsFile(optionsPath) {
  if (!optionsPath || !existsSync(optionsPath)) return false;

  const parsed = JSON.parse(readFileSync(optionsPath, "utf8"));
  const { data, changed } = ensureTruecallerOptionsData(parsed);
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
  throw new Error("javac (JDK 17+) is required to apply the Truecaller Premium UI fix.");
}

export function truecallerFixJavaSource() {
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
import com.android.tools.smali.dexlib2.iface.instruction.OneRegisterInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.formats.Instruction11n;
import com.android.tools.smali.dexlib2.iface.instruction.formats.Instruction11x;
import com.android.tools.smali.dexlib2.iface.instruction.formats.Instruction21c;
import com.android.tools.smali.dexlib2.iface.instruction.formats.Instruction31c;
import com.android.tools.smali.dexlib2.iface.reference.FieldReference;
import com.android.tools.smali.dexlib2.iface.reference.StringReference;
import com.android.tools.smali.dexlib2.immutable.instruction.ImmutableInstruction21c;
import com.android.tools.smali.dexlib2.immutable.instruction.ImmutableInstruction31c;
import com.android.tools.smali.dexlib2.immutable.reference.ImmutableStringReference;
import com.android.tools.smali.dexlib2.rewriter.DexRewriter;
import com.android.tools.smali.dexlib2.rewriter.InstructionRewriter;
import com.android.tools.smali.dexlib2.rewriter.Rewriter;
import com.android.tools.smali.dexlib2.rewriter.RewriterModule;
import com.android.tools.smali.dexlib2.rewriter.Rewriters;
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
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

public final class TruecallerPremiumUiFix {
  private static final Pattern V1_SIG_ENTRY = Pattern.compile(
    "^META-INF/(?:MANIFEST\\.MF|[^/]+\\.(?:SF|RSA|DSA|EC)|SIG-[^/]*)$",
    Pattern.CASE_INSENSITIVE
  );
  private static final String REGISTRY_CLASS = "Lapp/template/extension/hevalcontrols/Registry;";
  private static final String REGISTRY_PREFIX = "hevalcontrols-registry:";
  private static final String PREMIUM_TIER_GOLD = "Lcom/truecaller/premium/data/tier/PremiumTierType;->GOLD:Lcom/truecaller/premium/data/tier/PremiumTierType;";
  private static final String PREMIUM_FEATURE_TYPE = "Lcom/truecaller/premium/data/feature/PremiumFeature;";

  // Upstream HevalFeature declares several anti-upsell / clean-UI switches opt-in (default=0)
  // even when the patch is enabled (v3.5.0 moved hide_premium_tab, hide_subscription_offers,
  // hide_assistant_tab, and hide_family_button to default=false alongside hide_profile_premium_banner
  // and disable_who_viewed_me). MorfMotion flips their default column (index 4) to 1 so fresh
  // installs ship clean out of the box (still toggleable under Settings -> Patch settings).
  private static final List<String> REQUIRED_ENABLED_FEATURE_IDS = Arrays.asList(
    "truecaller.hide_premium_tab",
    "truecaller.hide_subscription_offers",
    "truecaller.hide_profile_premium_banner",
    "truecaller.hide_assistant_tab",
    "truecaller.hide_family_button",
    "truecaller.disable_who_viewed_me",
    "truecaller.hide_promotions",
    "truecaller.disable_nags"
  );

  private static final Set<String> FORCE_DEFAULT_ON_IDS = Set.copyOf(REQUIRED_ENABLED_FEATURE_IDS);

  public static void main(String[] args) throws Exception {
    if (args.length < 3) {
      throw new IllegalArgumentException("Usage: TruecallerPremiumUiFix <input.apk> <output.apk> <--sign|--unsigned>");
    }

    Path inputApk = Path.of(args[0]).toAbsolutePath();
    Path outputApk = Path.of(args[1]).toAbsolutePath();
    boolean sign = "--sign".equals(args[2]);
    if (!sign && !"--unsigned".equals(args[2])) {
      throw new IllegalArgumentException("Expected --sign or --unsigned, got: " + args[2]);
    }

    Path tempDir = Files.createTempDirectory(outputApk.getParent(), "truecaller-fix-");
    try {
      Path workApk = tempDir.resolve("work.apk");
      Files.copy(inputApk, workApk, StandardCopyOption.REPLACE_EXISTING);

      Map<String, Path> rewrittenDexFiles = new LinkedHashMap<>();
      Set<String> flippedIds = new LinkedHashSet<>();
      boolean foundRegistry = false;

      MultiDexContainer<? extends DexFile> container = DexFileFactory.loadDexContainer(inputApk.toFile(), null);
      for (String entryName : container.getDexEntryNames()) {
        DexFile dexFile = container.getEntry(entryName).getDexFile();
        String originalEncoded = findRegistryEncodedString(dexFile);
        if (originalEncoded == null) {
          continue;
        }
        foundRegistry = true;

        RegistryRewriteResult rewritten = rewriteRegistryDefaults(originalEncoded);
        flippedIds.addAll(rewritten.flippedIds);
        if (!rewritten.changed) {
          continue;
        }

        final String updatedEncoded = rewritten.encoded;
        DexRewriter rewriter = new DexRewriter(new RewriterModule() {
          @Override
          public Rewriter<Instruction> getInstructionRewriter(Rewriters rewriters) {
            return new InstructionRewriter(rewriters) {
              @Override
              public Instruction rewrite(Instruction value) {
                Instruction rewrittenInsn = super.rewrite(value);
                if (rewrittenInsn instanceof ReferenceInstruction ri
                  && ri.getReference() instanceof StringReference sr
                  && sr.getString().startsWith(REGISTRY_PREFIX)) {
                  int reg = ((OneRegisterInstruction) rewrittenInsn).getRegisterA();
                  ImmutableStringReference newRef = new ImmutableStringReference(updatedEncoded);
                  if (rewrittenInsn.getOpcode() == Opcode.CONST_STRING_JUMBO || rewrittenInsn instanceof Instruction31c) {
                    return new ImmutableInstruction31c(Opcode.CONST_STRING_JUMBO, reg, newRef);
                  }
                  return new ImmutableInstruction21c(Opcode.CONST_STRING, reg, newRef);
                }
                return rewrittenInsn;
              }
            };
          }
        });

        DexFile rewrittenDex = rewriter.getDexFileRewriter().rewrite(dexFile);
        Path patchedDexPath = tempDir.resolve(entryName);
        DexFileFactory.writeDexFile(patchedDexPath.toString(), rewrittenDex);
        rewrittenDexFiles.put(entryName, patchedDexPath);
      }

      if (!foundRegistry) {
        throw new IllegalStateException("HevalControls Registry.encoded() not found in Truecaller APK");
      }

      if (!rewrittenDexFiles.isEmpty() || sign) {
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
        String rawKeystore = env("TRUECALLER_FIX_KEYSTORE");
        File keystoreFile;
        if (!rawKeystore.isEmpty()) {
          keystoreFile = new File(rawKeystore);
          if (!keystoreFile.exists()) {
            throw new IllegalStateException("Keystore file does not exist: " + keystoreFile);
          }
        } else {
          keystoreFile = tempDir.resolve("ephemeral.keystore").toFile();
        }

        String storePassword = System.getenv("TRUECALLER_FIX_KEYSTORE_PASSWORD");
        if (storePassword == null) storePassword = "";
        String entryPassword = System.getenv("TRUECALLER_FIX_ENTRY_PASSWORD");
        if (entryPassword == null || entryPassword.isEmpty()) entryPassword = storePassword;
        String alias = env("TRUECALLER_FIX_ALIAS");
        if (alias.isEmpty() && keystoreFile.exists()) {
          alias = resolveSingleAlias(keystoreFile, storePassword, entryPassword);
        }
        if (alias.isEmpty()) {
          alias = "Morphe";
        }
        String signerName = env("TRUECALLER_FIX_SIGNER");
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
          throw new IllegalStateException("Re-signed Truecaller APK failed ApkVerifier: " + verifyResult.getAllErrors());
        }
        List<X509Certificate> certs = verifyResult.getSignerCertificates();
        String certSha256 = certs.isEmpty() ? "none" : sha256Hex(certs.get(0).getEncoded());
        System.out.println(
          "Truecaller signature verified (v1=" + verifyResult.isVerifiedUsingV1Scheme()
            + ", v2=" + verifyResult.isVerifiedUsingV2Scheme()
            + ", v3=" + verifyResult.isVerifiedUsingV3Scheme()
            + ", certSha256=" + certSha256 + ")"
        );
      } else {
        Files.copy(workApk, stagedOut, StandardCopyOption.REPLACE_EXISTING);
      }

      verifyOutputDex(stagedOut.toFile());
      Files.move(stagedOut, outputApk, StandardCopyOption.REPLACE_EXISTING);
      System.out.println(
        "Truecaller Premium UI fix complete: flipped defaults=" + flippedIds
          + ", verified features=" + REQUIRED_ENABLED_FEATURE_IDS.size()
      );
    } finally {
      deleteRecursive(tempDir);
    }
  }

  private static String findRegistryEncodedString(DexFile dexFile) {
    for (ClassDef cd : dexFile.getClasses()) {
      if (!REGISTRY_CLASS.equals(cd.getType())) continue;
      for (Method m : cd.getMethods()) {
        if (!"encoded".equals(m.getName()) || m.getImplementation() == null) continue;
        for (Instruction insn : m.getImplementation().getInstructions()) {
          if (insn instanceof ReferenceInstruction ri && ri.getReference() instanceof StringReference sr) {
            if (sr.getString().startsWith(REGISTRY_PREFIX)) {
              return sr.getString();
            }
          }
        }
      }
    }
    return null;
  }

  private static final class RegistryRewriteResult {
    final String encoded;
    final boolean changed;
    final Set<String> flippedIds;

    RegistryRewriteResult(String encoded, boolean changed, Set<String> flippedIds) {
      this.encoded = encoded;
      this.changed = changed;
      this.flippedIds = flippedIds;
    }
  }

  private static RegistryRewriteResult rewriteRegistryDefaults(String raw) {
    String[] lines = raw.split("\n", -1);
    StringBuilder out = new StringBuilder();
    boolean changed = false;
    Set<String> flipped = new LinkedHashSet<>();

    for (int i = 0; i < lines.length; i++) {
      String line = lines[i];
      if (i == 0 || line.isEmpty()) {
        out.append(line);
      } else {
        String[] fields = line.split("\t", -1);
        if (fields.length >= 8 && FORCE_DEFAULT_ON_IDS.contains(fields[0]) && !"1".equals(fields[4])) {
          fields[4] = "1";
          changed = true;
          flipped.add(fields[0]);
          out.append(String.join("\t", fields));
        } else {
          out.append(line);
        }
      }
      if (i + 1 < lines.length) {
        out.append('\n');
      }
    }
    return new RegistryRewriteResult(out.toString(), changed, flipped);
  }

  private static void verifyOutputDex(File apkFile) throws Exception {
    MultiDexContainer<? extends DexFile> container = DexFileFactory.loadDexContainer(apkFile, null);
    String registryStr = null;
    boolean hasGoldTierReturn = false;
    boolean hasFeatureAvailableOverride = false;

    for (String entryName : container.getDexEntryNames()) {
      DexFile dex = container.getEntry(entryName).getDexFile();
      if (registryStr == null) {
        registryStr = findRegistryEncodedString(dex);
      }
      for (ClassDef cd : dex.getClasses()) {
        for (Method m : cd.getMethods()) {
          MethodImplementation impl = m.getImplementation();
          if (impl == null) continue;
          if (!hasGoldTierReturn
            && "Lcom/truecaller/premium/data/tier/PremiumTierType;".equals(m.getReturnType())
            && m.getParameterTypes().isEmpty()) {
            List<Instruction> insns = new ArrayList<>();
            for (Instruction insn : impl.getInstructions()) {
              insns.add(insn);
              if (insns.size() >= 2) break;
            }
            if (insns.size() >= 2
              && insns.get(0).getOpcode() == Opcode.SGET_OBJECT
              && insns.get(0) instanceof ReferenceInstruction ri
              && ri.getReference() instanceof FieldReference fr
              && PREMIUM_TIER_GOLD.equals(fr.toString())
              && insns.get(1).getOpcode() == Opcode.RETURN_OBJECT) {
              hasGoldTierReturn = true;
            }
          }
          if (!hasFeatureAvailableOverride
            && "Z".equals(m.getReturnType())
            && m.getParameterTypes().size() == 2
            && PREMIUM_FEATURE_TYPE.equals(m.getParameterTypes().get(0).toString())
            && "Z".equals(m.getParameterTypes().get(1).toString())) {
            boolean sawCallAssistant = false;
            boolean sawFamilySharing = false;
            boolean sawReturnOne = false;
            int idx = 0;
            List<Instruction> list = new ArrayList<>();
            for (Instruction insn : impl.getInstructions()) {
              list.add(insn);
              if (idx < 20 && insn instanceof ReferenceInstruction ri && ri.getReference() instanceof FieldReference fr) {
                if ("CALL_ASSISTANT".equals(fr.getName())) sawCallAssistant = true;
                if ("FAMILY_SHARING".equals(fr.getName())) sawFamilySharing = true;
              }
              idx++;
            }
            for (int i = 0; i + 1 < list.size() && i < 20; i++) {
              if (list.get(i).getOpcode() == Opcode.CONST_4
                && list.get(i) instanceof Instruction11n n11
                && n11.getNarrowLiteral() == 1
                && list.get(i + 1).getOpcode() == Opcode.RETURN
                && list.get(i + 1) instanceof Instruction11x x11
                && x11.getRegisterA() == n11.getRegisterA()) {
                sawReturnOne = true;
                break;
              }
            }
            if (sawCallAssistant && sawFamilySharing && sawReturnOne) {
              hasFeatureAvailableOverride = true;
            }
          }
        }
      }
    }

    if (registryStr == null) {
      throw new IllegalStateException("Registry.encoded() missing in final Truecaller APK");
    }
    if (!hasGoldTierReturn) {
      throw new IllegalStateException("Enable Premium Gold tier getter missing in final Truecaller APK");
    }
    if (!hasFeatureAvailableOverride) {
      throw new IllegalStateException("Enable Premium feature availability override missing in final Truecaller APK");
    }

    Map<String, String> defaults = new LinkedHashMap<>();
    String[] lines = registryStr.split("\n", -1);
    for (int i = 1; i < lines.length; i++) {
      if (lines[i].isEmpty()) continue;
      String[] fields = lines[i].split("\t", -1);
      if (fields.length >= 8) {
        defaults.put(fields[0], fields[4]);
      }
    }

    List<String> missing = new ArrayList<>();
    List<String> notDefaultOn = new ArrayList<>();
    for (String req : REQUIRED_ENABLED_FEATURE_IDS) {
      if (!defaults.containsKey(req)) {
        missing.add(req);
      } else if (!"1".equals(defaults.get(req))) {
        notDefaultOn.add(req + "=" + defaults.get(req));
      }
    }
    if (!missing.isEmpty() || !notDefaultOn.isEmpty()) {
      throw new IllegalStateException(
        "Truecaller Registry check failed: missing=" + missing + ", notDefaultOn=" + notDefaultOn
      );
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

export function applyTruecallerFix({
  apkPath,
  outPath = apkPath,
  cliJarPath = join(root, ".cache/tools/morphe-cli.jar"),
  workDir = join(root, ".cache/tmp/truecaller-fix"),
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
    throw new Error(`Truecaller APK not found: ${apkPath}`);
  }
  if (!existsSync(cliJarPath)) {
    throw new Error(`Morphe CLI jar not found for Truecaller fix: ${cliJarPath}`);
  }

  const resolvedApk = resolve(apkPath);
  const resolvedOut = resolve(outPath || apkPath);
  mkdirSync(workDir, { recursive: true });
  mkdirSync(dirname(resolvedOut), { recursive: true });

  const javaFile = join(workDir, "TruecallerPremiumUiFix.java");
  writeFileSync(javaFile, truecallerFixJavaSource(), "utf8");

  const compileRes = spawnSync(javacBin, ["-cp", cliJarPath, "-d", workDir, javaFile], {
    cwd: root,
    encoding: "utf8",
  });
  if (compileRes.error) throw compileRes.error;
  if (compileRes.status !== 0) {
    throw new Error(`javac failed compiling TruecallerPremiumUiFix: ${compileRes.stderr || compileRes.stdout}`);
  }

  const classpath = `${cliJarPath}${process.platform === "win32" ? ";" : ":"}${workDir}`;
  const stagedOut = `${resolvedOut}.truecallerfix.tmp`;
  rmSync(stagedOut, { force: true });

  const childEnv = {
    ...process.env,
    TRUECALLER_FIX_KEYSTORE: keystoreFile ? resolve(keystoreFile) : "",
    TRUECALLER_FIX_KEYSTORE_PASSWORD: keystorePassword || "",
    TRUECALLER_FIX_ALIAS: keystoreAlias || "",
    TRUECALLER_FIX_ENTRY_PASSWORD: keystoreEntryPassword || "",
    TRUECALLER_FIX_SIGNER: signerName || "MorfMotion",
  };

  const runRes = spawnSync(
    javaBin,
    ["-cp", classpath, "TruecallerPremiumUiFix", resolvedApk, stagedOut, unsigned ? "--unsigned" : "--sign"],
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
    throw new Error(`TruecallerPremiumUiFix failed with status ${runRes.status}`);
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
    console.error("Usage: node scripts/truecaller-fix.mjs --apk <path> [--out <path>] [--cli <morphe-cli.jar>] [--unsigned]");
    process.exit(1);
  }
  applyTruecallerFix({
    ...opts,
    keystoreFile: opts.keystoreFile || process.env.KEYSTORE_FILE || process.env.KEYSTORE_PATH || "",
    keystorePassword: process.env.KEYSTORE_PASSWORD || "",
    keystoreAlias: opts.keystoreAlias || process.env.KEYSTORE_ALIAS || "",
    keystoreEntryPassword: process.env.KEYSTORE_ENTRY_PASSWORD || "",
    signerName: opts.signerName || process.env.SIGNER_NAME || "MorfMotion",
  });
}

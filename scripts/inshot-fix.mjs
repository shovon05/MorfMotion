#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function ensureInshotOptionsData(parsed) {
  const isArray = Array.isArray(parsed);
  const rawBundles = isArray ? parsed : [parsed];
  const bundles = rawBundles.filter((entry) => entry && typeof entry === "object");

  if (!bundles.length) {
    throw new Error("InShot options JSON does not contain a valid bundle object.");
  }

  let changed = bundles.length > 1;
  const targetBundle = bundles[bundles.length - 1];

  if (!targetBundle.patches || typeof targetBundle.patches !== "object") {
    targetBundle.patches = {};
    changed = true;
  }

  for (const requiredPatch of ["Fix video engine on re-sign", "Unlock Premium"]) {
    const existing = targetBundle.patches[requiredPatch];
    if (!existing || typeof existing !== "object") {
      targetBundle.patches[requiredPatch] = { enabled: true };
      changed = true;
    } else if (existing.enabled !== true) {
      existing.enabled = true;
      changed = true;
    }
  }

  const normalized = isArray ? [targetBundle] : targetBundle;
  return { data: normalized, changed };
}

export function ensureInshotOptionsFile(optionsPath) {
  if (!optionsPath || !existsSync(optionsPath)) return false;

  const parsed = JSON.parse(readFileSync(optionsPath, "utf8"));
  const { data, changed } = ensureInshotOptionsData(parsed);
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
  throw new Error("javac (JDK 17+) is required to apply the InShot native/Pro fix.");
}

export function inshotFixJavaSource() {
  return String.raw`import app.morphe.patcher.apk.ApkUtils;
import com.android.apksig.ApkVerifier;
import com.android.tools.build.apkzlib.zip.CompressionMethod;
import com.android.tools.build.apkzlib.zip.StoredEntry;
import com.android.tools.build.apkzlib.zip.ZFile;
import com.android.tools.smali.dexlib2.AccessFlags;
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
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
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
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

public final class InshotNativeAndProFix {
  private static final Pattern V1_SIG_ENTRY = Pattern.compile(
    "^META-INF/(?:MANIFEST\\\\.MF|[^/]+\\\\.(?:SF|RSA|DSA|EC)|SIG-[^/]*)$",
    Pattern.CASE_INSENSITIVE
  );
  private static final int EM_ARM = 40;
  private static final int EM_AARCH64 = 183;
  private static final int SHT_PROGBITS = 1;
  private static final int SHT_STRTAB = 3;
  private static final int SHT_RELA = 4;
  private static final int SHT_REL = 9;
  private static final int SHT_DYNSYM = 11;
  private static final long SHF_EXECINSTR = 0x4L;
  private static final int PT_LOAD = 1;

  public static void main(String[] args) throws Exception {
    if (args.length < 3) {
      throw new IllegalArgumentException("Usage: InshotNativeAndProFix <input.apk> <output.apk> <--sign|--unsigned>");
    }

    Path inputApk = Path.of(args[0]).toAbsolutePath();
    Path outputApk = Path.of(args[1]).toAbsolutePath();
    boolean sign = "--sign".equals(args[2]);
    if (!sign && !"--unsigned".equals(args[2])) {
      throw new IllegalArgumentException("Expected --sign or --unsigned, got: " + args[2]);
    }

    Path tempDir = Files.createTempDirectory(outputApk.getParent(), "inshot-fix-");
    try {
      Path workApk = tempDir.resolve("work.apk");
      Files.copy(inputApk, workApk, StandardCopyOption.REPLACE_EXISTING);

      // 1. Inspect and patch lib/*/libisvideoengine.so native kill(getpid(), 9) checks.
      Map<String, byte[]> patchedLibs = new LinkedHashMap<>();
      int totalLibsFound = 0;
      int totalKillSitesPatched = 0;
      int totalKillSitesAlreadyPatched = 0;

      try (ZipFile zip = new ZipFile(inputApk.toFile())) {
        Enumeration<? extends ZipEntry> entries = zip.entries();
        while (entries.hasMoreElements()) {
          ZipEntry entry = entries.nextElement();
          String name = entry.getName();
          if (name.startsWith("lib/") && name.endsWith("/libisvideoengine.so")) {
            totalLibsFound++;
            byte[] originalBytes;
            try (InputStream in = zip.getInputStream(entry)) {
              originalBytes = in.readAllBytes();
            }
            NativePatchResult nativeRes = patchVideoEngineElf(name, originalBytes);
            totalKillSitesPatched += nativeRes.patchedCount;
            totalKillSitesAlreadyPatched += nativeRes.alreadyPatchedCount;
            if (nativeRes.changed) {
              patchedLibs.put(name, nativeRes.bytes);
            }
          }
        }
      }

      if (totalLibsFound == 0) {
        throw new IllegalStateException("No lib/*/libisvideoengine.so found in InShot APK");
      }

      // 2. Inspect and patch DEX Unlock Premium gate on the SubscribeProOfHw class.
      Map<String, Path> rewrittenDexFiles = new LinkedHashMap<>();
      Set<String> patchedProMethods = new LinkedHashSet<>();
      Set<String> alreadyPatchedProMethods = new LinkedHashSet<>();

      MultiDexContainer<? extends DexFile> container = DexFileFactory.loadDexContainer(inputApk.toFile(), null);
      for (String entryName : container.getDexEntryNames()) {
        DexFile dexFile = container.getEntry(entryName).getDexFile();
        Set<String> targetsInDex = new LinkedHashSet<>();

        for (ClassDef cd : dexFile.getClasses()) {
          if (!classReferencesString(cd, "SubscribeProOfHw")) {
            continue;
          }
          ProTargetResult proTarget = findProCheckMethods(cd);
          targetsInDex.addAll(proTarget.toPatchKeys);
          alreadyPatchedProMethods.addAll(proTarget.alreadyPatchedKeys);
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
                    new ImmutableInstruction11n(Opcode.CONST_4, 0, 1),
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
        patchedProMethods.addAll(targetsInDex);
      }

      if (patchedProMethods.isEmpty() && alreadyPatchedProMethods.isEmpty()) {
        throw new IllegalStateException("Could not locate InShot SubscribeProOfHw Pro entitlement check method in DEX");
      }

      // 3. Update APK entries if any native libs or DEX files changed, or strip stale v1 sigs when signing.
      if (!patchedLibs.isEmpty() || !rewrittenDexFiles.isEmpty() || sign) {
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

          for (Map.Entry<String, byte[]> entry : patchedLibs.entrySet()) {
            String libName = entry.getKey();
            StoredEntry existing = zFile.get(libName);
            boolean compress = existing == null
              || existing.getCentralDirectoryHeader().getCompressionInfoWithWait().getMethod() != CompressionMethod.STORE;
            try (InputStream stream = new ByteArrayInputStream(entry.getValue())) {
              zFile.add(libName, stream, compress);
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

      // 4. Sign APK if requested.
      Path stagedOut = tempDir.resolve("out.apk");
      if (sign) {
        String rawKeystore = env("INSHOT_FIX_KEYSTORE");
        File keystoreFile;
        if (!rawKeystore.isEmpty()) {
          keystoreFile = new File(rawKeystore);
          if (!keystoreFile.exists()) {
            throw new IllegalStateException("Keystore file does not exist: " + keystoreFile);
          }
        } else {
          keystoreFile = tempDir.resolve("ephemeral.keystore").toFile();
        }

        String storePassword = System.getenv("INSHOT_FIX_KEYSTORE_PASSWORD");
        if (storePassword == null) storePassword = "";
        String entryPassword = System.getenv("INSHOT_FIX_ENTRY_PASSWORD");
        if (entryPassword == null || entryPassword.isEmpty()) entryPassword = storePassword;
        String alias = env("INSHOT_FIX_ALIAS");
        if (alias.isEmpty() && keystoreFile.exists()) {
          alias = resolveSingleAlias(keystoreFile, storePassword, entryPassword);
        }
        if (alias.isEmpty()) {
          alias = "Morphe";
        }
        String signerName = env("INSHOT_FIX_SIGNER");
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
          throw new IllegalStateException("Re-signed InShot APK failed ApkVerifier: " + verifyResult.getAllErrors());
        }
        List<X509Certificate> certs = verifyResult.getSignerCertificates();
        String certSha256 = certs.isEmpty() ? "none" : sha256Hex(certs.get(0).getEncoded());
        System.out.println(
          "InShot signature verified (v1=" + verifyResult.isVerifiedUsingV1Scheme()
            + ", v2=" + verifyResult.isVerifiedUsingV2Scheme()
            + ", v3=" + verifyResult.isVerifiedUsingV3Scheme()
            + ", certSha256=" + certSha256 + ")"
        );
      } else {
        Files.copy(workApk, stagedOut, StandardCopyOption.REPLACE_EXISTING);
      }

      // 5. Post-verify both ELF binaries and DEX Pro check inside final staged APK.
      verifyOutputApk(stagedOut.toFile(), patchedProMethods, alreadyPatchedProMethods);
      Files.move(stagedOut, outputApk, StandardCopyOption.REPLACE_EXISTING);

      System.out.println(
        "InShot native/Pro fix complete: libs=" + totalLibsFound
          + " (killSitesPatched=" + totalKillSitesPatched
          + ", killSitesAlreadyPatched=" + totalKillSitesAlreadyPatched + "), "
          + "proMethodsPatched=" + patchedProMethods
          + ", proMethodsAlreadyPatched=" + alreadyPatchedProMethods
      );
    } finally {
      deleteRecursive(tempDir);
    }
  }

  private static final class NativePatchResult {
    final byte[] bytes;
    final int patchedCount;
    final int alreadyPatchedCount;
    final boolean changed;

    NativePatchResult(byte[] bytes, int patchedCount, int alreadyPatchedCount, boolean changed) {
      this.bytes = bytes;
      this.patchedCount = patchedCount;
      this.alreadyPatchedCount = alreadyPatchedCount;
      this.changed = changed;
    }
  }

  private static final class ElfSection {
    String name;
    int type;
    long flags;
    long addr;
    long offset;
    long size;
    int link;
    int info;
    long entsize;
  }

  private static final class LoadSegment {
    long vaddr;
    long offset;
    long filesz;
  }

  private static NativePatchResult patchVideoEngineElf(String entryName, byte[] input) {
    byte[] data = Arrays.copyOf(input, input.length);
    if (data.length < 64 || data[0] != 0x7f || data[1] != 'E' || data[2] != 'L' || data[3] != 'F') {
      throw new IllegalStateException(entryName + ": not a valid ELF binary");
    }
    int elfClass = data[4] & 0xff;
    int elfData = data[5] & 0xff;
    if (elfData != 1) {
      throw new IllegalStateException(entryName + ": expected little-endian ELF");
    }

    ByteBuffer buf = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
    int machine = buf.getShort(18) & 0xffff;

    if (elfClass == 2 && machine == EM_AARCH64) {
      return patchArm64VideoEngine(entryName, data, buf);
    } else if (elfClass == 1 && machine == EM_ARM) {
      return patchArm32VideoEngine(entryName, data, buf);
    } else {
      throw new IllegalStateException(entryName + ": unsupported ELF class=" + elfClass + " machine=" + machine);
    }
  }

  private static NativePatchResult patchArm64VideoEngine(String entryName, byte[] data, ByteBuffer buf) {
    long shoff = buf.getLong(40);
    int shentsize = buf.getShort(58) & 0xffff;
    int shnum = buf.getShort(60) & 0xffff;
    int shstrndx = buf.getShort(62) & 0xffff;

    List<ElfSection> sections = readElf64Sections(data, buf, shoff, shentsize, shnum, shstrndx);
    long killPltAddr = resolvePltSymbolAddr64(entryName, data, buf, sections, "kill");
    long getpidPltAddr = resolvePltSymbolAddr64(entryName, data, buf, sections, "getpid");
    if (killPltAddr <= 0) {
      throw new IllegalStateException(entryName + ": could not resolve kill@plt in arm64 ELF");
    }

    int patched = 0;
    int alreadyPatched = 0;

    for (ElfSection sec : sections) {
      if (sec.type != SHT_PROGBITS || (sec.flags & SHF_EXECINSTR) == 0 || sec.name.equals(".plt")) {
        continue;
      }
      int start = (int) sec.offset;
      int end = (int) (sec.offset + sec.size);
      for (int off = start; off + 4 <= end; off += 4) {
        int insn = buf.getInt(off);
        long vaddr = sec.addr + (off - sec.offset);
        if (isArm64BlTo(insn, vaddr, killPltAddr) && hasPrecedingArm64SigkillImm(buf, off, start)) {
          // Replace BL kill@plt with ARM64 NOP (0xD503201F -> 1F 20 03 D5)
          buf.putInt(off, 0xD503201F);
          patched++;
        } else if (insn == 0xD503201F && hasPrecedingArm64SigkillImm(buf, off, start)
          && getpidPltAddr > 0 && hasPrecedingArm64BlTo(buf, off, sec.addr, sec.offset, start, getpidPltAddr)) {
          alreadyPatched++;
        }
      }
    }

    // Re-scan to prove zero unpatched kill(getpid(), 9) sites remain.
    int remaining = countRemainingArm64KillSites(buf, sections, killPltAddr);
    if (remaining > 0) {
      throw new IllegalStateException(entryName + ": " + remaining + " unpatched arm64 kill(getpid(), 9) site(s) remain");
    }
    if (patched + alreadyPatched == 0) {
      throw new IllegalStateException(entryName + ": found 0 arm64 kill(getpid(), 9) sites (expected >= 1)");
    }

    return new NativePatchResult(data, patched, alreadyPatched, patched > 0);
  }

  private static NativePatchResult patchArm32VideoEngine(String entryName, byte[] data, ByteBuffer buf) {
    int shoff = buf.getInt(32);
    int shentsize = buf.getShort(46) & 0xffff;
    int shnum = buf.getShort(48) & 0xffff;
    int shstrndx = buf.getShort(50) & 0xffff;

    List<ElfSection> sections = readElf32Sections(data, buf, shoff, shentsize, shnum, shstrndx);
    long killPltAddr = resolvePltSymbolAddr32(entryName, data, buf, sections, "kill");
    long getpidPltAddr = resolvePltSymbolAddr32(entryName, data, buf, sections, "getpid");
    if (killPltAddr <= 0) {
      throw new IllegalStateException(entryName + ": could not resolve kill@plt in armeabi-v7a ELF");
    }

    int patched = 0;
    int alreadyPatched = 0;

    for (ElfSection sec : sections) {
      if (sec.type != SHT_PROGBITS || (sec.flags & SHF_EXECINSTR) == 0 || sec.name.equals(".plt")) {
        continue;
      }
      int start = (int) sec.offset;
      int end = (int) (sec.offset + sec.size);

      // Scan 16-bit aligned Thumb-2 instructions.
      for (int off = start; off + 4 <= end; off += 2) {
        int hw1 = buf.getShort(off) & 0xffff;
        int hw2 = buf.getShort(off + 2) & 0xffff;
        long vaddr = sec.addr + (off - sec.offset);

        if (isThumbBlxTo(hw1, hw2, vaddr, killPltAddr) && hasPrecedingThumbSigkillImm(buf, off, start)) {
          // Replace 32-bit Thumb-2 BLX kill@plt with two Thumb NOPs (0xBF00 0xBF00 -> 00 BF 00 BF).
          buf.putShort(off, (short) 0xBF00);
          buf.putShort(off + 2, (short) 0xBF00);
          patched++;
          off += 2;
        } else if (hw1 == 0xBF00 && hw2 == 0xBF00 && hasPrecedingThumbSigkillImm(buf, off, start)
          && getpidPltAddr > 0 && hasPrecedingThumbBlxTo(buf, off, sec.addr, sec.offset, start, getpidPltAddr)) {
          alreadyPatched++;
          off += 2;
        }
      }

      // Also scan 32-bit aligned ARM-mode BL instructions in case any function is compiled as ARM.
      for (int off = start; off + 4 <= end; off += 4) {
        int insn = buf.getInt(off);
        long vaddr = sec.addr + (off - sec.offset);
        if (isArm32BlTo(insn, vaddr, killPltAddr) && hasPrecedingArm32SigkillImm(buf, off, start)) {
          // ARM NOP: 0xE1A00000 (mov r0, r0)
          buf.putInt(off, 0xE1A00000);
          patched++;
        } else if (insn == 0xE1A00000 && hasPrecedingArm32SigkillImm(buf, off, start)
          && getpidPltAddr > 0 && hasPrecedingArm32BlTo(buf, off, sec.addr, sec.offset, start, getpidPltAddr)) {
          alreadyPatched++;
        }
      }
    }

    int remaining = countRemainingArm32KillSites(buf, sections, killPltAddr);
    if (remaining > 0) {
      throw new IllegalStateException(entryName + ": " + remaining + " unpatched armeabi-v7a kill(getpid(), 9) site(s) remain");
    }
    if (patched + alreadyPatched == 0) {
      throw new IllegalStateException(entryName + ": found 0 armeabi-v7a kill(getpid(), 9) sites (expected >= 1)");
    }

    return new NativePatchResult(data, patched, alreadyPatched, patched > 0);
  }

  private static List<ElfSection> readElf64Sections(byte[] data, ByteBuffer buf, long shoff, int shentsize, int shnum, int shstrndx) {
    List<ElfSection> raw = new ArrayList<>();
    for (int i = 0; i < shnum; i++) {
      int pos = (int) (shoff + (long) i * shentsize);
      ElfSection s = new ElfSection();
      s.info = buf.getInt(pos); // temporary sh_name offset
      s.type = buf.getInt(pos + 4);
      s.flags = buf.getLong(pos + 8);
      s.addr = buf.getLong(pos + 16);
      s.offset = buf.getLong(pos + 24);
      s.size = buf.getLong(pos + 32);
      s.link = buf.getInt(pos + 40);
      int shInfo = buf.getInt(pos + 44);
      s.entsize = buf.getLong(pos + 56);
      int nameOff = s.info;
      s.info = shInfo;
      s.name = "";
      raw.add(s);
    }
    if (shstrndx >= 0 && shstrndx < raw.size()) {
      ElfSection strSec = raw.get(shstrndx);
      for (int i = 0; i < shnum; i++) {
        int pos = (int) (shoff + (long) i * shentsize);
        int nameOff = buf.getInt(pos);
        raw.get(i).name = readCString(data, (int) strSec.offset + nameOff);
      }
    }
    return raw;
  }

  private static List<ElfSection> readElf32Sections(byte[] data, ByteBuffer buf, int shoff, int shentsize, int shnum, int shstrndx) {
    List<ElfSection> raw = new ArrayList<>();
    for (int i = 0; i < shnum; i++) {
      int pos = shoff + i * shentsize;
      ElfSection s = new ElfSection();
      s.type = buf.getInt(pos + 4);
      s.flags = buf.getInt(pos + 8) & 0xffffffffL;
      s.addr = buf.getInt(pos + 12) & 0xffffffffL;
      s.offset = buf.getInt(pos + 16) & 0xffffffffL;
      s.size = buf.getInt(pos + 20) & 0xffffffffL;
      s.link = buf.getInt(pos + 24);
      s.info = buf.getInt(pos + 28);
      s.entsize = buf.getInt(pos + 36) & 0xffffffffL;
      s.name = "";
      raw.add(s);
    }
    if (shstrndx >= 0 && shstrndx < raw.size()) {
      ElfSection strSec = raw.get(shstrndx);
      for (int i = 0; i < shnum; i++) {
        int pos = shoff + i * shentsize;
        int nameOff = buf.getInt(pos);
        raw.get(i).name = readCString(data, (int) strSec.offset + nameOff);
      }
    }
    return raw;
  }

  private static long resolvePltSymbolAddr64(String entryName, byte[] data, ByteBuffer buf, List<ElfSection> sections, String targetName) {
    ElfSection dynsym = findSection(sections, ".dynsym", SHT_DYNSYM);
    ElfSection dynstr = (dynsym != null && dynsym.link < sections.size()) ? sections.get(dynsym.link) : findSection(sections, ".dynstr", SHT_STRTAB);
    ElfSection relaPlt = findSection(sections, ".rela.plt", SHT_RELA);
    ElfSection plt = findSection(sections, ".plt", SHT_PROGBITS);
    if (dynsym == null || dynstr == null || relaPlt == null || plt == null) {
      throw new IllegalStateException(entryName + ": missing ELF64 dynamic PLT sections");
    }

    int targetSymIdx = -1;
    long symEntSize = dynsym.entsize > 0 ? dynsym.entsize : 24;
    int symCount = (int) (dynsym.size / symEntSize);
    for (int i = 0; i < symCount; i++) {
      int pos = (int) (dynsym.offset + i * symEntSize);
      int stName = buf.getInt(pos);
      if (targetName.equals(readCString(data, (int) dynstr.offset + stName))) {
        targetSymIdx = i;
        break;
      }
    }
    if (targetSymIdx < 0) return -1;

    long relaEntSize = relaPlt.entsize > 0 ? relaPlt.entsize : 24;
    int relaCount = (int) (relaPlt.size / relaEntSize);
    for (int i = 0; i < relaCount; i++) {
      int pos = (int) (relaPlt.offset + i * relaEntSize);
      long gotVaddr = buf.getLong(pos);
      long rInfo = buf.getLong(pos + 8);
      int symIdx = (int) (rInfo >>> 32);
      if (symIdx == targetSymIdx) {
        int pltStart = (int) plt.offset;
        int pltEnd = (int) (plt.offset + plt.size);
        for (int p = pltStart; p + 8 <= pltEnd; p += 4) {
          int w0 = buf.getInt(p);
          int w1 = buf.getInt(p + 4);
          // Match ARM64 PLT stub: adrp x16, page ; ldr x17, [x16, #imm12*8]
          if ((w0 & 0x9F00001F) == 0x90000010 && (w1 & 0xFFC003FF) == 0xF9400211) {
            long stubVaddr = plt.addr + (p - plt.offset);
            int immlo = (w0 >>> 29) & 0x3;
            int immhi = (w0 >>> 5) & 0x7FFFF;
            long imm21 = ((long) immhi << 2) | immlo;
            if ((imm21 & 0x100000L) != 0) imm21 |= ~0x1FFFFFL;
            long page = (stubVaddr & ~0xFFFL) + (imm21 << 12);
            long lo12 = ((w1 >>> 10) & 0xFFFL) << 3;
            if (page + lo12 == gotVaddr) {
              return stubVaddr;
            }
          }
        }
        return plt.addr + 32L + (long) i * 16L;
      }
    }
    return -1;
  }

  private static long resolvePltSymbolAddr32(String entryName, byte[] data, ByteBuffer buf, List<ElfSection> sections, String targetName) {
    ElfSection dynsym = findSection(sections, ".dynsym", SHT_DYNSYM);
    ElfSection dynstr = (dynsym != null && dynsym.link < sections.size()) ? sections.get(dynsym.link) : findSection(sections, ".dynstr", SHT_STRTAB);
    ElfSection relPlt = findSection(sections, ".rel.plt", SHT_REL);
    ElfSection plt = findSection(sections, ".plt", SHT_PROGBITS);
    if (dynsym == null || dynstr == null || relPlt == null || plt == null) {
      throw new IllegalStateException(entryName + ": missing ELF32 dynamic PLT sections");
    }

    int targetSymIdx = -1;
    long symEntSize = dynsym.entsize > 0 ? dynsym.entsize : 16;
    int symCount = (int) (dynsym.size / symEntSize);
    for (int i = 0; i < symCount; i++) {
      int pos = (int) (dynsym.offset + i * symEntSize);
      int stName = buf.getInt(pos);
      if (targetName.equals(readCString(data, (int) dynstr.offset + stName))) {
        targetSymIdx = i;
        break;
      }
    }
    if (targetSymIdx < 0) return -1;

    long relEntSize = relPlt.entsize > 0 ? relPlt.entsize : 8;
    int relCount = (int) (relPlt.size / relEntSize);
    for (int i = 0; i < relCount; i++) {
      int pos = (int) (relPlt.offset + i * relEntSize);
      long gotVaddr = buf.getInt(pos) & 0xffffffffL;
      int rInfo = buf.getInt(pos + 4);
      int symIdx = rInfo >>> 8;
      if (symIdx == targetSymIdx) {
        int pltStart = (int) plt.offset;
        int pltEnd = (int) (plt.offset + plt.size);
        for (int p = pltStart; p + 12 <= pltEnd; p += 4) {
          int w0 = buf.getInt(p);
          int w1 = buf.getInt(p + 4);
          int w2 = buf.getInt(p + 8);
          // Match ARM32 PLT stub: add r12, pc, #... ; add r12, r12, #... ; ldr pc, [r12, #...]!
          if ((w0 & 0xFFFFF000) == 0xE28FC000 && (w1 & 0xFFFFF000) == 0xE28CC000 && (w2 & 0xFFDFF000) == 0xE59CF000) {
            long stubVaddr = plt.addr + (p - plt.offset);
            long imm0 = Integer.rotateRight(w0 & 0xFF, ((w0 >>> 8) & 0xF) * 2) & 0xffffffffL;
            long imm1 = Integer.rotateRight(w1 & 0xFF, ((w1 >>> 8) & 0xF) * 2) & 0xffffffffL;
            long imm2 = w2 & 0xFFFL;
            if ((stubVaddr + 8L + imm0 + imm1 + imm2) == gotVaddr) {
              return stubVaddr;
            }
          }
        }
        return plt.addr + 20L + (long) i * 16L;
      }
    }
    return -1;
  }

  private static ElfSection findSection(List<ElfSection> sections, String name, int fallbackType) {
    for (ElfSection s : sections) {
      if (name.equals(s.name)) return s;
    }
    if (fallbackType == SHT_DYNSYM) {
      for (ElfSection s : sections) {
        if (s.type == fallbackType) return s;
      }
    }
    return null;
  }

  private static boolean isArm64BlTo(int insn, long pc, long target) {
    if ((insn >>> 26) != 0x25) return false;
    int imm26 = insn & 0x03FFFFFF;
    if ((imm26 & 0x02000000) != 0) imm26 |= 0xFC000000;
    long dst = pc + ((long) imm26 << 2);
    return dst == target;
  }

  private static boolean hasPrecedingArm64SigkillImm(ByteBuffer buf, int off, int secStart) {
    for (int back = 4; back <= 16 && off - back >= secStart; back += 4) {
      int prev = buf.getInt(off - back);
      // movz w1, #9 (0x52800121) or movz x1, #9 (0xD2800121)
      if (prev == 0x52800121 || prev == 0xD2800121) {
        return true;
      }
    }
    return false;
  }

  private static boolean hasPrecedingArm64BlTo(ByteBuffer buf, int off, long secAddr, long secOffset, int secStart, long target) {
    for (int back = 4; back <= 24 && off - back >= secStart; back += 4) {
      int prev = buf.getInt(off - back);
      long prevAddr = secAddr + ((off - back) - secOffset);
      if (isArm64BlTo(prev, prevAddr, target)) {
        return true;
      }
    }
    return false;
  }

  private static int countRemainingArm64KillSites(ByteBuffer buf, List<ElfSection> sections, long killPltAddr) {
    int count = 0;
    for (ElfSection sec : sections) {
      if (sec.type != SHT_PROGBITS || (sec.flags & SHF_EXECINSTR) == 0 || sec.name.equals(".plt")) continue;
      int start = (int) sec.offset;
      int end = (int) (sec.offset + sec.size);
      for (int off = start; off + 4 <= end; off += 4) {
        int insn = buf.getInt(off);
        long vaddr = sec.addr + (off - sec.offset);
        if (isArm64BlTo(insn, vaddr, killPltAddr) && hasPrecedingArm64SigkillImm(buf, off, start)) {
          count++;
        }
      }
    }
    return count;
  }

  private static boolean isThumbBlxTo(int hw1, int hw2, long insnAddr, long target) {
    if ((hw1 & 0xF800) != 0xF000 || (hw2 & 0xD001) != 0xC000) {
      return false;
    }
    int s = (hw1 >>> 10) & 1;
    int imm10H = hw1 & 0x3FF;
    int j1 = (hw2 >>> 13) & 1;
    int j2 = (hw2 >>> 11) & 1;
    int imm10L = (hw2 >>> 1) & 0x3FF;
    int i1 = (~(j1 ^ s)) & 1;
    int i2 = (~(j2 ^ s)) & 1;
    int imm25 = (s << 24) | (i1 << 23) | (i2 << 22) | (imm10H << 12) | (imm10L << 2);
    if ((imm25 & 0x01000000) != 0) imm25 |= 0xFE000000;
    long base = (insnAddr + 4L) & ~3L;
    return (base + imm25) == target;
  }

  private static boolean hasPrecedingThumbSigkillImm(ByteBuffer buf, int off, int secStart) {
    for (int back = 2; back <= 10 && off - back >= secStart; back += 2) {
      int hw = buf.getShort(off - back) & 0xffff;
      // Thumb 16-bit: movs r1, #9 -> 0x2109
      if (hw == 0x2109) return true;
      // Thumb-2 32-bit: mov.w r1, #9 -> 0xF04F 0x0109
      if (back >= 4 && hw == 0xF04F && (buf.getShort(off - back + 2) & 0xffff) == 0x0109) {
        return true;
      }
    }
    return false;
  }

  private static boolean hasPrecedingThumbBlxTo(ByteBuffer buf, int off, long secAddr, long secOffset, int secStart, long target) {
    for (int back = 4; back <= 16 && off - back >= secStart; back += 2) {
      int hw1 = buf.getShort(off - back) & 0xffff;
      int hw2 = buf.getShort(off - back + 2) & 0xffff;
      long addr = secAddr + ((off - back) - secOffset);
      if (isThumbBlxTo(hw1, hw2, addr, target)) {
        return true;
      }
    }
    return false;
  }

  private static boolean isArm32BlTo(int insn, long insnAddr, long target) {
    // Unconditional BL: cond=0xE, op=101 -> 0xEBxxxxxx
    if ((insn >>> 24) != 0xEB) return false;
    int imm24 = insn & 0x00FFFFFF;
    if ((imm24 & 0x00800000) != 0) imm24 |= 0xFF000000;
    return (insnAddr + 8L + ((long) imm24 << 2)) == target;
  }

  private static boolean hasPrecedingArm32SigkillImm(ByteBuffer buf, int off, int secStart) {
    for (int back = 4; back <= 12 && off - back >= secStart; back += 4) {
      // ARM: mov r1, #9 -> 0xE3A01009
      if (buf.getInt(off - back) == 0xE3A01009) return true;
    }
    return false;
  }

  private static boolean hasPrecedingArm32BlTo(ByteBuffer buf, int off, long secAddr, long secOffset, int secStart, long target) {
    for (int back = 4; back <= 16 && off - back >= secStart; back += 4) {
      long addr = secAddr + ((off - back) - secOffset);
      if (isArm32BlTo(buf.getInt(off - back), addr, target)) return true;
    }
    return false;
  }

  private static int countRemainingArm32KillSites(ByteBuffer buf, List<ElfSection> sections, long killPltAddr) {
    int count = 0;
    for (ElfSection sec : sections) {
      if (sec.type != SHT_PROGBITS || (sec.flags & SHF_EXECINSTR) == 0 || sec.name.equals(".plt")) continue;
      int start = (int) sec.offset;
      int end = (int) (sec.offset + sec.size);
      for (int off = start; off + 4 <= end; off += 2) {
        int hw1 = buf.getShort(off) & 0xffff;
        int hw2 = buf.getShort(off + 2) & 0xffff;
        long vaddr = sec.addr + (off - sec.offset);
        if (isThumbBlxTo(hw1, hw2, vaddr, killPltAddr) && hasPrecedingThumbSigkillImm(buf, off, start)) {
          count++;
        }
      }
      for (int off = start; off + 4 <= end; off += 4) {
        int insn = buf.getInt(off);
        long vaddr = sec.addr + (off - sec.offset);
        if (isArm32BlTo(insn, vaddr, killPltAddr) && hasPrecedingArm32SigkillImm(buf, off, start)) {
          count++;
        }
      }
    }
    return count;
  }

  private static String readCString(byte[] data, int offset) {
    if (offset < 0 || offset >= data.length) return "";
    int end = offset;
    while (end < data.length && data[end] != 0) end++;
    return new String(data, offset, end - offset, StandardCharsets.US_ASCII);
  }

  private static final class ProTargetResult {
    final Set<String> toPatchKeys = new LinkedHashSet<>();
    final Set<String> alreadyPatchedKeys = new LinkedHashSet<>();
  }

  private static boolean classReferencesString(ClassDef cd, String needle) {
    for (Method m : cd.getMethods()) {
      MethodImplementation impl = m.getImplementation();
      if (impl == null) continue;
      for (Instruction insn : impl.getInstructions()) {
        if (insn instanceof ReferenceInstruction ri && ri.getReference() instanceof StringReference sr) {
          if (needle.equals(sr.getString())) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private static ProTargetResult findProCheckMethods(ClassDef cd) {
    ProTargetResult result = new ProTargetResult();
    List<Method> zeroArgBoolMethods = new ArrayList<>();
    Set<String> hwPrefMethods = new LinkedHashSet<>();

    for (Method m : cd.getMethods()) {
      if (!AccessFlags.STATIC.isSet(m.getAccessFlags())
        && "Z".equals(m.getReturnType())
        && m.getParameterTypes().isEmpty()
        && m.getImplementation() != null) {
        zeroArgBoolMethods.add(m);
        for (Instruction insn : m.getImplementation().getInstructions()) {
          if (insn instanceof ReferenceInstruction ri && ri.getReference() instanceof StringReference sr) {
            if ("SubscribeProOfHw".equals(sr.getString())) {
              hwPrefMethods.add(m.getName());
            }
          }
        }
      }
    }

    // Primary match 1: method directly containing "DebugPro" (legacy InShot builds).
    for (Method m : zeroArgBoolMethods) {
      for (Instruction insn : m.getImplementation().getInstructions()) {
        if (insn instanceof ReferenceInstruction ri && ri.getReference() instanceof StringReference sr) {
          if ("DebugPro".equals(sr.getString())) {
            if (startsWithReturnOne(m)) {
              result.alreadyPatchedKeys.add(methodKey(m));
            } else {
              result.toPatchKeys.add(methodKey(m));
            }
            return result;
          }
        }
      }
    }

    // Primary match 2 (InShot 2.243.1555+): non-static ()Z method invoking the SubscribeProOfHw helper.
    for (Method m : zeroArgBoolMethods) {
      if (hwPrefMethods.contains(m.getName())) continue;
      for (Instruction insn : m.getImplementation().getInstructions()) {
        if (insn instanceof ReferenceInstruction ri && ri.getReference() instanceof MethodReference mr) {
          if (cd.getType().equals(mr.getDefiningClass())
            && hwPrefMethods.contains(mr.getName())
            && "Z".equals(mr.getReturnType())
            && mr.getParameterTypes().isEmpty()) {
            if (startsWithReturnOne(m)) {
              result.alreadyPatchedKeys.add(methodKey(m));
            } else {
              result.toPatchKeys.add(methodKey(m));
            }
            return result;
          }
        }
      }
    }

    // Idempotent match: if a previous DexRewriter pass already replaced u()Z body cleanly with (return 1).
    for (Method m : zeroArgBoolMethods) {
      if (startsWithReturnOne(m)) {
        result.alreadyPatchedKeys.add(methodKey(m));
      }
    }
    return result;
  }

  private static boolean startsWithReturnOne(Method method) {
    MethodImplementation impl = method.getImplementation();
    if (impl == null) return false;
    List<Instruction> insns = new ArrayList<>();
    for (Instruction insn : impl.getInstructions()) {
      insns.add(insn);
      if (insns.size() >= 2) break;
    }
    if (insns.size() < 2) return false;
    Instruction first = insns.get(0);
    Instruction second = insns.get(1);
    return first.getOpcode() == Opcode.CONST_4
      && first instanceof Instruction11n n11
      && n11.getRegisterA() == 0
      && n11.getNarrowLiteral() == 1
      && second.getOpcode() == Opcode.RETURN
      && second instanceof Instruction11x x11
      && x11.getRegisterA() == 0;
  }

  private static void verifyOutputApk(File apkFile, Set<String> patchedPro, Set<String> alreadyPatchedPro) throws Exception {
    int verifiedLibs = 0;
    try (ZipFile zip = new ZipFile(apkFile)) {
      Enumeration<? extends ZipEntry> entries = zip.entries();
      while (entries.hasMoreElements()) {
        ZipEntry entry = entries.nextElement();
        String name = entry.getName();
        if (name.startsWith("lib/") && name.endsWith("/libisvideoengine.so")) {
          verifiedLibs++;
          byte[] bytes;
          try (InputStream in = zip.getInputStream(entry)) {
            bytes = in.readAllBytes();
          }
          NativePatchResult check = patchVideoEngineElf(name, bytes);
          if (check.changed || check.patchedCount > 0 || check.alreadyPatchedCount == 0) {
            throw new IllegalStateException("Post-verification failed for " + name);
          }
        }
      }
    }
    if (verifiedLibs == 0) {
      throw new IllegalStateException("No libisvideoengine.so present in final InShot APK");
    }

    Set<String> expectedPro = new LinkedHashSet<>();
    expectedPro.addAll(patchedPro);
    expectedPro.addAll(alreadyPatchedPro);

    MultiDexContainer<? extends DexFile> verified = DexFileFactory.loadDexContainer(apkFile, null);
    Set<String> confirmedPro = new LinkedHashSet<>();
    for (String entryName : verified.getDexEntryNames()) {
      DexFile dex = verified.getEntry(entryName).getDexFile();
      for (ClassDef cd : dex.getClasses()) {
        if (!classReferencesString(cd, "SubscribeProOfHw")) continue;
        for (Method m : cd.getMethods()) {
          String key = methodKey(m);
          if (expectedPro.contains(key)) {
            if (!startsWithReturnOne(m)) {
              throw new IllegalStateException("Expected Pro check method " + key + " to return 1 after patching");
            }
            confirmedPro.add(key);
          }
        }
      }
    }
    if (confirmedPro.isEmpty()) {
      throw new IllegalStateException("Could not verify Pro check method returning true in final InShot APK");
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

export function applyInshotFix({
  apkPath,
  outPath = apkPath,
  cliJarPath = join(root, ".cache/tools/morphe-cli.jar"),
  workDir = join(root, ".cache/tmp/inshot-fix"),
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
    throw new Error(`InShot APK not found: ${apkPath}`);
  }
  if (!existsSync(cliJarPath)) {
    throw new Error(`Morphe CLI jar not found for InShot fix: ${cliJarPath}`);
  }

  const resolvedApk = resolve(apkPath);
  const resolvedOut = resolve(outPath || apkPath);
  mkdirSync(workDir, { recursive: true });
  mkdirSync(dirname(resolvedOut), { recursive: true });

  const javaFile = join(workDir, "InshotNativeAndProFix.java");
  writeFileSync(javaFile, inshotFixJavaSource(), "utf8");

  const compileRes = spawnSync(javacBin, ["-cp", cliJarPath, "-d", workDir, javaFile], {
    cwd: root,
    encoding: "utf8",
  });
  if (compileRes.error) throw compileRes.error;
  if (compileRes.status !== 0) {
    throw new Error(`javac failed compiling InshotNativeAndProFix: ${compileRes.stderr || compileRes.stdout}`);
  }

  const classpath = `${cliJarPath}${process.platform === "win32" ? ";" : ":"}${workDir}`;
  const stagedOut = `${resolvedOut}.inshotfix.tmp`;
  rmSync(stagedOut, { force: true });

  const childEnv = {
    ...process.env,
    INSHOT_FIX_KEYSTORE: keystoreFile ? resolve(keystoreFile) : "",
    INSHOT_FIX_KEYSTORE_PASSWORD: keystorePassword || "",
    INSHOT_FIX_ALIAS: keystoreAlias || "",
    INSHOT_FIX_ENTRY_PASSWORD: keystoreEntryPassword || "",
    INSHOT_FIX_SIGNER: signerName || "MorfMotion",
  };

  const runRes = spawnSync(
    javaBin,
    ["-cp", classpath, "InshotNativeAndProFix", resolvedApk, stagedOut, unsigned ? "--unsigned" : "--sign"],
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
    throw new Error(`InshotNativeAndProFix failed with status ${runRes.status}`);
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
    console.error("Usage: node scripts/inshot-fix.mjs --apk <path> [--out <path>] [--cli <morphe-cli.jar>] [--unsigned]");
    process.exit(1);
  }
  applyInshotFix({
    ...opts,
    keystoreFile: opts.keystoreFile || process.env.KEYSTORE_FILE || process.env.KEYSTORE_PATH || "",
    keystorePassword: process.env.KEYSTORE_PASSWORD || "",
    keystoreAlias: opts.keystoreAlias || process.env.KEYSTORE_ALIAS || "",
    keystoreEntryPassword: process.env.KEYSTORE_ENTRY_PASSWORD || "",
    signerName: opts.signerName || process.env.SIGNER_NAME || "MorfMotion",
  });
}

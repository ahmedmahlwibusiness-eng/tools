import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const TRUSTED_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com"
]);
const MAX_PACKAGE_BYTES = 500 * 1024 * 1024;

function safeVersionSegment(version) {
  if (!/^[0-9A-Za-z.+-]{1,64}$/.test(version)) throw new Error("Invalid version folder.");
  return version.replaceAll("+", "_");
}

function assertTrustedUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !TRUSTED_HOSTS.has(url.hostname) || url.username || url.password) {
    throw new Error("Release download redirected to an untrusted location.");
  }
  return url;
}

async function downloadOne(component, targetDirectory) {
  const url = assertTrustedUrl(component.downloadUrl);
  const headers = { "user-agent": "Tools-Center-Release-Stager/1.0" };
  // Private repository tokens stay on the LAN server and are sent only to github.com.
  if (url.hostname === "github.com" && process.env.TC_GITHUB_TOKEN) {
    headers.authorization = "Bearer " + process.env.TC_GITHUB_TOKEN;
  }
  let response;
  let currentUrl = url;
  for (let redirects = 0; ; redirects += 1) {
    const currentHeaders = { "user-agent": "Tools-Center-Release-Stager/1.0" };
    if (redirects === 0 && currentUrl.hostname === "github.com" && process.env.TC_GITHUB_TOKEN) {
      currentHeaders.authorization = "Bearer " + process.env.TC_GITHUB_TOKEN;
    }
    response = await fetch(currentUrl, {
      redirect: "manual",
      signal: AbortSignal.timeout(120_000),
      headers: currentHeaders
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    if (redirects >= 5) throw new Error("Release asset redirect limit exceeded.");
    const location = response.headers.get("location");
    if (!location) throw new Error("Release asset redirect is missing its Location header.");
    const nextUrl = assertTrustedUrl(new URL(location, currentUrl).toString());
    await response.body?.cancel().catch(() => {});
    currentUrl = nextUrl;
  }
  if (!response.ok || !response.body) {
    throw new Error("Release asset download failed with HTTP " + response.status);
  }
  assertTrustedUrl(response.url || currentUrl);

  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > 0 && declaredLength !== component.sizeBytes) {
    throw new Error("Release asset size header does not match the signed manifest.");
  }

  const finalPath = join(targetDirectory, basename(component.fileName));
  const tempPath = finalPath + "." + randomUUID() + ".part";
  const hash = createHash("sha256");
  let sizeBytes = 0;
  const meter = new Transform({
    transform(chunk, encoding, callback) {
      sizeBytes += chunk.length;
      if (sizeBytes > MAX_PACKAGE_BYTES || sizeBytes > component.sizeBytes) {
        callback(new Error("Release asset exceeds the signed size limit."));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    }
  });

  try {
    await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(tempPath, { flags: "wx" }));
    const sha256 = hash.digest("hex");
    const fileInfo = await stat(tempPath);
    if (sizeBytes !== component.sizeBytes || fileInfo.size !== component.sizeBytes) {
      throw new Error("Downloaded release asset size differs from the signed manifest.");
    }
    if (sha256 !== component.sha256.toLowerCase()) {
      throw new Error("Downloaded release asset SHA-256 verification failed.");
    }
    await rename(tempPath, finalPath);
    return {
      componentId: component.id,
      path: finalPath,
      sha256,
      sizeBytes,
      fileName: basename(component.fileName)
    };
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

export async function downloadAndVerifyComponents(manifest, stagingDirectory) {
  if (typeof stagingDirectory !== "string" || !stagingDirectory.trim()) {
    throw new TypeError("A dedicated server staging directory is required.");
  }
  const root = resolve(stagingDirectory);
  const manifestFingerprint = createHash("sha256").update(JSON.stringify(manifest)).digest("hex").slice(0, 12);
  const versionDirectory = join(root, safeVersionSegment(manifest.version) + "-" + manifestFingerprint + "-" + randomUUID());
  if (!versionDirectory.startsWith(root + sep)) {
    throw new Error("Unsafe staging path.");
  }
  await mkdir(versionDirectory, { recursive: true });

  const staged = [];
  try {
    for (const component of manifest.components) {
      staged.push(await downloadOne(component, versionDirectory));
    }
    return staged;
  } catch (error) {
    await Promise.all(staged.map(item => rm(item.path, { force: true }).catch(() => {})));
    throw error;
  }
}

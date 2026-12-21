import { readFile, writeFile } from "node:fs/promises";
import { sign } from "node:crypto";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { manifestSigningPayload, validateReleaseManifest } from "../desktop/server/src/update-policy.mjs";

const [inputArg, privateKeyArg, outputArg] = process.argv.slice(2);
if (!inputArg || !privateKeyArg || !outputArg) {
  process.stderr.write(
    "Usage: node scripts/sign-desktop-release.mjs <unsigned-manifest.json> <offline-private-key.pem> <signed-manifest.json>\n"
  );
  process.exit(2);
}

const inputPath = resolve(inputArg);
const keyPath = resolve(privateKeyArg);
const outputPath = resolve(outputArg);
const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
if (keyPath === repositoryRoot || keyPath.startsWith(repositoryRoot + sep)) {
  throw new Error("Refusing to read the Ed25519 private key from inside the Git repository.");
}
const manifest = JSON.parse(await readFile(inputPath, "utf8"));
delete manifest.signature;
const privateKeyPem = await readFile(keyPath, "utf8");
manifest.signature = sign(null, Buffer.from(manifestSigningPayload(manifest), "utf8"), privateKeyPem).toString("base64");
validateReleaseManifest(manifest);
await writeFile(outputPath, JSON.stringify(manifest, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
process.stdout.write("Signed release manifest written. Keep the private key offline and outside the repository.\n");

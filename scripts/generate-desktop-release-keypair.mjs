import { generateKeyPairSync } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const outputArg = process.argv[2];
if (!outputArg) {
  process.stderr.write("Usage: node scripts/generate-desktop-release-keypair.mjs <secure-directory-outside-repository>\n");
  process.exit(2);
}
const outputDir = resolve(outputArg);
const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
if (outputDir === repositoryRoot || outputDir.startsWith(repositoryRoot + sep)) {
  throw new Error("Refusing to write signing keys inside the Git repository.");
}
await mkdir(outputDir, { recursive: true, mode: 0o700 });
const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" }
});
await writeFile(resolve(outputDir, "tools-center-release-private.pem"), privateKey, { mode: 0o600 });
await writeFile(resolve(outputDir, "tools-center-release-public.pem"), publicKey, { mode: 0o644 });
process.stdout.write("Created an Ed25519 signing keypair. Keep the private key offline. Configure only the public key on the server.\n");

import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { cp, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { spawn } from "node:child_process";
import { Pool } from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const backupRoot = resolve(process.env.TC_BACKUP_DIR || join(process.env.PROGRAMDATA || (process.platform === "win32" ? "C:\\ProgramData" : "/var/lib"), "ToolsCenter", "backups"));
const filesRoot = process.env.TC_FILES_DIR ? resolve(process.env.TC_FILES_DIR) : null;
if (filesRoot && (
  filesRoot === backupRoot ||
  filesRoot.startsWith(backupRoot + sep) ||
  backupRoot.startsWith(filesRoot + sep)
)) {
  throw new Error("TC_FILES_DIR and TC_BACKUP_DIR must be separate, non-nested directories.");
}
const pgDump = process.env.PG_DUMP_PATH || "pg_dump";
const pgRestore = process.env.PG_RESTORE_PATH || "pg_restore";

function databaseEnvironment(databaseUrl) {
  const url = new URL(databaseUrl);
  const env = { ...process.env };
  if (url.password) env.PGPASSWORD = decodeURIComponent(url.password);
  if (url.searchParams.has("sslmode")) env.PGSSLMODE = url.searchParams.get("sslmode");
  return {
    env,
    args: ["--host", url.hostname, "--port", String(url.port || 5432), "--username", decodeURIComponent(url.username),
      "--dbname", decodeURIComponent(url.pathname.replace(/^\//, "")), "--no-owner", "--no-acl", "--format=custom"]
  };
}

function run(command, args, options = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"], ...options });
    let stderr = "";
    child.stderr.on("data", chunk => { stderr += chunk.toString(); });
    child.once("error", reject);
    child.once("close", code => code === 0 ? resolveRun() : reject(new Error(command + " exited with code " + code + ": " + stderr.slice(-3000))));
  });
}

async function walkFiles(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a,b) => a.name.localeCompare(b.name))) {
    const path = join(current, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Backup refuses symbolic links in the data directory.");
    if (entry.isDirectory()) files.push(...await walkFiles(root, path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

async function hashTree(root) {
  const hash = createHash("sha256");
  const files = await walkFiles(root);
  let sizeBytes = 0;
  for (const file of files) {
    const info = await stat(file);
    sizeBytes += info.size;
    hash.update(relative(root, file).split(sep).join("/"));
    hash.update(Buffer.from([0]));
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    hash.update(Buffer.from([0]));
  }
  return { sha256: hash.digest("hex"), sizeBytes, fileCount: files.length };
}

const backupId = "tc-" + new Date().toISOString().replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8);
const target = join(backupRoot, backupId);
await mkdir(target, { recursive: true, mode: 0o700 });
const dbDumpPath = join(target, "database.dump");
const manifestPath = join(target, "backup-manifest.json");
const { env, args } = databaseEnvironment(process.env.DATABASE_URL);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });

try {
  await run(pgDump, [...args, "--file", dbDumpPath], { env });
  await run(pgRestore, ["--list", dbDumpPath], { env });
  const filesTarget = join(target, "files");
  if (filesRoot) {
    const resolvedFiles = resolve(filesRoot);
    await mkdir(resolvedFiles, { recursive: true });
    const info = await stat(resolvedFiles);
    if (!info.isDirectory()) throw new Error("TC_FILES_DIR must point to a directory.");
    await cp(resolvedFiles, filesTarget, { recursive: true, force: false, errorOnExist: true });
  } else {
    await mkdir(filesTarget, { recursive: true });
  }
  const summary = await hashTree(target);
  await writeFile(manifestPath, JSON.stringify({
    backupId,
    createdAt: new Date().toISOString(),
    includesDatabaseDump: true,
    includesFilesDirectory: true,
    fileCountBeforeManifest: summary.fileCount,
    payloadBytes: summary.sizeBytes,
    payloadSha256: summary.sha256
  }, null, 2) + "\n", { mode: 0o600 });

  const owner = await pool.query("SELECT user_id FROM tc_users WHERE role='system_owner' AND status='active' LIMIT 1");
  if (!owner.rowCount) throw new Error("No active system owner exists to attribute the backup.");
  await pool.query(
    `INSERT INTO tc_backups(backup_id, file_path, sha256, size_bytes, status, verified_by, verified_at)
     VALUES ($1,$2,$3,$4,'verified',$5,now())`,
    [backupId, target, summary.sha256, summary.sizeBytes, owner.rows[0].user_id]
  );
  process.stdout.write(JSON.stringify({ backupId, path: target, ...summary }) + "\n");
} catch (error) {
  await rm(target, { recursive: true, force: true }).catch(() => {});
  throw error;
} finally {
  await pool.end();
}

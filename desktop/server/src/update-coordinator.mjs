import {
  assertDeviceProgress,
  assertDeviceTransition,
  canApproveRelease,
  requireSystemOwner,
  summarizeDeviceUpdates,
  UpdatePolicyError,
  validateReleaseManifest,
  verifyReleaseManifestSignature
} from "./update-policy.mjs";
import { downloadAndVerifyComponents } from "./release-stager.mjs";

function assertText(value, field, max = 120) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new UpdatePolicyError("INVALID_" + field.toUpperCase(), `قيمة الحقل ${field} غير صالحة.`);
  }
  return value.trim();
}

export class PostgresUpdateCoordinator {
  constructor(pool, {
    updatePublicKeyPem = process.env.TC_UPDATE_PUBLIC_KEY_PEM,
    stagingDirectory = process.env.TC_STAGING_DIR
  } = {}) {
    if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
      throw new TypeError("A PostgreSQL pool is required.");
    }
    this.pool = pool;
    this.updatePublicKeyPem = updatePublicKeyPem;
    this.stagingDirectory = stagingDirectory;
  }

  async withTransaction(work) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async audit(db, actor, action, entityType, entityId, details = {}) {
    await db.query(
      `INSERT INTO tc_audit_events(actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [actor.userId, action, entityType, entityId, JSON.stringify(details)]
    );
  }

  async getSystemState() {
    const result = await this.pool.query(
      "SELECT mode, message, planned_until, changed_at FROM tc_system_state WHERE singleton_id = 1"
    );
    return result.rows[0] || { mode: "normal", message: null, planned_until: null, changed_at: null };
  }

  async setSystemMode(actor, { mode, message = "", plannedUntil = null, reason = "" }) {
    requireSystemOwner(actor);
    if (!["normal", "notice", "read_only", "maintenance", "emergency_stop", "updating", "health_check"].includes(mode)) {
      throw new UpdatePolicyError("INVALID_SYSTEM_MODE", "حالة تشغيل النظام غير معروفة.");
    }
    if (mode !== "normal") assertText(reason, "reason", 500);
    if (typeof message !== "string" || message.length > 500) {
      throw new UpdatePolicyError("INVALID_MESSAGE", "رسالة حالة النظام تتجاوز الحد المسموح.");
    }
    if (plannedUntil !== null && Number.isNaN(Date.parse(plannedUntil))) {
      throw new UpdatePolicyError("INVALID_PLANNED_UNTIL", "تاريخ انتهاء الصيانة غير صالح.");
    }
    if (mode === "normal") {
      const active = await this.pool.query(
        "SELECT count(*)::int AS count FROM tc_update_campaigns WHERE state IN ('approved','deploying','paused','failed')"
      );
      if (active.rows[0].count > 0) {
        throw new UpdatePolicyError("UPDATE_CAMPAIGN_ACTIVE", "لا يمكن فتح النظام قبل إكمال حملة التحديث أو إلغائها.");
      }
    }
    return this.withTransaction(async db => {
      const updated = await db.query(
        `UPDATE tc_system_state
         SET mode=$1, message=$2, planned_until=$3, changed_by=$4, changed_at=now(), reason=$5
         WHERE singleton_id=1
         RETURNING mode, message, planned_until, changed_at`,
        [mode, message.slice(0, 500), plannedUntil, actor.userId, reason]
      );
      await this.audit(db, actor, "system.mode.changed", "system", "singleton", { mode, reason });
      if (mode === "emergency_stop") {
        await db.query("UPDATE tc_sessions SET revoked_at=now() WHERE revoked_at IS NULL");
      }
      return updated.rows[0];
    });
  }

  async registerDevice(actor, input) {
    if (!actor || actor.status !== "active") throw new UpdatePolicyError("AUTH_REQUIRED", "يجب تسجيل الدخول أولاً.");
    const deviceId = assertText(input.deviceId, "deviceId", 80);
    const deviceName = assertText(input.deviceName, "deviceName", 100);
    const hostName = assertText(input.hostName || "غير معروف", "hostName", 120);
    const platform = assertText(input.platform || "windows", "platform", 40);
    const clientVersion = assertText(input.clientVersion || "0.0.0", "clientVersion", 40);
    return this.withTransaction(async db => {
      await db.query(
        `INSERT INTO tc_devices(device_id, user_id, device_name, host_name, platform, client_version, status, last_seen)
         VALUES ($1,$2,$3,$4,$5,$6,'active',now())
         ON CONFLICT(device_id) DO UPDATE SET
           device_name=EXCLUDED.device_name, host_name=EXCLUDED.host_name,
           platform=EXCLUDED.platform, client_version=EXCLUDED.client_version, last_seen=now()
         WHERE tc_devices.user_id=EXCLUDED.user_id AND tc_devices.status='active'`,
        [deviceId, actor.userId, deviceName, hostName, platform, clientVersion]
      );
      const owned = await db.query("SELECT status FROM tc_devices WHERE device_id=$1 AND user_id=$2", [deviceId, actor.userId]);
      if (!owned.rowCount) throw new UpdatePolicyError("DEVICE_OWNED_BY_OTHER", "معرف هذا الجهاز مرتبط بحساب آخر.");
      if (owned.rows[0].status !== "active") throw new UpdatePolicyError("DEVICE_DISABLED", "هذا الجهاز محظور أو متقاعد؛ اطلب من مدير النظام إعادة تفعيله.");
      const campaigns = await db.query(
        `SELECT c.campaign_id, c.release_id, r.manifest
         FROM tc_update_campaigns c JOIN tc_releases r ON r.release_id=c.release_id
         WHERE c.state IN ('announced','approved','deploying','paused')`
      );
      for (const campaign of campaigns.rows) {
        if (campaign.manifest.components.some(component => component.id === "desktop_client")) {
          await db.query(
            `INSERT INTO tc_device_updates(campaign_id, device_id, component_id, status)
             VALUES ($1,$2,'desktop_client','offered') ON CONFLICT DO NOTHING`,
            [campaign.campaign_id, deviceId]
          );
        }
      }
      return { deviceId, registered: true, serverTime: new Date().toISOString() };
    });
  }

  async heartbeat(actor, deviceId, input = {}) {
    const result = await this.pool.query(
      `UPDATE tc_devices SET last_seen=now(), client_version=COALESCE($3,client_version),
         device_name=COALESCE($4,device_name), status='active'
       WHERE device_id=$1 AND user_id=$2 AND status='active' RETURNING device_id, last_seen, client_version, status`,
      [deviceId, actor.userId, input.clientVersion || null, input.deviceName || null]
    );
    if (!result.rowCount) throw new UpdatePolicyError("DEVICE_NOT_FOUND", "الجهاز غير مسجل لهذا المستخدم.");
    return result.rows[0];
  }

  async stageRelease(actor, manifest) {
    requireSystemOwner(actor);
    validateReleaseManifest(manifest);
    verifyReleaseManifestSignature(manifest, this.updatePublicKeyPem);
    if (!this.stagingDirectory) {
      throw new UpdatePolicyError("STAGING_DIRECTORY_MISSING", "مجلد تجهيز حزم التحديث غير مضبوط على الخادم.");
    }
    const artifacts = await downloadAndVerifyComponents(manifest, this.stagingDirectory);
    try {
      return await this.withTransaction(async db => {
      const inserted = await db.query(
        `INSERT INTO tc_releases(version, channel, manifest, release_notes, state, created_by)
         VALUES ($1,$2,$3::jsonb,$4,'staged',$5)
         RETURNING release_id, version, channel, state, created_at`,
        [manifest.version, manifest.channel, JSON.stringify(manifest), manifest.notes.join("\n"), actor.userId]
      );
      for (const artifact of artifacts) {
        await db.query(
          `INSERT INTO tc_release_artifacts(release_id, component_id, file_path, sha256, size_bytes)
           VALUES ($1,$2,$3,$4,$5)`,
          [inserted.rows[0].release_id, artifact.componentId, artifact.path, artifact.sha256, artifact.sizeBytes]
        );
      }
      await this.audit(db, actor, "release.staged", "release", inserted.rows[0].release_id, {
        version: manifest.version,
        components: manifest.components.map(component => component.id),
        verifiedArtifacts: artifacts.length
      });
      return inserted.rows[0];
      });
    } catch (error) {
      // A failed database write must not leave orphaned staged packages.
      await Promise.all(artifacts.map(artifact => import("node:fs/promises").then(fs => fs.rm(artifact.path, { force: true }).catch(() => {}))));
      throw error;
    }
  }

  async announceRelease(actor, releaseId) {
    requireSystemOwner(actor);
    return this.withTransaction(async db => {
      const release = await db.query(
        "SELECT * FROM tc_releases WHERE release_id=$1 FOR UPDATE", [releaseId]
      );
      if (!release.rowCount || release.rows[0].state !== "staged") {
        throw new UpdatePolicyError("RELEASE_NOT_STAGED", "الإصدار غير موجود أو لم يعد في حالة التجهيز.");
      }
      const campaign = await db.query(
        `INSERT INTO tc_update_campaigns(release_id, state, server_status, created_by)
         VALUES ($1,'announced',$2,$3)
         RETURNING campaign_id, state, server_status, created_at`,
        [releaseId, release.rows[0].manifest.components.some(c => c.id === "server_bundle") ? "pending" : "not_required", actor.userId]
      );
      if (release.rows[0].manifest.components.some(c => c.id === "desktop_client")) {
        await db.query(
          `INSERT INTO tc_device_updates(campaign_id, device_id, component_id, status)
           SELECT $1, device_id, 'desktop_client', 'offered'
           FROM tc_devices WHERE status='active'
           ON CONFLICT DO NOTHING`,
          [campaign.rows[0].campaign_id]
        );
      }
      await db.query("UPDATE tc_releases SET state='announced' WHERE release_id=$1", [releaseId]);
      await this.audit(db, actor, "release.announced", "campaign", campaign.rows[0].campaign_id, {
        version: release.rows[0].version
      });
      return campaign.rows[0];
    });
  }

  async approveRelease(actor, campaignId) {
    requireSystemOwner(actor);
    return this.withTransaction(async db => {
      const [campaign, state, backup] = await Promise.all([
        db.query(
          `SELECT c.*, r.version, r.manifest FROM tc_update_campaigns c
           JOIN tc_releases r ON r.release_id=c.release_id WHERE c.campaign_id=$1 FOR UPDATE`,
          [campaignId]
        ),
        db.query("SELECT mode FROM tc_system_state WHERE singleton_id=1 FOR UPDATE"),
        db.query(
          `SELECT backup_id, verified_at FROM tc_backups
           WHERE status='verified' AND verified_at >= now() - interval '60 minutes'
           ORDER BY verified_at DESC LIMIT 1`
        )
      ]);
      if (!campaign.rowCount || campaign.rows[0].state !== "announced") {
        throw new UpdatePolicyError("CAMPAIGN_NOT_ANNOUNCED", "حملة التحديث غير موجودة أو لم تعد في حالة الإعلان.");
      }
      const age = backup.rowCount ? (Date.now() - new Date(backup.rows[0].verified_at).getTime()) / 1000 : Infinity;
      if (!canApproveRelease({ systemMode: state.rows[0]?.mode, backupVerified: backup.rowCount > 0, backupAgeSeconds: age })) {
        throw new UpdatePolicyError("APPROVAL_GUARD", "اعتماد التحديث يتطلب وضع الصيانة ونسخة احتياطية تم التحقق منها خلال آخر 60 دقيقة.");
      }
      const updated = await db.query(
        `UPDATE tc_update_campaigns SET state='approved', approved_by=$2, approved_at=now()
         WHERE campaign_id=$1 RETURNING campaign_id, state, approved_at`,
        [campaignId, actor.userId]
      );
      await db.query("UPDATE tc_releases SET state='approved', approved_by=$2, approved_at=now() WHERE release_id=$1",
        [campaign.rows[0].release_id, actor.userId]);
      await this.audit(db, actor, "release.approved", "campaign", campaignId, {
        version: campaign.rows[0].version, backupId: backup.rows[0].backup_id
      });
      return updated.rows[0];
    });
  }

  async recordVerifiedBackup(actor, backup) {
    requireSystemOwner(actor);
    const backupId = assertText(backup.backupId, "backupId", 100);
    const sha256 = assertText(backup.sha256, "sha256", 64);
    if (!/^[a-f0-9]{64}$/i.test(sha256)) throw new UpdatePolicyError("INVALID_BACKUP_HASH", "بصمة النسخة الاحتياطية غير صالحة.");
    const path = assertText(backup.path, "path", 500);
    return this.withTransaction(async db => {
      const row = await db.query(
        `INSERT INTO tc_backups(backup_id, file_path, sha256, size_bytes, status, verified_by, verified_at)
         VALUES ($1,$2,$3,$4,'verified',$5,now())
         RETURNING backup_id, sha256, size_bytes, status, verified_at`,
        [backupId, path, sha256.toLowerCase(), backup.sizeBytes, actor.userId]
      );
      await this.audit(db, actor, "backup.verified", "backup", backupId, { sha256, sizeBytes: backup.sizeBytes });
      return row.rows[0];
    });
  }

  async getDeviceOffer(actor, deviceId) {
    const device = await this.pool.query(
      "SELECT device_id FROM tc_devices WHERE device_id=$1 AND user_id=$2 AND status='active'",
      [deviceId, actor.userId]
    );
    if (!device.rowCount) throw new UpdatePolicyError("DEVICE_NOT_FOUND", "الجهاز غير مسجل لهذا المستخدم.");
    const result = await this.pool.query(
      `SELECT c.campaign_id, c.state AS campaign_state, r.version, r.channel, r.manifest,
              du.status AS device_status, du.progress, du.error_message
       FROM tc_devices d
       JOIN tc_update_campaigns c ON c.state IN ('announced','approved','deploying','paused')
       JOIN tc_releases r ON r.release_id=c.release_id
       LEFT JOIN tc_device_updates du ON du.campaign_id=c.campaign_id AND du.device_id=d.device_id
                                     AND du.component_id='desktop_client'
       WHERE d.device_id=$1 AND d.user_id=$2 AND d.status='active'
       ORDER BY r.created_at DESC LIMIT 1`,
      [deviceId, actor.userId]
    );
    const systemState = await this.getSystemState();
    if (!result.rowCount) return { available: false, systemState };
    const row = result.rows[0];
    return {
      available: row.device_status !== "installed",
      approved: ["approved", "deploying"].includes(row.campaign_state),
      campaignId: row.campaign_id,
      campaignState: row.campaign_state,
      version: row.version,
      channel: row.channel,
      notes: row.manifest.notes,
      deviceStatus: row.device_status,
      progress: row.progress,
      error: row.error_message,
      systemState,
      components: row.manifest.components
        .filter(component => component.id === "desktop_client" || component.id === "server_bundle")
        .map(({ id, version, fileName, sha256, sizeBytes }) => ({ id, version, fileName, sha256, sizeBytes }))
    };
  }

  async getStagedArtifactForDevice(actor, { deviceId, campaignId, componentId }) {
    if (!["desktop_client", "server_bundle"].includes(componentId)) {
      throw new UpdatePolicyError("INVALID_COMPONENT", "مكوّن التحديث غير صالح.");
    }
    if (componentId === "server_bundle") requireSystemOwner(actor);
    const system = await this.getSystemState();
    if (!["maintenance", "updating"].includes(system.mode)) {
      throw new UpdatePolicyError("MAINTENANCE_REQUIRED", "تنزيل حزم التثبيت متاح أثناء الصيانة المعتمدة فقط.");
    }
    const access = componentId === "desktop_client"
      ? await this.pool.query(
          `SELECT c.campaign_id, r.version, a.file_path, a.sha256, a.size_bytes, a.component_id
           FROM tc_update_campaigns c
           JOIN tc_releases r ON r.release_id=c.release_id
           JOIN tc_release_artifacts a ON a.release_id=r.release_id
           JOIN tc_device_updates du ON du.campaign_id=c.campaign_id AND du.device_id=$1
           JOIN tc_devices d ON d.device_id=du.device_id
           WHERE c.campaign_id=$2 AND a.component_id=$3 AND d.user_id=$4
             AND c.state IN ('approved','deploying') AND d.status='active'
             AND du.status IN ('offered','downloading','downloaded')
           LIMIT 1`,
          [deviceId, campaignId, componentId, actor.userId]
        )
      : await this.pool.query(
          `SELECT c.campaign_id, r.version, a.file_path, a.sha256, a.size_bytes, a.component_id
           FROM tc_update_campaigns c
           JOIN tc_releases r ON r.release_id=c.release_id
           JOIN tc_release_artifacts a ON a.release_id=r.release_id
           WHERE c.campaign_id=$1 AND a.component_id=$2
             AND c.state IN ('approved','deploying') AND c.server_status IN ('pending','installing')
           LIMIT 1`,
          [campaignId, componentId]
        );
    if (!access.rowCount) throw new UpdatePolicyError("ARTIFACT_NOT_AVAILABLE", "الحزمة غير متاحة لهذا الجهاز أو لم يعتمدها مدير النظام.");
    return access.rows[0];
  }

  async reportDeviceUpdate(actor, deviceId, campaignId, { status, progress = 0, error = null, installedVersion = null, verifiedSha256 = null }) {
    if (!DEVICE_UPDATE_STATES.includes(status)) throw new UpdatePolicyError("INVALID_DEVICE_STATUS", "حالة التحديث غير معروفة.");
    if (!Number.isInteger(progress) || progress < 0 || progress > 100) throw new UpdatePolicyError("INVALID_PROGRESS", "نسبة تقدم التحديث غير صالحة.");
    return this.withTransaction(async db => {
      const row = await db.query(
        `SELECT du.*, c.state AS campaign_state, r.version, r.manifest
         FROM tc_device_updates du
         JOIN tc_update_campaigns c ON c.campaign_id=du.campaign_id
         JOIN tc_releases r ON r.release_id=c.release_id
         JOIN tc_devices d ON d.device_id=du.device_id
         WHERE du.device_id=$1 AND du.campaign_id=$2 AND d.user_id=$3
         FOR UPDATE OF c, du`,
        [deviceId, campaignId, actor.userId]
      );
      if (!row.rowCount) throw new UpdatePolicyError("UPDATE_NOT_FOUND", "لا يوجد تحديث مخصص لهذا الجهاز.");
      if (!["approved", "deploying"].includes(row.rows[0].campaign_state)) {
        throw new UpdatePolicyError("UPDATE_NOT_APPROVED", "لم يعتمد مدير النظام تثبيت هذا التحديث بعد.");
      }
      const current = row.rows[0];
      assertDeviceTransition(current.status, status);
      assertDeviceProgress(current.status, status, current.progress, progress);
      if (status === "installed") {
        const target = current.manifest.components.find(component => component.id === "desktop_client");
        if (installedVersion !== target.version || String(verifiedSha256 || "").toLowerCase() !== target.sha256.toLowerCase()) {
          throw new UpdatePolicyError("INSTALL_PROOF_MISMATCH", "لم تتطابق نسخة البرنامج أو بصمة الحزمة مع الإصدار المعتمد.");
        }
        if (progress !== 100) throw new UpdatePolicyError("INSTALL_PROGRESS_MISMATCH", "يجب أن تكون نسبة التحديث 100% عند تأكيد التثبيت.");
      }
      const updated = await db.query(
        `UPDATE tc_device_updates SET status=$3, progress=$4, error_message=$5,
           installed_version=$6, verified_sha256=$7, updated_at=now()
         WHERE device_id=$1 AND campaign_id=$2 AND component_id='desktop_client'
         RETURNING status, progress, updated_at`,
        [deviceId, campaignId, status, progress, status === "failed" ? String(error || "فشل غير محدد").slice(0, 1000) : null,
          installedVersion, verifiedSha256]
      );
      const aggregate = await db.query(
        "SELECT status FROM tc_device_updates WHERE campaign_id=$1", [campaignId]
      );
      const summary = summarizeDeviceUpdates(aggregate.rows);
      const campaignMeta = await db.query(
        "SELECT server_status FROM tc_update_campaigns WHERE campaign_id=$1 FOR UPDATE", [campaignId]
      );
      const serverDone = ["not_required", "installed"].includes(campaignMeta.rows[0].server_status);
      const hasFailure = aggregate.rows.some(item => item.status === "failed");
      const nextCampaignState = hasFailure ? "failed" : (summary.complete && serverDone ? "completed" : (summary.complete || serverDone ? "deploying" : "approved"));
      if (nextCampaignState === "completed") {
        await db.query("UPDATE tc_update_campaigns SET state='completed', completed_at=now() WHERE campaign_id=$1", [campaignId]);
      } else {
        await db.query("UPDATE tc_update_campaigns SET state=$2 WHERE campaign_id=$1", [campaignId, nextCampaignState]);
      }
      return { ...updated.rows[0], summary, campaignState: nextCampaignState };
    });
  }

  async recordServerComponent(actor, campaignId, status, detail = "") {
    requireSystemOwner(actor);
    const system = await this.getSystemState();
    if (!["maintenance", "updating"].includes(system.mode)) {
      throw new UpdatePolicyError("MAINTENANCE_REQUIRED", "يجب إبقاء النظام في وضع الصيانة أثناء تحديث الخادم.");
    }
    if (!["installing", "installed", "failed"].includes(status)) {
      throw new UpdatePolicyError("INVALID_SERVER_UPDATE_STATUS", "حالة مكوّن الخادم غير صالحة.");
    }
    return this.withTransaction(async db => {
      const result = await db.query(
        `SELECT c.*, r.manifest FROM tc_update_campaigns c
         JOIN tc_releases r ON r.release_id=c.release_id
         WHERE c.campaign_id=$1 FOR UPDATE`,
        [campaignId]
      );
      if (!result.rowCount || !["approved", "deploying"].includes(result.rows[0].state)) {
        throw new UpdatePolicyError("CAMPAIGN_NOT_APPROVED", "الحملة غير معتمدة.");
      }
      if (!result.rows[0].manifest.components.some(component => component.id === "server_bundle")) {
        throw new UpdatePolicyError("SERVER_COMPONENT_MISSING", "الحملة لا تحتوي على تحديث للخادم.");
      }
      const currentServerStatus = result.rows[0].server_status;
      const allowedServerTransitions = {
        pending: new Set(["installing"]),
        installing: new Set(["installed", "failed"]),
        failed: new Set(["installing"]),
        installed: new Set()
      };
      if (!allowedServerTransitions[currentServerStatus]?.has(status)) {
        throw new UpdatePolicyError("INVALID_SERVER_TRANSITION", "انتقال حالة تحديث الخادم غير مسموح.");
      }
      const updated = await db.query(
        `UPDATE tc_update_campaigns SET server_status=$2, server_detail=$3, server_updated_at=now()
         WHERE campaign_id=$1 RETURNING campaign_id, server_status, server_updated_at`,
        [campaignId, status, String(detail).slice(0, 1000)]
      );
      const clientRows = await db.query("SELECT status FROM tc_device_updates WHERE campaign_id=$1", [campaignId]);
      const summary = summarizeDeviceUpdates(clientRows.rows);
      const hasDesktopClient = result.rows[0].manifest.components.some(component => component.id === "desktop_client");
      const allClientsDone = !hasDesktopClient || (clientRows.rows.length > 0 && summary.complete);
      if (status === "installed" && allClientsDone) {
        await db.query("UPDATE tc_update_campaigns SET state='completed', completed_at=now() WHERE campaign_id=$1", [campaignId]);
      } else if (status === "failed") {
        await db.query("UPDATE tc_update_campaigns SET state='failed' WHERE campaign_id=$1", [campaignId]);
      } else {
        await db.query("UPDATE tc_update_campaigns SET state='deploying' WHERE campaign_id=$1", [campaignId]);
      }
      await this.audit(db, actor, "release.server_component." + status, "campaign", campaignId, { detail });
      return updated.rows[0];
    });
  }

  async getAdminDashboard(actor) {
    requireSystemOwner(actor);
    const [state, releases, devices, updates] = await Promise.all([
      this.getSystemState(),
      this.pool.query(
        `SELECT r.release_id, r.version, r.channel, r.state AS release_state, r.created_at,
                c.campaign_id, c.state AS campaign_state, c.server_status,
                r.manifest->'components' AS components
         FROM tc_releases r LEFT JOIN tc_update_campaigns c ON c.release_id=r.release_id
         ORDER BY r.created_at DESC LIMIT 20`
      ),
      this.pool.query(
        `SELECT d.device_id, d.user_id, u.display_name AS user_display_name, d.device_name, d.host_name,
                d.platform, d.client_version, d.status, d.last_seen
         FROM tc_devices d JOIN tc_users u ON u.user_id=d.user_id
         ORDER BY d.last_seen DESC NULLS LAST`
      ),
      this.pool.query(
        `SELECT du.campaign_id, du.device_id, d.device_name, d.host_name, r.version,
                du.component_id, du.status, du.progress, du.error_message,
                du.installed_version, du.updated_at
         FROM tc_device_updates du
         JOIN tc_update_campaigns c ON c.campaign_id=du.campaign_id
         JOIN tc_releases r ON r.release_id=c.release_id
         JOIN tc_devices d ON d.device_id=du.device_id
         WHERE c.campaign_id = (SELECT campaign_id FROM tc_update_campaigns ORDER BY created_at DESC LIMIT 1)
         ORDER BY du.updated_at DESC`
      )
    ]);
    const now = Date.now();
    const deviceRows = devices.rows.map(device => ({
      ...device,
      online: device.last_seen ? now - new Date(device.last_seen).getTime() <= 90_000 : false
    }));
    return {
      systemState: state,
      releases: releases.rows,
      devices: deviceRows,
      deviceUpdates: updates.rows,
      activeUpdateSummary: summarizeDeviceUpdates(updates.rows)
    };
  }

  async pauseCampaign(actor, campaignId, reason) {
    requireSystemOwner(actor);
    assertText(reason, "reason", 500);
    return this.withTransaction(async db => {
      const result = await db.query(
        `UPDATE tc_update_campaigns SET state='paused', pause_reason=$2
         WHERE campaign_id=$1 AND state IN ('approved','deploying')
         RETURNING campaign_id, state, pause_reason`,
        [campaignId, reason]
      );
      if (!result.rowCount) throw new UpdatePolicyError("CAMPAIGN_NOT_ACTIVE", "حملة التحديث ليست قيد التنفيذ.");
      await this.audit(db, actor, "release.paused", "campaign", campaignId, { reason });
      return result.rows[0];
    });
  }

  async resumeCampaign(actor, campaignId) {
    requireSystemOwner(actor);
    const system = await this.getSystemState();
    if (!["maintenance", "updating"].includes(system.mode)) {
      throw new UpdatePolicyError("MAINTENANCE_REQUIRED", "يجب إبقاء النظام في وضع الصيانة قبل استئناف التوزيع.");
    }
    return this.withTransaction(async db => {
      const result = await db.query(
        `UPDATE tc_update_campaigns SET state='approved', pause_reason=''
         WHERE campaign_id=$1 AND state IN ('paused','failed')
         RETURNING campaign_id, state`,
        [campaignId]
      );
      if (!result.rowCount) throw new UpdatePolicyError("CAMPAIGN_NOT_PAUSED", "حملة التحديث ليست متوقفة أو فاشلة.");
      await this.audit(db, actor, "release.resumed", "campaign", campaignId);
      return result.rows[0];
    });
  }

  async retryFailedDevice(actor, campaignId, deviceId) {
    requireSystemOwner(actor);
    const system = await this.getSystemState();
    if (!["maintenance", "updating"].includes(system.mode)) {
      throw new UpdatePolicyError("MAINTENANCE_REQUIRED", "أبقِ النظام في وضع الصيانة قبل إعادة المحاولة.");
    }
    return this.withTransaction(async db => {
      const result = await db.query(
        `UPDATE tc_device_updates SET status='offered', progress=0, error_message=NULL,
           installed_version=NULL, verified_sha256=NULL, updated_at=now()
         WHERE campaign_id=$1 AND device_id=$2 AND status='failed'
         RETURNING campaign_id, device_id, status`,
        [campaignId, deviceId]
      );
      if (!result.rowCount) throw new UpdatePolicyError("FAILED_DEVICE_NOT_FOUND", "لا يوجد تحديث فاشل لهذا الجهاز في الحملة.");
      await db.query(
        "UPDATE tc_update_campaigns SET state='approved' WHERE campaign_id=$1 AND state='failed'",
        [campaignId]
      );
      await this.audit(db, actor, "release.device.retry", "device", deviceId, { campaignId });
      return result.rows[0];
    });
  }

  async cancelCampaign(actor, campaignId, reason) {
    requireSystemOwner(actor);
    assertText(reason, "reason", 500);
    return this.withTransaction(async db => {
      const result = await db.query(
        `UPDATE tc_update_campaigns SET state='cancelled', pause_reason=$2, completed_at=now()
         WHERE campaign_id=$1 AND state IN ('announced','approved','deploying','paused','failed')
         RETURNING campaign_id, state`,
        [campaignId, reason]
      );
      if (!result.rowCount) throw new UpdatePolicyError("CAMPAIGN_NOT_CANCELLABLE", "لا يمكن إلغاء هذه الحملة.");
      await db.query("UPDATE tc_releases SET state='cancelled' WHERE release_id=(SELECT release_id FROM tc_update_campaigns WHERE campaign_id=$1)", [campaignId]);
      await this.audit(db, actor, "release.cancelled", "campaign", campaignId, { reason });
      return result.rows[0];
    });
  }
}

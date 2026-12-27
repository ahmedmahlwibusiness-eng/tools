import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { handleOvertimeApi } from "../src/overtime-api.mjs";

test("quick entry saves all shifts and rolls back the whole operation on a date conflict", {
  skip: !process.env.TC_OVERTIME_TEST_DATABASE_URL
}, async () => {
  const pool = new Pool({ connectionString: process.env.TC_OVERTIME_TEST_DATABASE_URL, max: 2 });
  const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
  let userId;
  let departmentId;
  let employeeId;

  try {
    const user = await pool.query(
      "INSERT INTO public.tc_users(username,display_name,password_salt,password_hash,role,status) " +
      "VALUES($1,$2,'salt','hash','user','active') RETURNING user_id",
      ["ot_quick_" + suffix, "اختبار التسجيل السريع"]
    );
    userId = user.rows[0].user_id;

    const department = await pool.query(
      "INSERT INTO overtime.departments(code,name) VALUES($1,$2) RETURNING department_id",
      ["OQ_" + suffix, "قسم التسجيل السريع"]
    );
    departmentId = department.rows[0].department_id;

    const employee = await pool.query(
      "INSERT INTO overtime.employees(employee_no,full_name,department_id,hourly_rate,currency_code) " +
      "VALUES($1,$2,$3,100,'YER') RETURNING employee_id",
      ["OQE_" + suffix, "موظف تجربة التسجيل السريع", departmentId]
    );
    employeeId = employee.rows[0].employee_id;

    await pool.query(
      "INSERT INTO overtime.user_roles(user_id,role,department_id,assigned_by) VALUES($1,'department_head',$2,$1)",
      [userId, departmentId]
    );

    const actor = { userId, role: "user", displayName: "اختبار التسجيل السريع" };
    const callQuickEntry = body => handleOvertimeApi({
      path: "/api/v1/overtime/quick-entry",
      method: "POST",
      req: { url: "/api/v1/overtime/quick-entry", socket: { remoteAddress: "127.0.0.1" } },
      db: pool,
      actor,
      readJson: async () => body,
      assertMutation: () => {}
    });

    const saved = await callQuickEntry({
      periodType: "daily",
      fromDate: "2026-12-17",
      toDate: "2026-12-17",
      purpose: "اختبار حفظ عدة سجلات من شاشة واحدة",
      rows: [{
        employeeId,
        startLocal: "2026-12-17T16:00",
        endLocal: "2026-12-17T18:00",
        purpose: ""
      }]
    });

    assert.equal(saved.status, 201);
    assert.equal(saved.body.batch.status, "pending_admin");
    assert.equal(saved.body.totals.rows, 1);
    assert.equal(saved.body.totals.rawHours, "2.0000");
    assert.equal(saved.body.totals.amount, "300.00");

    const persisted = await pool.query(
      "SELECT b.status,s.is_reserved,COUNT(g.segment_id)::int AS segment_count " +
      "FROM overtime.batches b JOIN overtime.shifts s USING(batch_id) " +
      "JOIN overtime.segments g USING(shift_id) WHERE b.batch_id=$1 " +
      "GROUP BY b.status,s.is_reserved",
      [saved.body.batch.batch_id]
    );
    assert.equal(persisted.rows[0].status, "pending_admin");
    assert.equal(persisted.rows[0].is_reserved, true);
    assert.equal(persisted.rows[0].segment_count, 1);

    const before = await pool.query(
      "SELECT COUNT(*)::int AS count FROM overtime.batches WHERE created_by=$1",
      [userId]
    );

    await assert.rejects(
      callQuickEntry({
        periodType: "daily",
        fromDate: "2026-12-17",
        toDate: "2026-12-17",
        purpose: "يجب ألا تحفظ هذه العملية",
        rows: [{
          employeeId,
          startLocal: "2026-12-17T19:00",
          endLocal: "2026-12-17T20:00",
          purpose: ""
        }]
      }),
      error => error.statusCode === 409
    );

    const after = await pool.query(
      "SELECT COUNT(*)::int AS count FROM overtime.batches WHERE created_by=$1",
      [userId]
    );
    assert.equal(after.rows[0].count, before.rows[0].count);
  } finally {
    if (departmentId) await pool.query("DELETE FROM overtime.batches WHERE department_id=$1 AND created_by=$2", [departmentId,userId]).catch(() => {});
    if (employeeId) await pool.query("DELETE FROM overtime.employees WHERE employee_id=$1", [employeeId]).catch(() => {});
    if (userId) {
      await pool.query("DELETE FROM overtime.user_roles WHERE user_id=$1", [userId]).catch(() => {});
      await pool.query("DELETE FROM public.tc_users WHERE user_id=$1", [userId]).catch(() => {});
    }
    if (departmentId) await pool.query("DELETE FROM overtime.departments WHERE department_id=$1", [departmentId]).catch(() => {});
    await pool.end();
  }
});

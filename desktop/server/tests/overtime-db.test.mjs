import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

test("PostgreSQL rejects a partially overlapping work-date reservation", {
  skip: !process.env.TC_OVERTIME_TEST_DATABASE_URL
}, async () => {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.TC_OVERTIME_TEST_DATABASE_URL, max: 2 });
  const suffix = randomUUID();
  let userId, departmentId, employeeId, batchOne, batchTwo;
  try {
    const user = await pool.query(
      "INSERT INTO public.tc_users(username,display_name,password_salt,password_hash,role,status) VALUES($1,$2,'s','h','user','active') RETURNING user_id",
      ["ot_test_"+suffix.slice(0,8),"اختبار الإضافي"]
    );
    userId = user.rows[0].user_id;
    const department = await pool.query(
      "INSERT INTO overtime.departments(code,name) VALUES($1,$2) RETURNING department_id",
      ["OT_"+suffix.slice(0,8),"قسم اختبار"]
    );
    departmentId = department.rows[0].department_id;
    const employee = await pool.query(
      "INSERT INTO overtime.employees(employee_no,full_name,department_id,hourly_rate) VALUES($1,$2,$3,100) RETURNING employee_id",
      ["EMP_"+suffix.slice(0,8),"موظف اختبار",departmentId]
    );
    employeeId = employee.rows[0].employee_id;
    const first = await pool.query(
      "INSERT INTO overtime.batches(department_id,period_type,from_date,to_date,created_by) VALUES($1,'custom','2026-12-17','2026-12-18',$2) RETURNING batch_id",
      [departmentId,userId]
    );
    batchOne = first.rows[0].batch_id;
    const second = await pool.query(
      "INSERT INTO overtime.batches(department_id,period_type,from_date,to_date,created_by) VALUES($1,'custom','2026-12-18','2026-12-18',$2) RETURNING batch_id",
      [departmentId,userId]
    );
    batchTwo = second.rows[0].batch_id;
    await pool.query(
      "INSERT INTO overtime.shifts(batch_id,employee_id,work_date_range,started_at,ended_at,time_zone_snapshot,purpose,hourly_rate_snapshot,currency_code,is_reserved) " +
      "VALUES($1,$2,daterange('2026-12-17','2026-12-19','[)'), '2026-12-17T19:00:00Z','2026-12-17T21:00:00Z','Asia/Aden','اختبار حجز',100,'YER',TRUE)",
      [batchOne,employeeId]
    );
    await assert.rejects(
      pool.query(
        "INSERT INTO overtime.shifts(batch_id,employee_id,work_date_range,started_at,ended_at,time_zone_snapshot,purpose,hourly_rate_snapshot,currency_code,is_reserved) " +
        "VALUES($1,$2,daterange('2026-12-18','2026-12-19','[)'), '2026-12-18T05:00:00Z','2026-12-18T06:00:00Z','Asia/Aden','اختبار تداخل جزئي',100,'YER',TRUE)",
        [batchTwo,employeeId]
      ),
      error => error.code === "23P01"
    );
  } finally {
    if (batchOne) await pool.query("DELETE FROM overtime.batches WHERE batch_id=$1",[batchOne]).catch(()=>{});
    if (batchTwo) await pool.query("DELETE FROM overtime.batches WHERE batch_id=$1",[batchTwo]).catch(()=>{});
    if (employeeId) await pool.query("DELETE FROM overtime.employees WHERE employee_id=$1",[employeeId]).catch(()=>{});
    if (departmentId) await pool.query("DELETE FROM overtime.departments WHERE department_id=$1",[departmentId]).catch(()=>{});
    if (userId) await pool.query("DELETE FROM public.tc_users WHERE user_id=$1",[userId]).catch(()=>{});
    await pool.end();
  }
});
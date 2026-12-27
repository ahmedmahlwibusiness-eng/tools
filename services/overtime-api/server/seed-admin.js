import argon2 from "argon2";
import {pool} from "./db.js";
const username=String(process.env.BOOTSTRAP_USERNAME||"owner").trim().toLowerCase();
const password=String(process.env.BOOTSTRAP_PASSWORD||"");
const companyName=String(process.env.BOOTSTRAP_COMPANY_NAME||"الشركة").trim();
const companyCode=String(process.env.BOOTSTRAP_COMPANY_CODE||"MAIN").trim().toUpperCase();
const timeZone=String(process.env.BOOTSTRAP_TIME_ZONE||"Asia/Aden").trim();
const currency=String(process.env.BOOTSTRAP_CURRENCY||"YER").trim().toUpperCase();
if(password.length<12)throw new Error("BOOTSTRAP_PASSWORD must contain at least 12 characters.");
new Intl.DateTimeFormat("en-US",{timeZone});
const client=await pool.connect();
try {
  await client.query("BEGIN");
  const existing=await client.query("SELECT user_id FROM users WHERE username=$1",[username]);
  if(existing.rowCount){console.log("Bootstrap account already exists; no changes were made.");await client.query("ROLLBACK");}
  else {
    const company=await client.query("INSERT INTO companies(code,name,time_zone,default_currency) VALUES($1,$2,$3,$4) ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name RETURNING company_id",[companyCode,companyName,timeZone,currency]);
    const passwordHash=await argon2.hash(password,{type:argon2.argon2id});
    const user=await client.query("INSERT INTO users(company_id,username,full_name,password_hash,role) VALUES($1,$2,$3,$4,'system_admin') RETURNING user_id",[company.rows[0].company_id,username,"مدير النظام",passwordHash]);
    await client.query("INSERT INTO overtime_settings(company_id,version_no,effective_from,reason,created_by) VALUES($1,1,'2000-01-01','السياسة الافتراضية الأولى',$2)",[company.rows[0].company_id,user.rows[0].user_id]);
    await client.query("COMMIT");
    console.log("Created the initial overtime system administrator and company.");
  }
} catch(error) { try { await client.query("ROLLBACK"); } catch {} throw error; }
finally { client.release(); await pool.end(); }
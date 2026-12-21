import test from "node:test";
import assert from "node:assert/strict";
import { transitionBatch, isEditableBatch } from "../server/domain/workflow.js";

test("workflow follows the mandatory approval order",()=>{
  const one=transitionBatch({status:"draft",action:"submit",role:"department_head"});
  assert.equal(one.status,"pending_admin");
  const two=transitionBatch({status:one.status,action:"approve",role:"admin_affairs"});
  assert.equal(two.status,"pending_audit");
  const three=transitionBatch({status:two.status,action:"approve",role:"auditor"});
  assert.equal(three.status,"approved_for_print");
  const four=transitionBatch({status:three.status,action:"pay",role:"auditor"});
  assert.equal(four.status,"paid");
});

test("no role can skip an approval stage",()=>{
  assert.throws(()=>transitionBatch({status:"draft",action:"approve",role:"auditor"}));
  assert.throws(()=>transitionBatch({status:"pending_admin",action:"approve",role:"auditor"}));
  assert.throws(()=>transitionBatch({status:"pending_audit",action:"approve",role:"admin_affairs"}));
  assert.throws(()=>transitionBatch({status:"approved_for_print",action:"pay",role:"admin_affairs"}));
  assert.throws(()=>transitionBatch({status:"draft",action:"submit",role:"system_admin"}));
});

test("return and rejection need an explanatory reason and only allowed reviewer role",()=>{
  assert.throws(()=>transitionBatch({status:"pending_admin",action:"return",role:"admin_affairs"}),/سبب الإرجاع/);
  assert.throws(()=>transitionBatch({status:"pending_audit",action:"reject",role:"auditor"}),/سبب الرفض/);
  assert.throws(()=>transitionBatch({status:"pending_admin",action:"return",role:"auditor",reason:"سبب"}));
  assert.equal(transitionBatch({status:"pending_admin",action:"return",role:"admin_affairs",reason:"بيانات ناقصة"}).status,"returned_for_edit");
  assert.equal(transitionBatch({status:"pending_audit",action:"reject",role:"auditor",reason:"مخالفة مثبتة"}).status,"rejected");
});

test("only draft and returned batches allow editing",()=>{
  assert.equal(isEditableBatch("draft"),true);
  assert.equal(isEditableBatch("returned_for_edit"),true);
  for(const s of ["pending_admin","pending_audit","approved_for_print","rejected","paid"])assert.equal(isEditableBatch(s),false);
});
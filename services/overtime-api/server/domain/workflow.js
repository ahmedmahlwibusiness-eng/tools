const EDITABLE=new Set(["draft","returned_for_edit"]);
export function isEditableBatch(status){return EDITABLE.has(status);}
export function transitionBatch({status,action,role,reason=""}) {
  const note=String(reason||"").trim();
  if(action==="submit"&&role==="department_head"&&EDITABLE.has(status))return {status:"pending_admin",logAction:"submitted"};
  if(action==="approve"&&role==="admin_affairs"&&status==="pending_admin")return {status:"pending_audit",logAction:"administrative_approved"};
  if(action==="approve"&&role==="auditor"&&status==="pending_audit")return {status:"approved_for_print",logAction:"audit_approved"};
  if(action==="return"&&role==="admin_affairs"&&status==="pending_admin"){if(!note)throw new Error("سبب الإرجاع إلزامي.");return {status:"returned_for_edit",logAction:"returned_by_admin"};}
  if(action==="return"&&role==="auditor"&&status==="pending_audit"){if(!note)throw new Error("سبب الإرجاع إلزامي.");return {status:"returned_for_edit",logAction:"returned_by_audit"};}
  if(action==="reject"&&role==="admin_affairs"&&status==="pending_admin"){if(!note)throw new Error("سبب الرفض إلزامي.");return {status:"rejected",logAction:"rejected_by_admin"};}
  if(action==="reject"&&role==="auditor"&&status==="pending_audit"){if(!note)throw new Error("سبب الرفض إلزامي.");return {status:"rejected",logAction:"rejected_by_audit"};}
  if(action==="pay"&&role==="auditor"&&status==="approved_for_print")return {status:"paid",logAction:"payment_recorded"};
  throw new Error("الإجراء غير مسموح في هذه المرحلة أو أن صلاحية المستخدم لا تسمح به.");
}
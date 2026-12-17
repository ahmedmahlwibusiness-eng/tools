import test from "node:test";
import assert from "node:assert/strict";
import { deriveAssignmentWorkflowStatus } from "../worker/overtime-store.js";

test("empty review list cannot mark an assignment approved", () => {
  assert.equal(deriveAssignmentWorkflowStatus([]), "pending_review");
});
test("all employees must be approved before assignment is ready to print", () => {
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"pending_review"}]), "pending_review");
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"approved"}]), "approved");
});
test("any returned employee moves the assignment to the changes queue", () => {
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"changes_requested"},{status:"pending_review"}]), "needs_changes");
});
test("after a corrected employee is resubmitted the assignment returns to review", () => {
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"pending_review"}]), "pending_review");
});

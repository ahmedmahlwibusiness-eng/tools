import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ACADEMY_FACTORY_QUESTION_BANK, ACADEMY_ACCOUNTING_TRACK_DOMAINS } from '../worker/academy-assessment-bank.js';

const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const academy = await readFile(new URL('../assets/academy.js', import.meta.url), 'utf8');
const verificationPage = await readFile(new URL('../academy-verify.html', import.meta.url), 'utf8');

test('academy course API authenticates users and enforces tool permission', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/courses"'));
  assert.ok(worker.includes('isToolAllowed(identity.email || "", "employee_academy", access, env, identity, internalAccess)'));
  assert.ok(worker.includes('if (request.method === "PUT" && !canManage)'));
});

test('academy course publishing hides drafts and answer keys from learners', () => {
  assert.ok(worker.includes('.filter(course => canManage || (course.status === "published" && academyCourseAudienceMatches(course, learnerProfile)))'));
  assert.ok(worker.includes('course.lesson.quiz.map(question => [question[0], question[1]])'));
  assert.ok(worker.includes('url.pathname === "/api/academy/attempt"'));
  assert.ok(worker.includes('verified: true'));
  assert.ok(worker.includes('course.status === "published" ? "published" : "draft"'));
});

test('academy course content is validated and bounded before storage', () => {
  assert.ok(worker.includes('body.courses.length > 80'));
  assert.ok(worker.includes('points.length < 2'));
  assert.ok(worker.includes('quiz.length < 3'));
  assert.ok(worker.includes('options.length < 2'));
  assert.ok(worker.includes('JSON.stringify(saved).length > 180000'));
});

test('academy course studio is admin-only and supports publishing and removal', () => {
  assert.ok(academy.includes('function studio(editing)'));
  assert.ok(academy.includes('if(!canManage){home();return}'));
  assert.ok(academy.includes("data-action=\"toggle-course\""));
  assert.ok(academy.includes("data-action=\"delete-course\""));
});

test('course quiz completion requires a passing score of at least 70 percent', () => {
  assert.ok(academy.includes('pct>=70?'));
  assert.ok(academy.includes('if(pct<70)return'));
});

test('custom course text is escaped before being rendered in the learner catalogue', () => {
  assert.ok(academy.includes("esc(c.title)"));
  assert.ok(academy.includes("esc(c.description)"));
});

test('course audience is enforced by department and job title on listing and assessment', () => {
  assert.ok(worker.includes('function academyCourseAudienceMatches(course, profile)'));
  assert.ok(worker.includes('academyCourseAudienceMatches(course, learnerProfile)'));
  assert.ok(worker.includes('course.status === "published" && academyCourseAudienceMatches(course, learnerProfile)'));
  assert.ok(worker.includes('audienceDepartments:'));
  assert.ok(worker.includes('audienceJobTitles:'));
  assert.ok(academy.includes('name="audienceDepartments"'));
  assert.ok(academy.includes('name="audienceJobTitles"'));
});

test('academy competency matrix is admin-managed and filtered for learners', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/competencies"'));
  assert.ok(worker.includes('إدارة مصفوفة الكفاءات متاحة لمدير النظام فقط'));
  assert.ok(worker.includes('academyAudienceListMatches(profile, item.departments, item.jobTitles)'));
  assert.ok(worker.includes('ACADEMY_COMPETENCIES_KEY'));
  assert.ok(academy.includes('function competencyMatrix'));
  assert.ok(academy.includes('name="requiredLevel"'));
});

test('academy training assignments are centrally stored, audience-filtered, and based on published courses', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/assignments"'));
  assert.ok(worker.includes('إدارة التكليفات التدريبية متاحة لمدير النظام فقط'));
  assert.ok(worker.includes('candidate.status === "published"'));
  assert.ok(worker.includes('item.active === true'));
  assert.ok(worker.includes('ACADEMY_ASSIGNMENTS_KEY'));
  assert.ok(worker.includes('item.targetSubjects.includes(subject)'));
  assert.ok(academy.includes('function assignmentsCenter'));
  assert.ok(academy.includes('name="targetDepartments"'));
  assert.ok(academy.includes('name="targetJobTitles"'));
});

test('academy competencies and assignments use the existing employee profile and require verified course completion', () => {
  assert.ok(worker.includes('await academyLearnerProfile(env, identity)'));
  assert.ok(worker.includes('item && item.verified === true'));
  assert.ok(worker.includes('completed: completedIds.has(item.courseId)'));
  assert.ok(academy.includes('Promise.all([loadCompetencies(),loadCareerPaths(),loadAssignments(),loadEvaluation(),loadMaterials(),loadCourseFeedback()])'));
});

test('academy assignments can be retired safely after their linked course is unpublished or removed', () => {
  assert.ok(worker.includes('(!course && !previous)'));
  assert.ok(worker.includes('course.status !== "published" && !previous'));
  assert.ok(worker.includes('يمكن إيقاف أو تحديث تكليف سابق'));
});

test('competency course references survive unpublishing while learners only receive published links', () => {
  assert.ok(worker.includes('filter(course => course && course.id).map(course => String(course.id || ""))'));
  assert.ok(worker.includes('publishedCourseIds.has(String(id))'));
});

test('academy directory and self-evaluation endpoints are authenticated and scoped', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/directory"'));
  assert.ok(worker.includes('قائمة الموظفين متاحة لمدير الأكاديمية أو المساعد المفوض'));
  assert.ok(worker.includes('url.pathname === "/api/academy/evaluation"'));
  assert.ok(worker.includes('لا يمكنك تعديل التقييم الذاتي لموظف آخر'));
  assert.ok(worker.includes('academy-evaluation-v1:'));
  assert.ok(worker.includes('academyCompetenciesForProfile(env, profile)'));
});

test('manager review and development plans are protected and tied to employee competencies', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/review"'));
  assert.ok(worker.includes('مراجعة الموظفين وخطط التطوير متاحة لمدير الأكاديمية فقط'));
  assert.ok(worker.includes('لا يمكن اعتماد المدير لتقييمه الشخصي'));
  assert.ok(worker.includes('academyCourseAudienceMatches(course, profile)'));
  assert.ok(worker.includes('managerHistory: history.slice(-8)'));
  assert.ok(worker.includes('developmentPlan, updatedAt: at'));
});

test('academy UI exposes separate self-assessment and manager-review flows', () => {
  assert.ok(academy.includes('function evaluationCenter'));
  assert.ok(academy.includes('function managerReviewCenter'));
  assert.ok(academy.includes('data-action="self-evaluation"'));
  assert.ok(academy.includes('data-action="manager-reviews"'));
  assert.ok(academy.includes("api('/api/academy/review','PUT'"));
  assert.ok(academy.includes('Promise.all([loadCompetencies(),loadCareerPaths(),loadAssignments(),loadEvaluation(),loadMaterials(),loadCourseFeedback()])'));
});

test('employees only self-assess competencies matched to their own profile', () => {
  assert.ok(worker.includes('competencies: applicableCompetencies'));
  assert.ok(worker.includes('const applicableCompetencies = await academyCompetenciesForProfile(env, profile)'));
  assert.ok(academy.includes('var selfCompetencies=Array.isArray(evaluation.competencies)?evaluation.competencies:competencies'));
  assert.ok(academy.includes("(selfCompetencies.length?'<form id=\"academy-self-evaluation-form\""));
});

test('manager development course choices respect the employee course audience', () => {
  assert.ok(academy.includes("var published=tracks.filter(function(course)"));
  assert.ok(worker.includes('academyCourseAudienceMatches(course, profile)'));
});

test('academy directory includes approved members even when uid must be recovered from the KV key', () => {
  assert.ok(worker.includes('String(member.uid || String(item.name || "").slice(MEMBER_PREFIX.length))'));
  assert.ok(worker.includes('String(member.approvalStatus || "approved") !== "approved"'));
});

test('academy certificates require a verified passing attempt and enforce learner permission', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/certificates/issue"'));
  assert.ok(worker.includes('item && item.verified === true && item.track === courseId && Number(item.score) >= 70'));
  assert.ok(worker.includes('لا يمكن إصدار الشهادة قبل اجتياز الاختبار'));
  assert.ok(worker.includes('ACADEMY_CERTIFICATES_PREFIX'));
  assert.ok(worker.includes('ACADEMY_CERTIFICATE_CODE_PREFIX'));
  assert.ok(academy.includes("api('/api/academy/certificates/issue','POST'") || academy.includes("api('/api/academy/certificates/issue'"));
});

test('public certificate verification exposes only verification fields and supports revocation', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/certificate/verify"'));
  assert.ok(worker.includes('serialNumber: String(certificate.serialNumber || "")'));
  assert.ok(worker.includes('holderName: String(certificate.holderName || "")'));
  assert.ok(worker.includes('status: valid ? "valid" : "revoked"'));
  assert.ok(worker.includes('url.pathname === "/api/academy/certificates/revoke"'));
  assert.ok(worker.includes('if (!/^cert_[A-Za-z0-9_-]{12,40}$/.test(id) || !reason)'));
  assert.ok(verificationPage.includes('/api/academy/certificate/verify?code='));
  assert.ok(!verificationPage.includes('emailAddress'));
  assert.ok(!verificationPage.includes('claims.sub'));
});

test('academy certificate UI provides a print view and a QR verification link', () => {
  assert.ok(academy.includes('function renderCertificates()'));
  assert.ok(academy.includes('function printCertificate(id)'));
  assert.ok(academy.includes('window.QRCode.toCanvas'));
  assert.ok(academy.includes('academy-verify.html?code='));
  assert.ok(academy.includes('data-action="issue-certificate"'));
  assert.ok(academy.includes('data-action="print-certificate"'));
});

test('academy certificates use the saved employee display name and preserve a private ownership index', () => {
  assert.ok(worker.includes('const employeeRecord = await academyProfileBySubject(env, subject)'));
  assert.ok(worker.includes('employeeRecord && employeeRecord.displayName'));
  assert.ok(worker.includes('ACADEMY_CERTIFICATE_ID_PREFIX'));
  assert.ok(worker.includes('subjectHash, verificationCodeHash: codeHash'));
});

test('academy competency gap report is admin-only and returns aggregated metrics without identities', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/competency-report"'));
  assert.ok(worker.includes('تقارير فجوات الكفاءات متاحة لمدير الأكاديمية فقط'));
  assert.ok(worker.includes('managerBelowTargetCount'));
  assert.ok(worker.includes('managerMissingCount'));
  assert.ok(worker.includes('employeeCount: employees'));
  assert.ok(worker.includes('group.employeeCount >= 3'));
  assert.ok(worker.includes('item.assignedEmployees >= 3'));
  assert.ok(worker.includes('suppressedCompetencies: allCompetencyMetrics.length - competencyReport.length'));
  assert.ok(worker.includes('suppressedGroups:'));
});

test('academy competency report UI renders aggregated tables and exports CSV', () => {
  assert.ok(academy.includes('function competencyReportCenter()'));
  assert.ok(academy.includes('function renderCompetencyReport()'));
  assert.ok(academy.includes('function exportCompetencyReport()'));
  assert.ok(academy.includes('data-action="competency-report"'));
  assert.ok(academy.includes('data-action="export-competency-report"'));
  assert.ok(academy.includes("var content='\\uFEFF'"));
});

test('employees can submit practical evidence only for their own development-plan goals', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/practical" && request.method === "POST"'));
  assert.ok(worker.includes('const subject = String(identity && identity.claims && identity.claims.sub || "").trim()'));
  assert.ok(worker.includes('find(item => item && item.id === planId)'));
  assert.ok(worker.includes('applicationSummary.length < 20 || applicationSummary.length > 3000'));
  assert.ok(worker.includes('parsed.protocol !== "https:"'));
  assert.ok(worker.includes('item.planId === planId && item.status === "pending"'));
  assert.ok(worker.includes('practicalSubmissions: practicalSubmissions.map'));
});

test('only academy administrators can approve or return practical evidence with an audit comment', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/practical/review" && request.method === "PUT"'));
  assert.ok(worker.includes('مراجعة التطبيق العملي متاحة لمدير الأكاديمية فقط'));
  assert.ok(worker.includes('["approved", "returned"].includes(decision)'));
  assert.ok(worker.includes('managerComment.length < 5'));
  assert.ok(worker.includes('target.reviewedBy'));
  assert.ok(worker.includes('target.reviewedAt'));
  assert.ok(academy.includes("api('/api/academy/practical/review','PUT'"));
});

test('academy practical evidence UI supports employee submission, review and history', () => {
  assert.ok(academy.includes('function practicalSubmissionCenter(planId)'));
  assert.ok(academy.includes('function reviewPracticalSubmission(submissionId,decision)'));
  assert.ok(academy.includes('data-action="practical"'));
  assert.ok(academy.includes('data-action="review-practical"'));
  assert.ok(academy.includes('name="applicationSummary"'));
  assert.ok(academy.includes('name="evidenceUrl"'));
  assert.ok(academy.includes('practicalStatusLabel'));
});

test('academy learning materials library is admin-managed, HTTPS-only and filtered by learner profile', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/materials"'));
  assert.ok(worker.includes('إدارة مكتبة المواد متاحة لمدير النظام فقط'));
  assert.ok(worker.includes('academySafeHttpsUrl(item.url, 2048)'));
  assert.ok(worker.includes('academyAudienceListMatches(profile, item.departments, item.jobTitles)'));
  assert.ok(worker.includes('academyCourseAudienceMatches(publishedCourses.get(item.courseId), profile)'));
  assert.ok(worker.includes('previous && previous.courseId === courseId'));
  assert.ok(academy.includes('function learningLibrary(editId)'));
  assert.ok(academy.includes('data-action="toggle-material"'));
  assert.ok(academy.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(academy.includes('لا يتم رفع الملفات إلى خادم الأكاديمية في هذه المرحلة'));
});

test('course feedback is account-scoped, completion-gated and only aggregated for administrators', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/feedback"'));
  assert.ok(worker.includes('if (!verifiedPass)'));
  assert.ok(worker.includes('item && item.verified === true && item.track === courseId && Number(item.score) >= 70'));
  assert.ok(worker.includes('verifiedPass'));
  assert.ok(worker.includes('url.pathname === "/api/academy/feedback/summary"'));
  assert.ok(worker.includes('if (!isAdmin(identity.email || "", env, identity))'));
  assert.ok(worker.includes('all.filter(item => item.count >= 3)'));
  assert.ok(worker.includes('count: 0, total: 0'));
  assert.ok(worker.includes('distribution: [0, 0, 0, 0, 0]'));
});

test('academy learners can rate completed courses and administrators see an aggregated rating dashboard', () => {
  assert.ok(academy.includes('function feedbackCenter(courseId)'));
  assert.ok(academy.includes('function courseFeedbackSummary()'));
  assert.ok(academy.includes('function renderFeedbackSummary()'));
  assert.ok(academy.includes('data-action="feedback"'));
  assert.ok(academy.includes('data-action="feedback-summary"'));
  assert.ok(academy.includes('Promise.all([loadCompetencies(),loadCareerPaths(),loadAssignments(),loadEvaluation(),loadMaterials(),loadCourseFeedback()])'));
});

test('all built-in academy tracks, including the industrial accounting curriculum, are graded on the Worker and answer keys are absent from browser assets', () => {
  const builtInIds = ['general','accounting','accounting_materials','accounting_centers','accounting_flow','accounting_unit_cost','accounting_variance','accounting_workshop','accounting_comprehensive','accounting_foundation','accounting_intermediate','factory','communication','digital','safety','leadership','problem'];
  for (const id of builtInIds) {
    assert.ok(worker.includes(id + ': { title:'));

  }
  assert.ok(worker.includes('const ACADEMY_STATIC_COURSE_META = {'));
  assert.ok(worker.includes('staticCourse.answers.map(answer =>'));
  assert.ok(worker.includes('attempts.push({ track, score, at, verified: true, ...(domainResults.length ? { domainResults } : {}) })'));
  assert.ok(academy.includes("api('/api/academy/attempt','POST'") || academy.includes("api('/api/academy/attempt'"));
  assert.ok(!/\['[^']*',\s*\[[^\]]*\],\s*[0-4],\s*'[^']*'\]/.test(academy));
  assert.ok(!academy.includes('ok=v===q[2]'));
});

test('legacy built-in progress remains visible but client-side attempts cannot become verified completions', () => {
  assert.ok(worker.includes('const verifiedCourseIds = new Set([...customIds, ...ACADEMY_STATIC_COURSE_IDS])'));
  assert.ok(worker.includes('!verifiedCourseIds.has(x)'));
  assert.ok(worker.includes('legacyStaticAttempts'));
  assert.ok(worker.includes('legacyStaticLessons'));
  assert.ok(worker.includes('verifiedCourseAttempts.filter(x => Number(x.score) >= 70)'));
});

test('built-in tracks can receive official certificates and feedback only after a fresh server-verified pass', () => {
  assert.ok(worker.includes('const staticCourse = ACADEMY_STATIC_COURSE_META[courseId] || null'));
  assert.ok(worker.includes('const courseTitle = staticCourse ? staticCourse.title'));
  assert.ok(worker.includes('item && item.verified === true && item.track === courseId && Number(item.score) >= 70'));
  assert.ok(worker.includes('if (!verifiedPass)'));
  assert.ok(academy.includes('var eligible=tracks.filter(function(course)'));
  assert.ok(academy.includes("var course=tracks.find(function(item){return item.id===courseId})"));
});

test('the diagnostic assessment is server-graded and its correct answers are not shipped to the browser', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/diagnostic" && request.method === "POST"'));
  assert.ok(worker.includes('const ACADEMY_DIAGNOSTIC_ANSWERS = [0, 1, 1, 1, 1, 1, 1, 0]'));
  assert.ok(worker.includes('verified: true'));
  assert.ok(worker.includes('previous.diagnostic && typeof previous.diagnostic === "object"'));
  assert.ok(academy.includes("api('/api/academy/diagnostic','POST'"));
  assert.ok(!/\['[^']*',\s*\[[^\]]*\],\s*[0-4]\]/.test(academy));
  assert.ok(!academy.includes('Number(x.value)===q[2]'));
});

test('academy learner targeting is sourced from the Tools Center profile only', () => {
  assert.ok(worker.includes('async function academyLearnerProfile(env, identity)'));
  assert.ok(worker.includes('env.ACCESS_KV.get(MEMBER_PREFIX + subject, "json")'));
  assert.ok(worker.includes('String(member && member.department || "").trim()'));
  assert.ok(worker.includes('String(member && member.jobTitle || "").trim()'));
  assert.ok(worker.includes('departments: department ? [department] : []'));
  assert.ok(worker.includes('jobTitles: jobTitle ? [jobTitle] : []'));
  assert.ok(!worker.includes('CORE_DB'));
  assert.ok(!worker.includes('account_links'));
  assert.ok(!worker.includes('academyLinkedEmploymentProfile'));
});

test('static course answer keys stay in the Worker and all built-in quiz submissions use its attempt endpoint', () => {
  assert.ok(worker.includes('general: { title: "الثقافة المهنية وتطوير الذات", answers: [1, 2, 1] }'));
  assert.ok(worker.includes('accounting: { title: "مدخل إلى المحاسبة الصناعية", answers: [2, 1, 1] }'));
  assert.ok(worker.includes('digital: { title: "المهارات الرقمية وتحليل البيانات", answers: [1, 1, 2] }'));
  assert.ok(academy.includes("api('/api/academy/attempt','POST'"));
  assert.ok(!academy.includes('ok=v===q[2]'));
  assert.ok(!/\['[^']*',\s*\[[^\]]*\],\s*[0-4],\s*'[^']*'\]/.test(academy));
});

test('academy manager assistant access does not grant academy-wide course administration or department review', () => {
  assert.ok(worker.includes('canManage: admin, canManageManagers: canManageAcademyManagers, canReview: admin || Boolean(grant)'));
  assert.ok(academy.includes('canManageManagers= j.canManageManagers===true') || academy.includes('canManageManagers=j.canManageManagers===true'));
  assert.ok(academy.includes('if(!canManageManagers){home();return}'));
});

test('academy department managers are appointed by the system administrator and restricted to assigned departments', () => {
  assert.ok(worker.includes('const ACADEMY_MANAGERS_KEY = "academy-managers-v1"'));
  assert.ok(worker.includes('url.pathname === "/api/academy/managers"'));
  assert.ok(worker.includes('تعيين مديري الأكاديمية يتطلب تفويضاً من مالك النظام'));
  assert.ok(worker.includes('function academyManagerCanReviewProfile(grant, profile)'));
  assert.ok(worker.includes('هذا الموظف خارج نطاق الأقسام المصرح لك بمراجعتها'));
  assert.ok(worker.includes('url.pathname === "/api/academy/access"'));
  assert.ok(academy.includes('function academyManagersCenter()'));
  assert.ok(academy.includes('data-action="manager-access"'));
  assert.ok(academy.includes('if(!canReview){home();return}'));
});

test('academy review directory reads profiles from Tools Center membership only', () => {
  assert.ok(worker.includes('async function academyProfileBySubject(env, subject)'));
  assert.ok(worker.includes('const member = await env.ACCESS_KV.get(MEMBER_PREFIX + value, "json")'));
  assert.ok(worker.includes('displayName: String(member.displayName || member.email || value).slice(0, 80)'));
  assert.ok(worker.includes('departments: department ? [department] : []'));
  assert.ok(worker.includes('departments: academyCleanAudienceList(profile.departments'));
  assert.ok(!worker.includes('CORE_DB'));
  assert.ok(!worker.includes('CORE_COMPANY_PREFIX'));
  assert.ok(!worker.includes('account_links'));
});

test('academy assignments support the built-in learning tracks including industrial accounting', () => {
  assert.ok(worker.includes('ACADEMY_STATIC_COURSE_META[courseId]'));
  assert.ok(worker.includes('ACADEMY_STATIC_COURSE_IDS.has(String(item.track || ""))'));
  assert.ok(academy.includes('var published=tracks.filter(function(course){return !/^c[a-z0-9_-]{4,30}$/.test(course.id)||course.status===\'published\'});'));
});

test('academy course studio edits existing courses without changing their identifiers', () => {
  assert.ok(academy.includes('function studio(editing)'));
  assert.ok(academy.includes('data-action="edit-course"'));
  assert.ok(academy.includes('var index=customCourses.findIndex(function(c){return c.id===id})'));
  assert.ok(academy.includes('Math.min(20,quizData.length||3)'));
  assert.ok(academy.includes('if(index>=0)customCourses[index]=course;else customCourses.push(course)'));
});

test('department managers can link approved built-in tracks to development plans', () => {
  assert.ok(worker.includes('ACADEMY_STATIC_COURSE_META[item.courseId]'));
  assert.ok(worker.includes('ACADEMY_STATIC_COURSE_META[courseId]'));
  assert.ok(worker.includes('...ACADEMY_STATIC_COURSE_IDS'));
  assert.ok(academy.includes('var published=tracks.filter(function(course){return !/^c[a-z0-9_-]{4,30}$/.test(course.id)||course.status===\'published\'});'));
});

test('industrial accounting workshop includes an interactive calculation simulation with feedback and retry', () => {
  assert.ok(academy.includes('function workshopSimulation()'));
  assert.ok(academy.includes('function checkWorkshop()'));
  assert.ok(academy.includes('function resetWorkshop()'));
  assert.ok(academy.includes('data-action="check-workshop"'));
  assert.ok(academy.includes('data-action="reset-workshop"'));
  assert.ok(academy.includes('academy-workshop-feedback'));
  assert.ok(academy.includes("t.id==='accounting_workshop'?workshopSimulation()"));
  assert.ok(academy.includes('490,\'صافي المواد = 520 − 30 = 490 كجم.\''));
  assert.ok(academy.includes('9380,\'إجمالي الأمر = 5,880 + 1,400 + 2,100 = 9,380 ريال.\''));
});

test('industrial accounting workday simulation covers factory scenarios and saves progress', () => {
  assert.ok(academy.includes('function workdaySimulation()'));
  assert.ok(academy.includes('function checkWorkdaySimulation()'));
  assert.ok(academy.includes('function resetWorkdaySimulation()'));
  assert.ok(academy.includes('id="academy-workday-form"'));
  assert.ok(academy.includes('data-action="reset-workday"'));
  assert.ok(academy.includes("track:'accounting_workday'"));
  assert.ok(academy.includes("save().then(function()"));
  for (const topic of ['استلام مواد خام','مطابقة فاتورة مورد','صرف مواد لأمر إنتاج','تسوية بنك','فرق جرد']) assert.ok(academy.includes(topic));
});

test('accounting lab runs a gated seven-stage factory cost workflow and saves the final result', () => {
  assert.ok(academy.includes('function accountingLabStages()'));
  assert.ok(academy.includes('function accountingLabLauncher()'));
  assert.ok(academy.includes('function startAccountingLab()'));
  assert.ok(academy.includes('function checkAccountingLab(e)'));
  assert.ok(academy.includes('function renderAccountingLabReport()'));
  assert.ok(academy.includes('data-action="start-accounting-lab"'));
  assert.ok(academy.includes('data-action="next-accounting-lab"'));
  assert.ok(academy.includes("track:'accounting_lab'"));
  assert.ok(academy.includes('إعداد قيد تكلفة الإنتاج'));
  assert.ok(academy.includes('مطابقة فاتورة المورد'));
  assert.ok(academy.includes('تقرير تكلفة أمر الإنتاج'));
  assert.ok(academy.includes("stage.check(values)"));
  assert.ok(academy.includes('لن تنتقل إلى المرحلة التالية قبل اجتيازها'));
});

test('comprehensive accounting assessment covers ten accounting domains and is server graded', () => {
  assert.ok(academy.includes("id:'accounting_comprehensive'"));
  for (const domain of ['المحاسبة المالية','محاسبة التكاليف','المخزون','المشتريات والموردون','المبيعات والعملاء','الخزينة والبنوك','الأصول الثابتة','الرواتب والأجور','الموازنات والرقابة','التقارير المالية']) {
    assert.ok(academy.includes(domain));
  }
  assert.ok(worker.includes('accounting_comprehensive: { title: "الاختبار الشامل لأقسام الحسابات"'));
  assert.ok(worker.includes('accounting_comprehensive'));
  assert.ok(worker.includes('staticCourse.explanations[index]'));
  assert.ok(!academy.includes('accounting_comprehensive: { title:'));
});

test('accounting competency assessment has three levels and per-domain results', () => {
  for (const id of ['accounting_foundation','accounting_intermediate','accounting_comprehensive']) {
    assert.ok(academy.includes(id));
    assert.ok(worker.includes(id));
  }
  assert.ok(academy.includes('function accountingDomainPerformance'));
  assert.ok(academy.includes('domainResults:Array.isArray(result.domainResults)'));
  assert.ok(worker.includes('const questionDomains = questions.map'));
  assert.ok(worker.includes('domainResults, at, completed'));
  assert.ok(worker.includes('domainResults } : {})'));
});

test('accounting assessments draw randomized questions from a server-only bank and consume one-time challenges', () => {
  assert.ok(worker.includes('const ACADEMY_ACCOUNTING_QUESTION_BANK ='));
  assert.ok(worker.includes('url.pathname === "/api/academy/quiz"'));
  assert.ok(worker.includes('selected.sort(() => Math.random() - 0.5)'));
  assert.ok(worker.includes('const difficulty = track === "accounting_foundation" ? "foundation"'));
  assert.ok(worker.includes('pool.filter(question => question[4] === difficulty)'));
  assert.ok(worker.includes('const perDomain = track === "accounting_comprehensive" ? 2 : 1'));
  assert.ok(worker.includes('expirationTtl: 1800'));
  assert.ok(worker.includes('challenge.subjectHash !== subjectHash'));
  assert.ok(worker.includes('await env.ACCESS_KV.delete(challengeKey)'));
  assert.ok(worker.includes('const questionDomains = questions.map'));
  assert.ok(academy.includes("api('/api/academy/quiz','POST',{track:t.id})"));
  assert.ok(academy.includes('challengeId:challengeId||undefined'));
  assert.ok(!academy.includes('ACADEMY_ACCOUNTING_QUESTION_BANK'));
});


test('practical inventory and purchasing and bank reconciliation labs save evidence linked to employee competencies', () => {
  assert.ok(academy.includes('function practicalLabCatalog()'));
  assert.ok(academy.includes('inventory_purchase:'));
  assert.ok(academy.includes('bank_journal_lab:'));
  assert.ok(academy.includes('function checkPracticalLab(e)'));
  assert.ok(academy.includes('function renderPracticalLabReport()'));
  assert.ok(academy.includes("track:lab.track,score:score"));
  assert.ok(academy.includes('function competencyPracticalEvidence(item)'));
  assert.ok(academy.includes('competencyPracticalEvidence(item)'));
  assert.ok(academy.includes('data-action="start-practical-lab"'));
  assert.ok(academy.includes('مطابقة الاستلام مع أمر الشراء'));
  assert.ok(academy.includes('تسوية رصيد كشف البنك'));
  assert.ok(academy.includes('إثبات الرسوم البنكية'));
  assert.ok(worker.includes('const clientAttempts ='));
  assert.ok(worker.includes('!verifiedCourseIds.has(x.track)'));
  assert.ok(worker.includes('const practicalTrackIds = new Set(["accounting_inventory_lab", "accounting_bank_journal_lab"])'));
  assert.ok(worker.includes('competencies: [...new Set((Array.isArray(x.competencies) ? x.competencies : [])'));
});


test('factory-wide built-in courses cover warehouse production quality maintenance procurement and HR', () => {
  for (const id of ['warehouse_ops', 'production_ops', 'quality_control', 'maintenance_planning', 'procurement_ops', 'hr_operations']) {
    assert.ok(academy.includes("id:'" + id + "'"));
    assert.ok(worker.includes('  ' + id + ': { title:'));
    assert.ok(worker.includes('"' + id + '"'));
  }
  assert.ok(academy.includes('function academyRoleTemplates(profile)'));
  assert.ok(academy.includes('function seedFactoryCompetencies()'));
  assert.ok(academy.includes('loadReviewDirectory()'));
});

test('career paths are centrally stored, audience-filtered and restricted to system administrators for edits', () => {
  assert.ok(worker.includes('ACADEMY_CAREER_PATHS_KEY'));
  assert.ok(worker.includes('url.pathname === "/api/academy/career-paths"'));
  assert.ok(worker.includes('academyAudienceListMatches(profile, item.department ? [item.department] : [], item.currentJobTitle ? [item.currentJobTitle] : [])'));
  assert.ok(worker.includes('إدارة المسارات الوظيفية متاحة لمدير النظام فقط'));
  assert.ok(academy.includes('function careerPathsPanel()'));
  assert.ok(academy.includes('function careerPathsCenter()'));
  assert.ok(academy.includes("api('/api/academy/career-paths','PUT'"));
});

test('training compliance report aggregates assignment completion and suppresses small departments', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/training-report"'));
  assert.ok(worker.includes('if (!isAdmin(identity.email || "", env, identity))'));
  assert.ok(worker.includes('item.subjects.size >= 3'));
  assert.ok(worker.includes('employeeCount: employeeSet.size'));
  assert.ok(academy.includes('function trainingReportCenter()'));
  assert.ok(academy.includes('function exportTrainingReport()'));
});

test('academy backup is admin-only, limited to academy namespaces and excludes temporary quiz challenges', () => {
  assert.ok(worker.includes('url.pathname === "/api/academy/backup"'));
  assert.ok(worker.includes('url.pathname === "/api/academy/restore"'));
  assert.ok(worker.includes('RESTORE_ACADEMY_BACKUP'));
  assert.ok(worker.includes('academy-career-paths-v1'));
  assert.ok(worker.includes('ACADEMY_CERTIFICATE_CODE_PREFIX'));
  const backupRoute = worker.split('url.pathname === "/api/academy/backup"')[1].split('url.pathname === "/api/academy/restore"')[0];
  assert.ok(!backupRoute.includes('academy-quiz-challenge:'));
  assert.ok(academy.includes('function academyBackupCenter()'));
  assert.ok(academy.includes('function downloadAcademyBackup()'));
});

test('academy learner dashboard shows imminent and overdue assignment reminders', () => {
  assert.ok(academy.includes('function academyAlertsPanel()'));
  assert.ok(academy.includes("learnerAssignments+academyAlertsPanel()"));
  assert.ok(academy.includes("careerPathsPanel()"));
  assert.ok(academy.includes("late?'متأخر':'موعد قريب'"));
});

test('factory employee academy assessments use realistic role-specific workplace scenarios', () => {
  const roleTracks = [
    'general','factory','communication','digital','safety','leadership','problem',
    'warehouse_ops','production_ops','quality_control','maintenance_planning','procurement_ops','hr_operations'
  ];
  for (const track of roleTracks) {
    const pool = ACADEMY_FACTORY_QUESTION_BANK[track];
    assert.ok(Array.isArray(pool) && pool.length >= 6, track + ' must have a sufficiently sized question pool');
    for (const question of pool) {
      assert.ok(typeof question[0] === 'string' && question[0].length >= 40, track + ' questions must describe a real work situation');
      assert.ok(Array.isArray(question[1]) && question[1].length === 3, track + ' questions need three answer options');
      assert.ok(Number.isInteger(question[2]) && question[2] >= 0 && question[2] < question[1].length, track + ' answer key must be valid');
      assert.ok(typeof question[3] === 'string' && question[3].length >= 25, track + ' questions need a professional explanation');
      assert.ok(['foundation','intermediate','advanced'].includes(question[4]), track + ' questions need a difficulty level');
      assert.ok(typeof question[5] === 'string' && question[5].length >= 3, track + ' questions must map to a competency');
    }
  }
  for (const id of ['accounting','accounting_materials','accounting_centers','accounting_flow','accounting_unit_cost','accounting_variance','accounting_workshop']) {
    assert.ok(Array.isArray(ACADEMY_ACCOUNTING_TRACK_DOMAINS[id]) && ACADEMY_ACCOUNTING_TRACK_DOMAINS[id].length > 0);
  }
  assert.ok(worker.includes('ACADEMY_FACTORY_QUESTION_BANK[track]'));
  assert.ok(worker.includes('kind: "scenario"'));
  assert.ok(worker.includes('const usesRandomChallenge ='));
  assert.ok(academy.includes('موقف عملي'));
  assert.ok(academy.includes('نتائج الكفاءات المهنية'));
  assert.ok(academy.includes('مواقف مهنية متغيرة'));
});

test('initial employee diagnostic uses realistic factory situations while retaining server-side grading', () => {
  assert.ok(academy.includes('طلب منك مدير المصنع تقريراً'));
  assert.ok(academy.includes('تكرر عيب في المنتج خلال عدة ورديات'));
  assert.ok(academy.includes('اختلف المخزن والإنتاج حول كمية مادة مصروفة'));
  assert.ok(worker.includes('const ACADEMY_DIAGNOSTIC_ANSWERS = [0, 1, 1, 1, 1, 1, 1, 0]'));
});

test('employee academy home is organized into a sequential role-aware learning journey', () => {
  for (const section of [
    'academy-home-hero','academy-home-nav','academy-home-stats','academy-next',
    'academy-roadmap','academy-role-courses','academy-shared-courses',
    'academy-practice','academy-results','academy-development'
  ]) assert.ok(academy.includes(section), 'missing home section: ' + section);
  for (const stage of ['تحديد المستوى','التعلم الوظيفي','التطبيق العملي','التقييم المهني','خطة التطوير']) assert.ok(academy.includes(stage));
  assert.ok(academy.includes('academyRoleTemplates(profile)'));
  assert.ok(academy.includes('مساري الوظيفي'));
  assert.ok(academy.includes('المهارات المشتركة'));
  assert.ok(academy.includes('نتائجي وإنجازاتي'));
  assert.ok(academy.includes('details class="academy-admin-panel academy-panel"'));
  assert.ok(academy.includes("data-action='workday-simulation'") || academy.includes('data-action="workday-simulation"'));
  assert.ok(academy.includes("data-action='start-practical-lab'") || academy.includes('data-action="start-practical-lab"'));
  assert.ok(academy.includes('function practicalLabsPanel(profile)'));
  assert.ok(academy.includes("isAccounting?Object.keys(labs):isWarehouse?['inventory_purchase']:[]"));
});

test('academy profile data is exposed only as a minimal employee identity for self and authorized reviewers', () => {
  assert.ok(worker.includes('employee: (subject === ownSubject || canReview) ? {'));
  assert.ok(worker.includes('displayName: String(profile.displayName || "").slice(0, 80)'));
  assert.ok(worker.includes('department: String(profile.department || "").slice(0, 100)'));
  assert.ok(worker.includes('jobTitle: String(profile.jobTitle || "").slice(0, 100)'));
  assert.ok(academy.includes('employee:j.employee&&typeof j.employee===\'object\'?j.employee:null'));
  assert.ok(!worker.includes('employee: profile,'));
});

test('academy home layout includes responsive navigation, roadmap and role course cards', async () => {
  const css = await readFile(new URL('../assets/academy.css', import.meta.url), 'utf8');
  const page = await readFile(new URL('../academy.html', import.meta.url), 'utf8');
  assert.ok(css.includes('.academy-home-hero'));
  assert.ok(css.includes('.academy-home-nav'));
  assert.ok(css.includes('.academy-roadmap-grid'));
  assert.ok(css.includes('.academy-role-grid'));
  assert.ok(css.includes('@media(max-width:760px)'));
  assert.ok(css.includes('@media(max-width:560px)'));
  assert.ok(page.includes('assets/academy.js?v=17'));
  assert.ok(page.includes('assets/academy.css?v=8'));
});

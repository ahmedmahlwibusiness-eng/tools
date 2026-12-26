(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const BASE = String((window.TGC || {})['رابط خادم الذكاء الاصطناعي'] || '').replace(/\/+$/, '');
  const API = '/api/platform-core/preview';
  const state = { token: '', snapshot: null, revision: 0, busy: false, wizardSteps: {}, registrationInvitations: {} };

  const ACTIONS = [
    ['tool.open', 'فتح الأداة'],
    ['records.view', 'عرض السجلات'],
    ['records.create', 'إنشاء السجلات'],
    ['records.edit', 'تعديل السجلات'],
    ['records.delete', 'حذف السجلات'],
    ['workflow.submit', 'إرسال للاعتماد'],
    ['workflow.approve', 'الاعتماد'],
    ['sharing.manage', 'إدارة المشاركة'],
    ['members.manage', 'إدارة الأعضاء'],
    ['workspace.settings.manage', 'إعدادات مساحة العمل'],
    ['audit.view', 'عرض سجل التدقيق']
  ];
  const GROUP_ROLES = [
    ['group_member', 'عضو'],
    ['group_manager', 'مدير مجموعة'],
    ['group_admin', 'مدير إداري'],
    ['group_guest', 'ضيف']
  ];
  const WORKSPACE_ROLES = [
    ['workspace_member', 'عضو مساحة'],
    ['workspace_manager', 'مدير مساحة'],
    ['workspace_guest', 'ضيف']
  ];

  const TOOL_OPTIONS = [["ai_workspace","مساحة العمل الذكية"],["ai_assistant","المساعد الذكي"],["ai_writer","الكاتب الذكي"],["ai_report","صانع التقارير الذكي"],["ai_translate","الترجمة الذكية"],["ai_summarize","التلخيص الذكي"],["ai_self","تطوير الذات"],["ai_ideas","توليد الأفكار"],["ai_proofread","التدقيق اللغوي"],["pdf","تحويل PDF إلى Excel"],["ocr","استخراج النص من الصور"],["rec","مطابقة الملفات"],["account_tree","صانع شجرة دليل الحسابات"],["budget","الموازنة التقديرية"],["whiteboard","السبورة الذكية"],["certificates","مصمم الشهادات"],["transfer_memos","مذكرات التحويل"],["overtime","نظام الأجر الإضافي"],["employee_academy","أكاديمية تطوير الموظفين"],["forms_center","مركز النماذج والمستندات"],["team_tasks","إدارة التكليفات المشتركة"],["employee_custody","إدارة عهد الموظفين"]];

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (key === 'text') node.textContent = value;
      else if (key === 'className') node.className = value;
      else if (key === 'checked') node.checked = value === true;
      else if (key === 'selected') node.selected = value === true;
      else if (key === 'disabled') node.disabled = value === true;
      else if (key === 'value') node.value = value == null ? '' : String(value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else if (value != null) node.setAttribute(key, String(value));
    });
    (children || []).forEach((child) => {
      if (child == null) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }

  function say(message, tone) {
    const status = $('pp-status');
    status.textContent = message;
    status.className = 'pp-status' + (tone ? ' ' + tone : '');
  }

  function show(id, visible) {
    const node = $(id);
    if (node) node.hidden = !visible;
  }

  function optionList(items, selected) {
    return items.map(([value, label]) => el('option', { value, text: label, selected: value === selected }));
  }

  function selectField(label, items, selected) {
    return el('label', { className: 'pp-field' }, [
      label,
      el('select', {}, optionList(items, selected))
    ]);
  }

  function toolField() {
    const field = selectField('الأداة', [['', 'اختر الأداة'], ...TOOL_OPTIONS], '');
    field.querySelector('select').required = true;
    return field;
  }

  function field(label, inputId, placeholder, maxLength) {
    return el('label', { className: 'pp-field' }, [
      label,
      el('input', { id: inputId, maxlength: String(maxLength || 120), required: true, placeholder: placeholder || '' })
    ]);
  }

  function button(label, onClick, variant) {
    return el('button', {
      type: 'button',
      className: 'btn' + (variant === 'primary' ? ' primary' : ''),
      onclick: onClick,
      text: label
    });
  }

  function personName(personId) {
    const person = (state.snapshot?.persons || []).find((item) => item.personId === personId);
    return person ? person.displayName : 'شخص غير متاح';
  }

  async function api(path, method, payload) {
    if (!BASE) throw new Error('رابط Worker غير مضبوط في إعدادات الموقع.');
    const response = await fetch(BASE + API + path, {
      method: method || 'GET',
      headers: {
        Authorization: 'Bearer ' + state.token,
        'Content-Type': 'application/json'
      },
      body: payload == null ? undefined : JSON.stringify(payload),
      cache: 'no-store'
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error?.message || 'فشل الطلب (' + response.status + ').');
      error.status = response.status;
      error.code = result.error?.code || '';
      throw error;
    }
    return result;
  }

  async function refresh() {
    const result = await api('/snapshot');
    state.snapshot = result.state;
    state.revision = result.revision;
    render();
    say('تم تحديث بيانات Preview. رقم النسخة ' + result.revision + '.', 'ok');
  }

  function submitForm(form, callback) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (state.busy) return;
      const submit = form.querySelector('button[type="submit"]');
      state.busy = true;
      if (submit) submit.disabled = true;
      try {
        await callback();
        form.reset();
        await refresh();
      } catch (error) {
        say(error.message, 'bad');
      } finally {
        state.busy = false;
        if (submit) submit.disabled = false;
      }
    });
  }

  function renderPeople() {
    const target = $('pp-people-list');
    target.replaceChildren();
    const people = state.snapshot.persons || [];
    if (!people.length) {
      target.appendChild(el('div', { className: 'pp-empty', text: 'لا يوجد أشخاص معتمدون بعد. أنشئ رابط دعوة من المجموعة ليُسجل الموظف بنفسه.' }));
      return;
    }
    people.forEach((person) => {
      const accountCount = state.snapshot.personAccountLinks.filter((link) =>
        link.personId === person.personId && link.status === 'active'
      ).length;
      const membershipCount = state.snapshot.groupMemberships.filter((item) =>
        item.personId === person.personId && item.status === 'active'
      ).length;
      target.appendChild(el('div', { className: 'pp-person-entry' }, [
        el('div', { className: 'pp-person-row' }, [
          el('div', {}, [
            el('strong', { text: person.displayName }),
            el('br'),
            el('small', { text: person.personId })
          ]),
          el('div', { className: 'pp-person-row-meta' }, [
            el('span', { className: 'pp-chip ' + (accountCount ? 'pp-link-chip-done' : 'pp-link-chip-pending'),
              text: accountCount ? 'مرتبط بحساب دخول' : 'غير مرتبط بحساب دخول' }),
            el('span', { className: 'pp-chip', text: membershipCount + ' عضوية' })
          ])
        ])
      ]));
    });
  }

  function personOptions(people, includeEmpty) {
    const list = people.map((person) => [person.personId, person.displayName + ' · ' + person.personId.slice(0, 10)]);
    if (includeEmpty) list.unshift(['', 'اختر الشخص']);
    return list;
  }

  function membersForGroup(groupId) {
    const memberships = state.snapshot.groupMemberships.filter((item) => item.groupId === groupId);
    return memberships.map((membership) => ({
      ...membership,
      person: state.snapshot.persons.find((person) => person.personId === membership.personId)
    })).filter((item) => !!item.person);
  }

  function workspaceMembers(workspaceId) {
    return state.snapshot.workspaceMemberships.filter((item) => item.workspaceId === workspaceId);
  }

  function renderChips(items, className, textFor) {
    const wrap = el('div', { className: className || 'pp-member-list' });
    if (!items.length) {
      wrap.appendChild(el('span', { className: 'pp-chip', text: 'لا يوجد أعضاء' }));
      return wrap;
    }
    items.forEach((item) => wrap.appendChild(el('span', { className: 'pp-chip' }, [
      textFor(item)
    ])));
    return wrap;
  }

  function makeSection(title, content, description, sectionId) {
    return el('section', { className: 'pp-section', id: sectionId || null }, [
      el('div', { className: 'pp-section-head' }, [
        el('div', { className: 'pp-section-title' }, [
          el('strong', { text: title }),
          description ? el('small', { text: description }) : null
        ])
      ]),
      content
    ]);
  }


  function renderGroup(group) {
    const members = membersForGroup(group.groupId);
    const workspaces = state.snapshot.workspaces.filter((item) => item.groupId === group.groupId);
    const card = el('article', { className: 'pp-group-card pp-main-group-card' });

    const header = el('div', { className: 'pp-group-head' }, [
      el('div', { className: 'pp-group-title' }, [
        el('span', { className: 'pp-step-kicker', text: 'المجموعة' }),
        el('h3', { text: group.name }),
        el('small', { text: group.groupId })
      ]),
      el('div', { className: 'pp-group-meta' }, [
        el('span', { className: 'pp-pill', text: 'المالك: ' + personName(group.ownerPersonId) }),
        el('span', { className: 'pp-pill pp-pill-muted', text: members.length + ' أعضاء' }),
        el('span', { className: 'pp-pill pp-pill-muted', text: workspaces.length + ' مساحات عمل' })
      ])
    ]);
    card.appendChild(header);

    const activeMemberCount = members.filter((item) => item.status === 'active').length;
    const activePeopleOutsideGroup = state.snapshot.persons.filter((person) =>
      person.status === 'active' && person.personId !== group.ownerPersonId
    ).length;
    const groupAvailability = (state.snapshot.toolAvailability || []).filter((item) =>
      item.groupId === group.groupId && item.scopeType === 'group' &&
      item.scopeId === group.groupId && item.status === 'active'
    );
    const activeGroupGrants = (state.snapshot.permissionGrants || []).filter((item) =>
      item.groupId === group.groupId && item.scopeType === 'group' && item.status === 'active'
    );
    const ids = {
      members: 'pp-group-' + group.groupId + '-members',
      workspaces: 'pp-group-' + group.groupId + '-workspace-list',
      createWorkspace: 'pp-group-' + group.groupId + '-workspace-create',
      availability: 'pp-group-' + group.groupId + '-availability',
      grants: 'pp-group-' + group.groupId + '-grants',
      workspaceDetails: 'pp-group-' + group.groupId + '-workspace-details'
    };
    const availableToolIds = new Set(
      (state.snapshot.toolAvailability || [])
        .filter((item) => item.groupId === group.groupId && item.status === 'active' && item.enabled === true)
        .map((item) => item.toolId)
    );
    const activeGrantCount = (state.snapshot.permissionGrants || [])
      .filter((item) => item.groupId === group.groupId && item.status === 'active').length;
    card.appendChild(el('div', {
      className: 'pp-group-summary',
      'aria-label': 'ملخص حالة المجموعة ومساحات العمل'
    }, [
      el('article', { className: 'pp-summary-item' }, [
        el('span', { text: 'الأعضاء النشطون' }),
        el('strong', { text: String(activeMemberCount) })
      ]),
      el('article', { className: 'pp-summary-item' }, [
        el('span', { text: 'مساحات العمل' }),
        el('strong', { text: String(workspaces.length) })
      ]),
      el('article', { className: 'pp-summary-item' }, [
        el('span', { text: 'الأدوات المتاحة' }),
        el('strong', { text: String(availableToolIds.size) })
      ]),
      el('article', { className: 'pp-summary-item' }, [
        el('span', { text: 'منح الصلاحيات الفعالة' }),
        el('strong', { text: String(activeGrantCount) })
      ])
    ]));

    const memberBody = el('div', { className: 'pp-section-stack' });
    const registrationApps = (state.snapshot.registrationApplications || [])
      .filter((item) => item.groupId === group.groupId)
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
    const applicationsPanel = el('div', { className: 'pp-registration-applications' });
    applicationsPanel.appendChild(el('div', { className: 'pp-registration-applications-head' }, [
      el('strong', { text: 'طلبات التسجيل الواردة' }),
      el('span', { className: 'pp-chip', text: registrationApps.length + ' طلب' })
    ]));
    if (!registrationApps.length) {
      applicationsPanel.appendChild(el('div', { className: 'pp-empty', text: 'لا توجد طلبات تسجيل حتى الآن. أرسل رابط الدعوة من الخطوة الأولى.' }));
    } else {
      registrationApps.forEach((application) => {
        const statusLabels = {
          pending_verification: 'بانتظار تأكيد البريد',
          pending: 'بانتظار مراجعة المدير',
          approved: 'تم الاعتماد',
          rejected: 'مرفوض'
        };
        const statusClass = application.status === 'approved' ? 'done'
          : application.status === 'rejected' ? 'rejected'
          : application.status === 'pending' ? 'current' : 'waiting';
        const details = el('div', { className: 'pp-registration-app-details' }, [
          el('div', { className: 'pp-registration-app-title' }, [
            el('strong', { text: application.displayName }),
            el('span', { className: 'pp-chip pp-registration-status ' + statusClass, text: statusLabels[application.status] || application.status })
          ]),
          el('div', { className: 'pp-registration-app-fields' }, [
            el('span', { text: 'البريد: ' + application.email }),
            el('span', { text: 'المسمى: ' + application.jobTitle }),
            el('span', { text: 'القسم: ' + (application.department || 'غير محدد') }),
            el('span', { text: 'الرقم الوظيفي: ' + (application.employeeNumber || 'غير محدد') }),
            el('span', { text: 'تاريخ الطلب: ' + new Date(application.createdAt).toLocaleString('ar') })
          ])
        ]);
        const row = el('article', { className: 'pp-registration-app-card' }, [details]);
        if (application.status === 'pending') {
          const actions = el('div', { className: 'pp-registration-app-actions' });
          actions.append(
            button('اعتماد الحساب', async () => {
              if (!window.confirm('هل راجعت بيانات «' + application.displayName + '» وتريد اعتماد الحساب وإضافته إلى هذه المجموعة؟')) return;
              try {
                const result = await api('/registration-applications/' + encodeURIComponent(application.applicationId) + '/decision', 'POST', { decision: 'approved' });
                await refresh();
                say('تم اعتماد «' + result.personName + '» وربط حسابه وإضافته إلى المجموعة.', 'ok');
              } catch (error) { say(error.message, 'bad'); }
            }, 'primary'),
            button('رفض الطلب', async () => {
              const reason = window.prompt('اكتب سبب رفض طلب «' + application.displayName + '»:');
              if (!reason || reason.trim().length < 3) return;
              try {
                await api('/registration-applications/' + encodeURIComponent(application.applicationId) + '/decision', 'POST', {
                  decision: 'rejected', rejectionReason: reason.trim()
                });
                await refresh();
                say('تم رفض طلب التسجيل وتسجيل السبب.', 'ok');
              } catch (error) { say(error.message, 'bad'); }
            })
          );
          row.appendChild(actions);
        } else if (application.status === 'pending_verification') {
          row.appendChild(el('p', { className: 'pp-registration-awaiting', text: 'لن يتاح اعتماد هذا الطلب حتى يؤكد المتقدم بريده الإلكتروني.' }));
        } else if (application.status === 'rejected' && application.rejectionReason) {
          row.appendChild(el('p', { className: 'pp-registration-rejection', text: 'سبب الرفض: ' + application.rejectionReason }));
        }
        applicationsPanel.appendChild(row);
      });
    }
    memberBody.appendChild(applicationsPanel);

    const registrationManagers = members.filter((membership) =>
      membership.status === 'active' &&
      ['group_manager', 'group_admin'].includes(membership.role) &&
      membership.person && membership.person.status === 'active'
    );
    const managerDelegationPanel = el('div', { className: 'pp-registration-manager-delegation' });
    managerDelegationPanel.appendChild(el('div', { className: 'pp-registration-manager-delegation-head' }, [
      el('div', {}, [
        el('strong', { text: 'صلاحية إدارة التسجيل والاعتماد' }),
        el('p', { text: 'مدير النظام وحده يمنح هذه الصلاحية أو يسحبها. مدير المجموعة لا يحصل عليها تلقائياً بسبب دوره.' })
      ]),
      el('span', { className: 'pp-chip', text: registrationManagers.length + ' مدير مرشح' })
    ]));
    const managerWorkspaceLink = el('a', {
      className: 'pp-registration-manager-page-link',
      href: 'platform-registration-manager.html',
      text: 'رابط صفحة مدير التسجيل المفوض'
    });
    if (!registrationManagers.length) {
      managerDelegationPanel.appendChild(el('div', {
        className: 'pp-empty',
        text: 'لا يوجد مدير مجموعة أو مدير إداري في هذه المجموعة بعد. عيّن دور مدير مجموعة أولاً، ثم يمكنك منحه صلاحية إدارة التسجيل.'
      }));
    } else {
      registrationManagers.forEach((membership) => {
        const person = membership.person;
        const activeGrant = (state.snapshot.permissionGrants || []).some((grant) =>
          grant.groupId === group.groupId &&
          grant.scopeType === 'group' &&
          grant.scopeId === group.groupId &&
          grant.toolId === 'platform_registration' &&
          grant.action === 'members.manage' &&
          grant.subjectType === 'person' &&
          grant.subjectId === person.personId &&
          grant.effect === 'allow' &&
          grant.status === 'active' &&
          grant.resourceId == null
        );
        const roleLabel = membership.role === 'group_manager' ? 'مدير مجموعة' : 'مدير إداري';
        const row = el('div', { className: 'pp-registration-manager-row' }, [
          el('div', { className: 'pp-registration-manager-identity' }, [
            el('strong', { text: person.displayName }),
            el('small', { text: roleLabel + ' · ' + person.personId })
          ]),
          el('div', { className: 'pp-registration-manager-control' }, [
            el('span', { className: 'pp-registration-manager-status ' + (activeGrant ? 'enabled' : 'disabled'),
              text: activeGrant ? 'صلاحية مفعّلة' : 'لا يملك صلاحية التسجيل' }),
            button(activeGrant ? 'سحب الصلاحية' : 'منح الصلاحية', async () => {
              const enabled = !activeGrant;
              if (!window.confirm(enabled
                ? 'هل تمنح «' + person.displayName + '» صلاحية إرسال دعوات التسجيل ومراجعة طلبات هذه المجموعة؟'
                : 'هل تسحب صلاحية إدارة التسجيل والاعتماد من «' + person.displayName + '»؟')) return;
              try {
                const result = await api('/groups/' + encodeURIComponent(group.groupId) + '/registration-manager-access', 'PUT', {
                  personId: person.personId,
                  enabled
                });
                await refresh();
                say(enabled
                  ? 'تم منح «' + person.displayName + '» صلاحية إدارة التسجيل والاعتماد.'
                  : 'تم سحب صلاحية إدارة التسجيل والاعتماد من «' + person.displayName + '».', 'ok');
              } catch (error) { say(error.message, 'bad'); }
            }, activeGrant ? 'danger' : 'primary')
          ])
        ]);
        managerDelegationPanel.appendChild(row);
      });
    }
    managerDelegationPanel.appendChild(managerWorkspaceLink);
    memberBody.appendChild(managerDelegationPanel);

    memberBody.appendChild(renderChips(
      members,
      'pp-member-list',
      (membership) => {
        const role = membership.role === 'group_manager' ? 'مدير مجموعة'
          : membership.role === 'group_admin' ? 'مدير إداري'
          : membership.role === 'group_guest' ? 'ضيف' : 'عضو';
        return personName(membership.personId) + ' · ' + role;
      }
    ));

    const addMemberForm = el('form', { className: 'pp-inline-form' });
    const existingIds = new Set(members.map((item) => item.personId));
    const availablePeople = state.snapshot.persons.filter((person) =>
      !existingIds.has(person.personId) && person.status === 'active'
    );
    const personField = selectField('الشخص المراد إضافته', personOptions(availablePeople, true), '');
    const roleField = selectField('دوره داخل المجموعة', GROUP_ROLES, 'group_member');
    const addMemberButton = el('button', { type: 'submit', className: 'btn primary', text: 'إضافة عضو للمجموعة' });
    if (!availablePeople.length) addMemberButton.disabled = true;
    addMemberForm.append(personField, roleField, addMemberButton);
    submitForm(addMemberForm, async () => {
      if (!personField.querySelector('select').value) throw new Error('اختر الشخص أولاً.');
      await api('/groups/' + encodeURIComponent(group.groupId) + '/members', 'POST', {
        personId: personField.querySelector('select').value,
        role: roleField.querySelector('select').value
      });
    });
    memberBody.appendChild(addMemberForm);
    card.appendChild(makeSection(
      '1. أعضاء المجموعة',
      memberBody,
      'راجع الأعضاء الحاليين، ثم أضف الأشخاص وحدد دور كل واحد داخل هذه المجموعة.', ids.members
    ));

    const workspaceList = el('div', { className: 'pp-workspace-list' });
    if (!workspaces.length) {
      workspaceList.appendChild(el('div', { className: 'pp-empty', text: 'لا توجد مساحات عمل بعد.' }));
    } else {
      workspaces.forEach((workspace) => {
        const memberCount = workspaceMembers(workspace.workspaceId).length;
        workspaceList.appendChild(el('span', { className: 'pp-chip' }, [
          el('strong', { text: workspace.name }),
          el('small', { text: workspace.isDefault ? 'عامة' : workspace.visibility === 'private' ? 'خاصة' : 'أعضاء محددون' }),
          el('small', { text: memberCount + ' عضو' })
        ]));
      });
    }
    card.appendChild(makeSection(
      '2. مساحات العمل الحالية',
      workspaceList,
      'المساحة العامة تُنشأ تلقائياً مع المجموعة. ويمكنك إنشاء مساحات إضافية للأقسام أو المشاريع.', ids.workspaces
    ));

    const createWorkspaceForm = el('form', { className: 'pp-inline-form pp-workspace-create-form' });
    const workspaceName = el('label', { className: 'pp-field' }, [
      'اسم مساحة العمل',
      el('input', { required: true, maxlength: '120', placeholder: 'مثال: الإدارة المالية' })
    ]);
    const workspaceType = selectField('نوع المساحة', [
      ['department', 'إدارة / قسم'],
      ['project', 'مشروع'],
      ['team', 'فريق'],
      ['personal', 'شخصية']
    ], 'department');
    const workspaceOwner = selectField('مدير مساحة العمل', members.map((item) =>
      [item.personId, personName(item.personId)]
    ), group.ownerPersonId);
    const workspaceVisibility = selectField('حدود الوصول', [
      ['members_only', 'الأعضاء المحددون فقط'],
      ['private', 'خاصة']
    ], 'members_only');
    const createWorkspaceButton = el('button', { type: 'submit', className: 'btn primary', text: 'إنشاء مساحة العمل' });
    createWorkspaceForm.append(workspaceName, workspaceType, workspaceOwner, workspaceVisibility, createWorkspaceButton);
    submitForm(createWorkspaceForm, async () => {
      await api('/groups/' + encodeURIComponent(group.groupId) + '/workspaces', 'POST', {
        name: workspaceName.querySelector('input').value,
        type: workspaceType.querySelector('select').value,
        visibility: workspaceVisibility.querySelector('select').value,
        ownerPersonId: workspaceOwner.querySelector('select').value
      });
    });
    card.appendChild(makeSection(
      '3. إنشاء مساحة عمل جديدة',
      createWorkspaceForm,
      'اختر الاسم والنوع والمسؤول وحدد من يستطيع الوصول إليها.', ids.createWorkspace
    ));

    const availabilityMatrix = buildAvailabilityMatrix(group.groupId, 'group', group.groupId);
    card.appendChild(makeSection(
      '4. إتاحة الأدوات للمجموعة',
      availabilityMatrix,
      'حدد جميع الأدوات التي تريد إتاحتها. المربعات غير المحددة ستبقى متوقفة لهذه المجموعة فقط.', ids.availability
    ));

    const permissionMatrix = buildPermissionMatrix(group.groupId, 'group', group.groupId, members);
    card.appendChild(makeSection(
      '5. صلاحيات أعضاء المجموعة',
      permissionMatrix,
      'اختر الشخص ثم حدد الأفعال المسموحة أو الممنوعة صراحةً عبر مربعات الاختيار.', ids.grants
    ));

    const workspaceDetails = el('div', { className: 'pp-workspace-details' });
    workspaces.forEach((workspace, index) => {
      const currentMembers = workspaceMembers(workspace.workspaceId);
      const subCard = el('details', { className: 'pp-group-card pp-workspace-card pp-workspace-disclosure' });
      const workspaceSummary = el('summary', { className: 'pp-workspace-summary' }, [
        el('div', { className: 'pp-group-title' }, [
          el('span', { className: 'pp-step-kicker', text: 'مساحة عمل ' + (index + 1) }),
          el('h3', { text: workspace.name }),
          el('small', { text: workspace.workspaceId })
        ]),
        el('div', { className: 'pp-workspace-summary-meta' }, [
          el('span', {
            className: 'pp-pill',
            text: workspace.isDefault ? 'المساحة العامة' : workspace.visibility === 'private' ? 'مساحة خاصة' : 'أعضاء محددون'
          }),
          el('span', { className: 'pp-pill pp-pill-muted', text: currentMembers.length + ' أعضاء' })
        ]),
        el('span', { className: 'pp-workspace-chevron', text: '⌄', 'aria-hidden': 'true' })
      ]);
      subCard.appendChild(workspaceSummary);
      subCard.appendChild(makeSection(
        'أعضاء هذه المساحة (' + currentMembers.length + ')',
        renderChips(
          currentMembers,
          'pp-member-list',
          (membership) => {
            const role = membership.role === 'workspace_manager' ? 'مدير مساحة'
              : membership.role === 'workspace_guest' ? 'ضيف' : 'عضو مساحة';
            return personName(membership.personId) + ' · ' + role;
          }
        ),
        'الأعضاء المضافون إلى المجموعة لا يدخلون هذه المساحة الخاصة تلقائياً.'
      ));

      const availableWorkspaceMembers = members.filter((member) =>
        !currentMembers.some((existing) => existing.personId === member.personId) && member.status === 'active'
      );
      const addWorkspaceMemberForm = el('form', { className: 'pp-inline-form pp-compact-form' });
      const wsPerson = selectField('عضو من المجموعة', personOptions(
        availableWorkspaceMembers.map((item) => item.person),
        true
      ), '');
      const wsRole = selectField('دوره داخل المساحة', WORKSPACE_ROLES, 'workspace_member');
      const wsAdd = el('button', { type: 'submit', className: 'btn primary', text: 'إضافة للمساحة' });
      if (!availableWorkspaceMembers.length) wsAdd.disabled = true;
      addWorkspaceMemberForm.append(wsPerson, wsRole, wsAdd);
      submitForm(addWorkspaceMemberForm, async () => {
        if (!wsPerson.querySelector('select').value) throw new Error('اختر عضواً من المجموعة.');
        await api('/workspaces/' + encodeURIComponent(workspace.workspaceId) + '/members', 'POST', {
          personId: wsPerson.querySelector('select').value,
          role: wsRole.querySelector('select').value
        });
      });
      subCard.appendChild(makeSection(
        'إضافة عضو إلى المساحة',
        addWorkspaceMemberForm,
        'اختر عضواً من أعضاء المجموعة وحدد دوره في هذه المساحة فقط.'
      ));

      const wsAvailability = buildAvailabilityMatrix(group.groupId, 'workspace', workspace.workspaceId);
      subCard.appendChild(makeSection(
        'إتاحة الأدوات في هذه المساحة',
        wsAvailability,
        'حدد الأدوات المتاحة داخل هذه المساحة فقط؛ ولا يغيّر ذلك إتاحتها في بقية المساحات.'
      ));

      const workspacePermissionMembers = currentMembers
        .map((membership) => members.find((item) => item.personId === membership.personId))
        .filter((item) => item && item.status === 'active');
      const workspaceGrants = buildPermissionMatrix(group.groupId, 'workspace', workspace.workspaceId, workspacePermissionMembers);
      subCard.appendChild(makeSection(
        'صلاحيات أعضاء هذه المساحة',
        workspaceGrants,
        'تُطبّق هذه القرارات على أعضاء المساحة فقط، وتبقى مستقلة عن صلاحيات المجموعة.'
      ));
      workspaceDetails.appendChild(subCard);
    });
    card.appendChild(makeSection(
      '6. إعدادات مساحات العمل بالتفصيل',
      workspaceDetails,
      'تظهر إعدادات الأعضاء والإتاحة والصلاحيات لكل مساحة على حدة.', ids.workspaceDetails
    ));

    const stepSections = {
      members: card.querySelector('#' + ids.members),
      workspaces: card.querySelector('#' + ids.workspaces),
      createWorkspace: card.querySelector('#' + ids.createWorkspace),
      availability: card.querySelector('#' + ids.availability),
      grants: card.querySelector('#' + ids.grants),
      workspaceDetails: card.querySelector('#' + ids.workspaceDetails)
    };

    const registrationInviteContent = el('div', { className: 'pp-registration-invite-panel' });
    const inviteIntro = el('div', { className: 'pp-step-callout' }, [
      el('strong', { text: 'أرسل رابط التسجيل للموظف، ودعه يكتب بياناته بنفسه.' }),
      el('p', { text: 'لا تكتب اسم الموظف هنا. أنشئ رابطاً خاصاً بهذه المجموعة، ثم أرسله للموظف. بعد التسجيل يظهر طلبه للمراجعة، ولا يُنشأ سجل الشخص إلا عند الاعتماد.' })
    ]);
    const inviteButton = button('إنشاء رابط تسجيل للمجموعة', async () => {
      if (state.busy) return;
      inviteButton.disabled = true;
      try {
        const result = await api('/registration-invitations', 'POST', { groupId: group.groupId });
        state.registrationInvitations[group.groupId] = {
          claimUrl: result.claimUrl,
          expiresAt: result.expiresAt,
          invitationId: result.invitationId
        };
        state.registrationInvitations[group.groupId] = {
          claimUrl: result.claimUrl,
          expiresAt: result.expiresAt,
          invitationId: result.invitationId
        };
        state.revision = result.revision;
        await refresh();
        say('تم إنشاء رابط تسجيل للمجموعة «' + result.groupName + '». أرسله إلى الموظف المطلوب.', 'ok');
      } catch (error) {
        say(error.message, 'bad');
      } finally {
        inviteButton.disabled = false;
      }
    }, 'primary');
    const inviteLinkArea = el('div', { className: 'pp-registration-invite-link', hidden: true });
    function renderInviteLink() {
      const invitation = state.registrationInvitations[group.groupId];
      inviteLinkArea.replaceChildren();
      if (!invitation) {
        inviteLinkArea.hidden = true;
        return;
      }
      inviteLinkArea.hidden = false;
      const input = el('input', {
        className: 'pp-link-invitation-input',
        value: invitation.claimUrl,
        readonly: true,
        'aria-label': 'رابط التسجيل للمجموعة'
      });
      const copy = button('نسخ رابط التسجيل', async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(invitation.claimUrl);
          else { input.focus(); input.select(); document.execCommand('copy'); }
          say('تم نسخ رابط التسجيل. أرسله للموظف؛ الرابط صالح لمدة 7 أيام ولمتقدم واحد.', 'ok');
        } catch {
          input.focus(); input.select(); say('حدد الرابط وانسخه يدوياً.', 'bad');
        }
      });
      copy.classList.add('pp-link-copy-button');
      inviteLinkArea.append(
        el('strong', { text: 'الرابط جاهز للإرسال' }),
        el('small', { text: 'صالح حتى ' + new Date(invitation.expiresAt).toLocaleString('ar') + ' ولمتقدم واحد.' }),
        input, copy
      );
    }
    registrationInviteContent.append(inviteIntro, inviteButton, inviteLinkArea);
    renderInviteLink();

    const stepDefinitions = [
      {
        title: 'دعوة للتسجيل',
        heading: '1. إرسال رابط التسجيل',
        description: 'أنشئ رابط دعوة لهذه المجموعة وأرسله إلى الموظف. لا تحتاج إلى إدخال اسمه أو بريده مسبقاً.',
        expected: state.registrationInvitations[group.groupId] ? 'تم إنشاء رابط دعوة. أرسله للموظف، ثم انتقل لمراجعة طلبه عند وصوله.' : 'أنشئ رابطاً جديداً. الرابط يستخدمه متقدم واحد وينتهي بعد سبعة أيام.',
        status: state.registrationInvitations[group.groupId] ? 'الرابط جاهز' : 'ابدأ هنا',
        stateClass: state.registrationInvitations[group.groupId] ? 'done' : 'current',
        content: registrationInviteContent
      },
      {
        title: 'مراجعة الطلبات',
        heading: '2. مراجعة طلبات التسجيل والأعضاء',
        description: 'تظهر هنا بيانات الموظفين الذين سجلوا بأنفسهم عبر رابط الدعوة. راجعها ثم اعتمد الحساب أو ارفض الطلب مع السبب.',
        expected: (state.snapshot.registrationApplications || []).some((item) => item.groupId === group.groupId && item.status === 'pending')
          ? 'توجد طلبات جاهزة لمراجعتك.'
          : 'ستظهر الطلبات الجديدة هنا بعد إرسال الموظف بياناته وتأكيد بريده الإلكتروني.',
        status: (state.snapshot.registrationApplications || []).some((item) => item.groupId === group.groupId && item.status === 'pending') ? 'توجد طلبات' : 'بانتظار الطلبات',
        stateClass: (state.snapshot.registrationApplications || []).some((item) => item.groupId === group.groupId && item.status === 'pending') ? 'current' : 'waiting',
        content: stepSections.members
      },
      {
        title: 'مساحات العمل',
        heading: '3. إنشاء مساحات العمل',
        description: 'توجد مساحة عامة افتراضية مع المجموعة. أنشئ مساحة إضافية عندما تحتاج فصلاً مستقلاً لقسم أو مشروع.',
        expected: 'المساحة العامة جاهزة. المساحات الإضافية اختيارية ويمكن جعلها خاصة أو لأعضاء محددين.',
        status: workspaces.length > 1 ? 'تمت إضافة مساحة' : 'اختياري',
        stateClass: workspaces.length > 1 ? 'done' : 'optional',
        content: [stepSections.workspaces, stepSections.createWorkspace]
      },
      {
        title: 'إتاحة الأدوات',
        heading: '4. تحديد الأدوات المتاحة',
        description: 'اختر الأداة من القائمة وحدد هل تكون متاحة للمجموعة أم متوقفة. هذه الخطوة تحدد الإتاحة العامة فقط.',
        expected: groupAvailability.length ? 'تم تسجيل إعداد إتاحة واحد أو أكثر.' : 'لم يتم تحديد إتاحة أدوات بعد. اتركها دون تغيير حتى تحدد الأدوات المطلوبة.',
        status: groupAvailability.length ? 'مكتمل' : 'لم تُضبط بعد',
        stateClass: groupAvailability.length ? 'done' : 'waiting',
        content: stepSections.availability
      },
      {
        title: 'الصلاحيات',
        heading: '5. منح صلاحيات الأعضاء',
        description: 'حدد الأداة والشخص والإجراء المسموح أو الممنوع صراحةً، مثل الفتح أو العرض أو الإنشاء أو التعديل.',
        expected: activeGroupGrants.length ? 'توجد منح صلاحيات فعالة على مستوى المجموعة.' : 'لا توجد منح بعد. الأفضل ضبط الإتاحة أولاً ثم منح أقل صلاحية يحتاجها كل عضو.',
        status: activeGroupGrants.length ? 'مكتمل' : 'بعد الإتاحة',
        stateClass: activeGroupGrants.length ? 'done' : 'waiting',
        content: stepSections.grants
      },
      {
        title: 'تخصيص المساحات',
        heading: '6. إعداد كل مساحة بشكل مستقل',
        description: 'افتح تفاصيل المساحة لإضافة أعضائها وتحديد أدواتها وصلاحياتها. عضوية المجموعة لا تمنح دخولاً تلقائياً إلى المساحة الخاصة.',
        expected: workspaces.some((item) => !item.isDefault) ? 'يمكنك تخصيص المساحات الإضافية التي أنشأتها.' : 'هذه الخطوة اختيارية الآن؛ ستفيد عند إنشاء مساحات خاصة أو منفصلة.',
        status: workspaces.some((item) => !item.isDefault) ? 'جاهز للتخصيص' : 'اختياري',
        stateClass: workspaces.some((item) => !item.isDefault) ? 'current' : 'optional',
        content: stepSections.workspaceDetails
      }
    ];

    const wizard = el('section', { className: 'pp-wizard', 'aria-label': 'معالج إعداد المجموعة' });
    const wizardHeader = el('div', { className: 'pp-wizard-header' }, [
      el('div', { className: 'pp-wizard-title' }, [
        el('span', { className: 'pp-step-kicker', text: 'معالج الإعداد' }),
        el('h3', { text: 'إعداد المجموعة خطوة بخطوة' }),
        el('p', { text: 'اختر التبويب أو استخدم التالي والسابق. ستظهر لك خطوة واحدة في كل مرة مع توضيح ما يجب فعله.' })
      ]),
      el('div', { className: 'pp-wizard-counter', text: 'الخطوة 1 من 6' })
    ]);
    wizard.appendChild(wizardHeader);

    const progress = el('div', { className: 'pp-wizard-progress', 'aria-label': 'تقدم خطوات إعداد المجموعة' }, [
      el('div', { className: 'pp-wizard-progress-fill' })
    ]);
    wizard.appendChild(progress);

    const stepNav = el('div', { className: 'pp-step-tabs', role: 'tablist', 'aria-label': 'خطوات إعداد المجموعة' });
    const panelHost = el('div', { className: 'pp-wizard-panels' });
    const progressFill = progress.querySelector('.pp-wizard-progress-fill');
    const counter = wizardHeader.querySelector('.pp-wizard-counter');
    const tabs = [];
    const panels = [];
    let currentStep = Math.max(0, Math.min(5, Number(state.wizardSteps[group.groupId] || 0)));
    let transitionTimer = null;
    let previousButton;
    let nextButton;

    function updateWizardState() {
      tabs.forEach((tab, index) => {
        const active = index === currentStep;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.setAttribute('tabindex', active ? '0' : '-1');
      });
      progressFill.style.width = (((currentStep + 1) / stepDefinitions.length) * 100) + '%';
      counter.textContent = 'الخطوة ' + (currentStep + 1) + ' من ' + stepDefinitions.length;
      previousButton.disabled = currentStep === 0;
      nextButton.textContent = currentStep === stepDefinitions.length - 1 ? 'العودة إلى البداية' : 'التالي';
      nextButton.setAttribute('aria-label', currentStep === stepDefinitions.length - 1 ? 'العودة إلى الخطوة الأولى' : 'الانتقال إلى الخطوة التالية');
    }

    function goToStep(index) {
      const targetIndex = Math.max(0, Math.min(stepDefinitions.length - 1, index));
      if (targetIndex === currentStep || !panels[currentStep]) return;
      const direction = targetIndex > currentStep ? 'forward' : 'backward';
      if (transitionTimer) window.clearTimeout(transitionTimer);
      const oldPanel = panels[currentStep];
      oldPanel.classList.remove('is-entering', 'forward', 'backward');
      oldPanel.classList.add('is-leaving', direction);
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      transitionTimer = window.setTimeout(() => {
        oldPanel.hidden = true;
        oldPanel.classList.remove('is-leaving', 'forward', 'backward');
        currentStep = targetIndex;
        state.wizardSteps[group.groupId] = targetIndex;
        const nextPanel = panels[currentStep];
        nextPanel.hidden = false;
        nextPanel.classList.remove('is-entering', 'forward', 'backward');
        void nextPanel.offsetWidth;
        if (!reduceMotion) nextPanel.classList.add('is-entering', direction);
        updateWizardState();
        transitionTimer = null;
      }, reduceMotion ? 0 : 120);
    }

    stepDefinitions.forEach((step, index) => {
      const tabId = 'pp-wizard-' + group.groupId + '-tab-' + (index + 1);
      const panelId = 'pp-wizard-' + group.groupId + '-panel-' + (index + 1);
      const tab = el('button', {
        type: 'button',
        className: 'pp-step-tab',
        role: 'tab',
        'aria-selected': index === 0 ? 'true' : 'false',
        'aria-controls': panelId,
        id: tabId,
        tabindex: index === 0 ? '0' : '-1',
        onclick: () => goToStep(index)
      }, [
        el('span', { className: 'pp-step-tab-number', text: String(index + 1) }),
        el('span', { className: 'pp-step-tab-label', text: step.title }),
        el('span', { className: 'pp-step-tab-status ' + step.stateClass, text: step.status })
      ]);
      tabs.push(tab);
      stepNav.appendChild(tab);

      const intro = el('div', { className: 'pp-wizard-instruction' }, [
        el('div', { className: 'pp-wizard-instruction-title' }, [
          el('span', { className: 'pp-wizard-step-number', text: 'الخطوة ' + (index + 1) }),
          el('h4', { text: step.heading })
        ]),
        el('p', { text: step.description }),
        el('div', { className: 'pp-wizard-expected' }, [
          el('strong', { text: 'النتيجة المتوقعة' }),
          el('span', { text: step.expected })
        ])
      ]);
      const panel = el('section', {
        className: 'pp-wizard-panel',
        id: panelId,
        role: 'tabpanel',
        'aria-labelledby': tabId
      }, [intro]);
      panel.hidden = index !== currentStep;
      const contents = Array.isArray(step.content) ? step.content : [step.content];
      contents.forEach((node) => {
        if (node) panel.appendChild(node);
      });
      panels.push(panel);
      panelHost.appendChild(panel);
    });

    wizard.appendChild(stepNav);
    wizard.appendChild(panelHost);

    previousButton = el('button', {
      type: 'button',
      className: 'btn pp-wizard-secondary',
      text: 'السابق',
      disabled: true,
      onclick: () => goToStep(currentStep - 1)
    });
    nextButton = el('button', {
      type: 'button',
      className: 'btn primary pp-wizard-next',
      text: 'التالي',
      onclick: () => goToStep(currentStep === stepDefinitions.length - 1 ? 0 : currentStep + 1)
    });
    const footer = el('div', { className: 'pp-wizard-footer' }, [
      el('span', { className: 'pp-wizard-hint', text: 'يمكنك الانتقال مباشرةً إلى أي خطوة من التبويبات.' }),
      el('div', { className: 'pp-wizard-controls' }, [previousButton, nextButton])
    ]);
    wizard.appendChild(footer);

    stepNav.addEventListener('keydown', (event) => {
      let target = currentStep;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') target = Math.min(stepDefinitions.length - 1, currentStep + 1);
      else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') target = Math.max(0, currentStep - 1);
      else if (event.key === 'Home') target = 0;
      else if (event.key === 'End') target = stepDefinitions.length - 1;
      else return;
      event.preventDefault();
      goToStep(target);
      tabs[target].focus();
    });

    updateWizardState();
    card.appendChild(wizard);
    return card;
  }

  function buildAvailabilityMatrix(groupId, scopeType, scopeId) {
    const root = el('div', { className: 'pp-bulk-matrix pp-availability-matrix' });
    const selected = new Set((state.snapshot.toolAvailability || [])
      .filter((item) => item.groupId === groupId && item.scopeType === scopeType &&
        item.scopeId === scopeId && item.status === 'active' && item.enabled === true)
      .map((item) => item.toolId));
    const originalSelected = new Set(selected);
    let save;
    const selectedCount = el('strong', { className: 'pp-matrix-count', text: String(selected.size) + ' من ' + TOOL_OPTIONS.length + ' أداة محددة' });
    const grid = el('div', { className: 'pp-tool-choice-grid' });

    function updateCount() {
      selectedCount.textContent = String(selected.size) + ' من ' + TOOL_OPTIONS.length + ' أداة محددة';
      grid.querySelectorAll('.pp-tool-choice').forEach((label) => {
        const input = label.querySelector('input');
        label.classList.toggle('selected', input.checked);
      });
      const changed = selected.size !== originalSelected.size ||
        Array.from(selected).some((toolId) => !originalSelected.has(toolId));
      if (save) save.disabled = !changed;
    }

    TOOL_OPTIONS.forEach(([toolId, toolLabel]) => {
      const input = el('input', { type: 'checkbox', checked: selected.has(toolId) });
      input.addEventListener('change', () => {
        if (input.checked) selected.add(toolId);
        else selected.delete(toolId);
        updateCount();
      });
      grid.appendChild(el('label', { className: 'pp-tool-choice' + (input.checked ? ' selected' : '') }, [
        input,
        el('span', { className: 'pp-tool-choice-name', text: toolLabel })
      ]));
    });

    const selectAll = button('تحديد الكل', () => {
      TOOL_OPTIONS.forEach(([toolId]) => selected.add(toolId));
      grid.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
      updateCount();
    });
    selectAll.classList.add('pp-matrix-utility');
    const clearAll = button('إلغاء الكل', () => {
      selected.clear();
      grid.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
      updateCount();
    });
    clearAll.classList.add('pp-matrix-utility');
    const utilities = el('div', { className: 'pp-matrix-toolbar' }, [
      el('div', { className: 'pp-matrix-toolbar-actions' }, [selectAll, clearAll]),
      selectedCount
    ]);
    save = el('button', { type: 'button', className: 'btn primary', text: 'حفظ إتاحة الأدوات' });
    save.addEventListener('click', async () => {
      if (state.busy || save.disabled) return;
      state.busy = true;
      save.disabled = true;
      try {
        const result = await api('/tool-availability/bulk', 'PUT', {
          groupId,
          scopeType,
          scopeId,
          enabledToolIds: Array.from(selected)
        });
        await refresh();
        say('تم حفظ إتاحة ' + selected.size + ' أداة. رقم المراجعة ' + result.revision + '.', 'ok');
      } catch (error) {
        say(error.message, 'bad');
      } finally {
        state.busy = false;
        save.disabled = false;
      }
    });
    root.append(utilities, grid, el('div', { className: 'pp-matrix-footer' }, [save]));
    updateCount();
    return root;
  }

  function buildPermissionMatrix(groupId, scopeType, scopeId, members) {
    const root = el('div', { className: 'pp-bulk-matrix pp-permission-matrix' });
    const eligiblePeople = members
      .filter((item) => item.status === 'active' && item.person && item.person.status === 'active')
      .map((item) => item.person);
    const personField = selectField('الشخص المستهدف', personOptions(eligiblePeople, true), '');
    const effectField = selectField('نوع القرار', [
      ['allow', 'سماح بالفعل'],
      ['deny', 'منع صريح من الفعل']
    ], 'allow');
    const personSelect = personField.querySelector('select');
    const effectSelect = effectField.querySelector('select');
    const matrixHost = el('div', { className: 'pp-permission-grid-host' });
    const selectedCount = el('strong', { className: 'pp-matrix-count', text: 'اختر الشخص أولاً' });
    const save = el('button', { type: 'button', className: 'btn primary', text: 'حفظ صلاحيات الشخص' });
    save.disabled = true;
    let selected = new Set();
    let originalSelected = new Set();
    let existingCount = 0;

    const controlBar = el('div', { className: 'pp-permission-controls' }, [
      personField,
      effectField
    ]);
    const explanation = el('div', { className: 'pp-permission-explanation' }, [
      el('strong', { text: 'كيف تعمل الاختيارات؟' }),
      el('span', { text: 'المحدد يعني إنشاء القرار المختار. غير المحدد يعني عدم منحه؛ ولا يتحول إلى منع تلقائي. قرارات المنع الصريح تُدار عند اختيار «منع صريح».' })
    ]);

    function hasPermissionChanges() {
      return selected.size !== originalSelected.size ||
        Array.from(selected).some((key) => !originalSelected.has(key));
    }

    function updateSelectedCount() {
      selectedCount.textContent = selected.size + ' فعل محدد';
      matrixHost.querySelectorAll('.pp-permission-tool-card').forEach((card) => {
        const toolId = card.getAttribute('data-tool-id');
        const count = ACTIONS.filter(([actionId]) => selected.has(toolId + ':' + actionId)).length;
        const badge = card.querySelector('.pp-permission-tool-count');
        if (badge) badge.textContent = count + ' من ' + ACTIONS.length;
        const selectAllButton = card.querySelector('.pp-tool-select-all');
        const clearButton = card.querySelector('.pp-tool-clear-all');
        if (selectAllButton) selectAllButton.disabled = count === ACTIONS.length;
        if (clearButton) clearButton.disabled = count === 0;
        card.classList.toggle('has-selection', count > 0);
      });
      save.disabled = !personSelect.value || !hasPermissionChanges();
    }

    function renderMatrix() {
      selected = new Set();
      originalSelected = new Set();
      matrixHost.replaceChildren();
      const subjectId = personSelect.value;
      const effect = effectSelect.value;
      save.disabled = !subjectId;
      if (!subjectId) {
        existingCount = 0;
        selectedCount.textContent = 'اختر الشخص أولاً';
        matrixHost.appendChild(el('div', { className: 'pp-empty', text: 'اختر الشخص المستهدف لعرض صلاحياته الحالية وتحديد الأفعال التي يحتاجها.' }));
        return;
      }
      const existing = (state.snapshot.permissionGrants || []).filter((item) =>
        item.groupId === groupId && item.scopeType === scopeType && item.scopeId === scopeId &&
        item.subjectType === 'person' && item.subjectId === subjectId &&
        item.effect === effect && item.resourceId == null && item.status === 'active'
      );
      existingCount = existing.length;
      existing.forEach((item) => selected.add(item.toolId + ':' + item.action));
      originalSelected = new Set(selected);

      TOOL_OPTIONS.forEach(([toolId, toolLabel]) => {
        const actionGrid = el('div', { className: 'pp-permission-action-grid' });
        ACTIONS.forEach(([actionId, actionLabel]) => {
          const key = toolId + ':' + actionId;
          const input = el('input', { type: 'checkbox', checked: selected.has(key) });
          input.addEventListener('change', () => {
            if (input.checked) selected.add(key);
            else selected.delete(key);
            updateSelectedCount();
          });
          actionGrid.appendChild(el('label', { className: 'pp-permission-choice' }, [
            input,
            el('span', { text: actionLabel })
          ]));
        });
        const selectAllToolActions = button('تحديد الكل', () => {
          ACTIONS.forEach(([actionId]) => selected.add(toolId + ':' + actionId));
          actionGrid.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; });
          updateSelectedCount();
        });
        selectAllToolActions.classList.add('pp-tool-action-btn', 'pp-tool-select-all');
        selectAllToolActions.setAttribute('aria-label', 'تحديد جميع أفعال أداة ' + toolLabel);
        selectAllToolActions.title = 'تحديد جميع أفعال هذه الأداة فقط';
        const clearToolActions = button('إلغاء الكل', () => {
          ACTIONS.forEach(([actionId]) => selected.delete(toolId + ':' + actionId));
          actionGrid.querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
          updateSelectedCount();
        });
        clearToolActions.classList.add('pp-tool-action-btn', 'pp-tool-clear-all');
        clearToolActions.setAttribute('aria-label', 'إلغاء جميع أفعال أداة ' + toolLabel);
        clearToolActions.title = 'إلغاء جميع أفعال هذه الأداة فقط';
        const card = el('article', { className: 'pp-permission-tool-card', 'data-tool-id': toolId }, [
          el('div', { className: 'pp-permission-tool-head' }, [
            el('div', { className: 'pp-permission-tool-title' }, [
              el('strong', { text: toolLabel }),
              el('span', { className: 'pp-permission-tool-count', text: '0 من ' + ACTIONS.length })
            ]),
            el('div', { className: 'pp-permission-tool-actions' }, [
              selectAllToolActions,
              clearToolActions
            ])
          ]),
          actionGrid
        ]);
        matrixHost.appendChild(card);
      });
      updateSelectedCount();
    }

    personSelect.addEventListener('change', renderMatrix);
    effectSelect.addEventListener('change', renderMatrix);

    const toolbar = el('div', { className: 'pp-matrix-toolbar' }, [
      selectedCount,
      el('span', { className: 'pp-permission-scope-note', text: scopeType === 'group' ? 'نطاق القرار: المجموعة' : 'نطاق القرار: مساحة العمل المحددة' })
    ]);
    save.addEventListener('click', async () => {
      if (state.busy || !personSelect.value || !hasPermissionChanges()) return;
      const permissions = Array.from(selected).map((key) => {
        const index = key.indexOf(':');
        return { toolId: key.slice(0, index), action: key.slice(index + 1) };
      });
      if (existingCount > 0) {
        const message = effectSelect.value === 'deny'
          ? 'سيستبدل هذا الحفظ قرارات المنع الصريح لهذا الشخص في هذا النطاق فقط. هل تريد المتابعة؟'
          : 'سيستبدل هذا الحفظ صلاحيات السماح لهذا الشخص في هذا النطاق فقط. لن تتحول الاختيارات غير المحددة إلى منع صريح. هل تريد المتابعة؟';
        if (!window.confirm(message)) return;
      }
      state.busy = true;
      save.disabled = true;
      try {
        const result = await api('/permission-grants/bulk', 'PUT', {
          groupId,
          scopeType,
          scopeId,
          subjectType: 'person',
          subjectId: personSelect.value,
          effect: effectSelect.value,
          permissions
        });
        await refresh();
        say('تم تحديث ' + permissions.length + ' قرار لهذا الشخص. رقم المراجعة ' + result.revision + '.', 'ok');
      } catch (error) {
        say(error.message, 'bad');
      } finally {
        state.busy = false;
        save.disabled = !personSelect.value || !hasPermissionChanges();
      }
    });

    root.append(controlBar, explanation, toolbar, matrixHost, el('div', { className: 'pp-matrix-footer' }, [save]));
    renderMatrix();
    return root;
  }

  function renderGroups() {
    const target = $('pp-groups-list');
    target.replaceChildren();
    const groups = state.snapshot.groups || [];
    if (!groups.length) {
      target.appendChild(el('div', { className: 'pp-empty', text: 'لم يتم إنشاء مجموعات بعد.' }));
      return;
    }
    groups.forEach((group) => target.appendChild(renderGroup(group)));
  }

  function render() {
    const snapshot = state.snapshot;
    $('pp-count-people').textContent = String(snapshot.persons.length);
    $('pp-count-groups').textContent = String(snapshot.groups.length);
    $('pp-count-workspaces').textContent = String(snapshot.workspaces.length);
    $('pp-count-grants').textContent = String(snapshot.permissionGrants.length);
    $('pp-revision').textContent = 'إصدار البيانات: ' + state.revision;
    renderPeople();
    const owners = snapshot.persons.filter((person) => person.status === 'active');
    const ownerSelect = $('pp-group-owner');
    ownerSelect.replaceChildren(...optionList(personOptions(owners, false), owners[0]?.personId));
    $('pp-group-form').querySelector('button[type="submit"]').disabled = !owners.length;
    renderGroups();
  }

  async function start() {
    if (!window.TG || !TG.loggedIn()) {
      show('pp-login', true);
      show('pp-bootstrap', false);
      show('pp-console', false);
      say('يجب تسجيل الدخول بحساب مالك النظام لفتح مساحة إدارة المجموعات.', 'bad');
      return;
    }
    state.token = await TG.getIdToken();
    if (!state.token) {
      show('pp-login', true);
      say('انتهت جلسة الدخول. سجّل الدخول مجدداً.', 'bad');
      return;
    }
    try {
      const status = await api('/status');
      show('pp-unconfigured', false);
      if (!status.initialized) {
        show('pp-bootstrap', true);
        show('pp-console', false);
        say('قاعدة Preview جاهزة. يلزم تهيئة سجل مالك المنصة مرة واحدة.', 'ok');
      } else {
        show('pp-bootstrap', false);
        show('pp-console', true);
        await refresh();
      }
    } catch (error) {
      show('pp-console', false);
      show('pp-bootstrap', false);
      if (error.code === 'preview_database_unconfigured' || error.code === 'preview_database_not_initialized' ||
          error.code === 'preview_database_marker_mismatch' || error.status === 503) {
        show('pp-unconfigured', true);
        say(error.message, 'bad');
      } else {
        say(error.message, 'bad');
      }
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    $('pp-refresh').addEventListener('click', function () {
      refresh().catch((error) => say(error.message, 'bad'));
    });

    submitForm($('pp-bootstrap-form'), async function () {
      const result = await api('/bootstrap', 'POST', {
        displayName: $('pp-bootstrap-name').value.trim()
      });
      state.revision = result.revision;
      show('pp-bootstrap', false);
      show('pp-console', true);
      say('تم إنشاء سجل مالك المنصة وربط حساب الدخول الحالي صراحةً.', 'ok');
    });

    submitForm($('pp-group-form'), async function () {
      await api('/groups', 'POST', {
        name: $('pp-group-name').value.trim(),
        ownerPersonId: $('pp-group-owner').value
      });
    });

    start().catch((error) => say(error.message, 'bad'));
  });
})();

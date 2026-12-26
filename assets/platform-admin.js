(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const BASE = String((window.TGC || {})['رابط خادم الذكاء الاصطناعي'] || '').replace(/\/+$/, '');
  const API = '/api/platform-core/preview';
  const state = { token: '', snapshot: null, revision: 0, busy: false };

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
      target.appendChild(el('div', { className: 'pp-empty', text: 'لا يوجد أشخاص بعد.' }));
      return;
    }
    people.forEach((person) => {
      const accountCount = state.snapshot.personAccountLinks.filter((link) =>
        link.personId === person.personId && link.status === 'active'
      ).length;
      target.appendChild(el('div', { className: 'pp-person-row' }, [
        el('div', {}, [
          el('strong', { text: person.displayName }),
          el('br'),
          el('small', { text: person.personId })
        ]),
        el('span', { className: 'pp-chip', text: accountCount ? 'مرتبط بحساب' : 'لم يربط بحساب دخول' })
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

  function guideStep(number, title, description, status, href, action, stateClass) {
    return el('article', { className: 'pp-guide-step' + (stateClass ? ' ' + stateClass : '') }, [
      el('span', { className: 'pp-guide-number', text: String(number) }),
      el('div', { className: 'pp-guide-copy' }, [
        el('strong', { text: title }),
        el('p', { text: description })
      ]),
      el('div', { className: 'pp-guide-side' }, [
        el('span', { className: 'pp-guide-status ' + (stateClass || 'optional'), text: status }),
        el('a', { className: 'pp-guide-action', href, text: action })
      ])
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
    const guide = el('section', { className: 'pp-action-guide', 'aria-label': 'دليل خطوات إعداد المجموعة' }, [
      el('div', { className: 'pp-guide-heading' }, [
        el('div', {}, [
          el('span', { className: 'pp-step-kicker', text: 'دليل الاستخدام' }),
          el('h3', { text: 'خطوات إعداد المجموعة' }),
          el('p', { text: 'اتبع الخطوات بالترتيب. كل خطوة تنقلك مباشرة إلى مكان تنفيذها، ويمكنك تأجيل إعدادات الأدوات حتى تحدد ما يحتاجه الأعضاء.' })
        ]),
        el('span', { className: 'pp-guide-flow-label', text: 'من إنشاء الأشخاص إلى منح الصلاحيات' })
      ]),
      el('div', { className: 'pp-guide-grid' }, [
        guideStep(1, 'أضف الأشخاص إلى دليل الأشخاص',
          'أنشئ بطاقة تعريف لكل موظف أو مستخدم. هذه الخطوة لا تمنحه دخولاً أو صلاحية بحد ذاتها.',
          activePeopleOutsideGroup ? 'مكتمل' : 'ابدأ هنا', '#pp-person-form', 'إضافة شخص',
          activePeopleOutsideGroup ? 'done' : 'current'),
        guideStep(2, 'أضف الأشخاص إلى المجموعة',
          'اختر الشخص الذي أضفته، ثم حدد دوره. العضوية هي التي تربط الشخص بهذه المجموعة.',
          activeMemberCount > 1 ? 'مكتمل' : (activePeopleOutsideGroup ? 'الخطوة التالية' : 'بعد الخطوة 1'),
          '#' + ids.members, 'إدارة الأعضاء',
          activeMemberCount > 1 ? 'done' : (activePeopleOutsideGroup ? 'current' : 'waiting')),
        guideStep(3, 'أنشئ مساحات للأقسام أو المشاريع',
          'المساحة العامة موجودة تلقائياً. أنشئ مساحة إضافية فقط عندما تحتاج فصلاً مستقلاً لقسم أو مشروع.',
          workspaces.length > 1 ? 'تم إنشاء مساحات إضافية' : 'اختياري',
          '#' + ids.createWorkspace, 'إنشاء مساحة',
          workspaces.length > 1 ? 'done' : 'optional'),
        guideStep(4, 'حدد الأدوات المتاحة للمجموعة',
          'اختر الأداة من القائمة، ثم حدد هل تكون متاحة أم متوقفة للمجموعة. الإتاحة لا تعني منح كل الصلاحيات.',
          groupAvailability.length ? 'تم ضبط الإتاحة' : 'لم تُضبط بعد',
          '#' + ids.availability, 'إعداد الإتاحة',
          groupAvailability.length ? 'done' : (activeMemberCount > 1 ? 'current' : 'waiting')),
        guideStep(5, 'حدد ما يستطيع كل عضو فعله',
          'امنح إجراءً محدداً مثل فتح الأداة أو عرض السجلات أو تعديلها، أو أضف منعاً صريحاً عند الحاجة.',
          activeGroupGrants.length ? 'توجد منح فعالة' : 'يُضبط بعد الإتاحة',
          '#' + ids.grants, 'إعداد الصلاحيات',
          activeGroupGrants.length ? 'done' : (groupAvailability.some((item) => item.enabled) ? 'current' : 'waiting')),
        guideStep(6, 'خصص إعدادات كل مساحة عمل',
          'افتح بطاقة المساحة عند الحاجة لإضافة أعضائها وتحديد أدواتها وصلاحياتها بشكل مستقل عن المجموعة.',
          workspaces.some((item) => !item.isDefault) ? 'توجد مساحات للتخصيص' : 'اختياري حالياً',
          '#' + ids.workspaceDetails, 'إعداد المساحات',
          workspaces.some((item) => !item.isDefault) ? 'current' : 'optional')
      ]),
      el('div', { className: 'pp-guide-note' }, [
        el('strong', { text: 'الفرق بين الإتاحة والصلاحية:' }),
        el('span', { text: 'الإتاحة تحدد هل تظهر الأداة للمجموعة أو المساحة؛ أما الصلاحية فتحدد ما يسمح للشخص بفعله داخل الأداة.' })
      ])
    ]);
    card.appendChild(guide);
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

    const availabilityForm = el('form', { className: 'pp-inline-form pp-compact-form' });
    const toolName = toolField();
    const enableChoice = el('label', { className: 'pp-field' }, [
      'حالة الإتاحة',
      el('select', {}, optionList([['true', 'متاحة للمجموعة'], ['false', 'غير متاحة']], 'true'))
    ]);
    const availabilityButton = el('button', { type: 'submit', className: 'btn', text: 'حفظ إتاحة الأداة' });
    availabilityForm.append(toolName, enableChoice, availabilityButton);
    submitForm(availabilityForm, async () => {
      await api('/tool-availability', 'PUT', {
        groupId: group.groupId,
        scopeType: 'group',
        scopeId: group.groupId,
        toolId: toolName.querySelector('select').value,
        enabled: enableChoice.querySelector('select').value === 'true'
      });
    });
    card.appendChild(makeSection(
      '4. إتاحة الأدوات للمجموعة',
      availabilityForm,
      'الإتاحة تحدد هل يمكن استخدام الأداة في نطاق المجموعة؛ ولا تمنح الأعضاء صلاحيات الأفعال تلقائياً.', ids.availability
    ));

    const grantsForm = buildGrantForm(group.groupId, group.groupId, members, 'صلاحيات على مستوى المجموعة');
    card.appendChild(makeSection(
      '5. منح صلاحيات الأفعال',
      grantsForm,
      'اختر الأداة والشخص والإجراء، ثم قرر السماح أو المنع الصريح.', ids.grants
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

      const wsAvailability = el('form', { className: 'pp-inline-form pp-compact-form' });
      const wsTool = toolField();
      const wsEnabled = el('label', { className: 'pp-field' }, [
        'حالة الإتاحة',
        el('select', {}, optionList([['true', 'متاحة في هذه المساحة'], ['false', 'غير متاحة']], 'true'))
      ]);
      const wsAvailabilityButton = el('button', { type: 'submit', className: 'btn', text: 'حفظ إتاحة المساحة' });
      wsAvailability.append(wsTool, wsEnabled, wsAvailabilityButton);
      submitForm(wsAvailability, async () => {
        await api('/tool-availability', 'PUT', {
          groupId: group.groupId,
          scopeType: 'workspace',
          scopeId: workspace.workspaceId,
          toolId: wsTool.querySelector('select').value,
          enabled: wsEnabled.querySelector('select').value === 'true'
        });
      });
      subCard.appendChild(makeSection(
        'إتاحة الأدوات في هذه المساحة',
        wsAvailability,
        'يمكن أن تختلف إتاحة الأداة في مساحة عن بقية مساحات المجموعة.'
      ));

      const workspaceGrants = buildGrantForm(group.groupId, workspace.workspaceId, members, 'صلاحيات هذه المساحة');
      subCard.appendChild(makeSection(
        'صلاحيات الأفعال في هذه المساحة',
        workspaceGrants,
        'المنح هنا تخص هذه المساحة، وتبقى منفصلة عن المنح العامة للمجموعة.'
      ));
      workspaceDetails.appendChild(subCard);
    });
    card.appendChild(makeSection(
      '6. إعدادات مساحات العمل بالتفصيل',
      workspaceDetails,
      'تظهر إعدادات الأعضاء والإتاحة والصلاحيات لكل مساحة على حدة.', ids.workspaceDetails
    ));

    return card;
  }

  function buildGrantForm(groupId, scopeId, members, title) {
    const form = el('form', { className: 'pp-inline-form' });
    const tool = toolField();
    const person = selectField('الشخص المستهدف', personOptions(
      members.map((item) => item.person),
      true
    ), '');
    const action = selectField('الإجراء', ACTIONS, 'tool.open');
    const effect = selectField('القرار', [
      ['allow', 'سماح'],
      ['deny', 'منع صريح']
    ], 'allow');
    const submit = el('button', { type: 'submit', className: 'btn primary', text: 'حفظ المنح' });
    form.append(tool, person, action, effect, submit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (state.busy) return;
      if (!person.querySelector('select').value) {
        say('اختر الشخص المستهدف لمنح الصلاحية.', 'bad');
        return;
      }
      state.busy = true;
      submit.disabled = true;
      try {
        await api('/permission-grants', 'POST', {
          groupId,
          scopeType: scopeId === groupId ? 'group' : 'workspace',
          scopeId,
          toolId: tool.querySelector('select').value,
          action: action.querySelector('select').value,
          subjectType: 'person',
          subjectId: person.querySelector('select').value,
          effect: effect.querySelector('select').value
        });
        form.reset();
        await refresh();
        say('تم حفظ قرار الصلاحية.', 'ok');
      } catch (error) {
        say(error.message, 'bad');
      } finally {
        state.busy = false;
        submit.disabled = false;
      }
    });
    return form;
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

    submitForm($('pp-person-form'), async function () {
      await api('/people', 'POST', { displayName: $('pp-person-name').value.trim() });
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

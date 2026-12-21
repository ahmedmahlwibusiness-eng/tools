!include "LogicLib.nsh"
!include "WinMessages.nsh"
!include "nsDialogs.nsh"

Var TC_ROLE
Var TC_SERVER_RADIO
Var TC_CLIENT_RADIO
Var TC_INSTALL_LABEL
Var TC_INSTALL_PATH
Var TC_INSTALL_DIR
Var TC_INSTALL_BROWSE_BUTTON
Var TC_INSTALL_STATUS
Var TC_PATH_GUIDE
Var TC_SERVER_HINT
Var TC_ONBOARDING_LABEL
Var TC_ONBOARDING_PATH
Var TC_ONBOARDING_NOTE
Var TC_BROWSE_BUTTON
Var TC_NEXT_BUTTON
Var TC_ONBOARDING_ZIP

Page custom TC_RolePageCreate TC_RolePageLeave

!macro customInstallMode
  ${ifNot} ${isUpdated}
    StrCpy $isForceCurrentInstall 1
  ${endIf}
!macroend

Function TC_RolePageCreate
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  nsDialogs::SetRTL 1

  ${NSD_CreateLabel} 0 0 100% 25u "مرحباً بك في مثبت مركز الأدوات"
  Pop $1
  ${NSD_CreateLabel} 0 25 100% 30u "استخدم المثبت نفسه للخادم الرئيسي أو لأجهزة الموظفين. اختر نوع الجهاز ثم اتبع التعليمات الظاهرة هنا."
  Pop $1

  ${NSD_CreateRadioButton} 0 55 100% 27u "الخادم الرئيسي: إعداد الخادم المركزي على هذا الجهاز."
  Pop $TC_SERVER_RADIO
  ${NSD_SetState} $TC_SERVER_RADIO 1
  ${NSD_OnClick} $TC_SERVER_RADIO TC_RoleSelectionChanged

  ${NSD_CreateRadioButton} 0 86 100% 27u "جهاز موظف: ربط هذا الجهاز بالخادم الموجود."
  Pop $TC_CLIENT_RADIO
  ${NSD_OnClick} $TC_CLIENT_RADIO TC_RoleSelectionChanged

  ${NSD_CreateLabel} 12 116 96% 43u "بعد المتابعة: فحص Node.js وPostgreSQL، ثم إعداد الشبكة وقاعدة البيانات وحساب المالك. عند النجاح ستنشأ حزمة ربط الموظفين تلقائياً."
  Pop $TC_SERVER_HINT

  ${NSD_CreateLabel} 0 164 100% 20u "مجلد التثبيت على هذا الجهاز (مطلوب):"
  Pop $TC_INSTALL_LABEL

  ${NSD_CreateText} 0 188 78% 23u ""
  Pop $TC_INSTALL_PATH
  ${NSD_OnChange} $TC_INSTALL_PATH TC_InstallPathChanged

  ${NSD_CreateButton} 80% 187 20% 25u "اختيار مجلد..."
  Pop $TC_INSTALL_BROWSE_BUTTON
  ${NSD_OnClick} $TC_INSTALL_BROWSE_BUTTON TC_BrowseInstallDirectory

  ${NSD_CreateLabel} 0 270 100% 20u "حزمة ربط الموظفين (ZIP) (مطلوبة لهذا النوع فقط):"
  Pop $TC_ONBOARDING_LABEL

  ${NSD_CreateText} 0 294 78% 23u ""
  Pop $TC_ONBOARDING_PATH
  ${NSD_OnChange} $TC_ONBOARDING_PATH TC_OnboardingPathChanged

  ${NSD_CreateButton} 80% 293 20% 25u "اختيار ملف ZIP..."
  Pop $TC_BROWSE_BUTTON
  ${NSD_OnClick} $TC_BROWSE_BUTTON TC_BrowseOnboarding

  ${NSD_CreateLabel} 0 323 100% 35u "انسخ حزمة الربط التي أنشأها الخادم الرئيسي إلى هذا الجهاز. لا يحتاج جهاز الموظف إلى Node.js أو PostgreSQL."
  Pop $TC_ONBOARDING_NOTE

  ${NSD_CreateLabel} 0 218 100% 20u "لم يتم اختيار مجلد تثبيت صالح بعد."
  Pop $TC_INSTALL_STATUS
  ${NSD_CreateLabel} 0 238 100% 25u "اختر المجلد الرئيسي فقط؛ سيُنشئ المثبت بداخله مجلداً باسم ToolsCenter تلقائياً."
  Pop $TC_PATH_GUIDE
  GetDlgItem $TC_NEXT_BUTTON $HWNDPARENT 1
  Call TC_UpdateRoleUI
  Call TC_RefreshNextButton
  nsDialogs::Show
FunctionEnd

Function TC_RoleSelectionChanged
  Call TC_UpdateRoleUI
FunctionEnd

Function TC_UpdateRoleUI
  ${NSD_GetState} $TC_SERVER_RADIO $0
  ${If} $0 == 1
    StrCpy $TC_ROLE "server"
    ${NSD_SetText} $TC_INSTALL_LABEL "مجلد تثبيت الخادم الرئيسي على هذا الجهاز (مطلوب):"
    ShowWindow $TC_SERVER_HINT ${SW_SHOW}
    ShowWindow $TC_ONBOARDING_LABEL ${SW_HIDE}
    ShowWindow $TC_ONBOARDING_PATH ${SW_HIDE}
    ShowWindow $TC_BROWSE_BUTTON ${SW_HIDE}
    ShowWindow $TC_ONBOARDING_NOTE ${SW_HIDE}
  ${Else}
    StrCpy $TC_ROLE "client"
    ${NSD_SetText} $TC_INSTALL_LABEL "مجلد تثبيت تطبيق الموظف على هذا الجهاز (مطلوب):"
    ShowWindow $TC_SERVER_HINT ${SW_HIDE}
    ShowWindow $TC_ONBOARDING_LABEL ${SW_SHOW}
    ShowWindow $TC_ONBOARDING_PATH ${SW_SHOW}
    ShowWindow $TC_BROWSE_BUTTON ${SW_SHOW}
    ShowWindow $TC_ONBOARDING_NOTE ${SW_SHOW}
  ${EndIf}
  Call TC_RefreshNextButton
FunctionEnd

Function TC_RefreshNextButton
  ${NSD_GetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
  GetDlgItem $TC_NEXT_BUTTON $HWNDPARENT 1

  ${NSD_SetText} $TC_INSTALL_STATUS "اختر مجلد تثبيت صالحاً قبل المتابعة."
  StrCmp $TC_INSTALL_DIR "" tc_next_disable
  IfFileExists "$TC_INSTALL_DIR\." 0 tc_next_disable
  ${NSD_SetText} $TC_INSTALL_STATUS "✓ مجلد التثبيت صالح."

  ${NSD_GetState} $TC_CLIENT_RADIO $0
  ${If} $0 == 1
    ${NSD_SetText} $TC_INSTALL_STATUS "✓ المجلد صالح. اختر حزمة ربط الموظفين ZIP للمتابعة."
    ${NSD_GetText} $TC_ONBOARDING_PATH $TC_ONBOARDING_ZIP
    StrCmp $TC_ONBOARDING_ZIP "" tc_next_disable
    IfFileExists "$TC_ONBOARDING_ZIP" 0 tc_next_disable
  ${EndIf}

  ${NSD_SetText} $TC_INSTALL_STATUS "✓ اكتملت الاختيارات المطلوبة. يمكنك المتابعة."
  EnableWindow $TC_NEXT_BUTTON 1
  Return

  tc_next_disable:
  EnableWindow $TC_NEXT_BUTTON 0
FunctionEnd

Function TC_InstallPathChanged
  ${NSD_GetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
  Call TC_RefreshNextButton
FunctionEnd

Function TC_OnboardingPathChanged
  ${NSD_GetText} $TC_ONBOARDING_PATH $TC_ONBOARDING_ZIP
  Call TC_RefreshNextButton
FunctionEnd

Function TC_BrowseInstallDirectory
  StrCpy $1 "$PROGRAMFILES64"

  nsDialogs::SelectFolderDialog "اختر المجلد الرئيسي الذي ستُنشأ بداخله ملفات مركز الأدوات" "$1"
  Pop $2
  ${If} $2 != "error"
    ${If} $2 != ""
      StrCpy $TC_INSTALL_DIR "$2\ToolsCenter"
      CreateDirectory "$TC_INSTALL_DIR"
      IfFileExists "$TC_INSTALL_DIR\." 0 tc_install_directory_failed
      ${NSD_SetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
      Call TC_RefreshNextButton
      Goto tc_install_directory_done
      tc_install_directory_failed:
      StrCpy $TC_INSTALL_DIR ""
      ${NSD_SetText} $TC_INSTALL_PATH ""
      ${NSD_SetText} $TC_INSTALL_STATUS "تعذر إنشاء مجلد ToolsCenter في المكان المحدد. اختر مجلداً آخر."
      Call TC_RefreshNextButton
      tc_install_directory_done:
    ${EndIf}
  ${EndIf}
FunctionEnd

Function TC_BrowseOnboarding
  nsDialogs::SelectFileDialog open "$EXEDIR\ToolsCenter-Client-Onboarding.zip" "حزمة ربط الموظفين|*.zip|كل الملفات|*.*"
  Pop $TC_ONBOARDING_ZIP
  ${If} $TC_ONBOARDING_ZIP != ""
    ${NSD_SetText} $TC_ONBOARDING_PATH $TC_ONBOARDING_ZIP
    Call TC_RefreshNextButton
  ${EndIf}
FunctionEnd

Function TC_RolePageLeave
  ${NSD_GetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
  ${If} $TC_INSTALL_DIR == ""
    MessageBox MB_ICONEXCLAMATION|MB_OK "اختر مجلد التثبيت أولاً قبل المتابعة."
    Abort
  ${EndIf}

  IfFileExists "$TC_INSTALL_DIR\." tc_install_path_valid 0
  MessageBox MB_ICONEXCLAMATION|MB_OK "مجلد التثبيت المحدد غير موجود. اختر مجلداً صالحاً."
  Abort

  tc_install_path_valid:
  StrCpy $INSTDIR "$TC_INSTALL_DIR"

  ${NSD_GetState} $TC_SERVER_RADIO $0
  ${If} $0 == 1
    StrCpy $TC_ROLE "server"
    Return
  ${EndIf}

  ${NSD_GetState} $TC_CLIENT_RADIO $0
  ${If} $0 != 1
    MessageBox MB_ICONEXCLAMATION|MB_OK "حدد نوع الجهاز قبل المتابعة."
    Abort
  ${EndIf}

  StrCpy $TC_ROLE "client"
  ${NSD_GetText} $TC_ONBOARDING_PATH $TC_ONBOARDING_ZIP
  ${If} $TC_ONBOARDING_ZIP == ""
    MessageBox MB_ICONEXCLAMATION|MB_OK "اختر حزمة ربط الموظفين أولاً."
    Abort
  ${EndIf}
  IfFileExists "$TC_ONBOARDING_ZIP" tc_onboarding_path_valid 0
  MessageBox MB_ICONEXCLAMATION|MB_OK "ملف حزمة الربط المحدد غير موجود أو لم يعد متاحاً."
  Abort
  tc_onboarding_path_valid:
FunctionEnd

!macro customInstall
  ${ifNot} ${isUpdated}
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=Expand-ToolsCenterZip.ps1 "${PROJECT_DIR}\windows\Expand-ToolsCenterZip.ps1"

    StrCmp $TC_ROLE "server" 0 tc_install_employee

    DetailPrint "تجهيز ملفات الخادم المركزي المضمنة في المثبت..."
    File /oname=Tools-Center-Server.zip "${BUILD_RESOURCES_DIR}\Tools-Center-Server.zip"
    CreateDirectory "$PLUGINSDIR\ToolsCenterServer"
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "$PLUGINSDIR\Expand-ToolsCenterZip.ps1" -ArchivePath "$PLUGINSDIR\Tools-Center-Server.zip" -DestinationPath "$PLUGINSDIR\ToolsCenterServer"' $0
    StrCmp $0 "0" 0 tc_server_extract_failed
    IfFileExists "$PLUGINSDIR\ToolsCenterServer\server\windows\Install-ToolsCenter-GUI.ps1" 0 tc_server_payload_invalid

    DetailPrint "بدء معالج إعداد الخادم المركزي..."
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "$PLUGINSDIR\ToolsCenterServer\server\windows\Install-ToolsCenter-GUI.ps1" -DefaultInstallRoot "$TC_INSTALL_DIR"' $0
    StrCmp $0 "0" tc_install_server_done
    MessageBox MB_ICONSTOP|MB_OK "لم يكتمل إعداد الخادم المركزي. راجع رسالة الخطأ التي ظهرت في معالج الخادم."
    Abort

  tc_server_extract_failed:
    MessageBox MB_ICONSTOP|MB_OK "تعذر فك ملفات الخادم المضمنة في المثبت. راجع سجل التشخيص: $TEMP\ToolsCenter-Zip-Extraction.log"
    Abort
  tc_server_payload_invalid:
    MessageBox MB_ICONSTOP|MB_OK "حزمة الخادم غير مكتملة أو لا تحتوي ملفات التثبيت المطلوبة."
    Abort
  tc_install_server_done:
    Delete "$DESKTOP\مركز الأدوات.lnk"
    Delete "$SMPROGRAMS\مركز الأدوات\مركز الأدوات.lnk"
    RMDir "$SMPROGRAMS\مركز الأدوات"
    Goto tc_install_complete

  tc_install_employee:
    DetailPrint "تجهيز حزمة ربط جهاز الموظف..."
    CreateDirectory "$PLUGINSDIR\ToolsCenterClientOnboarding"
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "$PLUGINSDIR\Expand-ToolsCenterZip.ps1" -ArchivePath "$TC_ONBOARDING_ZIP" -DestinationPath "$PLUGINSDIR\ToolsCenterClientOnboarding"' $0
    StrCmp $0 "0" 0 tc_employee_extract_failed
    IfFileExists "$PLUGINSDIR\ToolsCenterClientOnboarding\Install-ToolsCenterClientTrust.ps1" 0 tc_employee_payload_invalid
    IfFileExists "$PLUGINSDIR\ToolsCenterClientOnboarding\ToolsCenter-RootCA.cer" 0 tc_employee_payload_invalid
    IfFileExists "$PLUGINSDIR\ToolsCenterClientOnboarding\server-connection.json" 0 tc_employee_payload_invalid

    DetailPrint "تثبيت شهادة الثقة وإعداد عنوان الخادم على جهاز الموظف..."
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "$PLUGINSDIR\ToolsCenterClientOnboarding\Install-ToolsCenterClientTrust.ps1"' $0
    StrCmp $0 "0" tc_install_complete
    MessageBox MB_ICONSTOP|MB_OK "تعذر ربط جهاز الموظف بالخادم. تحقق من حزمة الربط ومنح صلاحية المسؤول."
    Abort

  tc_employee_extract_failed:
    MessageBox MB_ICONSTOP|MB_OK "تعذر فك حزمة ربط الموظفين. راجع سجل التشخيص: $TEMP\ToolsCenter-Zip-Extraction.log وتأكد من اختيار ملف ZIP الصحيح."
    Abort
  tc_employee_payload_invalid:
    MessageBox MB_ICONSTOP|MB_OK "حزمة ربط الموظفين غير مكتملة. أنشئ حزمة جديدة من جهاز الخادم."
    Abort

  tc_install_complete:
  ${endIf}
!macroend

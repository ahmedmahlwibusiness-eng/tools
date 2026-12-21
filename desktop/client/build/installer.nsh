!include "LogicLib.nsh"
!include "WinMessages.nsh"
!include "nsDialogs.nsh"

Var TC_ROLE
Var TC_SERVER_RADIO
Var TC_CLIENT_RADIO
Var TC_ROLE_TITLE
Var TC_ROLE_INTRO
Var TC_INSTALL_LABEL
Var TC_INSTALL_PATH
Var TC_INSTALL_DIR
Var TC_INSTALL_BROWSE_BUTTON
Var TC_INSTALL_STATUS
Var TC_SERVER_HINT
Var TC_CLIENT_HINT
Var TC_ONBOARDING_LABEL
Var TC_ONBOARDING_PATH
Var TC_BROWSE_BUTTON
Var TC_NEXT_BUTTON
Var TC_ONBOARDING_ZIP

Page custom TC_RolePageCreate TC_RolePageLeave

!macro customInstallMode
  ${ifNot} ${isUpdated}
    StrCpy $isForceMachineInstall 1
  ${endIf}
!macroend

Function TC_RolePageCreate
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  nsDialogs::SetRTL 1

  ; Compact fixed-height layout: maximum control bottom is 149 dialog units.
  ${NSD_CreateLabel} 0 0 100% 12u "1. نوع التثبيت"
  Pop $TC_ROLE_TITLE

  ${NSD_CreateLabel} 0 13 100% 11u "حدد نوع الجهاز؛ ستظهر الحقول المناسبة فقط."
  Pop $TC_ROLE_INTRO

  ${NSD_CreateRadioButton} 0 26 100% 15u "الخادم الرئيسي — إعداد الخادم المركزي على هذا الجهاز"
  Pop $TC_SERVER_RADIO
  ${NSD_SetState} $TC_SERVER_RADIO 1
  ${NSD_OnClick} $TC_SERVER_RADIO TC_RoleSelectionChanged

  ${NSD_CreateRadioButton} 0 42 100% 15u "جهاز موظف — ربط هذا الجهاز بخادم مركزي جاهز"
  Pop $TC_CLIENT_RADIO
  ${NSD_OnClick} $TC_CLIENT_RADIO TC_RoleSelectionChanged

  ${NSD_CreateLabel} 8 58 96% 12u "سيُفحص الخادم وتُطلب إعدادات الشبكة وقاعدة البيانات."
  Pop $TC_SERVER_HINT

  ${NSD_CreateLabel} 8 58 96% 12u "حدد ملف ZIP الذي أنشأه الخادم الرئيسي."
  Pop $TC_CLIENT_HINT

  ${NSD_CreateLabel} 0 72 100% 12u "2. مجلد التثبيت على هذا الجهاز"
  Pop $TC_INSTALL_LABEL

  ${NSD_CreateText} 0 85 77% 17u ""
  Pop $TC_INSTALL_PATH
  ${NSD_OnChange} $TC_INSTALL_PATH TC_InstallPathChanged

  ${NSD_CreateButton} 79% 85 21% 17u "استعراض..."
  Pop $TC_INSTALL_BROWSE_BUTTON
  ${NSD_OnClick} $TC_INSTALL_BROWSE_BUTTON TC_BrowseInstallDirectory

  ${NSD_CreateLabel} 0 104 100% 12u "اختر المجلد الرئيسي؛ سينشأ داخله مجلد ToolsCenter."
  Pop $TC_INSTALL_STATUS

  ${NSD_CreateLabel} 0 118 100% 12u "3. حزمة ربط الموظفين ZIP (لجهاز الموظف فقط)"
  Pop $TC_ONBOARDING_LABEL

  ${NSD_CreateText} 0 132 77% 17u ""
  Pop $TC_ONBOARDING_PATH
  ${NSD_OnChange} $TC_ONBOARDING_PATH TC_OnboardingPathChanged

  ${NSD_CreateButton} 79% 132 21% 17u "اختيار ZIP..."
  Pop $TC_BROWSE_BUTTON
  ${NSD_OnClick} $TC_BROWSE_BUTTON TC_BrowseOnboarding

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
    ${NSD_SetText} $TC_INSTALL_LABEL "2. مجلد تثبيت الخادم على هذا الجهاز"
    ShowWindow $TC_SERVER_HINT ${SW_SHOW}
    ShowWindow $TC_CLIENT_HINT ${SW_HIDE}
    ShowWindow $TC_ONBOARDING_LABEL ${SW_HIDE}
    ShowWindow $TC_ONBOARDING_PATH ${SW_HIDE}
    ShowWindow $TC_BROWSE_BUTTON ${SW_HIDE}
  ${Else}
    StrCpy $TC_ROLE "client"
    ${NSD_SetText} $TC_INSTALL_LABEL "2. مجلد تثبيت التطبيق على هذا الجهاز"
    ShowWindow $TC_SERVER_HINT ${SW_HIDE}
    ShowWindow $TC_CLIENT_HINT ${SW_SHOW}
    ShowWindow $TC_ONBOARDING_LABEL ${SW_SHOW}
    ShowWindow $TC_ONBOARDING_PATH ${SW_SHOW}
    ShowWindow $TC_BROWSE_BUTTON ${SW_SHOW}
  ${EndIf}
  Call TC_RefreshNextButton
FunctionEnd

Function TC_RefreshNextButton
  ${NSD_GetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
  GetDlgItem $TC_NEXT_BUTTON $HWNDPARENT 1

  ${NSD_SetText} $TC_INSTALL_STATUS "حدد مجلد التثبيت."
  StrCmp $TC_INSTALL_DIR "" tc_next_disable
  IfFileExists "$TC_INSTALL_DIR\." 0 tc_next_disable
  ${NSD_SetText} $TC_INSTALL_STATUS "المجلد جاهز."

  ${NSD_GetState} $TC_CLIENT_RADIO $0
  ${If} $0 == 1
    ${NSD_SetText} $TC_INSTALL_STATUS "المجلد جاهز؛ حدد حزمة ZIP."
    ${NSD_GetText} $TC_ONBOARDING_PATH $TC_ONBOARDING_ZIP
    StrCmp $TC_ONBOARDING_ZIP "" tc_next_disable
    IfFileExists "$TC_ONBOARDING_ZIP" 0 tc_next_disable
  ${EndIf}

  ${NSD_SetText} $TC_INSTALL_STATUS "اكتملت الاختيارات؛ يمكنك المتابعة."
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
  nsDialogs::SelectFileDialog open "$EXEDIR\ToolsCenter-Client-Onboarding.zip" "حزمة ربط الموظفين ZIP|*.zip|كل الملفات|*.*"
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
    ; Keep the desktop and Start Menu shortcuts created by electron-builder.
    ; The shared client-connection.json file makes this shortcut open the local server.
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

!include "LogicLib.nsh"
!include "nsDialogs.nsh"
Var TC_ROLE
Var TC_SERVER_RADIO
Var TC_CLIENT_RADIO
Var TC_INSTALL_PATH
Var TC_INSTALL_DIR
Var TC_INSTALL_BROWSE_BUTTON
Var TC_NEXT_BUTTON
Var TC_ONBOARDING_ZIP
Var TC_ONBOARDING_PATH
Var TC_BROWSE_BUTTON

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

  ${NSD_CreateLabel} 0 0 100% 26u "مرحباً بك في مثبت مركز الأدوات. اختر وظيفة هذا الجهاز:"
  Pop $1

  ${NSD_CreateRadioButton} 0 34 100% 28u "الخادم الرئيسي: تثبيت قاعدة البيانات والخادم المركزي وإعداد الشبكة."
  Pop $TC_SERVER_RADIO
  ${NSD_SetState} $TC_SERVER_RADIO 1

  ${NSD_CreateRadioButton} 0 68 100% 30u "جهاز موظف: تثبيت تطبيق الموظف وربطه بخادم مركز الأدوات الموجود."
  Pop $TC_CLIENT_RADIO

  ${NSD_CreateLabel} 0 104 100% 22u "مكان التثبيت على هذا الجهاز (مطلوب قبل المتابعة):"
  Pop $2

  ${NSD_CreateText} 0 128 78% 22u "$TC_INSTALL_DIR"
  Pop $TC_INSTALL_PATH
  ${NSD_OnChange} $TC_INSTALL_PATH TC_InstallPathChanged

  ${NSD_CreateButton} 80% 127 20% 24u "اختيار المجلد..."
  Pop $TC_INSTALL_BROWSE_BUTTON
  ${NSD_OnClick} $TC_INSTALL_BROWSE_BUTTON TC_BrowseInstallDirectory

  ${NSD_CreateLabel} 0 160 100% 38u "عند اختيار جهاز موظف، حدد أيضاً ملف ToolsCenter-Client-Onboarding.zip الذي تم إنشاؤه على الخادم."
  Pop $3

  ${NSD_CreateText} 0 200 78% 22u "$TC_ONBOARDING_ZIP"
  Pop $TC_ONBOARDING_PATH
  ${If} $TC_ONBOARDING_ZIP == ""
    ${NSD_SetText} $TC_ONBOARDING_PATH "لم يتم اختيار حزمة الربط بعد"
  ${EndIf}

  ${NSD_CreateButton} 80% 199 20% 24u "استعراض..."
  Pop $TC_BROWSE_BUTTON
  ${NSD_OnClick} $TC_BROWSE_BUTTON TC_BrowseOnboarding

  GetDlgItem $TC_NEXT_BUTTON $HWNDPARENT 1
  StrCmp $TC_INSTALL_DIR "" 0 tc_role_page_enable_next
  EnableWindow $TC_NEXT_BUTTON 0
  Goto tc_role_page_show
  tc_role_page_enable_next:
  EnableWindow $TC_NEXT_BUTTON 1
  tc_role_page_show:
  nsDialogs::Show
FunctionEnd

Function TC_InstallPathChanged
  ${NSD_GetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
  GetDlgItem $TC_NEXT_BUTTON $HWNDPARENT 1
  StrCmp $TC_INSTALL_DIR "" 0 tc_install_path_enable_next
  EnableWindow $TC_NEXT_BUTTON 0
  Return
  tc_install_path_enable_next:
  EnableWindow $TC_NEXT_BUTTON 1
FunctionEnd

Function TC_BrowseInstallDirectory
  StrCpy $1 "$LOCALAPPDATA\Programs"
  ${NSD_GetState} $TC_SERVER_RADIO $0
  ${If} $0 == 1
    StrCpy $1 "$PROGRAMFILES64"
  ${EndIf}
  nsDialogs::SelectFolderDialog "اختر مجلد التثبيت على هذا الجهاز" "$1"
  Pop $2
  ${If} $2 != "error"
    ${If} $2 != ""
      StrCpy $TC_INSTALL_DIR $2
      ${NSD_SetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
      GetDlgItem $TC_NEXT_BUTTON $HWNDPARENT 1
      EnableWindow $TC_NEXT_BUTTON 1
    ${EndIf}
  ${EndIf}
FunctionEnd

Function TC_BrowseOnboarding
  nsDialogs::SelectFileDialog open "$EXEDIR\ToolsCenter-Client-Onboarding.zip" "حزمة ربط الموظفين|*.zip|كل الملفات|*.*"
  Pop $TC_ONBOARDING_ZIP
  ${If} $TC_ONBOARDING_ZIP != ""
    ${NSD_SetText} $TC_ONBOARDING_PATH $TC_ONBOARDING_ZIP
  ${EndIf}
FunctionEnd

Function TC_RolePageLeave
  ${NSD_GetText} $TC_INSTALL_PATH $TC_INSTALL_DIR
  ${If} $TC_INSTALL_DIR == ""
    MessageBox MB_ICONEXCLAMATION|MB_OK "اختر مكان التثبيت أولاً قبل الانتقال إلى الخطوة التالية."
    Abort
  ${EndIf}
  IfFileExists "$TC_INSTALL_DIR\." tc_role_install_dir_valid 0
  MessageBox MB_ICONEXCLAMATION|MB_OK "مجلد التثبيت المحدد غير موجود. اختر مجلداً صالحاً."
  Abort
  tc_role_install_dir_valid:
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
  ${If} $TC_ONBOARDING_ZIP == ""
    MessageBox MB_ICONEXCLAMATION|MB_OK "اختر ملف ToolsCenter-Client-Onboarding.zip الناتج عن إعداد الخادم."
    Abort
  ${EndIf}
  IfFileExists "$TC_ONBOARDING_ZIP" +2 0
    Abort "ملف حزمة الربط المحدد غير موجود أو لم يعد متاحاً."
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
    MessageBox MB_ICONSTOP|MB_OK "تعذر فك ملفات الخادم المضمنة في المثبت."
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
    MessageBox MB_ICONSTOP|MB_OK "تعذر قراءة حزمة ربط الموظفين. تأكد من اختيار ملف ZIP الصحيح."
    Abort
  tc_employee_payload_invalid:
    MessageBox MB_ICONSTOP|MB_OK "حزمة ربط الموظفين غير مكتملة. أنشئ حزمة جديدة من جهاز الخادم."
    Abort

  tc_install_complete:
  ${endIf}
!macroend

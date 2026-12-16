Attribute VB_Name = "Module1"
' Monthly Report workbook: Log Monthly Report button.
'
' Logs this month's snapshot into the Reporting Log and saves the Monthly
' Report sheet as a PDF in a "_PDFs" folder beside the workbook.
'
' Fixed (APD Project Management Dashboard 5.1.1) so it works when the
' workbook is opened from SharePoint or OneDrive, where ThisWorkbook.Path is a
' web address (https://...) rather than a folder:
'   1. A synced SharePoint library is mapped to its local folder (OneDrive
'      sync), and the PDF goes in _PDFs there, so it syncs back to SharePoint.
'   2. If the library isn't synced, it asks where to save the PDF (starting in
'      Documents) instead of failing.
' It also creates _PDFs if it doesn't exist yet, and only logs the month
' once the PDF has been saved, so a failed save doesn't leave a logged month
' without its PDF.

Option Explicit

Sub LogMonthlyReport()

    Dim wsLog As Worksheet
    Dim wsReport As Worksheet
    Dim wsSnap As Worksheet
    Dim logTable As ListObject
    Dim snapTable As ListObject
    Dim newRow As ListRow
    Dim reportMonth As Variant
    Dim projectName As String
    Dim monthColumn As Range
    Dim pdfFolder As String
    Dim pdfName As String
    Dim pdfFile As String

    Set wsLog = ThisWorkbook.Worksheets("Reporting Log")
    Set wsReport = ThisWorkbook.Worksheets("Monthly Report")
    Set wsSnap = ThisWorkbook.Worksheets("Snapshot")
    Set logTable = wsLog.ListObjects("tblReportingLog")
    Set snapTable = wsSnap.ListObjects("tblReportSnapshot")

    projectName = CleanFileName(CStr(snapTable.ListColumns("Project Name:").DataBodyRange.Rows(1)))
    reportMonth = snapTable.ListColumns("Reporting Month:").DataBodyRange.Rows(1)

    ' Don't log the same month twice.
    Set monthColumn = logTable.ListColumns("Reporting Month:").DataBodyRange
    If Not monthColumn Is Nothing Then
        If Application.CountIf(monthColumn, reportMonth) > 0 Then
            MsgBox "The reporting month '" & reportMonth & _
                   "' has already been logged. If you need to do this month again, then delete that full month row from the 'Reporting Log' sheet.", vbExclamation
            Exit Sub
        End If
    End If

    pdfName = "Monthly Report - " & projectName & " - " & Format(reportMonth, "mmm yyyy") & ".pdf"

    ' Where the PDF goes: _PDFs beside the workbook, wherever that really is.
    pdfFolder = LocalWorkbookFolder()
    If pdfFolder <> "" Then
        pdfFolder = pdfFolder & "\_PDFs"
        If Not EnsureFolder(pdfFolder) Then pdfFolder = ""
    End If

    If pdfFolder <> "" Then
        pdfFile = pdfFolder & "\" & pdfName
    Else
        ' Opened from SharePoint without a synced copy: ask where to save it.
        Dim choice As Variant
        choice = Application.GetSaveAsFilename( _
            InitialFileName:=Environ$("USERPROFILE") & "\Documents\" & pdfName, _
            FileFilter:="PDF files (*.pdf), *.pdf", _
            Title:="Save the monthly report PDF")
        If VarType(choice) = vbBoolean Then
            MsgBox "Not logged: no place was chosen for the PDF. Click Log Monthly Report again when you're ready.", vbInformation
            Exit Sub
        End If
        pdfFile = CStr(choice)
    End If

    ' Save the PDF first, then log the month.
    On Error GoTo PdfFailed
    wsReport.ExportAsFixedFormat _
        Type:=xlTypePDF, _
        Filename:=pdfFile, _
        Quality:=xlQualityStandard, _
        IncludeDocProperties:=True, _
        IgnorePrintAreas:=False, _
        OpenAfterPublish:=True
    On Error GoTo 0

    Set newRow = logTable.ListRows.Add
    newRow.Range.Value = snapTable.DataBodyRange.Rows(1).Value

    MsgBox "Monthly report logged and PDF created:" & vbCrLf & pdfFile, vbInformation
    Exit Sub

PdfFailed:
    MsgBox "Not logged: the PDF couldn't be saved to" & vbCrLf & pdfFile & vbCrLf & vbCrLf & _
           Err.Description & vbCrLf & vbCrLf & _
           "Check the folder exists and you can save to it, then try again.", vbExclamation
End Sub

' The workbook's folder on this computer. For a workbook opened from
' SharePoint or OneDrive (an https:// path), the matching local folder of a
' synced library, or "" if the library isn't synced here.
Private Function LocalWorkbookFolder() As String
    Dim p As String
    p = ThisWorkbook.Path
    If LCase$(Left$(p, 4)) <> "http" Then
        LocalWorkbookFolder = p
        Exit Function
    End If
    LocalWorkbookFolder = MapSyncedUrl(p)
End Function

' OneDrive keeps one registry key per synced library, each with the web
' address (UrlNamespace) and the local folder (MountPoint). Finds the one the
' workbook's address starts with and swaps it for the local folder.
Private Function MapSyncedUrl(ByVal url As String) As String
    Const HKCU As Long = &H80000001
    Const ROOT As String = "Software\SyncEngines\Providers\OneDrive"
    Dim reg As Object, keys As Variant, k As Variant
    Dim ns As String, mount As String, best As String, bestLen As Long, rest As String

    On Error GoTo Done
    Set reg = GetObject("winmgmts:{impersonationLevel=impersonate}!\\.\root\default:StdRegProv")
    If reg.EnumKey(HKCU, ROOT, keys) <> 0 Then GoTo Done
    If Not IsArray(keys) Then GoTo Done

    url = Replace(url, "%20", " ")
    For Each k In keys
        ns = "": mount = ""
        reg.GetStringValue HKCU, ROOT & "\" & k, "UrlNamespace", ns
        reg.GetStringValue HKCU, ROOT & "\" & k, "MountPoint", mount
        ns = Replace(ns, "%20", " ")
        If ns <> "" And mount <> "" Then
            If Right$(ns, 1) <> "/" Then ns = ns & "/"
            If LCase$(Left$(url & "/", Len(ns))) = LCase$(ns) And Len(ns) > bestLen Then
                rest = Mid$(url & "/", Len(ns) + 1)
                If Right$(rest, 1) = "/" Then rest = Left$(rest, Len(rest) - 1)
                best = mount
                If rest <> "" Then best = mount & "\" & Replace(rest, "/", "\")
                bestLen = Len(ns)
            End If
        End If
    Next k
    If best <> "" Then
        If Dir(best, vbDirectory) <> "" Then MapSyncedUrl = best
    End If
Done:
End Function

' Creates the folder if it doesn't exist. True if it's there afterwards.
Private Function EnsureFolder(ByVal folder As String) As Boolean
    On Error Resume Next
    If Dir(folder, vbDirectory) = "" Then MkDir folder
    EnsureFolder = (Dir(folder, vbDirectory) <> "")
End Function

' Removes characters Windows doesn't allow in file names.
Function CleanFileName(fileName As String) As String
    Dim invalidChars As Variant
    Dim i As Long
    invalidChars = Array("\", "/", ":", "*", "?", """", "<", ">", "|")
    CleanFileName = fileName
    For i = LBound(invalidChars) To UBound(invalidChars)
        CleanFileName = Replace(CleanFileName, invalidChars(i), "")
    Next i
End Function

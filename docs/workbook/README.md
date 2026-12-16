# Monthly Report workbook: Log Monthly Report macro

`LogMonthlyReport.bas` is the fixed version of the workbook's **Log Monthly
Report** button (Module1 in the `.xlsm`).

The original macro saved the PDF to `ThisWorkbook.Path & "\_PDFs\"`. That fails
when the workbook is opened from SharePoint or OneDrive in Excel desktop,
because the path is then a web address (`https://…`). It also failed if the
`_PDFs` folder didn't exist yet, and it logged the month even when the PDF
couldn't be saved.

The fixed macro:

- saves into `_PDFs` beside the workbook, creating the folder if needed;
- when the workbook was opened from a SharePoint library that's synced with
  OneDrive, saves into the synced local copy of `_PDFs`, which syncs back to
  SharePoint (the same folder the dashboard's **PDF to SharePoint** button uses);
- when the library isn't synced, asks where to save the PDF instead of failing;
- only logs the month once the PDF is saved.

## Updating the template (once)

1. Open the Monthly Report template `.xlsm` in Excel desktop and enable macros.
2. Press **Alt+F11** to open the VBA editor.
3. In the Project pane, open **Modules → Module1**, select all its code and
   delete it.
4. Open `LogMonthlyReport.bas` in Notepad, copy everything **below** the first
   line (`Attribute VB_Name = "Module1"`), and paste it into Module1.
5. **Debug → Compile VBAProject** (no errors expected), then save the template.

Workbooks already made from the old template need the same change, or copy
next month's report from the updated template. The button itself doesn't
change: it still runs `LogMonthlyReport`.

The macro runs in Excel desktop only; Excel for the web can't run VBA. There,
use the dashboard's **PDF to SharePoint** button on the project's Monthly
Reporting tab.

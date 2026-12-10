# Students Attendance Tracker

[Download the Word project report](./docs/project-report.docx?raw=true)


Browser-based college attendance demo with department rosters, roll-number tracking, absence reports, attendance goals, and CSV export.

[Open the GitHub Pages preview](https://technovalabsx.github.io/Students-Attendance-Tracker/)

[Open Campus Attendance sign-in](https://technovalabsx.github.io/Students-Attendance-Tracker/campus/). This separate, authenticated portal requires an account and access granted by the campus administrator. The interactive preview above is local-only and uses fictional data in sample mode. Do not enter actual student records in the public demo.

## Modules and functionality

- **College workspace:** Principal, HOD, and Teacher demo views; college and centre names, departments, staff, roll numbers, optional sample profile photos.
- **Attendance:** Mark or correct present/absent by date; bulk actions affect the current draft, and department saves leave other departments unchanged.
- **Reporting:** Daily, weekly, monthly, or yearly totals, absence streak, target calculator, CSV, and JSON backup/restore.

## Stack and tools

- HTML5 (page structure), CSS3 (responsive design), and vanilla JavaScript (behavior).
- Browser localStorage, HTML forms, Canvas image resizing, and Blob downloads.
- GitHub for source control and GitHub Pages for this preview. No package installation or build is needed for the main frontend.

## Source files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure and accessible controls |
| `style.css` | Layout, component styles, and responsive rules |
| `script.js` | Input handling, user interface logic, and feature modules |

## Functions and classes

| Key function | Responsibility |
| --- | --- |
| `drawCampus()` | Updates demo role panels and department views. |
| `departmentStudents()` | Selects roster entries for a department. |
| `mergeDepartmentMarks()` | Updates only the selected department’s entries. |
| `drawReport()` | Builds period totals and absence dates. |
| `remaining()` | Calculates consecutive present marks required for a target. |
| `backupCheck()` | Validates imported or saved records. |

**CSS classes:** `.card`, `.row`, `.extra`. **JavaScript:** the main app uses functions and browser events, not custom JavaScript classes.

<details>
<summary>Named functions in script.js</summary>

`persist()`, `dateKey()`, `validDate()`, `interval()`, `drawRoster()`, `drawStudents()`, `drawReport()`, `show()`, `remaining()`, `streak()`, `markedRows()`, `insights()`, `backupCheck()`, `download()`, `initialCampus()`, `cleanCampus()`, `validPhoto()`, `pictureFor()`, `validRoll()`, `newId()`, `campusModel()`, `campusNotice()`, `saveCampus()`, `safeChoices()`, `dataCell()`, `departmentStudents()`, `drawDepartmentRoster()`, `drawCampus()`, `mergeDepartmentMarks()`

</details>

## Flow diagram

```mermaid
flowchart TD
    A["Select demo role and department"] --> B
    B["Add or select a sample student"] --> C
    C["Mark attendance for a date"] --> D
    D["Save to this browser"] --> E
    E["Calculate reports or export"]
```

## Run locally

1. Clone this repository or use **Code → Download ZIP** and extract it.
2. Open the folder in VS Code. Serve it with a local static server (for example, VS Code Live Server or Python's built-in server if Python is installed).
3. Open the local address in a modern browser; no API key is required for the main frontend.

```bash
git clone https://github.com/TechNovaLabsX/Students-Attendance-Tracker.git
cd Students-Attendance-Tracker
python3 -m http.server 8000
```

For the Python command, open `http://localhost:8000`. Python serves the files only; it is not an application backend.

## How to use

1. Create a fictional college and department under Principal / Admin; assign a sample teacher in HOD.
2. Switch to Teacher, add a fictional roll number, and save attendance for a date.
3. Switch to Student view for date ranges, goals, and CSV.

## Fictional dataset and expected output

Open the [read-only sample report](https://technovalabsx.github.io/Students-Attendance-Tracker/?sample=1) to show the fictional dataset without reading or replacing your own browser records. The regular preview starts with fictional records only when there are no stored records. It never replaces a valid saved roster. The [synthetic JSON dataset](examples/sample-attendance.json) can also be restored manually using **Classroom shortcuts and backup**. Restore asks before replacing local records.

- Select **Sample Student 01** in **Student view**, choose **Monthly**, and use **2026-01-15**. Expected: **3 present · 1 absent · 75% attendance**, with absence date **2026-01-15**.
- Under **College workspace → Teacher**, choose **Computing** and **Sample Teacher 01**. For **2026-01-15**, the Computing roster has one Present and one Absent mark; the Science roster remains separate.
- In **Student view**, **Download report CSV** exports the selected student's dates and statuses only.

Run the preview regression suite with Node.js 20 or newer: `node --test tests/preview.test.js`.

## Scope and data notes

The public main version has no real authentication, data sync, or access enforcement. Use fictional student details only. A separate authenticated Supabase staging branch is not the public demo.

Developed by Mr E HEMANATHAN

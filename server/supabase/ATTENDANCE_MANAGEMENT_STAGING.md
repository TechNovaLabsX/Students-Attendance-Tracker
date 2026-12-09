# Attendance management (review only)

This branch stages a code and database change. It does not deploy the campus frontend or change the hosted database.

## Granted workflows

| Actor | New actions |
| --- | --- |
| Principal | Create a department in the principal's active campus; appoint an HOD using the ID of an active non-principal already in that campus; open a date in a department of that campus. |
| HOD | Assign an existing active campus member as a teacher, enroll one with a display name and roll number, and open a date in the HOD's own active department only. |
| Teacher | Existing workflow: view assigned records and mark scheduled dates. No new management permissions. |
| Student | Existing workflow: read own records only. No new management permissions. |

The server checks the authenticated account against current campus and department grants on each write. It rejects inactive memberships, unrelated departments, outside-campus targets, conflicting or inactive existing assignments, and self-assignment. The browser action list is only usability guidance; the server remains authoritative.

## Deliberately not implemented

Account invitations/creation, enabling public signup, discovering another user's email or ID, campus grant provisioning, bulk import, first principal provisioning, permissions removal, and production enrollment. An authorized administrator must handle those separately through documented institutional controls. Do not use real student data in staging. Never expose the private SQL schema via the Data API. No direct client table writes are added.

## Verification

1. Run `node --test tests/campus-management.test.js` for route-independent UI role and payload tests.
2. Use a disposable project with migrations 001 and 002 installed. Check for case-folded duplicate department names inside each campus before applying 002 to any nonempty database: the migration deliberately fails on duplicates, rather than silently altering records.
3. Pre-create six distinct, auto-confirmed fictional Auth users using the authorized admin interface's **Create user** action, not **Invite**. Supply their UUIDs to `psql -v ON_ERROR_STOP=1` as `qa_principal`, `qa_hod`, `qa_teacher`, `qa_student`, `qa_outside`, and `qa_inactive`, then run `002_attendance_management_test.sql`. The test fixture transaction rolls back its institutions, memberships, students, and marks; delete the six temporary Auth accounts separately using the same authorized admin interface.
4. Before any release, run actual browser checks against an approved staging deployment with only synthetic data. Verify reporting and role workflow separately from successful password sign-in. The static GitHub Pages demo does not exercise these real management routes.

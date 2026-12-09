-- Provider-neutral relational model; server service owns all database credentials.
-- Enforce foreign keys on every connection (SQLite: PRAGMA foreign_keys=ON).
-- RLS or isolated DB credentials may be added by the chosen provider; FK alone
-- cannot authorize SELECT/UPDATE. Every service query must bind scoped keys.
CREATE TABLE campus (
  campus_id VARCHAR(80) PRIMARY KEY NOT NULL,
  campus_name VARCHAR(200) NOT NULL
);
CREATE TABLE department (
  campus_id VARCHAR(80) NOT NULL,
  department_id VARCHAR(80) NOT NULL,
  department_name VARCHAR(200) NOT NULL,
  PRIMARY KEY (campus_id, department_id),
  FOREIGN KEY (campus_id) REFERENCES campus(campus_id)
);
CREATE TABLE account (
  account_id VARCHAR(80) PRIMARY KEY NOT NULL
);
CREATE TABLE external_identity (
  issuer VARCHAR(300) NOT NULL,
  subject VARCHAR(250) NOT NULL,
  account_id VARCHAR(80) NOT NULL,
  PRIMARY KEY (issuer, subject),
  FOREIGN KEY (account_id) REFERENCES account(account_id)
);
CREATE TABLE campus_membership (
  campus_id VARCHAR(80) NOT NULL,
  account_id VARCHAR(80) NOT NULL,
  active SMALLINT NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  principal SMALLINT NOT NULL DEFAULT 0 CHECK (principal IN (0, 1)),
  PRIMARY KEY (campus_id, account_id),
  FOREIGN KEY (campus_id) REFERENCES campus(campus_id),
  FOREIGN KEY (account_id) REFERENCES account(account_id)
);
CREATE TABLE department_membership (
  campus_id VARCHAR(80) NOT NULL,
  department_id VARCHAR(80) NOT NULL,
  account_id VARCHAR(80) NOT NULL,
  role VARCHAR(12) NOT NULL CHECK (role IN ('hod', 'teacher', 'student')),
  active SMALLINT NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (campus_id, department_id, account_id, role),
  FOREIGN KEY (campus_id, department_id) REFERENCES department(campus_id, department_id),
  FOREIGN KEY (campus_id, account_id) REFERENCES campus_membership(campus_id, account_id)
);
CREATE TABLE student_profile (
  campus_id VARCHAR(80) NOT NULL,
  department_id VARCHAR(80) NOT NULL,
  student_id VARCHAR(80) NOT NULL,
  account_id VARCHAR(80) NOT NULL,
  student_role VARCHAR(12) NOT NULL DEFAULT 'student' CHECK (student_role = 'student'),
  display_name VARCHAR(200) NOT NULL,
  roll_no VARCHAR(40) NOT NULL,
  CHECK (roll_no = UPPER(TRIM(roll_no)) AND LENGTH(roll_no) BETWEEN 1 AND 40),
  PRIMARY KEY (campus_id, department_id, student_id),
  UNIQUE (campus_id, department_id, roll_no),
  UNIQUE (campus_id, department_id, account_id),
  FOREIGN KEY (campus_id, department_id, account_id, student_role)
    REFERENCES department_membership(campus_id, department_id, account_id, role)
);
-- Object is in private storage. Server generates an opaque key (not an image URL
-- or client-supplied path); never return this reference in list/profile JSON.
CREATE TABLE student_image (
  campus_id VARCHAR(80) NOT NULL,
  department_id VARCHAR(80) NOT NULL,
  student_id VARCHAR(80) NOT NULL,
  object_key VARCHAR(180) NOT NULL UNIQUE,
  PRIMARY KEY (campus_id, department_id, student_id),
  FOREIGN KEY (campus_id, department_id, student_id)
    REFERENCES student_profile(campus_id, department_id, student_id)
);
CREATE TABLE attendance_day (
  campus_id VARCHAR(80) NOT NULL,
  department_id VARCHAR(80) NOT NULL,
  attendance_date DATE NOT NULL,
  PRIMARY KEY (campus_id, department_id, attendance_date),
  FOREIGN KEY (campus_id, department_id) REFERENCES department(campus_id, department_id)
);
CREATE TABLE attendance_mark (
  campus_id VARCHAR(80) NOT NULL,
  department_id VARCHAR(80) NOT NULL,
  attendance_date DATE NOT NULL,
  student_id VARCHAR(80) NOT NULL,
  mark VARCHAR(10) NOT NULL CHECK (mark IN ('present', 'absent')),
  marked_by VARCHAR(80) NOT NULL,
  marker_role VARCHAR(12) NOT NULL DEFAULT 'teacher' CHECK (marker_role = 'teacher'),
  PRIMARY KEY (campus_id, department_id, attendance_date, student_id),
  FOREIGN KEY (campus_id, department_id, attendance_date)
    REFERENCES attendance_day(campus_id, department_id, attendance_date),
  FOREIGN KEY (campus_id, department_id, student_id)
    REFERENCES student_profile(campus_id, department_id, student_id),
  FOREIGN KEY (campus_id, department_id, marked_by, marker_role)
    REFERENCES department_membership(campus_id, department_id, account_id, role)
);
CREATE INDEX marks_by_student
  ON attendance_mark(campus_id, department_id, student_id, attendance_date);
CREATE INDEX department_access
  ON department_membership(account_id, campus_id, department_id, active);

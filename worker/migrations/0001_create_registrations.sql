CREATE TABLE IF NOT EXISTS course_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 120),
  email TEXT NOT NULL CHECK (length(trim(email)) BETWEEN 3 AND 254),
  phone TEXT NOT NULL CHECK (length(trim(phone)) BETWEEN 7 AND 32),
  current_profile TEXT NOT NULL CHECK (length(trim(current_profile)) BETWEEN 1 AND 120),
  learning_goals TEXT NOT NULL DEFAULT '' CHECK (length(learning_goals) <= 2000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_course_registrations_created_at
  ON course_registrations (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_course_registrations_current_profile
  ON course_registrations (current_profile);

CREATE INDEX IF NOT EXISTS idx_course_registrations_email
  ON course_registrations (email);

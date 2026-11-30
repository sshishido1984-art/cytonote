CREATE TABLE study_records (
 user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
 state TEXT NOT NULL CHECK(json_valid(state)),
 version INTEGER NOT NULL CHECK(version>0),
 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
 CHECK(length(CAST(state AS BLOB)) <= 1500000)
);

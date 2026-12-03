'use strict';
// Migration 031-issue-reports (owner request of 2026-12-01: issue reporting inside the application). One body per database engine (WP-10);
// additive only.

const step = {
    /*
      031 - issues people report to the administrator.
      issues         one row per report: who raised it, what it is about, its type, priority and status (open, in_progress, resolved, closed).
      issue_replies  the administrator's responses and status changes, in order. A row may carry text, a status change, or both.
      Additive: two new tables.
    */
    name: '031-issue-reports',
    sql: `CREATE TABLE IF NOT EXISTS issues (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            title        TEXT NOT NULL,
            description  TEXT NOT NULL,
            type         TEXT NOT NULL,
            priority     TEXT NOT NULL,
            status       TEXT NOT NULL DEFAULT 'open',
            area         TEXT,
            reporter_id  TEXT NOT NULL,
            created_at   TEXT NOT NULL,
            updated_at   TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_issues_reporter ON issues(reporter_id, id);
          CREATE TABLE IF NOT EXISTS issue_replies (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            issue_id     INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
            author_id    TEXT NOT NULL,
            body         TEXT,
            status_from  TEXT,
            status_to    TEXT,
            created_at   TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_issue_replies_issue ON issue_replies(issue_id, id);`,
  };

module.exports = { name: step.name, sqlite: { sql: step.sql, columns: step.columns, fkOff: !!step.fkOff } };

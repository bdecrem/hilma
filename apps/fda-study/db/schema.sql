-- study.db: everything the FDA study knows, in one SQLite file ($FDA_STUDY_DATA/study.db, default ~/fda-study).
-- Applied by ingest/common.py every time a loader opens the database; every statement is safe to run again.

-- where each kind of record comes from
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,          -- sheet, fda-compilation, openfda, ctgov, drugsatfda
  name TEXT NOT NULL,
  holder TEXT,
  url TEXT,
  notes TEXT,
  fetched_at TEXT               -- when it was last loaded
);

-- the spreadsheet as handed over, one row per sheet row, nothing changed: every column by its header
CREATE TABLE IF NOT EXISTS sheet_rows (
  row INTEGER PRIMARY KEY,      -- the row number in the sheet (the header is row 1)
  drug_id TEXT,
  data TEXT NOT NULL            -- JSON object: header -> value; a header that repeats gets " (2)", " (3)"
);

-- one row per novel drug approved 2016-2024
CREATE TABLE IF NOT EXISTS drugs (
  id TEXT PRIMARY KEY,          -- the brand name as a slug: zepatier
  name TEXT NOT NULL,
  active_ingredient TEXT,
  approval_date TEXT,           -- ISO date: FDA's record of the original approval, or the sheet's when no application was found
  approval_year INTEGER,        -- from approval_date
  indication TEXT,              -- "Used for", from FDA's website, as the sheet has it

  -- as the sheet has it
  sheet_year INTEGER,
  sheet_approval_order INTEGER,
  sheet_approval_date TEXT,
  sheet_rows INTEGER,           -- how many sheet rows this drug has (a few drugs are listed twice)
  trials_in_approval INTEGER,   -- "Number of trials in approval"
  boxed_warning INTEGER,        -- 0 / 1, as the sheet has it (it differs from the approved label for about one drug in seven)
  withdrawn INTEGER,            -- 0 / 1
  ac_vote TEXT,                 -- No AC meeting, Favor, Opposed, No vote taken
  ac_for INTEGER,               -- the committee's main vote, split (ingest/ac_votes.py): members on the drug's side,
  ac_against INTEGER,           -- members against it,
  ac_abstain INTEGER,           -- and abstentions
  ac_vote_on TEXT,              -- what that vote was on; a meeting's other votes are in ac_notes
  ac_notes TEXT,
  ac_source TEXT,
  sheet_comment TEXT,
  listed_approval_date TEXT,    -- for a drug that is not in the sheet (2026): the date on FDA's Novel Drug Approvals page
  -- the sheet's counts of the drug's trials on clinicaltrials.gov, before and after approval
  sheet_trials INTEGER,
  sheet_primary_done_before INTEGER, sheet_primary_done_after INTEGER,
  sheet_done_before INTEGER, sheet_done_after INTEGER,
  sheet_results_before INTEGER, sheet_results_after INTEGER,
  sheet_rcts INTEGER,
  sheet_rct_primary_done_before INTEGER, sheet_rct_primary_done_after INTEGER,
  sheet_rct_done_before INTEGER, sheet_rct_done_after INTEGER,
  sheet_rct_results_before INTEGER, sheet_rct_results_after INTEGER,

  -- from FDA (ingest/fda.py)
  application_number TEXT,      -- NDA208261, BLA761269
  application_type TEXT,        -- NDA or BLA
  sponsor TEXT,
  fda_approval_date TEXT,       -- the original approval's date in FDA's records
  receipt_date TEXT,            -- when FDA received the application (FDA's list, to 2022)
  review_priority TEXT,         -- PRIORITY or STANDARD (openFDA)
  submission_class TEXT,        -- e.g. Type 1 - New Molecular Entity
  orphan TEXT,                  -- Yes / No, the next seven from FDA's list (to 2022)
  accelerated_approval TEXT,
  breakthrough TEXT,
  fast_track TEXT,
  qidp TEXT,                    -- qualified infectious disease product
  prv_issued TEXT,              -- a priority review voucher was issued with this approval
  prv_redeemed TEXT,            -- a voucher was spent on this review
  fda_match TEXT,               -- how the application was found, or why it was not
  boxed_at_approval INTEGER,    -- 0 / 1: the label FDA approved with the original application carries a boxed warning (ingest/boxed.py)
  boxed_warning_about TEXT,     -- that warning's heading in the label

  -- from clinicaltrials.gov (ingest/trials.py)
  trial_search TEXT,            -- the search that was run
  trials_found INTEGER
);
CREATE INDEX IF NOT EXISTS drugs_year ON drugs(approval_year);
CREATE INDEX IF NOT EXISTS drugs_application ON drugs(application_number);

-- FDA's own list of every new molecular entity and new biologic approved since 1985 (the years before 2016 are
-- the baseline to compare with)
CREATE TABLE IF NOT EXISTS fda_approvals (
  id INTEGER PRIMARY KEY,
  name TEXT, active_ingredient TEXT, applicant TEXT,
  application_type TEXT,        -- NDA or BLA
  application_number TEXT,      -- digits only, as FDA's list gives it
  application_number_2 TEXT, application_number_3 TEXT,
  dosage_form TEXT, route TEXT,
  receipt_date TEXT, approval_date TEXT, approval_year INTEGER,
  indication_short TEXT, approved_use TEXT,
  review_designation TEXT,      -- Priority or Standard
  orphan TEXT, accelerated_approval TEXT, breakthrough TEXT, fast_track TEXT, qidp TEXT,
  prv_issued TEXT, prv_redeemed TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS fda_approvals_year ON fda_approvals(approval_year);
CREATE INDEX IF NOT EXISTS fda_approvals_number ON fda_approvals(application_number);

-- FDA's application records (openFDA drugs@FDA) for the drugs above: the application, everything submitted under
-- it since (supplements: new uses, label changes), and the documents FDA posted
CREATE TABLE IF NOT EXISTS applications (
  application_number TEXT PRIMARY KEY,
  drug_id TEXT REFERENCES drugs(id),
  sponsor TEXT,
  brand_names TEXT, generic_names TEXT, substance_names TEXT,   -- separated by "; "
  products TEXT                 -- JSON, as openFDA gives it: strengths, forms, routes, marketing status
);
CREATE TABLE IF NOT EXISTS submissions (
  application_number TEXT NOT NULL REFERENCES applications(application_number),
  submission_type TEXT NOT NULL,    -- ORIG (the original approval) or SUPPL
  submission_number TEXT NOT NULL,
  status TEXT,                      -- AP approved, TA tentative approval
  status_date TEXT,                 -- ISO date
  review_priority TEXT,
  class_code TEXT,                  -- EFFICACY, LABELING, MANUF (CMC), TYPE 1 ...
  class_description TEXT,
  PRIMARY KEY (application_number, submission_type, submission_number)
);
CREATE INDEX IF NOT EXISTS submissions_date ON submissions(status_date);
CREATE TABLE IF NOT EXISTS application_docs (
  id TEXT PRIMARY KEY,              -- openFDA's id
  application_number TEXT NOT NULL,
  submission_type TEXT, submission_number TEXT,
  doc_type TEXT,                    -- Letter, Label, Review, Summary Review ...
  url TEXT,
  doc_date TEXT
);
CREATE INDEX IF NOT EXISTS application_docs_app ON application_docs(application_number);

-- trials registered on clinicaltrials.gov
CREATE TABLE IF NOT EXISTS trials (
  nct_id TEXT PRIMARY KEY,
  title TEXT, official_title TEXT, acronym TEXT,
  status TEXT,                      -- COMPLETED, RECRUITING, TERMINATED ...
  why_stopped TEXT,
  study_type TEXT,                  -- INTERVENTIONAL, OBSERVATIONAL, EXPANDED_ACCESS
  phases TEXT,                      -- PHASE3, PHASE2|PHASE3 ...
  allocation TEXT,                  -- RANDOMIZED, NON_RANDOMIZED, NA
  intervention_model TEXT, masking TEXT, primary_purpose TEXT,
  enrollment INTEGER, enrollment_type TEXT,   -- ACTUAL or ESTIMATED
  sponsor TEXT, sponsor_class TEXT,           -- INDUSTRY, NIH, OTHER ...
  collaborators TEXT,
  start_date TEXT, primary_completion_date TEXT, completion_date TEXT,
  first_posted TEXT, results_first_posted TEXT, last_update_posted TEXT,
  has_results INTEGER,
  conditions TEXT, interventions TEXT,        -- separated by " | "
  primary_outcomes TEXT, secondary_outcomes TEXT,
  brief_summary TEXT,
  fetched_at TEXT
);
CREATE INDEX IF NOT EXISTS trials_primary_done ON trials(primary_completion_date);
-- the whole record as clinicaltrials.gov gives it (JSON), and the posted results where there are any
CREATE TABLE IF NOT EXISTS trial_records (nct_id TEXT PRIMARY KEY REFERENCES trials(nct_id), record TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trial_results (nct_id TEXT PRIMARY KEY REFERENCES trials(nct_id), results TEXT NOT NULL);
-- which trials belong to which drug, and how each was found
CREATE TABLE IF NOT EXISTS drug_trials (
  drug_id TEXT NOT NULL REFERENCES drugs(id),
  nct_id TEXT NOT NULL,
  in_sheet INTEGER DEFAULT 0,       -- 1 when the sheet names this trial on the drug's row
  in_search INTEGER DEFAULT 0,      -- 1 when the search for the drug on clinicaltrials.gov returned it
  PRIMARY KEY (drug_id, nct_id)
);
CREATE INDEX IF NOT EXISTS drug_trials_nct ON drug_trials(nct_id);

-- FDA's documents on each approval (the approval letter, the label, the reviews), page by page
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,              -- <application number>-<file name>: nda208261-208261orig1s000sumr
  drug_id TEXT REFERENCES drugs(id),
  application_number TEXT,
  title TEXT NOT NULL,              -- Zepatier: Summary Review
  doc_type TEXT,                    -- approval letter, label, summary review, clinical review, statistical review ...
  doc_date TEXT,
  source_url TEXT,                  -- the PDF on FDA's site (the file itself is not kept here)
  pages INTEGER,
  added_at TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS documents_drug ON documents(drug_id);
CREATE INDEX IF NOT EXISTS documents_type ON documents(doc_type);
CREATE TABLE IF NOT EXISTS pages (
  document_id TEXT NOT NULL REFERENCES documents(id),
  page INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (document_id, page)
);
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
  document_id UNINDEXED, page UNINDEXED, text,
  content='pages', content_rowid='rowid', tokenize='porter unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS pages_ai AFTER INSERT ON pages BEGIN
  INSERT INTO pages_fts (rowid, document_id, page, text) VALUES (new.rowid, new.document_id, new.page, new.text);
END;
CREATE TRIGGER IF NOT EXISTS pages_ad AFTER DELETE ON pages BEGIN
  INSERT INTO pages_fts (pages_fts, rowid, document_id, page, text) VALUES ('delete', old.rowid, old.document_id, old.page, old.text);
END;
CREATE TRIGGER IF NOT EXISTS pages_au AFTER UPDATE ON pages BEGIN
  INSERT INTO pages_fts (pages_fts, rowid, document_id, page, text) VALUES ('delete', old.rowid, old.document_id, old.page, old.text);
  INSERT INTO pages_fts (rowid, document_id, page, text) VALUES (new.rowid, new.document_id, new.page, new.text);
END;
-- every file the documents loader asked FDA for, so a second run skips what is done or does not exist
CREATE TABLE IF NOT EXISTS document_fetches (
  url TEXT PRIMARY KEY,
  drug_id TEXT,
  status TEXT,                      -- added, missing (FDA has no such file), failed
  note TEXT,
  at TEXT
);

-- each trial of each drug, timed against the drug's approval
CREATE VIEW IF NOT EXISTS drug_trial_timing AS
SELECT dt.drug_id, d.name AS drug, d.approval_date, t.nct_id, t.title, t.phases, t.study_type, t.allocation,
       t.enrollment, t.status, t.sponsor_class, dt.in_sheet, dt.in_search,
       t.start_date, t.primary_completion_date, t.completion_date, t.results_first_posted,
       CASE WHEN t.start_date IS NULL THEN NULL WHEN t.start_date <= d.approval_date THEN 1 ELSE 0 END AS started_before_approval,
       CASE WHEN t.primary_completion_date IS NULL THEN NULL WHEN t.primary_completion_date <= d.approval_date THEN 1 ELSE 0 END AS primary_done_before_approval,
       CASE WHEN t.results_first_posted IS NULL THEN NULL WHEN t.results_first_posted <= d.approval_date THEN 1 ELSE 0 END AS results_before_approval
FROM drug_trials dt JOIN drugs d ON d.id = dt.drug_id JOIN trials t ON t.nct_id = dt.nct_id;

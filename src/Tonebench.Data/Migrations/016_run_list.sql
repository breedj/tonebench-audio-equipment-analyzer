-- The run list: which of a project's measurements the "Run list" dialog runs, and the wiring setup
-- each was given. NULL is "not in the list"; otherwise a small JSON document, {"wiring": null} for
-- the proposed setup or {"wiring": "<setup id>"} for one the user chose (web/src/wiring/setups.ts).
--
-- On the measurement's own row rather than in a list of ids anywhere else: SQLite hands a freed
-- rowid out again, so a list of type ids kept beside the rows could come to name a different
-- measurement, where a column dies with its row. Not carried by an export or by Save As without
-- results (ProjectTransferRepository lists it as not copied), so a copy starts with an empty list.
ALTER TABLE measurement_type ADD COLUMN run_list_json TEXT;

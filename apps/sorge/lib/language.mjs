// Which documents are not in English. The ingest notes say so in their first words ("In German.", "In German;",
// "In Russian."); the one French NATO communiqué says "In French" further on. An SQL expression on documents d.
export const LANG_SQL = `CASE WHEN d.notes LIKE 'In German%' THEN 'German' WHEN d.notes LIKE 'In Russian%' THEN 'Russian'
  WHEN d.notes LIKE '%In French%' THEN 'French' END`

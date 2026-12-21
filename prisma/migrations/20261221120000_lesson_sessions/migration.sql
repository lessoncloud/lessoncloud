-- A lesson created in conversation keeps its state (brief, chosen models, attached sources, outline,
-- the turns so far) on its thread, so the teacher can find it in history and carry on later.
ALTER TABLE learning_threads ADD COLUMN lesson_session jsonb;

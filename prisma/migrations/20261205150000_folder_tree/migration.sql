ALTER TABLE learning_folders ADD COLUMN parent_id UUID REFERENCES learning_folders(id) ON DELETE SET NULL;
CREATE INDEX learning_folders_parent_id_idx ON learning_folders(parent_id);
ALTER TABLE learning_folders ADD CONSTRAINT folder_not_own_parent CHECK(parent_id IS NULL OR parent_id <> id);

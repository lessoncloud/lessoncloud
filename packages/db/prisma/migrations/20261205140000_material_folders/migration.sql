CREATE TABLE learning_folder_items (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  folder_id UUID NOT NULL REFERENCES learning_folders(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES lesson_plans(id) ON DELETE CASCADE,
  source_id UUID REFERENCES learning_sources(id) ON DELETE CASCADE,
  CONSTRAINT folder_item_one_target CHECK (num_nonnulls(plan_id, source_id) = 1),
  UNIQUE(folder_id, plan_id),
  UNIQUE(folder_id, source_id)
);
CREATE INDEX learning_folder_items_tenant_folder_idx ON learning_folder_items(tenant_id, folder_id);
ALTER TABLE learning_folder_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_folder_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON learning_folder_items USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid) WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON learning_folder_items TO void_app;

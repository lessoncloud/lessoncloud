ALTER TABLE learning_folders ADD COLUMN scope varchar(10) NOT NULL DEFAULT 'all';
ALTER TABLE learning_folders ADD CONSTRAINT learning_folders_scope_check CHECK (scope IN ('all','lesson','source','model'));
-- Preserve mixed legacy projects. Classify homogeneous trees without splitting
-- memberships or moving conversations; empty legacy trees belong to lessons.
WITH RECURSIVE tree AS (
 SELECT id AS root,id FROM learning_folders WHERE parent_id IS NULL
 UNION ALL SELECT t.root,f.id FROM learning_folders f JOIN tree t ON f.parent_id=t.id
), kinds AS (
 SELECT t.root, CASE WHEN i.plan_id IS NOT NULL THEN 'lesson' WHEN s.mime='model/gltf-binary' THEN 'model' ELSE 'source' END AS kind
 FROM tree t JOIN learning_folder_items i ON i.folder_id=t.id LEFT JOIN learning_sources s ON s.id=i.source_id
 UNION ALL SELECT t.root,'lesson' FROM tree t JOIN learning_threads c ON c.folder_id=t.id
), roots AS (
 SELECT t.root, CASE WHEN count(DISTINCT k.kind)=0 THEN 'lesson' WHEN count(DISTINCT k.kind)=1 THEN min(k.kind) ELSE 'all' END AS scope
 FROM (SELECT DISTINCT root FROM tree) t LEFT JOIN kinds k ON k.root=t.root GROUP BY t.root
)
UPDATE learning_folders f SET scope=r.scope FROM tree t JOIN roots r ON r.root=t.root WHERE f.id=t.id;

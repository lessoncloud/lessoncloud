CREATE TABLE voice_sessions (
 id UUID PRIMARY KEY, tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 release_tenant_id UUID NOT NULL, release_id UUID NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'active', expires_at TIMESTAMP(3) NOT NULL,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX voice_sessions_tenant_id_owner_id_status_expires_at_idx ON voice_sessions(tenant_id,owner_id,status,expires_at);
CREATE TABLE voice_usage (
 id UUID PRIMARY KEY, tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 session_id UUID NOT NULL REFERENCES voice_sessions(id) ON DELETE CASCADE,
 kind VARCHAR(12) NOT NULL, status VARCHAR(20) NOT NULL,
 provider VARCHAR(40) NOT NULL, model VARCHAR(80) NOT NULL,
 request_id VARCHAR(150), audio_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
 characters INTEGER NOT NULL DEFAULT 0,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX voice_usage_tenant_id_owner_id_created_at_idx ON voice_usage(tenant_id,owner_id,created_at);
CREATE TABLE voice_narrations (
 id UUID PRIMARY KEY, tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 release_id UUID NOT NULL REFERENCES lesson_plan_releases(id) ON DELETE CASCADE,
 section_id VARCHAR(120) NOT NULL, content_hash VARCHAR(64) NOT NULL,
 language_code VARCHAR(10) NOT NULL, audio BYTEA NOT NULL,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(tenant_id,release_id,section_id,content_hash,language_code)
);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['voice_sessions','voice_usage','voice_narrations'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
 EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_setting(''app.current_tenant_id'', true)::uuid) WITH CHECK (tenant_id = current_setting(''app.current_tenant_id'', true)::uuid)', t);
 EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO void_app', t);
END LOOP; END $$;

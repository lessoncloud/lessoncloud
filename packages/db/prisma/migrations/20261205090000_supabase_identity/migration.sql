-- Provider identity binding is per application membership; email alone never links accounts.
ALTER TABLE "users" ADD COLUMN "supabase_id" UUID;
CREATE INDEX "users_supabase_id_idx" ON "users"("supabase_id");

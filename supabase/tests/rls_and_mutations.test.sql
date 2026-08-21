begin;

-- Run this file with two authenticated JWT contexts in the Supabase test runner.
-- Assertions to keep covered:
-- 1. user A can only select their own active rows.
-- 2. user B cannot infer, update, or archive user A's row through the RPC.
-- 3. submitting the same mutation_id twice returns the original result once.
-- 4. a stale expectedVersion returns status=conflict and preserves the canonical row.
-- 5. archive is a soft delete and an old upsert cannot silently restore it.

rollback;

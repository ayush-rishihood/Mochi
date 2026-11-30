-- Migration 004: Privacy-Conscious Local-Only Chat & Production Cloud Persistence

-- Ensure google_picture_url exists on profiles for Google OAuth
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS google_picture_url TEXT DEFAULT '';

-- Drop cloud chat tables so private & community conversations are NEVER stored in the cloud database.
-- Conversations are relayed in real time via SSE and persisted locally on each user's device in IndexedDB.
DROP TABLE IF EXISTS private_messages CASCADE;
DROP TABLE IF EXISTS conversations CASCADE;
DROP TABLE IF EXISTS community_messages CASCADE;

-- Ensure service_role has full privileges on all public schema tables, sequences, and functions
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;


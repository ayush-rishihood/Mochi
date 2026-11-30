-- Migration 003: Communities, Memberships, Roles, Invitations, Moderation & Audit Fixes

-- 1. Communities
CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(name) >= 2 AND char_length(name) <= 80),
  slug TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  category TEXT NOT NULL DEFAULT 'General',
  avatar_id TEXT NOT NULL DEFAULT 'avatar-01',
  avatar_url TEXT NOT NULL DEFAULT '/avatars/avatar-01.svg',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_communities_visibility ON communities (visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_communities_category ON communities (category);
CREATE INDEX IF NOT EXISTS idx_communities_owner ON communities (owner_id);

DROP TRIGGER IF EXISTS trg_communities_updated_at ON communities;
CREATE TRIGGER trg_communities_updated_at
  BEFORE UPDATE ON communities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Community Memberships & Roles
CREATE TABLE IF NOT EXISTS community_memberships (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_comm_memberships_community ON community_memberships (community_id, role);
CREATE INDEX IF NOT EXISTS idx_comm_memberships_user ON community_memberships (user_id);

-- 3. Community Invitations
CREATE TABLE IF NOT EXISTS community_invitations (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  invited_user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses >= 1),
  uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_invitations_code ON community_invitations (code);
CREATE INDEX IF NOT EXISTS idx_comm_invitations_comm ON community_invitations (community_id);

-- 4. Link community_messages to communities & support moderation soft-delete
ALTER TABLE community_messages
  ADD COLUMN IF NOT EXISTS community_id TEXT REFERENCES communities(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by TEXT REFERENCES profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_community_messages_comm ON community_messages (community_id, created_at DESC);

-- 5. Extend moderation_reports for community moderation workflow
ALTER TABLE moderation_reports
  ADD COLUMN IF NOT EXISTS community_id TEXT REFERENCES communities(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS resolved_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolution_note TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_moderation_reports_comm ON moderation_reports (community_id, status);

-- 6. Extend user_preferences for notifications
ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- 7. Row-Level Security (RLS) Policies
ALTER TABLE communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_invitations ENABLE ROW LEVEL SECURITY;

-- Public communities are readable by any authenticated user; private only by members
CREATE POLICY "Communities read public or member" ON communities
  FOR SELECT USING (
    visibility = 'public' OR
    owner_id = auth.uid()::text OR
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = id AND m.user_id = auth.uid()::text
    )
  );

CREATE POLICY "Communities authenticated insert" ON communities
  FOR INSERT WITH CHECK (auth.uid()::text = owner_id);

CREATE POLICY "Communities owner or admin update" ON communities
  FOR UPDATE USING (
    owner_id = auth.uid()::text OR
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = id AND m.user_id = auth.uid()::text AND m.role IN ('owner', 'admin')
    )
  );

CREATE POLICY "Communities owner delete" ON communities
  FOR DELETE USING (owner_id = auth.uid()::text);

-- Memberships: readable by community members (or for public communities)
CREATE POLICY "Memberships read" ON community_memberships
  FOR SELECT USING (
    user_id = auth.uid()::text OR
    EXISTS (
      SELECT 1 FROM communities c
      WHERE c.id = community_id AND (
        c.visibility = 'public' OR
        EXISTS (SELECT 1 FROM community_memberships m2 WHERE m2.community_id = c.id AND m2.user_id = auth.uid()::text)
      )
    )
  );

-- Users can join public communities as 'member'
CREATE POLICY "Memberships self join public" ON community_memberships
  FOR INSERT WITH CHECK (
    auth.uid()::text = user_id AND
    role = 'member' AND
    EXISTS (SELECT 1 FROM communities c WHERE c.id = community_id AND c.visibility = 'public')
  );

-- Owners/admins can update roles; owners/admins/moderators can remove members; users can leave
CREATE POLICY "Memberships owner/admin update" ON community_memberships
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = community_id AND m.user_id = auth.uid()::text AND m.role IN ('owner', 'admin')
    )
  );

CREATE POLICY "Memberships self leave or mod remove" ON community_memberships
  FOR DELETE USING (
    user_id = auth.uid()::text OR
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = community_id AND m.user_id = auth.uid()::text AND m.role IN ('owner', 'admin', 'moderator')
    )
  );

-- Invitations: readable by community owner/admin or invited user
CREATE POLICY "Invitations read" ON community_invitations
  FOR SELECT USING (
    invited_user_id = auth.uid()::text OR
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = community_id AND m.user_id = auth.uid()::text AND m.role IN ('owner', 'admin')
    )
  );

CREATE POLICY "Invitations owner/admin manage" ON community_invitations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = community_id AND m.user_id = auth.uid()::text AND m.role IN ('owner', 'admin')
    )
  );

-- Update community_messages RLS: members only for private, authenticated for public; moderators can delete
DROP POLICY IF EXISTS "Community messages authenticated read" ON community_messages;
DROP POLICY IF EXISTS "Community messages owner insert" ON community_messages;

CREATE POLICY "Community messages member or public read" ON community_messages
  FOR SELECT USING (
    deleted_at IS NULL AND (
      community_id IS NULL OR
      EXISTS (
        SELECT 1 FROM communities c
        WHERE c.id = community_id AND (
          c.visibility = 'public' OR
          EXISTS (SELECT 1 FROM community_memberships m WHERE m.community_id = c.id AND m.user_id = auth.uid()::text)
        )
      )
    )
  );

CREATE POLICY "Community messages member insert" ON community_messages
  FOR INSERT WITH CHECK (
    auth.uid()::text = user_id AND
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = community_id AND m.user_id = auth.uid()::text
    )
  );

CREATE POLICY "Community messages author or mod update/delete" ON community_messages
  FOR UPDATE USING (
    auth.uid()::text = user_id OR
    EXISTS (
      SELECT 1 FROM community_memberships m
      WHERE m.community_id = community_id AND m.user_id = auth.uid()::text AND m.role IN ('owner', 'admin', 'moderator')
    )
  );

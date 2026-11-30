-- Migration 002: Google-Only Auth, Japanese Avatars, Friend Requests, Private Chat, Community & Moderation

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS avatar_id TEXT DEFAULT 'avatar-01',
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_profiles_google_sub ON profiles (google_sub);

-- Friend Requests (replaces instant friendship toggle)
CREATE TABLE IF NOT EXISTS friend_requests (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_friend_requests_recipient ON friend_requests (recipient_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_requests_sender ON friend_requests (sender_id, status);

-- Private 1-to-1 Conversations
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_a_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  user_b_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_a_id, user_b_id),
  CHECK (user_a_id < user_b_id)
);

CREATE TABLE IF NOT EXISTS private_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) >= 1 AND char_length(body) <= 1000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_private_messages_conv ON private_messages (conversation_id, created_at DESC);

-- Shared Community Chat (extensible with room_id)
CREATE TABLE IF NOT EXISTS community_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL DEFAULT 'main',
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) >= 1 AND char_length(body) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_messages_room ON community_messages (room_id, created_at DESC);

-- User Blocks & Moderation Reports
CREATE TABLE IF NOT EXISTS user_blocks (
  id TEXT PRIMARY KEY,
  blocker_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS moderation_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  target_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  message_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('private_chat', 'community', 'profile')),
  reason TEXT NOT NULL CHECK (char_length(reason) >= 3 AND char_length(reason) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS Policies
ALTER TABLE friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE moderation_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Friend requests participant read" ON friend_requests
  FOR SELECT USING (auth.uid()::text = sender_id OR auth.uid()::text = recipient_id);
CREATE POLICY "Friend requests sender insert" ON friend_requests
  FOR INSERT WITH CHECK (auth.uid()::text = sender_id);
CREATE POLICY "Friend requests participant update" ON friend_requests
  FOR UPDATE USING (auth.uid()::text = sender_id OR auth.uid()::text = recipient_id);

CREATE POLICY "Conversations participant only" ON conversations
  FOR ALL USING (auth.uid()::text = user_a_id OR auth.uid()::text = user_b_id);

CREATE POLICY "Private messages participant only" ON private_messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = conversation_id AND (c.user_a_id = auth.uid()::text OR c.user_b_id = auth.uid()::text)
    )
  );
CREATE POLICY "Private messages sender insert" ON private_messages
  FOR INSERT WITH CHECK (
    auth.uid()::text = sender_id AND
    EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = conversation_id AND (c.user_a_id = auth.uid()::text OR c.user_b_id = auth.uid()::text)
    )
  );

CREATE POLICY "Community messages authenticated read" ON community_messages
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Community messages owner insert" ON community_messages
  FOR INSERT WITH CHECK (auth.uid()::text = user_id);

CREATE POLICY "Blocks owner all" ON user_blocks FOR ALL USING (auth.uid()::text = blocker_id);
CREATE POLICY "Reports reporter insert" ON moderation_reports FOR INSERT WITH CHECK (auth.uid()::text = reporter_id);
CREATE POLICY "Reports reporter read" ON moderation_reports FOR SELECT USING (auth.uid()::text = reporter_id);

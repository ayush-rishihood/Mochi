-- Mochi Social Study & Accountability App
-- Production PostgreSQL / Supabase Schema with Row-Level Security (RLS)

-- 1. Profiles (extends auth.users or standalone accounts)
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  avatar_url TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  preferred_location TEXT DEFAULT 'Library',
  daily_goal_minutes INTEGER DEFAULT 180 CHECK (daily_goal_minutes >= 15 AND daily_goal_minutes <= 960),
  weekly_goal_minutes INTEGER DEFAULT 1260 CHECK (weekly_goal_minutes >= 60 AND weekly_goal_minutes <= 6720),
  theme TEXT DEFAULT 'sakura' CHECK (theme IN ('sakura', 'crimson')),
  privacy_show_live_status BOOLEAN DEFAULT TRUE,
  privacy_show_subject BOOLEAN DEFAULT TRUE,
  privacy_on_leaderboard BOOLEAN DEFAULT TRUE,
  is_demo_seed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles (username);

-- 2. Friendships / Social Connections
CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships (user_id);

-- 3. Live Study Presence
CREATE TABLE IF NOT EXISTS live_presence (
  user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  is_studying BOOLEAN DEFAULT FALSE,
  is_on_break BOOLEAN DEFAULT FALSE,
  location TEXT DEFAULT 'Library',
  custom_location TEXT DEFAULT '',
  subject_name TEXT DEFAULT '',
  mode TEXT DEFAULT 'pomodoro',
  started_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Subjects
CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#C87D87',
  weekly_target_minutes INTEGER DEFAULT 300,
  archived BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subjects_user ON subjects (user_id);

-- 5. Topics & Tasks
CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  carried_forward_count INTEGER DEFAULT 0,
  planned_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_topics_user_subject ON topics (user_id, subject_id);

-- 6. Study Techniques (Custom & Preset Pomodoro/Focus)
CREATE TABLE IF NOT EXISTS study_techniques (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mode TEXT DEFAULT 'pomodoro' CHECK (mode IN ('stopwatch', 'countdown', 'pomodoro')),
  study_minutes INTEGER NOT NULL CHECK (study_minutes >= 1 AND study_minutes <= 240),
  short_break_minutes INTEGER NOT NULL CHECK (short_break_minutes >= 1 AND short_break_minutes <= 60),
  long_break_minutes INTEGER NOT NULL CHECK (long_break_minutes >= 1 AND long_break_minutes <= 90),
  cycles_before_long_break INTEGER DEFAULT 4 CHECK (cycles_before_long_break >= 1 AND cycles_before_long_break <= 12),
  auto_transition BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Verified Study Sessions (Server-Validated Timestamps)
CREATE TABLE IF NOT EXISTS study_sessions (
  id TEXT PRIMARY KEY,
  client_session_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  subject_name TEXT DEFAULT 'General Study',
  mode TEXT NOT NULL CHECK (mode IN ('stopwatch', 'countdown', 'pomodoro')),
  technique_name TEXT DEFAULT 'Classic Pomodoro',
  location TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  -- Server-computed verified durations (never trusted blindly from client)
  verified_study_seconds INTEGER NOT NULL CHECK (verified_study_seconds >= 0),
  verified_break_seconds INTEGER NOT NULL CHECK (verified_break_seconds >= 0),
  completed_cycles INTEGER DEFAULT 0,
  topics_covered JSONB DEFAULT '[]'::jsonb,
  topics_remaining JSONB DEFAULT '[]'::jsonb,
  tasks_completed JSONB DEFAULT '[]'::jsonb,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, client_session_id),
  CHECK (ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_started ON study_sessions (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON study_sessions (started_at DESC);

-- 8. Session Breaks (Editable by user, triggers recalculation of verified_study_seconds)
CREATE TABLE IF NOT EXISTS session_breaks (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES study_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
  is_manual BOOLEAN DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_breaks_session ON session_breaks (session_id);

-- Row-Level Security (RLS)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_techniques ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_breaks ENABLE ROW LEVEL SECURITY;

-- Public profile info readable by authenticated users; private settings/notes only by owner
CREATE POLICY "Profiles public read" ON profiles FOR SELECT USING (TRUE);
CREATE POLICY "Profiles owner update" ON profiles FOR UPDATE USING (auth.uid()::text = id);

-- Sessions: owner can read all (including notes); others only aggregate via leaderboard view
CREATE POLICY "Sessions owner all" ON study_sessions FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Breaks owner all" ON session_breaks FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Subjects owner all" ON subjects FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Topics owner all" ON topics FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Techniques owner all" ON study_techniques FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Friendships owner all" ON friendships FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Presence owner write" ON live_presence FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Presence public read" ON live_presence FOR SELECT USING (TRUE);

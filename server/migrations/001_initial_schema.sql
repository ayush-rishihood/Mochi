-- Mochi Social Study & Accountability App
-- Migration 001: Complete Relational PostgreSQL / Supabase Schema with RLS

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger function for updated_at timestamps
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Users & Profiles
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL CHECK (char_length(username) >= 3 AND char_length(username) <= 32),
  display_name TEXT NOT NULL CHECK (char_length(display_name) >= 1 AND char_length(display_name) <= 60),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  avatar_url TEXT DEFAULT '',
  bio TEXT DEFAULT '' CHECK (char_length(bio) <= 500),
  preferred_location TEXT DEFAULT 'Library',
  daily_goal_minutes INTEGER DEFAULT 180 CHECK (daily_goal_minutes >= 15 AND daily_goal_minutes <= 960),
  weekly_goal_minutes INTEGER DEFAULT 1260 CHECK (weekly_goal_minutes >= 60 AND weekly_goal_minutes <= 6720),
  is_demo_seed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles (username);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles (email);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. User Preferences & Themes
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'sakura' CHECK (theme IN ('sakura', 'crimson')),
  privacy_show_live_status BOOLEAN NOT NULL DEFAULT TRUE,
  privacy_show_subject BOOLEAN NOT NULL DEFAULT TRUE,
  privacy_on_leaderboard BOOLEAN NOT NULL DEFAULT TRUE,
  sound_master_volume NUMERIC(3, 2) NOT NULL DEFAULT 0.65 CHECK (sound_master_volume >= 0 AND sound_master_volume <= 1),
  sound_tracks JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_timer_mode TEXT NOT NULL DEFAULT 'pomodoro' CHECK (default_timer_mode IN ('stopwatch', 'countdown', 'pomodoro')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON user_preferences
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Friendships / Social Connections
CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships (user_id);
CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships (friend_id);

-- 4. Study Locations & Live Presence
CREATE TABLE IF NOT EXISTS live_presence (
  user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  is_studying BOOLEAN NOT NULL DEFAULT FALSE,
  is_on_break BOOLEAN NOT NULL DEFAULT FALSE,
  location TEXT NOT NULL DEFAULT 'Library',
  custom_location TEXT DEFAULT '',
  subject_name TEXT DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'pomodoro' CHECK (mode IN ('stopwatch', 'countdown', 'pomodoro')),
  started_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_presence_active ON live_presence (is_studying, updated_at DESC);

-- 5. Subjects
CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 80),
  color TEXT NOT NULL DEFAULT '#C87D87',
  weekly_target_minutes INTEGER NOT NULL DEFAULT 300 CHECK (weekly_target_minutes >= 15 AND weekly_target_minutes <= 4800),
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subjects_user ON subjects (user_id);

-- 6. Topics, Covered Material, Tasks & Goals
CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) >= 1 AND char_length(title) <= 200),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  carried_forward_count INTEGER NOT NULL DEFAULT 0 CHECK (carried_forward_count >= 0),
  planned_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_topics_user_subject ON topics (user_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_topics_planned_date ON topics (user_id, planned_date);

-- 7. Pomodoro & Study Technique Configurations
CREATE TABLE IF NOT EXISTS study_techniques (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 80),
  mode TEXT NOT NULL DEFAULT 'pomodoro' CHECK (mode IN ('stopwatch', 'countdown', 'pomodoro')),
  study_minutes INTEGER NOT NULL CHECK (study_minutes >= 1 AND study_minutes <= 240),
  short_break_minutes INTEGER NOT NULL CHECK (short_break_minutes >= 1 AND short_break_minutes <= 60),
  long_break_minutes INTEGER NOT NULL CHECK (long_break_minutes >= 1 AND long_break_minutes <= 90),
  cycles_before_long_break INTEGER NOT NULL DEFAULT 4 CHECK (cycles_before_long_break >= 1 AND cycles_before_long_break <= 12),
  auto_transition BOOLEAN NOT NULL DEFAULT TRUE,
  is_preset BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_techniques_user ON study_techniques (user_id);

-- 8. Verified Study Sessions (Server-Validated Timestamps)
CREATE TABLE IF NOT EXISTS study_sessions (
  id TEXT PRIMARY KEY,
  client_session_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  subject_name TEXT NOT NULL DEFAULT 'General Study',
  mode TEXT NOT NULL CHECK (mode IN ('stopwatch', 'countdown', 'pomodoro')),
  technique_name TEXT NOT NULL DEFAULT 'Classic Pomodoro',
  location TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  gross_active_seconds INTEGER NOT NULL CHECK (gross_active_seconds >= 0 AND gross_active_seconds <= 57600),
  initial_verified_study_seconds INTEGER NOT NULL CHECK (initial_verified_study_seconds >= 0 AND initial_verified_study_seconds <= 57600),
  verified_study_seconds INTEGER NOT NULL CHECK (verified_study_seconds >= 0 AND verified_study_seconds <= initial_verified_study_seconds),
  verified_break_seconds INTEGER NOT NULL CHECK (verified_break_seconds >= 0 AND verified_break_seconds <= 57600),
  completed_cycles INTEGER NOT NULL DEFAULT 0 CHECK (completed_cycles >= 0),
  topics_covered JSONB NOT NULL DEFAULT '[]'::jsonb,
  topics_remaining JSONB NOT NULL DEFAULT '[]'::jsonb,
  tasks_completed JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, client_session_id),
  CHECK (ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_started ON study_sessions (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON study_sessions (started_at DESC);

-- 9. Study Breaks (Editable by user, never inflates verified_study_seconds)
CREATE TABLE IF NOT EXISTS session_breaks (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES study_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0 AND duration_seconds <= 57600),
  is_manual BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_breaks_session ON session_breaks (session_id);

-- 10. Study Streaks
CREATE TABLE IF NOT EXISTS study_streaks (
  user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak INTEGER NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  last_study_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Daily & Weekly Statistics
CREATE TABLE IF NOT EXISTS daily_statistics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  study_date DATE NOT NULL,
  verified_study_seconds INTEGER NOT NULL DEFAULT 0 CHECK (verified_study_seconds >= 0),
  verified_break_seconds INTEGER NOT NULL DEFAULT 0 CHECK (verified_break_seconds >= 0),
  session_count INTEGER NOT NULL DEFAULT 0 CHECK (session_count >= 0),
  completed_cycles INTEGER NOT NULL DEFAULT 0 CHECK (completed_cycles >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, study_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_stats_user_date ON daily_statistics (user_id, study_date DESC);

CREATE TABLE IF NOT EXISTS weekly_statistics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL, -- Always Monday
  verified_study_seconds INTEGER NOT NULL DEFAULT 0 CHECK (verified_study_seconds >= 0),
  verified_break_seconds INTEGER NOT NULL DEFAULT 0 CHECK (verified_break_seconds >= 0),
  session_count INTEGER NOT NULL DEFAULT 0 CHECK (session_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, week_start_date)
);

CREATE INDEX IF NOT EXISTS idx_weekly_stats_week_rank ON weekly_statistics (week_start_date, verified_study_seconds DESC);

-- 12. Achievements
CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  threshold_value INTEGER NOT NULL DEFAULT 1,
  category TEXT NOT NULL DEFAULT 'milestone'
);

CREATE TABLE IF NOT EXISTS user_achievements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON user_achievements (user_id);

-- 13. Study Reminders
CREATE TABLE IF NOT EXISTS study_reminders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  reminder_time TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reminders_user ON study_reminders (user_id);

-- Leaderboard View (only verified study seconds, respects privacy)
CREATE OR REPLACE VIEW leaderboard_records AS
SELECT
  p.id AS user_id,
  p.username,
  p.display_name,
  p.avatar_url,
  p.preferred_location,
  COALESCE(ws.week_start_date, date_trunc('week', NOW())::date) AS week_start_date,
  COALESCE(ws.verified_study_seconds, 0) AS weekly_verified_seconds,
  COALESCE(st.current_streak, 0) AS current_streak
FROM profiles p
LEFT JOIN user_preferences up ON up.user_id = p.id
LEFT JOIN weekly_statistics ws ON ws.user_id = p.id AND ws.week_start_date = date_trunc('week', NOW())::date
LEFT JOIN study_streaks st ON st.user_id = p.id
WHERE COALESCE(up.privacy_on_leaderboard, TRUE) = TRUE;

-- Row-Level Security (RLS)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_techniques ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_breaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_streaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_statistics ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_statistics ENABLE ROW LEVEL SECURITY;
ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_reminders ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Profiles public read" ON profiles FOR SELECT USING (TRUE);
CREATE POLICY "Profiles owner update" ON profiles FOR UPDATE USING (auth.uid()::text = id);

CREATE POLICY "Preferences owner all" ON user_preferences FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Friendships owner all" ON friendships FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Presence public read" ON live_presence FOR SELECT USING (TRUE);
CREATE POLICY "Presence owner write" ON live_presence FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Subjects owner all" ON subjects FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Topics owner all" ON topics FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Techniques owner all" ON study_techniques FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Sessions owner all" ON study_sessions FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Breaks owner all" ON session_breaks FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Streaks public read" ON study_streaks FOR SELECT USING (TRUE);
CREATE POLICY "Streaks owner write" ON study_streaks FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Daily stats owner all" ON daily_statistics FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Weekly stats public read" ON weekly_statistics FOR SELECT USING (TRUE);
CREATE POLICY "Weekly stats owner write" ON weekly_statistics FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Achievements catalog read" ON achievements FOR SELECT USING (TRUE);
CREATE POLICY "User achievements public read" ON user_achievements FOR SELECT USING (TRUE);
CREATE POLICY "User achievements owner write" ON user_achievements FOR ALL USING (auth.uid()::text = user_id);
CREATE POLICY "Reminders owner all" ON study_reminders FOR ALL USING (auth.uid()::text = user_id);

import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { studyDb, computeUserStats } from '../services/studyDb.js';
import { supabaseClient } from '../services/supabaseClient.js';

async function runSeed() {
  const db = studyDb.read();
  console.log(`✅ Local store ready: ${db.users.length} users, ${db.sessions.length} sessions, ${db.subjects.length} subjects.`);

  if (!supabaseClient.isConfigured()) {
    console.log('ℹ️  SUPABASE_URL / SUPABASE_SERVICE_KEY not set — skipping remote Supabase seed.');
    console.log('   Local JSON store at server/data/study_db.json is already seeded and active.');
    return;
  }

  console.log('🚀 Seeding Supabase PostgreSQL tables...');
  for (const u of db.users) {
    await supabaseClient.upsert(
      'profiles',
      {
        id: u.id,
        username: u.username,
        display_name: u.displayName,
        email: u.email,
        password_hash: u.passwordHash,
        avatar_url: u.avatarUrl,
        bio: u.bio,
        preferred_location: u.preferredLocation,
        daily_goal_minutes: u.dailyGoalMinutes,
        weekly_goal_minutes: u.weeklyGoalMinutes,
        is_demo_seed: !!u.isDemoSeed,
      },
      'id'
    );

    await supabaseClient.upsert(
      'user_preferences',
      {
        user_id: u.id,
        theme: u.theme || 'sakura',
        privacy_show_live_status: u.privacy?.showLiveStatus !== false,
        privacy_show_subject: u.privacy?.showSubject !== false,
        privacy_on_leaderboard: u.privacy?.onLeaderboard !== false,
      },
      'user_id'
    );

    const stats = computeUserStats(u.id, db.sessions);
    await supabaseClient.upsert(
      'study_streaks',
      {
        user_id: u.id,
        current_streak: stats.streak,
        longest_streak: stats.streak,
      },
      'user_id'
    );
  }

  console.log('✅ Supabase seed complete.');
}

runSeed().catch((err) => {
  console.error('❌ Seed failed:', err.message);
  process.exit(1);
});

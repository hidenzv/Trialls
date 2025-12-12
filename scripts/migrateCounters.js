import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

// Load .env from project root
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const MONGO_URI = process.env.MONGO_URI;
const DATABASE_NAME = process.env.DATABASE_NAME || 'database';

if (!MONGO_URI) {
  console.error('MONGO_URI not set in .env');
  process.exit(2);
}

function extractId(raw) {
  if (!raw) return null;
  raw = String(raw).trim();
  const m = raw.match(/<#(\d+)>/);
  if (m) return m[1];
  const onlyDigits = raw.match(/^(\d{17,19})$/);
  if (onlyDigits) return onlyDigits[1];
  // try to extract first long number
  const anyDigits = raw.match(/(\d{17,19})/);
  if (anyDigits) return anyDigits[1];
  return null;
}

(async () => {
  try {
    await mongoose.connect(MONGO_URI, { dbName: DATABASE_NAME });
  }
  catch (e) {
    console.error('Failed to connect to Mongo:', e && e.message ? e.message : String(e));
    process.exit(3);
  }

  const coll = mongoose.connection.collection('guilds');
  let updated = 0;
  let skipped = 0;
  let errored = 0;

  const cursor = coll.find({});
  while (await cursor.hasNext()) {
    const doc = await cursor.next();
    try {
      const id = doc.id || doc._id?.toString();
      const counters = doc.counters || {};
      const needMember = !counters.member;
      const needVoice = !counters.voice;
      if (!needMember && !needVoice) {
        skipped++;
        continue;
      }
      const memberRaw = counters.member_raw || counters.memberRaw || null;
      const voiceRaw = counters.voice_raw || counters.voiceRaw || null;
      const memberId = needMember ? extractId(memberRaw) : null;
      const voiceId = needVoice ? extractId(voiceRaw) : null;
      const setObj = {};
      if (memberId) setObj['counters.member'] = memberId;
      if (voiceId) setObj['counters.voice'] = voiceId;
      // if we also have raw/emoji, persist them to keep consistency
      if (memberRaw && !('counters.member_raw' in counters)) setObj['counters.member_raw'] = memberRaw;
      if (voiceRaw && !('counters.voice_raw' in counters)) setObj['counters.voice_raw'] = voiceRaw;
      if (Object.keys(setObj).length === 0) {
        skipped++;
        continue;
      }
      await coll.updateOne({ _id: doc._id }, { $set: setObj });
      updated++;
      console.log(`Updated guild ${id}:`, setObj);
    }
    catch (e) {
      errored++;
      console.error('Error processing doc', doc && (doc.id || doc._id), e && e.message ? e.message : String(e));
    }
  }

  console.log(`Done. Updated=${updated} Skipped=${skipped} Errored=${errored}`);
  await mongoose.disconnect();
  process.exit(0);
})();

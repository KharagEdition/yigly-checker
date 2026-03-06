/**
 * Migration script to migrate from call-based quota to token-based quota.
 *
 * This script:
 * 1. Reads all documents from user_quotas collection
 * 2. Estimates tokens from call count (conservative: 1000 tokens/call)
 * 3. Creates corresponding user_token_quotas documents
 * 4. Preserves tier information from users collection
 *
 * Usage:
 *   ts-node scripts/migrate-to-token-quota.ts
 *
 * Or via npm:
 *   npm run migrate:token-quota
 */

import { firestoreDb } from '../src/config/firebase';

const LEGACY_QUOTAS_COLLECTION = 'user_quotas';
const USERS_COLLECTION = 'user_token_quotas';

// Conservative token estimate per call for migration
const TOKENS_PER_CALL = 1000;

interface LegacyQuotaDoc {
  [dateKey: string]: number;
}

interface MigrationResult {
  totalUsers: number;
  migratedUsers: number;
  skippedUsers: number;
  totalCallsMigrated: number;
  totalTokensMigrated: number;
  errors: Array<{ uid: string; error: string }>;
}

/**
 * Get the most recent date key from a legacy quota document.
 */
function getMostRecentDateKey(doc: LegacyQuotaDoc): string {
  const dateKeys = Object.keys(doc).filter(key => /^\d{4}-\d{2}-\d{2}$/.test(key));
  if (dateKeys.length === 0) return '';

  // Sort by date (descending) and return the most recent
  dateKeys.sort((a, b) => b.localeCompare(a));
  return dateKeys[0];
}

/**
 * Check if a date is from today or should be migrated.
 * We only migrate today's data since old quota data is less relevant.
 */
function shouldMigrateDate(dateKey: string): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return dateKey === today;
}

/**
 * Main migration function.
 */
async function migrateToTokenQuota(): Promise<MigrationResult> {
  const result: MigrationResult = {
    totalUsers: 0,
    migratedUsers: 0,
    skippedUsers: 0,
    totalCallsMigrated: 0,
    totalTokensMigrated: 0,
    errors: [],
  };

  console.log('Starting token quota migration...');
  console.log(`Reading from ${LEGACY_QUOTAS_COLLECTION} collection...`);

  try {
    // Get all legacy quota documents
    const snapshot = await firestoreDb.collection(LEGACY_QUOTAS_COLLECTION).get();
    result.totalUsers = snapshot.size;

    console.log(`Found ${result.totalUsers} users with quota data`);

    for (const doc of snapshot.docs) {
      const uid = doc.id;
      const legacyData = doc.data() as LegacyQuotaDoc;

      try {
        // Get the most recent date key (today if exists)
        const recentDateKey = getMostRecentDateKey(legacyData);

        if (!recentDateKey || !shouldMigrateDate(recentDateKey)) {
          console.log(`Skipping user ${uid}: no recent quota data to migrate`);
          result.skippedUsers++;
          continue;
        }

        const callCount = legacyData[recentDateKey] || 0;

        if (callCount <= 0) {
          console.log(`Skipping user ${uid}: no calls today (${callCount} calls)`);
          result.skippedUsers++;
          continue;
        }

        // Estimate tokens from call count
        const estimatedTokens = callCount * TOKENS_PER_CALL;

        // Get user's tier if exists
        const userDoc = await firestoreDb.collection(USERS_COLLECTION).doc(uid).get();
        const userData = userDoc.data();
        const existingTier = userData?.tier || 'free';

        // Check if user already has token quota data
        const existingTokenQuota = await firestoreDb.collection('user_token_quotas').doc(uid).get();

        if (existingTokenQuota.exists) {
          console.log(`Skipping user ${uid}: already has token quota data`);
          result.skippedUsers++;
          continue;
        }

        // Create new token quota document
        const today = new Date().toISOString().slice(0, 10);

        // Split estimated tokens between input and output (70/30 split typical)
        const inputTokens = Math.floor(estimatedTokens * 0.7);
        const outputTokens = Math.ceil(estimatedTokens * 0.3);

        await firestoreDb.collection('user_token_quotas').doc(uid).set({
          daily: {
            [today]: {
              inputTokens,
              outputTokens,
              totalTokens: estimatedTokens,
              requestCount: callCount,
              lastUpdated: new Date().toISOString(),
            },
          },
          tier: existingTier,
          migratedFrom: 'user_quotas',
          migratedAt: new Date().toISOString(),
        });

        result.migratedUsers++;
        result.totalCallsMigrated += callCount;
        result.totalTokensMigrated += estimatedTokens;

        console.log(`✓ Migrated user ${uid}: ${callCount} calls → ${estimatedTokens} tokens (tier: ${existingTier})`);

      } catch (err) {
        const error = (err as Error).message;
        console.error(`✗ Failed to migrate user ${uid}: ${error}`);
        result.errors.push({ uid, error });
      }
    }

    console.log('\n=== Migration Summary ===');
    console.log(`Total users processed: ${result.totalUsers}`);
    console.log(`Successfully migrated: ${result.migratedUsers}`);
    console.log(`Skipped: ${result.skippedUsers}`);
    console.log(`Total calls migrated: ${result.totalCallsMigrated}`);
    console.log(`Total tokens migrated: ${result.totalTokensMigrated}`);
    console.log(`Errors: ${result.errors.length}`);

    if (result.errors.length > 0) {
      console.log('\nErrors:');
      result.errors.forEach(({ uid, error }) => {
        console.log(`  - ${uid}: ${error}`);
      });
    }

  } catch (err) {
    console.error('Migration failed:', err);
    throw err;
  }

  return result;
}

/**
 * Verify the migration by comparing counts.
 */
async function verifyMigration(): Promise<void> {
  console.log('\n=== Verifying Migration ===');

  const legacyCount = (await firestoreDb.collection(LEGACY_QUOTAS_COLLECTION).get()).size;
  const newCount = (await firestoreDb.collection('user_token_quotas').get()).size;

  console.log(`Legacy quota documents: ${legacyCount}`);
  console.log(`New token quota documents: ${newCount}`);

  if (newCount >= legacyCount) {
    console.log('✓ Migration verification passed: new count >= old count');
  } else {
    console.log('⚠ Warning: new count < old count, some users may not have been migrated');
  }
}

/**
 * Rollback the migration (delete user_token_quotas created by migration).
 */
async function rollbackMigration(): Promise<void> {
  console.log('\n=== Rolling Back Migration ===');

  const snapshot = await firestoreDb.collection('user_token_quotas')
    .where('migratedFrom', '==', 'user_quotas')
    .get();

  const batch = firestoreDb.batch();
  snapshot.docs.forEach(doc => {
    batch.delete(doc.ref);
  });

  await batch.commit();
  console.log(`Deleted ${snapshot.size} migrated documents`);
}

// Main execution
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0] || 'migrate';

  try {
    switch (command) {
      case 'migrate':
        await migrateToTokenQuota();
        await verifyMigration();
        break;
      case 'verify':
        await verifyMigration();
        break;
      case 'rollback':
        await rollbackMigration();
        break;
      default:
        console.log('Usage: ts-node scripts/migrate-to-token-quota.ts [migrate|verify|rollback]');
        process.exit(1);
    }

    console.log('\n✓ Script completed successfully');
    process.exit(0);
  } catch (err) {
    console.error('\n✗ Script failed:', err);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main();
}

export { migrateToTokenQuota, verifyMigration, rollbackMigration };

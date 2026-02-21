/**
 * Jest global setup — runs before all test files.
 * Loads .env.test if present, otherwise uses .env for local testing.
 */
import dotenv from 'dotenv';
import path from 'path';

// Load test environment — override real API keys with mock values
dotenv.config({ path: path.resolve(__dirname, '../.env.test'), override: false });

// Ensure required env vars are set for tests (mocked values)
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test_jwt_secret_must_be_at_least_32_chars_ok';
process.env.NODE_ENV = 'test';
// Disable New Relic agent during tests — prevents noisy "no license key" errors
process.env.NEW_RELIC_ENABLED = 'false';
process.env.NEW_RELIC_LICENSE_KEY = 'test-fake-license-key-00000000000000000000';
process.env.AI_PROVIDER = process.env.AI_PROVIDER ?? 'gemini';
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY ?? 'test-gemini-key';
process.env.FIREBASE_SERVICE_ACCOUNT_PATH = process.env.FIREBASE_SERVICE_ACCOUNT_PATH ?? '';

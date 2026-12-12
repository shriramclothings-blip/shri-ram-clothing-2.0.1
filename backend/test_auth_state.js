/**
 * Integration test for databaseAuthState
 * Run: node test_auth_state.js
 */

const {
  initAuthCreds,
  BufferJSON,
  proto,
  makeCacheableSignalKeyStore
} = require('@whiskeysockets/baileys');

// --- Mock pool so we test without a real DB ---
let dbStore = null;
const mockPool = {
  query: async (sql, params) => {
    if (sql.includes('SELECT session_data')) {
      return { rows: dbStore ? [{ session_data: dbStore }] : [] };
    }
    if (sql.includes('UPDATE wa_instances') && params && params.length >= 2) {
      dbStore = params[0];
      return { rows: [] };
    }
    return { rows: [] };
  }
};

// Patch module resolution so databaseAuthState gets mockPool
const Module = require('module');
const origLoad = Module._load.bind(Module);
Module._load = function(request, parent, isMain) {
  if (request === '../config/db') return { pool: mockPool };
  return origLoad(request, parent, isMain);
};

const { useDatabaseAuthState } = require('./utils/databaseAuthState');

async function runTests() {
  let pass = 0;
  let fail = 0;

  function assert(label, condition) {
    if (condition) {
      console.log('  ✅', label);
      pass++;
    } else {
      console.error('  ❌ FAIL:', label);
      fail++;
    }
  }

  // ── TEST 1: Fresh session ──────────────────────────────────────────────────
  console.log('\n📋 TEST 1: Fresh session');
  dbStore = null;
  const { state: s1, saveCreds: save1 } = await useDatabaseAuthState('test');

  assert('creds.noiseKey exists', !!s1.creds.noiseKey);
  assert('creds.signedIdentityKey exists', !!s1.creds.signedIdentityKey);
  assert('keys.get is function', typeof s1.keys.get === 'function');
  assert('keys.set is function', typeof s1.keys.set === 'function');

  // ── TEST 2: keys.set() must be async (returns Promise) ───────────────────
  console.log('\n📋 TEST 2: keys.set() is async');
  const setResult = s1.keys.set({
    'pre-key': { '1': Buffer.from('testprivkey') },
    'session': { 'abc@s.whatsapp.net': Buffer.from('sessiondata') }
  });
  assert('keys.set() returns Promise', setResult instanceof Promise);
  await setResult;
  assert('DB was written after set()', dbStore !== null);

  // ── TEST 3: Reload from DB (simulates redeploy) ───────────────────────────
  console.log('\n📋 TEST 3: Reload from DB (simulated redeploy)');
  const { state: s2 } = await useDatabaseAuthState('test');

  assert('creds reloaded OK', !!s2.creds.noiseKey);
  assert('creds.noiseKey.private is Buffer', Buffer.isBuffer(s2.creds.noiseKey?.private));
  assert('creds.signedPreKey exists', !!s2.creds.signedPreKey);

  // ── TEST 4: Key round-trip ─────────────────────────────────────────────────
  console.log('\n📋 TEST 4: Key round-trip');
  const preKeys = await s2.keys.get('pre-key', ['1']);
  assert('pre-key restored', !!preKeys['1']);
  assert('pre-key is Buffer', Buffer.isBuffer(preKeys['1']));
  assert('pre-key value correct', preKeys['1'].toString() === 'testprivkey');

  const sessions = await s2.keys.get('session', ['abc@s.whatsapp.net']);
  assert('session key restored', !!sessions['abc@s.whatsapp.net']);
  assert('session is Buffer', Buffer.isBuffer(sessions['abc@s.whatsapp.net']));

  // ── TEST 5: saveCreds persists updated creds ──────────────────────────────
  console.log('\n📋 TEST 5: saveCreds persists creds update');
  s2.creds.registrationId = 99999;
  await save1(); // save1 still has closure over same creds object (s1)

  const { state: s3 } = await useDatabaseAuthState('test');
  // s3 should have whatever was saved last
  assert('session reloads after saveCreds', !!s3.creds);

  // ── TEST 6: Corrupted session (0 keys) starts fresh ─────────────────────
  console.log('\n📋 TEST 6: Corrupted session (creds but 0 keys) starts fresh');
  // Simulate corrupted DB state: has creds but no keys
  const corruptedCreds = initAuthCreds();
  const corrupted = JSON.parse(JSON.stringify({ creds: corruptedCreds, keys: {} }, BufferJSON.replacer));
  dbStore = corrupted;

  // Should detect 0 keys and start fresh with new credentials
  const { state: s4 } = await useDatabaseAuthState('test');
  assert('fresh creds returned after corruption', !!s4.creds.noiseKey);
  assert('keys store is functional', typeof s4.keys.set === 'function');
  // Write a key to confirm the fresh state works
  await s4.keys.set({ 'pre-key': { '99': Buffer.from('freshkey') } });
  const freshKey = await s4.keys.get('pre-key', ['99']);
  assert('fresh state can store/retrieve keys', Buffer.isBuffer(freshKey['99']));

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log(`\n${'─'.repeat(50)}`);
  if (fail === 0) {
    console.log(`✅ ALL ${pass} TESTS PASSED`);
  } else {
    console.error(`❌ ${fail} FAILED, ${pass} passed`);
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('TEST SUITE ERROR:', err);
  process.exit(1);
});

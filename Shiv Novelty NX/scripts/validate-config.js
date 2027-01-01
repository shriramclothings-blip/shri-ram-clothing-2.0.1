#!/usr/bin/env node

/**
 * Build-time configuration validator
 * Ensures production build uses correct backend URL
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REQUIRED_BACKEND_URL = 'https://shri-ram-clothing-2-0-1.onrender.com';
const REQUIRED_API_URL = 'https://shri-ram-clothing-2-0-1.onrender.com/api';

console.log('\n🔍 Validating production configuration...\n');

// Check .env.production
const envPath = path.join(__dirname, '..', '.env.production');
if (!fs.existsSync(envPath)) {
  console.error('❌ ERROR: .env.production file not found!');
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, 'utf8');

if (!envContent.includes(REQUIRED_API_URL)) {
  console.error('❌ ERROR: .env.production does not contain correct API URL!');
  console.error(`   Expected: ${REQUIRED_API_URL}`);
  console.error(`   Please check Shiv Novelty NX/.env.production file`);
  process.exit(1);
}

if (!envContent.includes('VITE_TENANT_KEY=shiv_novelty_nx')) {
  console.error('❌ ERROR: .env.production is missing VITE_TENANT_KEY=shiv_novelty_nx!');
  process.exit(1);
}

console.log('✅ .env.production contains correct API URL and tenant key');

// Check vite.config.js
const viteConfigPath = path.join(__dirname, '..', 'vite.config.js');
if (!fs.existsSync(viteConfigPath)) {
  console.error('❌ ERROR: vite.config.js not found!');
  process.exit(1);
}

const viteContent = fs.readFileSync(viteConfigPath, 'utf8');

if (!viteContent.includes(REQUIRED_BACKEND_URL)) {
  console.error('❌ ERROR: vite.config.js does not contain correct backend URL!');
  console.error(`   Expected: ${REQUIRED_BACKEND_URL}`);
  process.exit(1);
}

console.log('✅ vite.config.js contains correct backend URL');

// Check api.js
const apiPath = path.join(__dirname, '..', 'src', 'utils', 'api.js');
if (!fs.existsSync(apiPath)) {
  console.error('❌ ERROR: src/utils/api.js not found!');
  process.exit(1);
}

const apiContent = fs.readFileSync(apiPath, 'utf8');

if (!apiContent.includes(REQUIRED_API_URL)) {
  console.error('❌ ERROR: api.js does not contain correct API URL!');
  console.error(`   Expected: ${REQUIRED_API_URL}`);
  process.exit(1);
}

console.log('✅ src/utils/api.js contains correct API URL');

// Check apiConfig.js
const apiConfigPath = path.join(__dirname, '..', 'src', 'config', 'apiConfig.js');
if (!fs.existsSync(apiConfigPath)) {
  console.error('❌ ERROR: src/config/apiConfig.js not found!');
  process.exit(1);
}

const apiConfigContent = fs.readFileSync(apiConfigPath, 'utf8');

if (!apiConfigContent.includes(REQUIRED_BACKEND_URL)) {
  console.error('❌ ERROR: apiConfig.js does not contain correct backend URL!');
  console.error(`   Expected: ${REQUIRED_BACKEND_URL}`);
  process.exit(1);
}

console.log('✅ src/config/apiConfig.js contains correct backend URL');

console.log('\n✅ ALL CONFIGURATION CHECKS PASSED!\n');
console.log(`🔒 Backend URL locked to: ${REQUIRED_BACKEND_URL}`);
console.log(`🔒 API URL locked to: ${REQUIRED_API_URL}\n`);

process.exit(0);

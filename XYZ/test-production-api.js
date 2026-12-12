// Test Shipment Portal API on Production Backend
// Usage: node test-production-api.js

const API_BASE_URL = 'https://noren-iqk3.onrender.com/api';

// Test without authentication (should fail with 401)
async function testPublicEndpoint() {
  console.log('\n📡 Testing API connectivity...');
  
  try {
    const response = await fetch(`${API_BASE_URL}/shipment-portal/couriers?active_only=true`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      }
    });
    
    console.log(`   Status: ${response.status} ${response.statusText}`);
    
    if (response.status === 401) {
      console.log('   ✅ API is accessible (authentication required as expected)');
      return true;
    } else if (response.status === 404) {
      console.log('   ⚠️  Endpoint not found - routes may not be mounted');
      return false;
    } else {
      const data = await response.json();
      console.log('   Response:', JSON.stringify(data, null, 2));
      return true;
    }
  } catch (error) {
    console.log('   ❌ Connection failed:', error.message);
    return false;
  }
}

// Test health check
async function testHealthCheck() {
  console.log('\n🏥 Testing backend health...');
  
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET'
    });
    
    console.log(`   Status: ${response.status}`);
    
    if (response.ok) {
      const data = await response.json();
      console.log('   ✅ Backend is healthy');
      console.log('   Response:', JSON.stringify(data, null, 2));
      return true;
    } else {
      console.log('   ⚠️  Health endpoint not available');
      return false;
    }
  } catch (error) {
    console.log('   ❌ Health check failed:', error.message);
    return false;
  }
}

// Test with sample authentication (you'll need to replace with real token)
async function testWithAuth(token) {
  console.log('\n🔐 Testing authenticated endpoint...');
  console.log('   Note: You need a valid JWT token to test this');
  
  if (!token) {
    console.log('   ⏭️  Skipping (no token provided)');
    console.log('\n   To test with authentication:');
    console.log('   1. Login to https://www.norenfastion.shop');
    console.log('   2. Open browser DevTools > Application > Local Storage');
    console.log('   3. Copy the JWT token');
    console.log('   4. Run: node test-production-api.js YOUR_JWT_TOKEN');
    return;
  }
  
  try {
    const response = await fetch(`${API_BASE_URL}/shipment-portal/couriers?active_only=true`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    });
    
    console.log(`   Status: ${response.status}`);
    
    if (response.ok) {
      const data = await response.json();
      console.log('   ✅ Authenticated request successful');
      console.log(`   Found ${data.data?.length || 0} couriers`);
      return true;
    } else {
      const error = await response.json();
      console.log('   ❌ Authentication failed:', error.message);
      return false;
    }
  } catch (error) {
    console.log('   ❌ Request failed:', error.message);
    return false;
  }
}

// Main test runner
(async () => {
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║   SHIPMENT PORTAL API - PRODUCTION TEST                      ║');
  console.log('║   Backend: https://noren-iqk3.onrender.com                   ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  
  const results = {
    health: await testHealthCheck(),
    connectivity: await testPublicEndpoint(),
  };
  
  // Check if JWT token provided as command line argument
  const token = process.argv[2];
  if (token) {
    results.authenticated = await testWithAuth(token);
  } else {
    await testWithAuth(null);
  }
  
  console.log('\n' + '═'.repeat(66));
  console.log('📊 TEST SUMMARY');
  console.log('═'.repeat(66));
  console.log(`   Health Check: ${results.health ? '✅ Pass' : '⚠️  Skip'}`);
  console.log(`   API Connectivity: ${results.connectivity ? '✅ Pass' : '❌ Fail'}`);
  if (results.authenticated !== undefined) {
    console.log(`   Authentication: ${results.authenticated ? '✅ Pass' : '❌ Fail'}`);
  }
  
  console.log('\n📋 Available Endpoints:');
  console.log('   • GET  /api/shipment-portal/dashboard/stats');
  console.log('   • GET  /api/shipment-portal/orders');
  console.log('   • GET  /api/shipment-portal/shipments');
  console.log('   • GET  /api/shipment-portal/couriers');
  console.log('   • GET  /api/shipment-portal/warehouses');
  console.log('   • GET  /api/shipment-portal/returns');
  console.log('   • GET  /api/shipment-portal/reports/shipments');
  console.log('   • GET  /api/shipment-portal/search?q=...');
  
  console.log('\n📖 Full API Documentation:');
  console.log('   See: SHIPMENT_PORTAL_API_DOCS.md');
  console.log('');
  
  process.exit(results.connectivity ? 0 : 1);
})();

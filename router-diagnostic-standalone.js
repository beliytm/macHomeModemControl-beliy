#!/usr/bin/env node

/**
 * Router Authentication Diagnostic Tool
 * Standalone version - no dependencies required
 * 
 * Usage: node router-diagnostic-standalone.js
 */

const http = require('http');
const https = require('https');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(query) {
  return new Promise(resolve => rl.question(query, resolve));
}

function makeRequest(config, path) {
  return new Promise((resolve, reject) => {
    const protocol = config.useHttps ? https : http;
    const auth = `${config.username}:${config.password}`;
    const authHeader = `Basic ${Buffer.from(auth).toString('base64')}`;

    const options = {
      hostname: config.ip,
      port: config.useHttps ? 443 : 80,
      path: path,
      method: 'GET',
      timeout: 5000,
      rejectUnauthorized: false,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Authorization': authHeader,
      }
    };

    const req = protocol.request(options, (res) => {
      let body = '';

      res.on('data', (chunk) => {
        body += chunk.toString();
      });

      res.on('end', () => {
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          data: body
        });
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });

    req.end();
  });
}

function analyzeResponse(response) {
  const dataLower = response.data.toLowerCase();
  
  const loginKeywords = ['login', 'password', 'username', 'signin', 'auth'];
  const foundKeywords = loginKeywords.filter(kw => dataLower.includes(kw));
  
  const hasLoginForm = foundKeywords.length > 0;
  const requiresAuth = response.status === 401 || response.status === 403 || 
                       response.headers['www-authenticate'] !== undefined;
  
  const likelyAuthenticated = response.status === 200 && !hasLoginForm && !requiresAuth;
  
  return {
    likelyAuthenticated,
    hasLoginForm,
    requiresAuth,
    keywords: foundKeywords
  };
}

async function testRouterAuth(config, label) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`TEST: ${label}`);
  console.log(`${'='.repeat(60)}`);
  console.log(`IP: ${config.ip}`);
  console.log(`Username: ${config.username}`);
  console.log(`Password: ${'*'.repeat(config.password.length)}`);
  console.log(`HTTPS: ${config.useHttps}`);

  const paths = [
    { path: '/', name: 'Root' },
    { path: '/status', name: 'Status page' },
    { path: '/cgi-bin/luci', name: 'OpenWRT/LEDE' },
    { path: '/admin', name: 'Admin page' },
    { path: '/login', name: 'Login page' }
  ];

  for (const { path, name } of paths) {
    try {
      console.log(`\n--- Testing: ${name} (${path}) ---`);
      const result = await makeRequest(config, path);
      
      console.log(`✓ Status: ${result.status}`);
      console.log(`✓ Headers:`, JSON.stringify(result.headers, null, 2));
      console.log(`✓ Body length: ${result.data.length} bytes`);
      console.log(`✓ Body preview (first 300 chars):`);
      console.log(result.data.substring(0, 300).replace(/\n/g, '\\n'));
      
      // Analysis
      const analysis = analyzeResponse(result);
      console.log(`\n📊 Analysis:`);
      console.log(`  - Likely authenticated: ${analysis.likelyAuthenticated ? '✅ YES' : '❌ NO'}`);
      console.log(`  - Has login form: ${analysis.hasLoginForm ? '⚠️ YES' : '✅ NO'}`);
      console.log(`  - Requires auth: ${analysis.requiresAuth ? '🔒 YES' : '🔓 NO'}`);
      console.log(`  - Keywords found: ${analysis.keywords.length > 0 ? analysis.keywords.join(', ') : 'none'}`);
      
    } catch (error) {
      console.log(`❌ ERROR: ${error.message}`);
    }
  }
}

async function main() {
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║   Router Authentication Diagnostic Tool v2.0           ║');
  console.log('║   Standalone version - no dependencies required        ║');
  console.log('╚════════════════════════════════════════════════════════╝\n');

  try {
    const ip = (await question('Router IP (default: 192.168.1.1): ')) || '192.168.1.1';
    const correctUser = (await question('Correct username (default: admin): ')) || 'admin';
    const correctPass = await question('Correct password: ');
    const useHttpsInput = await question('Use HTTPS? (y/n, default: n): ');
    const useHttps = useHttpsInput.toLowerCase() === 'y';

    rl.close();

    console.log('\n🔍 Starting diagnostics...\n');

    // Test 1: Correct credentials
    await testRouterAuth({
      ip,
      username: correctUser,
      password: correctPass,
      useHttps
    }, '✅ CORRECT CREDENTIALS');

    // Test 2: Wrong credentials
    await testRouterAuth({
      ip,
      username: 'wrong_user_12345',
      password: 'wrong_password_67890',
      useHttps
    }, '❌ WRONG CREDENTIALS');

    // Test 3: Empty credentials
    await testRouterAuth({
      ip,
      username: '',
      password: '',
      useHttps
    }, '⚠️ EMPTY CREDENTIALS');

    console.log('\n' + '='.repeat(60));
    console.log('✅ Diagnostic complete!');
    console.log('='.repeat(60));
    console.log('\n📝 Summary:');
    console.log('');
    console.log('Compare the results above to understand:');
    console.log('1. Does your router return different responses for correct/wrong credentials?');
    console.log('2. Which path requires authentication?');
    console.log('3. What authentication method does your router use?');
    console.log('');
    console.log('If correct and wrong credentials produce IDENTICAL results,');
    console.log('your router might not require authentication or uses a different method.');
    console.log('');
    console.log('Please share this output to get help with fixing your authentication issue.');
    console.log('');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    rl.close();
    process.exit(1);
  }
}

main();

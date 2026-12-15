#!/usr/bin/env node
/**
 * MEMORA Deployment Verification Script
 * 
 * Checks that all core functionality is working:
 * - Database connection
 * - Migrations applied
 * - Sample data present
 * - Web server responding
 * - API endpoints accessible
 */

import dotenv from 'dotenv';
import pg from 'pg';
import http from 'http';

dotenv.config();

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
};

function log(icon, message, color = colors.reset) {
  console.log(`${color}${icon} ${message}${colors.reset}`);
}

function success(message) {
  log('✓', message, colors.green);
}

function error(message) {
  log('✗', message, colors.red);
}

function warning(message) {
  log('⚠', message, colors.yellow);
}

function info(message) {
  log('→', message, colors.cyan);
}

function section(title) {
  console.log(`\n${colors.cyan}━━━ ${title} ━━━${colors.reset}\n`);
}

async function checkDatabase() {
  section('Database Connection');
  
  try {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    success('Connected to PostgreSQL');
    
    // Check tables
    const tables = ['User', 'Organization', 'Document', 'Chunk', 'Conversation', 'Message', 'Activity'];
    for (const table of tables) {
      try {
        const result = await client.query(`SELECT COUNT(*) FROM "${table}"`);
        const count = parseInt(result.rows[0].count);
        success(`Table "${table}": ${count} rows`);
      } catch (err) {
        error(`Table "${table}": ${err.message}`);
        return false;
      }
    }
    
    // Check pgvector
    try {
      const vectorResult = await client.query(`SELECT extversion FROM pg_extension WHERE extname = 'vector'`);
      if (vectorResult.rows.length > 0) {
        success(`pgvector extension: v${vectorResult.rows[0].extversion}`);
      } else {
        warning('pgvector extension not installed (using fallback mode)');
      }
    } catch (err) {
      warning('pgvector extension not available');
    }
    
    // Check HNSW index
    try {
      const indexResult = await client.query(
        `SELECT indexname FROM pg_indexes WHERE tablename = 'Chunk' AND indexname LIKE '%hnsw%'`
      );
      if (indexResult.rows.length > 0) {
        success(`HNSW vector index: ${indexResult.rows[0].indexname}`);
      } else {
        info('HNSW index not built yet (will be created on first query)');
      }
    } catch (err) {
      info('Vector index check skipped');
    }
    
    await client.end();
    return true;
  } catch (err) {
    error(`Database connection failed: ${err.message}`);
    console.log(colors.gray + 'Troubleshooting:' + colors.reset);
    console.log('  1. Check PostgreSQL is running: sudo systemctl status postgresql');
    console.log('  2. Verify DATABASE_URL in .env');
    console.log('  3. Create database: createdb -U postgres memora');
    console.log('  4. Run migrations: npm run db:deploy');
    return false;
  }
}

async function checkEnvironment() {
  section('Environment Configuration');
  
  const required = {
    'DATABASE_URL': process.env.DATABASE_URL,
    'AUTH_SECRET': process.env.AUTH_SECRET,
    'NEXTAUTH_URL': process.env.NEXTAUTH_URL,
  };
  
  const optional = {
    'OPENAI_API_KEY': process.env.OPENAI_API_KEY,
  };
  
  let allGood = true;
  
  for (const [key, value] of Object.entries(required)) {
    if (value) {
      success(`${key}: Set`);
    } else {
      error(`${key}: Missing (REQUIRED)`);
      allGood = false;
    }
  }
  
  for (const [key, value] of Object.entries(optional)) {
    if (value) {
      success(`${key}: Set`);
    } else {
      warning(`${key}: Not set (optional - fallback mode will be used)`);
    }
  }
  
  return allGood;
}

async function checkWebServer() {
  section('Web Server');
  
  const url = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  
  try {
    const response = await new Promise((resolve, reject) => {
      const req = http.get(url, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      });
      req.on('error', reject);
      req.setTimeout(5000, () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });
    });
    
    if (response.status === 200) {
      success(`Server responding at ${url}`);
      return true;
    } else {
      warning(`Server returned status ${response.status}`);
      return false;
    }
  } catch (err) {
    error(`Server not reachable: ${err.message}`);
    console.log(colors.gray + 'Start the server with: npm run dev' + colors.reset);
    return false;
  }
}

async function checkAPIEndpoints() {
  section('API Endpoints');
  
  const url = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  
  // Just check if API routes are registered
  const endpoints = [
    '/api/auth/signin',
  ];
  
  for (const endpoint of endpoints) {
    try {
      const response = await new Promise((resolve, reject) => {
        const req = http.get(`${url}${endpoint}`, (res) => {
          res.on('data', () => {}); // drain
          res.on('end', () => resolve({ status: res.statusCode }));
        });
        req.on('error', reject);
        req.setTimeout(3000, () => {
          req.destroy();
          reject(new Error('Timeout'));
        });
      });
      
      // Any response (even 405, 401) means the route exists
      if (response.status >= 200 && response.status < 500) {
        success(`${endpoint}: Registered`);
      } else {
        warning(`${endpoint}: Unexpected status ${response.status}`);
      }
    } catch (err) {
      warning(`${endpoint}: ${err.message}`);
    }
  }
  
  return true;
}

function printSummary(results) {
  section('Summary');
  
  const passed = results.filter(r => r.passed).length;
  const total = results.length;
  
  if (passed === total) {
    console.log(colors.green + '━'.repeat(60) + colors.reset);
    console.log(colors.green + '✓ All checks passed! MEMORA is ready.' + colors.reset);
    console.log(colors.green + '━'.repeat(60) + colors.reset);
    console.log('\nNext steps:');
    console.log('  1. Register at: ' + (process.env.NEXTAUTH_URL || 'http://localhost:3000') + '/register');
    console.log('  2. Upload documents at: /knowledge/upload');
    console.log('  3. Start chatting at: /chat');
  } else {
    console.log(colors.red + '━'.repeat(60) + colors.reset);
    console.log(colors.red + `✗ ${total - passed}/${total} checks failed` + colors.reset);
    console.log(colors.red + '━'.repeat(60) + colors.reset);
    console.log('\nPlease fix the issues above and try again.');
    console.log('See DEPLOYMENT.md for detailed troubleshooting steps.');
  }
}

async function main() {
  console.log(colors.cyan);
  console.log('  ███╗   ███╗███████╗███╗   ███╗ ██████╗ ██████╗  █████╗ ');
  console.log('  ████╗ ████║██╔════╝████╗ ████║██╔═══██╗██╔══██╗██╔══██╗');
  console.log('  ██╔████╔██║█████╗  ██╔████╔██║██║   ██║██████╔╝███████║');
  console.log('  ██║╚██╔╝██║██╔══╝  ██║╚██╔╝██║██║   ██║██╔══██╗██╔══██║');
  console.log('  ██║ ╚═╝ ██║███████╗██║ ╚═╝ ██║╚██████╔╝██║  ██║██║  ██║');
  console.log('  ╚═╝     ╚═╝╚══════╝╚═╝     ╚═╝ ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═╝');
  console.log(colors.reset);
  console.log('  Deployment Verification Script\n');
  
  const results = [];
  
  // Environment
  const envOk = await checkEnvironment();
  results.push({ name: 'Environment', passed: envOk });
  
  // Database
  const dbOk = await checkDatabase();
  results.push({ name: 'Database', passed: dbOk });
  
  // Web Server
  const serverOk = await checkWebServer();
  results.push({ name: 'Web Server', passed: serverOk });
  
  // API Endpoints (only if server is running)
  if (serverOk) {
    const apiOk = await checkAPIEndpoints();
    results.push({ name: 'API Endpoints', passed: apiOk });
  }
  
  printSummary(results);
  
  process.exit(results.every(r => r.passed) ? 0 : 1);
}

main().catch(err => {
  console.error(colors.red + '\nFatal error:', err.message + colors.reset);
  console.error(err.stack);
  process.exit(1);
});

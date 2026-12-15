import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

async function testSetup() {
  console.log('🔍 Testing MEMORA setup...\n');

  // Check environment variables
  console.log('📋 Environment Variables:');
  console.log('  DATABASE_URL:', process.env.DATABASE_URL ? '✓ Set' : '✗ Missing');
  console.log('  AUTH_SECRET:', process.env.AUTH_SECRET ? '✓ Set' : '✗ Missing');
  console.log('  OPENAI_API_KEY:', process.env.OPENAI_API_KEY ? '✓ Set' : '✗ Missing (will use fallback)');
  console.log();

  // Test database connection
  console.log('🗄️  Testing database connection...');
  try {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    console.log('  ✓ Database connected successfully');
    
    // Check tables
    const orgResult = await client.query('SELECT COUNT(*) FROM "Organization"');
    const userResult = await client.query('SELECT COUNT(*) FROM "User"');
    const docResult = await client.query('SELECT COUNT(*) FROM "Document"');
    const chunkResult = await client.query('SELECT COUNT(*) FROM "Chunk"');
    
    console.log(`  ✓ Organizations: ${orgResult.rows[0].count}`);
    console.log(`  ✓ Users: ${userResult.rows[0].count}`);
    console.log(`  ✓ Documents: ${docResult.rows[0].count}`);
    console.log(`  ✓ Chunks: ${chunkResult.rows[0].count}`);
    
    // Check pgvector extension
    const vectorResult = await client.query(`SELECT extversion FROM pg_extension WHERE extname = 'vector'`);
    if (vectorResult.rows.length > 0) {
      console.log(`  ✓ pgvector extension: v${vectorResult.rows[0].extversion}`);
    } else {
      console.log('  ⚠ pgvector extension not installed (will use fallback)');
    }
    
    await client.end();
  } catch (error) {
    console.error('  ✗ Database connection failed:', error.message);
    process.exit(1);
  }

  console.log('\n✅ Setup test complete!');
}

testSetup();

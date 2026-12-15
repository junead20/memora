-- Enable pgvector extension for MEMORA
-- This script should be run as a superuser or a role with CREATE EXTENSION privilege

CREATE EXTENSION IF NOT EXISTS vector;

-- Verify installation
SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';

-- The application will automatically create the HNSW index when it starts

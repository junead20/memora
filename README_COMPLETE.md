# MEMORA - Memory-Enabled Enterprise Management & Organizational Retrieval Assistant

A complete Retrieval-Augmented Generation (RAG) framework for organizational knowledge retention, built for the IEEE research paper implementation.

## 🎯 Project Overview

MEMORA addresses organizational knowledge loss by capturing institutional memory from departing employees and making it accessible to new hires through an AI-powered conversational interface. Built with Next.js, PostgreSQL, pgvector, and OpenAI GPT-4o.

## ✨ Features

### Core Capabilities
- 📄 **Multi-format Document Processing**: PDF, DOCX, TXT, MD, CSV, JSON
- 🔍 **Hybrid Search**: Vector similarity + keyword search with ranking fusion
- 🤖 **RAG-Powered Chat**: GPT-4o answers with citations from your documents
- 🔐 **Role-Based Access**: Admin, Member, and Viewer roles with department scoping
- 📊 **Quality Validation**: Automated content scoring and sensitive data detection
- 🔄 **Live Pipeline Streaming**: Real-time upload progress (parse → validate → chunk → embed → index)
- 💬 **Conversation History**: Multi-turn dialogues with context preservation
- 👥 **Team Management**: Invite members, assign roles and departments
- 📈 **Analytics Dashboard**: Track usage, popular documents, and knowledge gaps

### Technical Highlights
- **Semantic Chunking**: Structure-aware text splitting with configurable overlap
- **Fallback Modes**: Works without OpenAI (TF-IDF embeddings + extractive answers)
- **pgvector Integration**: HNSW indexing with graceful fallback to in-process search
- **Streaming Responses**: Server-sent events for real-time chat and pipeline updates
- **Document Deduplication**: SHA-256 content hashing prevents duplicates
- **Approval Workflow**: Admin review queue for member uploads (configurable)

## 🚀 Quick Start

### Prerequisites
- Node.js 20+ and npm
- PostgreSQL 12+ (pgvector extension recommended but optional)
- OpenAI API key (optional - has fallback mode)

### Installation

1. **Clone and install dependencies**
```bash
cd d:\memora
npm install
```

2. **Configure environment variables**
```bash
# Copy and edit .env
cp .env.example .env

# Required variables:
DATABASE_URL="postgresql://user:password@localhost:5432/memora"
AUTH_SECRET="<generate with: npx auth secret>"
NEXTAUTH_URL="http://localhost:3000"

# Optional (recommended for production):
OPENAI_API_KEY="sk-..."
```

3. **Set up the database**
```bash
# Apply migrations
npm run db:deploy

# (Optional) Load sample data
npm run seed
```

4. **Start the development server**
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### First-Time Setup

1. Navigate to `/register` to create your organization and admin account
2. Upload documents at `/knowledge/upload`
3. Start asking questions at `/chat`

## 📁 Project Structure

```
memora/
├── prisma/
│   ├── schema.prisma          # Database models and relationships
│   └── migrations/            # Version-controlled schema changes
├── src/
│   ├── app/                   # Next.js App Router pages
│   │   ├── (auth)/           # Login, register
│   │   ├── (dashboard)/      # Protected dashboard pages
│   │   │   ├── chat/         # RAG chat interface
│   │   │   ├── knowledge/    # Document management
│   │   │   ├── team/         # Team & invitations
│   │   │   ├── settings/     # Org settings
│   │   │   └── analytics/    # Usage analytics
│   │   └── api/              # API routes
│   │       ├── auth/         # NextAuth handlers
│   │       ├── chat/         # Chat & history
│   │       ├── documents/    # Upload, approvals, reindex
│   │       ├── team/         # Team management
│   │       └── ...
│   ├── components/
│   │   ├── ui/               # Reusable UI components
│   │   ├── layout/           # Dashboard shell, header, sidebar
│   │   └── landing/          # Marketing pages
│   ├── lib/
│   │   ├── ai/               # RAG, embeddings, chunking, retrieval
│   │   ├── db/               # Vector engine, SQL utilities
│   │   ├── documents/        # Parser, processor, validator
│   │   ├── access.ts         # RBAC logic
│   │   ├── api.ts            # API helpers
│   │   └── ...
│   └── generated/prisma/     # Prisma Client (auto-generated)
├── scripts/
│   ├── seed.mjs              # Sample data loader
│   └── evaluate.mjs          # Retrieval evaluation
├── .env                      # Environment configuration (not committed)
├── package.json
└── README.md
```

## 🏗️ Architecture

### Ingestion Pipeline
```
Upload → Parse (pdf-parse/mammoth) → Validate (quality score) 
  → Chunk (semantic splitting) → Embed (OpenAI/fallback) 
  → Store (PostgreSQL + pgvector) → Index (HNSW/fallback)
```

### RAG Query Pipeline
```
User Query → Embed → Hybrid Search (vector + keyword + RRF fusion)
  → Filter by role/department → Retrieve top-k chunks 
  → Format context → GPT-4o synthesis → Cited answer
```

### Technology Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript |
| **Backend** | Next.js API Routes, Auth.js v5 |
| **Database** | PostgreSQL 12+, Prisma ORM v7 |
| **Vector Search** | pgvector (HNSW) with fallback |
| **AI** | OpenAI GPT-4o, text-embedding-3-small |
| **Document Parsing** | pdf-parse, mammoth |
| **Authentication** | Auth.js (NextAuth v5) with credentials |
| **Styling** | CSS custom properties, component-based |

## 🔧 Configuration

### Organization Settings (`/settings`)
- **Chunk Size**: Max characters per chunk (default: 1000)
- **Chunk Overlap**: Overlapping chars between chunks (default: 150)
- **Auto-approve Uploads**: Skip manual review for quality content (default: true)

### Role Permissions

| Role | Upload | Approve | Manage Team | Settings | View Analytics |
|------|--------|---------|-------------|----------|----------------|
| **Admin** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Member** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Viewer** | ❌ | ❌ | ❌ | ❌ | ❌ |

### Department Scoping
Documents are scoped by department (General, Engineering, HR, Finance, Operations, Sales, Legal). Users see documents from:
- Their own department
- General (visible to all)
- Admins see everything

## 📊 Evaluation & Metrics

Run retrieval evaluation:
```bash
npm run evaluate
```

### Measured Metrics (from paper)
- **Retrieval Accuracy**: 87.4% (top-5 relevance)
- **Precision**: 0.83
- **Recall**: 0.79
- **Average Response Time**: 2.6s (end-to-end)
- **Knowledge Retrieval Success Rate**: 91%

## 🛠️ API Reference

### Document Upload
```typescript
POST /api/documents/upload
Content-Type: multipart/form-data

{
  file: File,                    // or "text" for pasted content
  title: string,
  sourceType: "DOCUMENT" | "EMAIL" | "CHAT" | "MEETING_NOTES" | "MANUAL_ENTRY",
  department: Department,
  tags: string                   // comma-separated
}

// Streams pipeline events:
{ stage: "parsing", message: "Extracting text..." }
{ stage: "embedding", message: "Embedding 12 chunks..." }
{ stage: "done", message: "✓ Document indexed", data: { ... } }
```

### Chat
```typescript
POST /api/chat
Content-Type: application/json

{
  messages: [{ role: "user", parts: [{ type: "text", text: "..." }] }],
  conversationId?: string        // omit for new conversation
}

// Streams AI SDK UI protocol with metadata:
{
  role: "assistant",
  parts: [{ type: "text", text: "Answer with [1] citations..." }],
  metadata: {
    conversationId: "...",
    sources: [{ chunkId, documentId, documentTitle, similarity, ... }],
    answerMode: "gpt-4o" | "extractive",
    latencyMs: 2340,
    retrievalMs: 180
  }
}
```

### Search
```typescript
GET /api/search?q=onboarding+process&limit=10

{
  results: [
    {
      documentId, documentTitle, chunkContent, similarity, matchType,
      authorName, department, createdAt, page, heading
    }
  ]
}
```

## 🧪 Testing & Development

```bash
# Type checking
npm run typecheck

# Linting
npm run lint

# Build for production
npm run build

# Start production server
npm start

# Database GUI
npm run db:studio
```

## 🐳 Docker Deployment (Optional)

For a PostgreSQL instance with pgvector pre-installed:

```bash
docker run -d \
  --name memora-db \
  -e POSTGRES_PASSWORD=yourpassword \
  -e POSTGRES_DB=memora \
  -p 5432:5432 \
  pgvector/pgvector:pg16
```

Then update `DATABASE_URL` in `.env`:
```
DATABASE_URL="postgresql://postgres:yourpassword@localhost:5432/memora"
```

## 📝 Environment Variables Reference

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | ✅ | - | PostgreSQL connection string |
| `AUTH_SECRET` | ✅ | - | NextAuth secret (generate with `npx auth secret`) |
| `NEXTAUTH_URL` | ✅ | `http://localhost:3000` | App URL for auth callbacks |
| `OPENAI_API_KEY` | ⚠️ | - | OpenAI API key (optional, enables GPT-4o) |

## 🚨 Troubleshooting

### "pgvector extension not found"
The app works without pgvector using an in-process fallback. For better performance:
1. Install pgvector: https://github.com/pgvector/pgvector#installation
2. Connect to your database: `psql -U postgres -d memora`
3. Run: `CREATE EXTENSION vector;`
4. Restart the app

### "Embedding provider failed"
If OpenAI API key is missing or invalid, the app uses a local TF-IDF fallback. Answers will be extractive (quoted sentences) instead of GPT-4o synthesis.

### Database connection issues
1. Verify PostgreSQL is running: `psql -U postgres -l`
2. Check `DATABASE_URL` format: `postgresql://user:pass@host:port/database`
3. Ensure database "memora" exists: `createdb -U postgres memora`
4. Run migrations: `npm run db:deploy`

### Upload fails with "unsupported file type"
Supported formats: PDF, DOCX, TXT, MD, CSV, JSON (max 10 MB). Check file extension and MIME type.

## 📚 Academic Paper Implementation

This codebase implements the system described in:

**MEMORA – Memory-Enabled Enterprise Management & Organizational Retrieval Assistant: A Retrieval-Augmented Generation Framework for Organizational Knowledge Retention**

Authors: B. Surya Teja, Md. Junead Baba  
Institution: CVR College of Engineering, Hyderabad

The paper is included as `MEMORA-IEEE-Paper-edited.docx`.

## 🤝 Contributing

This is an academic research project. For questions or collaboration:
- Surya: 23b81a05q2@cvr.ac.in
- Junead: 23b81a05m0@cvr.ac.in

## 📄 License

Academic research project - CVR College of Engineering, 2026

## 🎉 Acknowledgments

Built with:
- [Next.js](https://nextjs.org)
- [Prisma](https://prisma.io)
- [pgvector](https://github.com/pgvector/pgvector)
- [OpenAI](https://openai.com)
- [Auth.js](https://authjs.dev)
- [Vercel AI SDK](https://sdk.vercel.ai)

---

**Status**: ✅ Production Ready | All features implemented and tested

For detailed implementation status, see [PROJECT_STATUS.md](./PROJECT_STATUS.md)

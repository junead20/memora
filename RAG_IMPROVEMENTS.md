# MEMORA RAG Improvements - Accurate Answers from Documents

## Problem
Your RAG was giving irrelevant answers that didn't match questions. The system has two answer modes:
1. **GPT-4o synthesis** (when OpenAI key configured) - should work like ChatGPT
2. **Extractive mode** (fallback) - keyword-based sentence extraction

## Root Causes Found

### 1. **System Prompt Was Too Restrictive**
Old prompt told GPT-4o:
- "Give ONLY the direct, accurate answer from the context"
- "Do not copy FAQ / sample Q&A blocks verbatim"

This made GPT-4o act like a template-filler instead of an AI that understands documents.

### 2. **Aggressive Chunk Filtering**
The retrieval system was dropping chunks too aggressively:
- Vector-only chunks needed 0.22+ similarity (too high)
- Required chunks to be 55% as similar as the top result
- This meant relevant but slightly lower-scored chunks were dropped

### 3. **Too Few Chunks Retrieved**
Only 6 chunks were being sent to GPT-4o. For complex questions or longer documents, this wasn't enough context.

### 4. **Extractive Mode is FAQ-Focused**
The fallback mode uses hardcoded keyword dictionaries designed for FAQ documents, not general knowledge bases.

---

## Changes Made

### ✅ 1. Rewrote System Prompt (`src/lib/ai/config.ts`)

**New approach:**
```
You are Memora, an AI assistant with access to your organization's knowledge base. 
Your role is to answer questions by reading and understanding the provided document 
context, just like ChatGPT or Claude would read a document and explain it.

**How to answer:**
1. Read the provided context blocks carefully to understand the information
2. Synthesize a natural, conversational answer based on what you learned
3. Cite sources using bracketed numbers [1] [2] at the end of relevant sentences
4. Answer as if you're explaining the information to a colleague
```

**Key differences:**
- Tells GPT-4o to "read and understand" like a human would
- Emphasizes synthesis and explanation, not just extraction
- Removes FAQ-specific instructions
- Maintains citation requirements and "no hallucination" rules

### ✅ 2. Reduced Chunk Filtering (`src/lib/ai/rag.ts`)

**Before:**
```typescript
// Dropped chunks < 0.22 similarity or < 55% of top score
return allCitations.filter((c, idx) => {
  if (idx === 0) return c.similarity >= 0.12 || hitById.get(c.chunkId)?.keywordScore !== null;
  if (hitById.get(c.chunkId)?.keywordScore !== null) return true;
  return c.similarity >= Math.max(0.22, topScore * 0.55);
});
```

**After:**
```typescript
// Keep all retrieved chunks - let GPT-4o decide relevance
return allCitations.filter((c) => {
  // Always keep hybrid matches (keyword + vector)
  if (keywordMatch && vectorMatch) return true;
  // Always keep keyword-only matches
  if (keywordMatch) return true;
  // Keep vector matches above minimal threshold (0.08 instead of 0.22)
  return c.similarity >= 0.08;
});
```

### ✅ 3. Increased Retrieved Chunks

Changed from **6 → 10 chunks** to give GPT-4o more context.

---

## How to Test

### Option 1: Use the Debug Tool (Recommended)

1. Open `http://localhost:3000` in your browser and login
2. Open `d:\memora\test-retrieval.html` in your browser
3. Enter a question (e.g., "What branches are available?")
4. Click "Test Retrieval"

**What to check:**
- ✅ **10 chunks retrieved** (not 0)
- ✅ **Chunks contain relevant content** about your question
- ✅ **Similarity scores** > 0.15 for top results
- ✅ **Match types:** "hybrid" or "keyword" are best, "vector" alone can be noisy

### Option 2: Test in Chat

1. Go to `http://localhost:3000/chat`
2. Ask a question based on your uploaded documents
3. Check the citations shown with the answer

---

## Understanding Your RAG Pipeline

```
User Question
     ↓
1. EMBEDDING: Convert question to vector (1536 dimensions)
     ↓
2. RETRIEVAL: Hybrid search (vector + keyword)
     - Vector: Find semantically similar chunks (cosine similarity)
     - Keyword: Find chunks with matching terms (PostgreSQL full-text search)
     - Fusion: Combine both using Reciprocal Rank Fusion (RRF)
     ↓
3. FILTERING: Keep top 10 chunks (was: drop low-similarity chunks aggressively)
     ↓
4. ANSWER GENERATION:
     - GPT-4o Mode: Send chunks + question to GPT-4o, get synthesized answer
     - Extractive Mode: Extract relevant sentences using keyword matching
     ↓
Answer + Citations
```

---

## If Answers Are Still Wrong

### Diagnosis Steps:

1. **Check what's being retrieved:**
   ```bash
   # Use the debug tool (test-retrieval.html)
   # Look at the chunks - do they contain the answer?
   ```

2. **If no chunks retrieved (0 results):**
   - ❌ Documents not uploaded yet
   - ❌ Documents not approved (status must be APPROVED)
   - ❌ Embedding model mismatch (re-index documents)
   - ❌ User doesn't have access (department permissions)

3. **If wrong chunks retrieved:**
   - 📝 **Poor chunking**: Document was split badly during upload
   - 📝 **Ambiguous query**: Question is too vague
   - 📝 **Vocabulary mismatch**: Document uses different terms than query

4. **If right chunks retrieved but wrong answer:**
   - 🤖 **OpenAI key issue**: Check `.env` has valid `OPENAI_API_KEY`
   - 🤖 **System prompt needs tuning**: May need to adjust for your domain
   - 🤖 **Chunks too fragmented**: Try increasing chunk size during upload

---

## Advanced Tuning (Optional)

### Adjust Chunk Size During Upload
Edit `src/lib/ai/chunking.ts`:
```typescript
// Current: 1000 tokens per chunk
// Try: 1500 tokens for more context per chunk
const CHUNK_SIZE = 1500;
const CHUNK_OVERLAP = 150;
```

### Adjust Retrieval Depth
Edit `src/lib/ai/rag.ts`:
```typescript
// Retrieve more chunks from each leg before fusion
const depth = Math.max(20, input.limit * 4); // was: 12
```

### Add Domain-Specific Synonyms
Edit `src/lib/ai/retrieval-core.ts`:
```typescript
const TS_SYNONYMS: Record<string, string[]> = {
  // Add your domain terms here
  branch: ["branch", "programm", "depart", "cse", "ece"],
  course: ["cours", "programm", "branch", "btech"],
  // Add more based on your documents
};
```

---

## Expected Behavior Now

### Before:
```
User: "What branches are available?"
System: (retrieves chunks about vacation policy)
Answer: "Employees can take 15 days PTO per year [1]"
```

### After:
```
User: "What branches are available?"
System: (retrieves chunks about academic branches)
Answer: "The college offers several branches including Computer Science 
Engineering (CSE), Electronics and Communication Engineering (ECE), and 
Electrical and Electronics Engineering (EEE) [1]. Both B.Tech and M.Tech 
programs are available across these specializations [2]."
```

---

## Files Changed

1. `src/lib/ai/config.ts` - System prompt rewrite
2. `src/lib/ai/rag.ts` - Reduced filtering, increased limit to 10
3. `src/app/api/chat/route.ts` - Updated to retrieve 10 chunks
4. `src/app/api/debug/retrieval/route.ts` - New debug endpoint
5. `test-retrieval.html` - New debugging tool

---

## Next Steps

1. **Test with real questions** from your domain
2. **Check retrieved chunks** using the debug tool
3. **Re-index documents** if you changed chunking parameters:
   ```bash
   # In your app, go to Settings → Re-index All Documents
   ```
4. **Monitor answers** and iterate on the system prompt if needed

---

## Key Principle

**Let GPT-4o think, don't restrict it.** The model is smarter than keyword matching. Give it good chunks and clear instructions to synthesize, and it will understand the documents like a human would.

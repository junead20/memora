# Chat "Invalid Request" Issue - IN PROGRESS

## Problem
When asking questions in the chat, users are seeing "Invalid chat request" error.

## Root Cause
The validation schema in `/api/chat` was too strict for the AI SDK's message format.

## Changes Applied

### 1. Made Message ID Optional
The AI SDK sometimes omits the `id` field on initial messages.

**Before:**
```typescript
id: z.string(), // Required
```

**After:**
```typescript
id: z.string().optional(), // Optional
```

### 2. Added Passthrough for AI SDK Fields
The AI SDK sends additional fields that weren't being allowed.

**Before:**
```typescript
z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "system"]),
  parts: z.array(z.unknown()),
})
```

**After:**
```typescript
z.object({
  id: z.string().optional(),
  role: z.enum(["user", "assistant", "system"]),
  parts: z.array(z.unknown()),
}).passthrough() // Allow additional AI SDK fields
```

### 3. Added Error Logging
Added detailed logging to see exactly what's failing validation:

```typescript
if (!parsed.success) {
  console.error("Chat validation error:", JSON.stringify(parsed.error.issues, null, 2));
  console.error("Received body:", JSON.stringify(raw, null, 2));
  return jsonError("Invalid chat request", 400);
}
```

## Current Status

✅ **Changes Applied**
✅ **Server Restarted**  
⏳ **Awaiting Test**

## Testing Instructions

1. **Go to chat**: http://localhost:3000/chat
2. **Ask a simple question**: "What is onboarding?"
3. **Expected Result**: Answer with citations

If still showing error, the terminal will now show:
- Exact validation error
- The request body that was sent
- Which field is causing the problem

## Next Steps

If the issue persists after these changes, I will:
1. Review the detailed error logs
2. Check the AI SDK transport configuration
3. Verify the message format being sent
4. Adjust the schema further if needed

---

**File Modified**: `src/app/api/chat/route.ts`  
**Server**: http://localhost:3000  
**Status**: Awaiting user test

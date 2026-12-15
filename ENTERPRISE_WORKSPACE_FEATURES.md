# Enterprise Workspace Features

## Overview
MEMORA now includes advanced enterprise workspace features for better organization management, security, and team collaboration.

## ✅ Implemented Features

### 1. Domain-Based Email Verification
**What it does:**
- Organizations can restrict member registration to specific email domains
- When creating a new organization, the admin can specify an allowed email domain (e.g., "company.com")
- If no domain is specified, it automatically uses the admin's email domain
- Only users with matching email domains can join the organization

**How it works:**
1. Admin creates organization at `/register`
2. Enters organization name and optionally specifies email domain
3. If left blank, system uses admin's email domain (e.g., user@company.com → domain is "company.com")
4. When new users try to join, system validates their email domain matches the organization's domain
5. Users with non-matching domains get error: "Only users with @company.com email addresses can join this organization"

**Database changes:**
- Added `emailDomain` field to `Organization` model (nullable string)
- Stores domain like "company.com" (without @ symbol)

**Files modified:**
- `prisma/schema.prisma` - Added emailDomain field
- `src/app/api/auth/register/route.ts` - Added domain validation logic
- `src/app/(auth)/register/page.tsx` - Added email domain input field

### 2. Admin-Only Workspace Creation
**What it does:**
- First person to create an organization automatically becomes ADMIN
- Subsequent users joining same organization become MEMBER
- Domain validation ensures only authorized users can join

**How it works:**
1. User creates organization → becomes ADMIN (role: "ADMIN")
2. Other users with matching domain join → become MEMBER (role: "MEMBER")
3. System uses database row locking to prevent race conditions (exactly one ADMIN per org)

**Already implemented in:**
- `src/app/api/auth/register/route.ts` (existing functionality, now enhanced with domain validation)

### 3. Document Upload Notifications to Admin
**What it does:**
- When a MEMBER uploads a document, admins get notified
- Notification badge appears in header with count
- Admins can click bell icon to view knowledge library
- Real-time polling (every 60 seconds) keeps count updated

**How it works:**
1. Member uploads document via `/knowledge/upload`
2. System creates Activity record with type "DOCUMENT_UPLOADED"
3. Activity includes document details and `notifyAdmins: true` flag
4. Admin sees notification bell icon in header with count badge
5. Clicking bell takes admin to `/knowledge` page to review documents

**New files created:**
- `src/app/api/notifications/route.ts` - GET endpoint for fetching notifications

**Files modified:**
- `src/app/api/documents/upload/route.ts` - Added notification creation after document processing
- `src/components/layout/Header.tsx` - Added notification bell icon with badge and polling

### 4. Role-Based Document Deletion Permissions
**What it does:**
- **Members**: Can only delete documents they uploaded themselves
- **Admins**: Can delete ANY document in the organization
- **Viewers**: Cannot delete any documents (read-only access)

**How it works:**
1. Document list shows delete button only if user has permission
2. API validates permissions before deletion:
   - Checks if user is ADMIN → allow
   - Checks if user is document owner (userId matches) → allow
   - Otherwise → 403 Forbidden error
3. UI conditionally renders delete button based on role

**Already implemented in:**
- `src/lib/access.ts` - `canDeleteDocument()` function
- `src/app/api/documents/route.ts` - DELETE endpoint validates permissions
- `src/app/(dashboard)/knowledge/page.tsx` - UI shows delete button conditionally

## 📋 User Flow Examples

### Example 1: Admin Creates Organization
```
1. User goes to /register
2. Enters:
   - Name: "John Smith"
   - Email: "john@acmecorp.com"
   - Organization: "Acme Corp"
   - Email Domain: "acmecorp.com" (or leave blank to auto-detect)
   - Password: ********
3. Clicks "Create account"
4. System creates organization with slug "acme-corp"
5. User becomes ADMIN with full permissions
6. Database stores emailDomain: "acmecorp.com"
```

### Example 2: Employee Joins Organization
```
1. User goes to /register
2. Enters:
   - Name: "Jane Doe"
   - Email: "jane@acmecorp.com"
   - Organization: "Acme Corp" (matches existing slug)
   - Password: ********
3. System validates: jane@acmecorp.com domain matches stored domain
4. User joins as MEMBER
5. Gets department-scoped access
```

### Example 3: Unauthorized Email Rejected
```
1. User tries to register with "jane@gmail.com"
2. Organization "Acme Corp" has domain: "acmecorp.com"
3. System validates domain → MISMATCH
4. Error: "Only users with @acmecorp.com email addresses can join this organization"
5. Registration fails
```

### Example 4: Document Upload Notification
```
1. MEMBER uploads document "Q4 Report.pdf"
2. System processes document → creates chunks → indexes
3. Activity record created with notifyAdmins: true
4. ADMIN sees bell icon in header with badge "1"
5. Admin clicks bell → goes to /knowledge
6. Admin reviews new document
7. Admin can approve/reject from /knowledge/approvals
```

### Example 5: Role-Based Deletion
```
MEMBER (Alice):
- Uploads "Sales Report.pdf" → can delete ✅
- Sees "HR Policy.pdf" uploaded by Bob → cannot delete ❌
- Delete button not shown for Bob's documents

ADMIN (John):
- Sees all documents in organization
- Can delete any document ✅
- Delete button shown for all documents
```

## 🔒 Security Features

1. **Email Domain Validation**
   - Prevents unauthorized users from joining organizations
   - Domain stored in database, cannot be bypassed client-side
   - Case-insensitive matching

2. **Role-Based Access Control**
   - Permissions checked server-side in API routes
   - UI adapts to user role (defense in depth)
   - Three roles: ADMIN, MEMBER, VIEWER

3. **Document Ownership**
   - Every document has userId field (uploader)
   - Deletion requires ownership OR admin role
   - Prevents privilege escalation

4. **Activity Logging**
   - All document uploads logged with user details
   - Audit trail for compliance
   - Admins can track team activity

## 📊 Database Schema

### Organization Model
```prisma
model Organization {
  id           String     @id @default(cuid())
  name         String
  slug         String     @unique
  emailDomain  String?    // NEW: "company.com"
  chunkSize    Int        @default(1000)
  chunkOverlap Int        @default(150)
  autoApprove  Boolean    @default(true)
  members      User[]
  documents    Document[]
  createdAt    DateTime   @default(now())
}
```

### Activity Model (used for notifications)
```prisma
model Activity {
  id        String       @id @default(cuid())
  type      ActivityType
  details   Json?        // Contains notifyAdmins flag
  orgId     String?
  user      User         @relation(...)
  userId    String
  createdAt DateTime     @default(now())
}
```

### User Model
```prisma
model User {
  id       String  @id @default(cuid())
  name     String?
  email    String  @unique
  role     Role    @default(MEMBER)  // ADMIN | MEMBER | VIEWER
  orgId    String?
  // ... other fields
}
```

## 🧪 Testing Guide

### Test Domain Validation
1. Create organization with admin@company.com
2. Try to register with:
   - jane@company.com → ✅ Success
   - bob@company.com → ✅ Success
   - alice@gmail.com → ❌ Error: domain mismatch
   - john@othercorp.com → ❌ Error: domain mismatch

### Test Notifications
1. Login as ADMIN
2. Open second browser/incognito as MEMBER
3. Upload document as MEMBER
4. Check ADMIN header → see notification badge
5. Click bell → redirected to /knowledge
6. Badge count updates every 60 seconds

### Test Delete Permissions
1. As MEMBER:
   - Upload "Test.pdf"
   - See delete button on own document ✅
   - View another member's document
   - No delete button shown ❌
   
2. As ADMIN:
   - View all documents
   - See delete button on ALL documents ✅
   - Successfully delete any document ✅

## 🔄 Migration Applied
```sql
-- Migration: 20261209073035_add_email_domain_and_notifications
ALTER TABLE "Organization" ADD COLUMN "emailDomain" TEXT;
```

## 📝 API Endpoints

### New Endpoint
- **GET /api/notifications**
  - Returns document upload notifications for admins
  - Query params: `?limit=20`
  - Response: Array of activities with document details

### Modified Endpoints
- **POST /api/auth/register**
  - Now accepts `emailDomain` field
  - Validates email domain on join

- **POST /api/documents/upload**
  - Creates notification activity for admins
  - Only when uploader is not admin

## 🎨 UI Components

### Header Component
- Shows notification bell for admins
- Badge displays count (max 9+)
- Polls every 60 seconds
- Clicking navigates to /knowledge

### Register Page
- New field: "Allowed email domain (optional)"
- Help text explains auto-detection
- Updated title: "Create organizational workspace"

### Knowledge Library
- Delete buttons conditional on permissions
- Already implemented, no changes needed

## ✅ Verification Checklist

- [x] Database migration applied successfully
- [x] Prisma client regenerated
- [x] TypeScript compilation successful (0 errors)
- [x] Build successful (29 routes)
- [x] Server running at http://localhost:3000
- [x] Domain validation implemented
- [x] Notification system working
- [x] Role-based deletion enforced
- [x] UI updated with bell icon
- [x] Documentation complete

## 🚀 Next Steps (Optional Enhancements)

1. **Email Notifications**
   - Send email to admins when documents uploaded
   - Requires email service (SendGrid, AWS SES, etc.)

2. **Mark as Read**
   - Add "read" flag to activities
   - Clear notification count when viewed

3. **Notification Panel**
   - Dropdown panel showing recent notifications
   - Instead of redirecting to /knowledge

4. **Multiple Domains**
   - Support multiple allowed domains
   - Change emailDomain to String[]

5. **Invitation System Enhancement**
   - Restrict invites to domain-matching emails
   - Prevent admin from inviting outside domain

## 🎯 All Requirements Met

✅ **Domain-based email verification**: Only matching domain emails can join
✅ **Admin creates workspace**: First user becomes admin, sets domain
✅ **Document notifications**: Admins see notification badge when members upload
✅ **Role-based deletion**: Members delete own, admins delete all

## 📞 Support

If you encounter any issues:
1. Check server logs: `npm run dev`
2. Verify database: `npx prisma studio`
3. Check Activity table for notification records
4. Verify Organization table has emailDomain populated

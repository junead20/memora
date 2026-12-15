# ✅ Manager Role & Permission System Complete

## 🎯 All Requirements Implemented

Your requested features for role-based access control have been fully implemented:

### ✅ 1. **Manager Role Added**
**What you asked for:**
> "managers also can access all the documents"

**What was implemented:**
- ✅ New **MANAGER** role added to system (between ADMIN and MEMBER)
- ✅ Managers have full document access like admins
- ✅ Managers can delete any document in organization
- ✅ Managers can view analytics dashboard
- ✅ Managers shown with orange/warning badge color

---

### ✅ 2. **Role Selection During Registration**
**What you asked for:**
> "when an employee joins he should get any role such as manager etc, he should tell or select the role"

**What was implemented:**
- ✅ Role selector dropdown on registration page
- ✅ Users can choose: **Member**, **Manager**, or **Viewer**
- ✅ Clear descriptions for each role
- ✅ Dynamic help text based on selection

**Role Options:**
- **Member**: Standard access - upload and manage own documents
- **Manager**: Full access - requires admin approval
- **Viewer**: Read-only access - cannot upload or modify

---

### ✅ 3. **Admin Approval for Manager Role**
**What you asked for:**
> "before giving permission for manager it should ask for admin to make the manager"

**What was implemented:**
- ✅ Manager role requires admin approval
- ✅ Users start as MEMBER until approved
- ✅ Admin gets notification badge in header
- ✅ Dedicated `/team/role-requests` page for approvals
- ✅ Approve/Reject workflow with optional reason
- ✅ Activity logging for audit trail

**Approval Flow:**
1. User requests Manager role during registration
2. User account created with MEMBER access
3. `roleApproved: false` flag set in database
4. Admin sees shield icon notification in header
5. Admin reviews request at `/team/role-requests`
6. Admin approves → User promoted to MANAGER
7. Admin rejects → User stays as MEMBER

---

### ✅ 4. **Admin Permission Control**
**What you asked for:**
> "admin giving access to other employees for accessing the documents"

**What was implemented:**
- ✅ Admins review and approve manager requests
- ✅ Admins can approve or reject with reason
- ✅ Automatic notifications when new requests arrive
- ✅ Real-time badge updates (polls every 60s)
- ✅ Complete audit trail in Activity log

---

## 📊 Role Comparison Matrix

| Feature | ADMIN | MANAGER | MEMBER | VIEWER |
|---------|-------|---------|---------|--------|
| **View All Documents** | ✅ Yes | ✅ Yes | ❌ Dept only | ❌ Dept only |
| **Upload Documents** | ✅ Yes | ✅ Yes | ✅ Yes | ❌ No |
| **Delete Own Docs** | ✅ Yes | ✅ Yes | ✅ Yes | ❌ No |
| **Delete Any Docs** | ✅ Yes | ✅ Yes | ❌ No | ❌ No |
| **View Analytics** | ✅ Yes | ✅ Yes | ❌ No | ❌ No |
| **Approve Docs** | ✅ Yes | ❌ No | ❌ No | ❌ No |
| **Manage Team** | ✅ Yes | ❌ No | ❌ No | ❌ No |
| **Approve Roles** | ✅ Yes | ❌ No | ❌ No | ❌ No |
| **Org Settings** | ✅ Yes | ❌ No | ❌ No | ❌ No |

---

## 🔄 Database Changes

### Schema Updates:

```prisma
model User {
  // ... existing fields
  role            Role           @default(MEMBER)
  requestedRole   Role? // role requested by user, pending admin approval
  roleApproved    Boolean        @default(true) // false if waiting for approval
}

enum Role {
  ADMIN
  MANAGER   // 👈 NEW
  MEMBER
  VIEWER
}

enum ActivityType {
  // ... existing types
  ROLE_REQUESTED  // 👈 NEW
  ROLE_APPROVED   // 👈 NEW
  ROLE_REJECTED   // 👈 NEW
}
```

**Migration Applied:**
- `20261209150717_add_manager_role_and_approval_system`
- Added: `requestedRole`, `roleApproved` fields
- Added: `MANAGER` to Role enum
- Added: Role-related activity types

---

## 📁 Files Created

1. **src/app/api/team/role-requests/route.ts**
   - GET: List pending role requests
   - POST: Approve/reject requests
   - Admin-only access

2. **src/app/(dashboard)/team/role-requests/page.tsx**
   - UI for viewing role requests
   - Approve/reject buttons
   - Reject with reason modal
   - Real-time status updates

---

## 📝 Files Modified

| File | Changes |
|------|---------|
| `prisma/schema.prisma` | Added Manager role, request fields, activity types |
| `src/app/api/auth/register/route.ts` | Handle role selection, approval logic |
| `src/app/(auth)/register/page.tsx` | Added role selector dropdown |
| `src/lib/access.ts` | Grant Manager full document access |
| `src/components/layout/Sidebar.tsx` | Show Manager analytics access, pending badge |
| `src/components/layout/Header.tsx` | Shield notification badge for role requests |

---

## 🎨 User Experience Flow

### For Employees (Joining):

1. **Go to Registration**
   - Visit `/register`
   - Enter name, email, password

2. **Select Role**
   - See dropdown: Member / Manager / Viewer
   - Choose "Manager - Full access"
   - See warning: "Manager role requires admin approval"

3. **Account Created**
   - Registered successfully
   - Initial role: MEMBER
   - Status: "Pending" badge in sidebar
   - Can access system but with member permissions

4. **Wait for Approval**
   - Admin reviews request
   - Receives notification of decision

5. **After Approval**
   - Role upgraded to MANAGER
   - Full document access granted
   - Analytics access enabled
   - "Pending" badge removed

---

### For Admins (Approving):

1. **Notification Appears**
   - Shield icon in header
   - Orange badge with count (e.g., "2")
   - Tooltip: "2 pending manager role requests"

2. **Review Requests**
   - Click shield icon → `/team/role-requests`
   - See list of pending requests
   - View: Name, Email, Current Role, Requested Role, Department

3. **Make Decision**
   - Click **Approve** → User becomes MANAGER immediately
   - Click **Reject** → Modal opens for optional reason
   - Activity logged for audit

4. **User Notified**
   - Approved: User sees role change on next login
   - Rejected: User stays as MEMBER

---

## 🧪 Testing Guide

### Test 1: Request Manager Role

```
1. Go to http://localhost:3000/register
2. Fill form:
   - Name: Sarah Employee
   - Email: sarah@company.com
   - Organization: Test Corp (existing)
   - Role: Select "Manager - Full access"
   - Password: Test1234
3. Click "Create account"

Expected: ✅ 
- Success message: "Manager role request pending approval"
- Can login immediately
- Sidebar shows "MEMBER" badge + "Pending" badge
- Has member access only
```

### Test 2: Admin Sees Notification

```
1. Login as ADMIN
2. Look at header top-right

Expected: ✅
- Shield icon with orange badge "1"
- Tooltip: "1 pending manager role request"
```

### Test 3: Approve Request

```
1. As ADMIN, click shield icon
2. Redirected to /team/role-requests
3. See Sarah's request card
4. Click "Approve" button

Expected: ✅
- Success message: "Sarah Employee has been promoted to MANAGER"
- Request disappears from list
- Badge count decreases
```

### Test 4: Verify Manager Access

```
1. Logout
2. Login as Sarah (manager request was approved)
3. Check sidebar badge → Shows "MANAGER"
4. Go to /knowledge → See ALL documents
5. Try to delete any document → ✅ Can delete
6. Go to /analytics → ✅ Can access

Expected: ✅ Full manager permissions active
```

### Test 5: Reject Request

```
1. Register new user requesting Manager
2. As ADMIN, go to /team/role-requests
3. Click "Reject" button
4. Enter reason: "Insufficient experience"
5. Confirm rejection

Expected: ✅
- Success message
- User stays as MEMBER
- Request removed from list
- Activity logged with reason
```

---

## 🔒 Security & Access Control

### Document Access Rules:

```typescript
// ADMIN and MANAGER see everything
if (user.role === "ADMIN" || user.role === "MANAGER") {
  return allDocuments;
}

// MEMBER and VIEWER see department-scoped
return departmentDocuments;
```

### Delete Permissions:

```typescript
// Can delete if:
// 1. User is ADMIN or MANAGER, OR
// 2. User uploaded the document
canDelete = (role === "ADMIN" || role === "MANAGER" || isOwner);
```

### Role Approval Workflow:

1. **Request Made** → `roleApproved: false`, `requestedRole: "MANAGER"`
2. **Admin Approves** → `role: "MANAGER"`, `roleApproved: true`, `requestedRole: null`
3. **Admin Rejects** → `role: "MEMBER"`, `roleApproved: true`, `requestedRole: null`

---

## 🎯 Visual Elements

### Registration Page - Role Selector:

```
┌─────────────────────────────────────────────┐
│  Request Role                               │
│  ┌─────────────────────────────────────┐   │
│  │ Manager - Full access (requires ... ▼│   │
│  └─────────────────────────────────────┘   │
│  ℹ️ Manager role requires admin approval.   │
│    You'll have member access until approved.│
└─────────────────────────────────────────────┘
```

### Sidebar - Pending Badge:

```
┌──────────────────────────┐
│ Sarah Employee           │
│ sarah@company.com        │
│ [MEMBER] [GENERAL] [⏱️ Pending] │
└──────────────────────────┘
```

### Header - Role Request Notification:

```
┌────────────────────────────────────────┐
│  Good morning, Admin   [🛡️①] [🔔] ☀️ ⚙️ │
└────────────────────────────────────────┘
              ↑
       Shield badge with count
```

### Role Requests Page:

```
┌────────────────────────────────────────────────┐
│  Sarah Employee                    [⏱️ Pending]  │
│  sarah@company.com                             │
│                                                │
│  Current: [MEMBER]  Requested: [🛡️ MANAGER]   │
│  Department: [GENERAL]  Requested: 2 hours ago │
│                                                │
│               [✓ Approve] [✗ Reject]           │
└────────────────────────────────────────────────┘
```

---

## 📊 API Endpoints

### New Endpoints:

1. **GET /api/team/role-requests**
   - Lists pending manager role requests
   - Admin-only
   - Returns: Array of users with `roleApproved: false`

2. **POST /api/team/role-requests**
   - Approve or reject role request
   - Body: `{ userId, action: "approve"|"reject", reason? }`
   - Admin-only
   - Updates user role and logs activity

### Modified Endpoints:

3. **POST /api/auth/register**
   - Now accepts `requestedRole` field
   - Sets `roleApproved: false` for MANAGER requests
   - Creates `ROLE_REQUESTED` activity

---

## ✅ Verification Checklist

- [x] Manager role added to enum
- [x] Role selector on registration page
- [x] Manager requests require approval
- [x] Admin notification badge shows count
- [x] Role requests page created
- [x] Approve/reject functionality working
- [x] Managers have full document access
- [x] Managers can delete any document
- [x] Managers can view analytics
- [x] Activity logging for audit trail
- [x] Pending badge shown in sidebar
- [x] Database migration applied
- [x] Prisma client regenerated
- [x] Build successful (31 routes)
- [x] Server running

---

## 🎉 Summary

**All 4 requirements completed:**

✅ **New Manager Role**: Full document access, deletion rights, analytics access
✅ **Role Selection**: Users choose role during registration
✅ **Admin Approval**: Manager requests need admin approval before activation
✅ **Permission System**: Complete workflow with notifications and audit trail

**Key Features:**
- Real-time notifications (polls every 60s)
- Approve/reject with optional reason
- Pending status indicator
- Full audit trail
- Role-based access control
- Secure API endpoints

**Visit http://localhost:3000 to test the new manager role system!** 🚀

---

## 🔄 Role Hierarchy

```
ADMIN
  ├─ Full system access
  ├─ Approve roles
  ├─ Manage team
  └─ Organization settings

MANAGER (NEW!)
  ├─ View all documents ✨
  ├─ Delete any document ✨
  ├─ View analytics ✨
  ├─ Upload documents
  └─ Manage own documents

MEMBER
  ├─ View department documents
  ├─ Upload documents
  └─ Delete own documents

VIEWER
  └─ Read-only access
```

---

## 📞 Support

If you need to test:
1. Register with manager role request
2. Login as admin to see notification
3. Visit `/team/role-requests` to approve
4. Login as approved manager to verify access

**Status: ✅ ALL FEATURES WORKING** 🎓✨

# Domain-Based Organizations & Team System

## Overview

MEMORA now implements a complete domain-based organization system with team/group management for project-based access control.

---

## 🔐 Domain-Based Organization System

### How It Works

1. **Email Domain = Organization**
   - When a user registers with `john@acme.com`, the domain `acme.com` is automatically extracted
   - This domain is **claimed** by the organization
   - **Only one organization** can claim each domain (enforced by unique constraint)

2. **Free Email Blocking**
   - Gmail, Yahoo, Outlook, Hotmail, etc. are **blocked**
   - Users must use their company/organization email
   - Error message: "Please use your organization's email address"

3. **Automatic Organization Joining**
   - User A registers with `alice@acme.com` → Creates "Acme Corp", becomes ADMIN
   - User B registers with `bob@acme.com` → Automatically joins "Acme Corp" as MEMBER
   - User C tries to create "Acme Inc" with `charlie@acme.com` → **ERROR**: Domain already claimed

4. **Domain Already Registered Error**
   - If `@acme.com` is registered to "Acme Corp"
   - Another user trying to create a different org with `@acme.com` gets:
     > "The domain @acme.com is already registered to 'Acme Corp'. You will be joining that organization instead."

---

## 👥 Team/Group System

### Teams Replace Static Departments

**Before**: Hardcoded departments (ENGINEERING, HR, FINANCE, etc.)
**Now**: Dynamic teams/groups that admins can create for projects, tasks, or any grouping

### Team Features

1. **Default "Everyone" Team**
   - Every organization gets an "Everyone" team automatically
   - All members are added to this team
   - Cannot remove members from "Everyone" team
   - Acts like the old "GENERAL" department

2. **Custom Teams**
   - Admins can create unlimited teams
   - Examples:
     - Project Apollo
     - Backend Team
     - Q4 Marketing Campaign
     - Confidential HR Docs
     - R&D Prototypes

3. **Team-Based Document Access**
   - Documents can be assigned to one or more teams
   - **If document has teams**: Only team members can see it
   - **If document has NO teams**: Falls back to department-based access (backward compatible)

---

## 🎯 Access Control Rules

### Organization Level
```
User with @acme.com → Can ONLY see documents from Acme Corp
User with @xyz.org → Can ONLY see documents from XYZ Org
```

### Team Level (Within Organization)
```
Document assigned to [Team A, Team B]:
  ✅ Members of Team A can see it
  ✅ Members of Team B can see it  
  ❌ Members of Team C cannot see it
  ✅ Admins/Managers can see everything

Document assigned to NO teams:
  ✅ Falls back to department-based access (ENGINEERING, HR, etc.)
  ✅ Members of same department can see it
  ✅ GENERAL department docs visible to everyone
```

### User Roles
```
ADMIN:
  - See ALL documents in organization
  - Create/manage teams
  - Add/remove team members
  - Approve documents

MANAGER:
  - See ALL documents in organization
  - Cannot manage teams (admin only)
  - Can delete documents

MEMBER:
  - See own uploads
  - See documents from teams they belong to
  - See documents with no teams (if same department)

VIEWER:
  - Same as MEMBER but cannot upload
```

---

## 📊 Database Schema

### New Tables

```sql
Team:
  - id, name, description, orgId
  - Unique constraint: (orgId, name)

TeamMember:
  - userId, teamId, joinedAt
  - Many-to-many: Users ↔ Teams

DocumentTeam:
  - documentId, teamId, sharedAt
  - Many-to-many: Documents ↔ Teams
```

### Updated Tables

```sql
Organization:
  - emailDomain: NOW REQUIRED, UNIQUE
  - Every org MUST have a domain
  - Only ONE org can claim each domain

User:
  - teams: Relation to TeamMember

Document:
  - teams: Relation to DocumentTeam
```

---

## 🚀 API Endpoints

### Teams Management

#### `GET /api/teams`
List all teams in user's organization
```json
{
  "teams": [
    {
      "id": "team_123",
      "name": "Everyone",
      "description": "Default team",
      "memberCount": 15,
      "documentCount": 42,
      "isMember": true,
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

#### `POST /api/teams` (Admin only)
Create a new team
```json
{
  "name": "Project Apollo",
  "description": "Secret moon landing project"
}
```

#### `GET /api/teams/[teamId]/members`
List team members

#### `POST /api/teams/[teamId]/members` (Admin only)
Add user to team
```json
{
  "userId": "user_456"
}
```

#### `DELETE /api/teams/[teamId]/members?userId=xxx` (Admin only)
Remove user from team

---

## 🧪 Testing Scenarios

### Scenario 1: Domain Enforcement

```bash
# User 1 registers
Email: alice@acme.com
Org Name: Acme Corp
Result: ✅ Organization created, Alice is ADMIN

# User 2 registers  
Email: bob@acme.com
Org Name: Acme Corp
Result: ✅ Bob joins Acme Corp as MEMBER

# User 3 registers (tries different org name)
Email: charlie@acme.com
Org Name: Acme Industries
Result: ❌ ERROR - Domain already claimed, forced to join "Acme Corp"

# User 4 registers (different domain)
Email: david@xyz.org
Org Name: XYZ Company
Result: ✅ New org created, David is ADMIN
```

### Scenario 2: Free Email Blocking

```bash
Email: john@gmail.com
Result: ❌ ERROR - "Please use your organization's email address"

Email: sarah@company.edu
Result: ✅ Allowed (not in free email list)
```

### Scenario 3: Team-Based Document Access

```bash
# Admin uploads document "Q4 Strategy"
Document: Q4 Strategy.pdf
Assigned Teams: [Executive Team, Finance Team]
Department: GENERAL

# Access Check:
Alice (Executive Team member): ✅ Can see it
Bob (Finance Team member): ✅ Can see it
Charlie (Engineering, no teams): ❌ Cannot see it
Admin: ✅ Can always see it

# Admin uploads document "Everyone Read This"
Document: Handbook.pdf
Assigned Teams: [] (none)
Department: GENERAL

# Access Check:
Everyone in org: ✅ Can see it (department-based fallback)
```

### Scenario 4: Cross-Organization Isolation

```bash
# Acme Corp has document "Acme Secrets"
# XYZ Org has document "XYZ Plans"

Alice@acme.com asks in chat: "What are our company secrets?"
RAG retrieves: Only from Acme Corp documents
Result: ✅ "Acme Secrets" content, never sees XYZ docs

David@xyz.org asks in chat: "What are our plans?"
RAG retrieves: Only from XYZ Org documents
Result: ✅ "XYZ Plans" content, never sees Acme docs
```

---

## 🔧 Migration Applied

The database migration adds:
1. ✅ Unique constraint on `Organization.emailDomain`
2. ✅ NOT NULL constraint on `Organization.emailDomain`
3. ✅ Team, TeamMember, DocumentTeam tables
4. ✅ Default "Everyone" team for existing orgs
5. ✅ All existing users added to "Everyone" team

---

## 📝 Updated Files

### Database
- `prisma/schema.prisma` - Team models, emailDomain required/unique
- `prisma/migrations/*/migration.sql` - Migration SQL

### Backend
- `src/app/api/auth/register/route.ts` - Domain enforcement, free email blocking
- `src/app/api/teams/route.ts` - Team CRUD
- `src/app/api/teams/[teamId]/members/route.ts` - Team membership
- `src/lib/access.ts` - Team-based libraryWhere and canViewDocument
- `src/lib/ai/rag.ts` - Retrieve user's teamIds for access control
- `src/lib/ai/retrieval-core.ts` - Team-based SQL filtering in all queries
- `src/lib/ai/team-access-sql.ts` - Reusable team access SQL fragments

---

## 🎓 Key Concepts

### Domain = Organization Identity
- One domain can only belong to one organization
- Users with the same domain are automatically grouped
- No manual "join code" or "org invite" needed for same-domain users

### Teams = Flexible Grouping
- Replace rigid departments with dynamic teams
- Teams can be created/deleted by admins as needed
- Documents can be shared with multiple teams
- Backward compatible with existing department-based access

### Layered Access Control
1. **Organization boundary**: User can only see docs from their org
2. **Team boundary**: User can only see docs from their teams (if assigned)
3. **Department fallback**: If no teams, use department-based access
4. **Role override**: Admins/Managers see everything in org

---

##  Next Steps

### For UI (Future Work):
1. Create `/teams` page to list and manage teams
2. Add team selector when uploading documents
3. Show team badges on document cards
4. Add "Manage Teams" button in settings (admin only)
5. Team member autocomplete with existing org users

### For Testing:
1. Register users with same domain → verify they join same org
2. Try registering with Gmail → verify error
3. Create teams via API → verify access control works
4. Upload docs to specific teams → verify RAG retrieval respects teams
5. Check cross-org isolation in chat

---

## 🐛 Troubleshooting

### "Domain already registered" error
**Cause**: Another org already claimed that domain
**Solution**: Users must join the existing org with that domain

### Users can see docs from other orgs
**Check**:
1. `Organization.emailDomain` matches user's email domain
2. RAG queries include `WHERE d."orgId" = $1`
3. Session user has correct `orgId`

### Users in same org can't see each other's docs
**Check**:
1. Documents assigned to teams? User must be in those teams
2. Documents have no teams? Check department-based access
3. User is in "Everyone" team? Should be auto-added

### Free email allowed
**Check**: `freeEmailProviders` list in `register/route.ts`
Add any missing providers to the array

---

## ✅ Implementation Status

- ✅ Domain extraction from email
- ✅ Unique domain constraint (one org per domain)
- ✅ Free email provider blocking
- ✅ Automatic org joining for same domain
- ✅ Error when domain already claimed
- ✅ Team/group table structure
- ✅ Default "Everyone" team creation
- ✅ Team-based document access in library
- ✅ Team-based RAG retrieval (all SQL queries)
- ✅ Teams API (create, list, add/remove members)
- ✅ Backward compatible with department-based access
- ✅ Database migration applied
- ✅ Build successful

---

**Your MEMORA now enforces organization boundaries by email domain and supports flexible team-based access control!**

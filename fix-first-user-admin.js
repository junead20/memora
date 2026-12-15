// Script to ensure the first user in each organization is an ADMIN
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function fixFirstUserAdmin() {
  console.log('\n🔍 Checking organizations...\n');

  const organizations = await prisma.organization.findMany({
    include: {
      members: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
        },
      },
    },
  });

  for (const org of organizations) {
    console.log(`📁 Organization: ${org.name} (${org.slug})`);
    console.log(`   Members: ${org.members.length}`);

    if (org.members.length === 0) {
      console.log('   ⚠️  No members found\n');
      continue;
    }

    // Get admins and first user
    const admins = org.members.filter(m => m.role === 'ADMIN');
    const firstUser = org.members[0];

    console.log(`   First user: ${firstUser.name} (${firstUser.email})`);
    console.log(`   Current role: ${firstUser.role}`);
    console.log(`   Admin count: ${admins.length}`);

    // If no admins exist, make first user admin
    if (admins.length === 0) {
      console.log(`   ✅ Fixing: Promoting ${firstUser.name} to ADMIN`);
      
      await prisma.user.update({
        where: { id: firstUser.id },
        data: { 
          role: 'ADMIN',
          roleApproved: true,
          requestedRole: null,
        },
      });

      await prisma.activity.create({
        data: {
          type: 'MEMBER_UPDATED',
          userId: firstUser.id,
          orgId: org.id,
          details: {
            action: 'PROMOTE_TO_ADMIN',
            reason: 'First user in organization',
            previousRole: firstUser.role,
            newRole: 'ADMIN',
          },
        },
      });

      console.log(`   ✨ ${firstUser.name} is now ADMIN!\n`);
    } else {
      console.log(`   ✓ Organization has ${admins.length} admin(s)\n`);
    }
  }

  console.log('✅ Done! All organizations verified.\n');
  await prisma.$disconnect();
}

fixFirstUserAdmin().catch(console.error);

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function checkOrgs() {
  const orgs = await prisma.organization.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      emailDomain: true,
      _count: { select: { members: true, documents: true } }
    }
  });

  console.log('\n=== Organizations ===');
  orgs.forEach(org => {
    console.log(`\n${org.name} (${org.slug})`);
    console.log(`  Email Domain: ${org.emailDomain || 'NOT SET (allows any domain)'}`);
    console.log(`  Members: ${org._count.members}`);
    console.log(`  Documents: ${org._count.documents}`);
  });

  const activities = await prisma.activity.findMany({
    where: { type: 'DOCUMENT_UPLOADED' },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      createdAt: true,
      details: true,
      user: { select: { name: true, email: true } }
    }
  });

  console.log('\n=== Recent Document Upload Activities ===');
  activities.forEach(act => {
    console.log(`\n${act.createdAt.toISOString()}`);
    console.log(`  Uploader: ${act.user.name} (${act.user.email})`);
    console.log(`  Document: ${act.details?.documentTitle || 'Unknown'}`);
    console.log(`  Notify Admins: ${act.details?.notifyAdmins ? 'YES' : 'NO'}`);
  });

  await prisma.$disconnect();
}

checkOrgs().catch(console.error);

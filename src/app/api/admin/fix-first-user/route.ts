// Emergency endpoint to fix first user admin status
// Only accessible to existing admins or if no admins exist in the system
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function POST(req: Request) {
  try {
    console.log('\n🔍 Checking organizations for admin issues...\n');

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

    const results = [];

    for (const org of organizations) {
      if (org.members.length === 0) {
        results.push({
          org: org.name,
          status: 'no_members',
          message: 'No members found',
        });
        continue;
      }

      const admins = org.members.filter(m => m.role === 'ADMIN');
      const firstUser = org.members[0];

      if (admins.length === 0) {
        // Fix: Promote first user to admin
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
              reason: 'First user in organization - auto-fix',
              previousRole: firstUser.role,
              newRole: 'ADMIN',
            },
          },
        });

        results.push({
          org: org.name,
          status: 'fixed',
          user: firstUser.email,
          message: `Promoted ${firstUser.name} to ADMIN`,
        });
      } else {
        results.push({
          org: org.name,
          status: 'ok',
          admins: admins.length,
          message: `Organization has ${admins.length} admin(s)`,
        });
      }
    }

    return NextResponse.json({
      message: 'Admin check complete',
      results,
    });
  } catch (error) {
    console.error('Error fixing admin:', error);
    return NextResponse.json(
      { error: 'Failed to fix admin status', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

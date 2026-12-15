require("dotenv").config({ quiet: true });
const { Client } = require("pg");

(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const result = await client.query(`
    SELECT
      u."passwordHash" IS NOT NULL AS has_password,
      u."roleApproved" AS approved,
      u."inviteTokenHash" IS NOT NULL AS invitation_pending,
      o."gmailSmtpEmail" IS NOT NULL AND o."gmailSmtpPasswordEncrypted" IS NOT NULL AS workspace_email_configured,
      pr."createdAt" AS reset_requested_at
    FROM "User" u LEFT JOIN "Organization" o ON o.id = u."orgId"
    LEFT JOIN "PasswordResetToken" pr ON pr."userId" = u.id
    WHERE LOWER(u.email) = LOWER($1)
  `, ["rithwik@cvr.ac.in"]);
  console.log(JSON.stringify({ accountFound: result.rowCount > 0, ...(result.rows[0] || {}) }));
  await client.end();
})().catch(() => {
  console.log("Could not check the requested account status.");
  process.exitCode = 1;
});

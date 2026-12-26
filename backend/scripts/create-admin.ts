/** Gives an existing account super administrator rights: npm run admin:create -w backend -- name@example.com */
import { db } from '../src/config/db.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run admin:create -w backend -- name@example.com');
  process.exit(1);
}
const { count } = await db.user.updateMany({ where: { email }, data: { platformRole: 'SUPER_ADMIN' } });
console.log(count ? `${email} is now a super administrator. Log in again to see the Administration page.` : `No account uses ${email}. Register it in the app first.`);
await db.$disconnect();
process.exitCode = count ? 0 : 1;

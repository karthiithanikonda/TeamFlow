import { db } from '../../config/db.js';

/** Platform switches that a super administrator can change without a new deployment. */
export async function platformSettings() {
  const rows = await db.platformSetting.findMany();
  const values = new Map(rows.map((row) => [row.key, row.value]));
  return { registrationOpen: values.get('registrationOpen') !== false };
}

export const registrationOpen = async () => (await platformSettings()).registrationOpen;

export async function savePlatformSetting(key: 'registrationOpen', value: boolean) {
  await db.platformSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

import { writeFileSync } from 'node:fs';
import { schema } from './schema.js';
export const freeze = `UPDATE kr36_v4_admin_state SET enabled=0 WHERE id=1;
UPDATE kr36_v4_chat_state SET enabled=0 WHERE id=1;
UPDATE kr36_v4_bot_state SET experiments_enabled=0 WHERE id=1;
UPDATE kr36_v4_state SET mode='maintenance' WHERE id=1;`;
const verify =
  'INSERT INTO v7_guard VALUES(CASE WHEN NOT EXISTS(SELECT 1 FROM v7_drift) THEN 1 ELSE 0 END);';
if (process.argv[2])
  writeFileSync(process.argv[2], freeze + '\n' + schema + '\n' + verify, { flag: 'wx' });

import { defaults, levels, validate } from '../admin/catalog.js';
import { readFileSync } from 'node:fs';
validate(defaults);
export const schema = readFileSync(new URL('../admin/sql/v7.sql', import.meta.url), 'utf8')
  .replace('__CONFIG__', JSON.stringify(defaults).replaceAll("'", "''"))
  .replace('__LEVELS__', JSON.stringify(levels));
if (process.argv.includes('--print')) console.log(schema);

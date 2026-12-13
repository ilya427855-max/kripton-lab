import { defaults, levels, validate } from '../admin/catalog.js';
import { readFileSync } from 'node:fs';
validate(defaults);
export const schema =
  readFileSync(new URL('../admin/sql/v7.sql', import.meta.url), 'utf8')
    .replace('__CONFIG__', JSON.stringify(defaults).replaceAll("'", "''"))
    .replace('__LEVELS__', JSON.stringify(levels)) +
  '\n' +
  readFileSync(new URL('../admin/migrations/0002_visits.sql', import.meta.url), 'utf8') +
  '\n' +
  readFileSync(new URL('../admin/migrations/0003_portal.sql', import.meta.url), 'utf8') +
  '\n' +
  readFileSync(new URL('../admin/migrations/0004_reactor.sql', import.meta.url), 'utf8');
if (process.argv.includes('--print')) console.log(schema);

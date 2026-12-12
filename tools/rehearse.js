import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {schema} from './schema.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync(process.argv[2],'utf8'))
const row=s=>db.prepare(s).get()
const totals=()=>row('select count(*) profiles,sum(xp) xp,sum(isotopes) kr,(select count(*) from kr36_v4_achievements) achievements from kr36_v4_balances')
const before=totals()
db.exec('begin;'+schema+';rollback;')
assert.deepEqual(totals(),before)
for(let i=0;i<2;i++){
db.exec('begin;'+schema+';commit;')
assert.deepEqual(totals(),before)
assert.deepEqual(row("select count(*) profiles,sum(xp) xp,sum(kr) kr,sum(json_array_length(data,'$.legacy')) achievements from v7_wallet"),before)
assert.equal(row('select count(*) n from v7_drift').n,0)
assert.equal(row('pragma integrity_check').integrity_check,'ok')
assert.equal(row('pragma foreign_key_check'),undefined)
assert.equal(row('select count(*) n from v7_ledger').n,before.profiles)
console.log({pass:i+1,profiles:before.profiles,achievements:before.achievements,drift:0,integrity:'ok'})}

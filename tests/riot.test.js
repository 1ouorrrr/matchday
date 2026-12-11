import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRiotCollector,parseRiotMatches} from '../server/riot.js';
import {openDatabase,importSchedule} from '../server/database.js';
const source=JSON.parse(readFileSync(new URL('../data/team-catalogs/riot-worlds-2026.json',import.meta.url),'utf8'));
const markup=matches=>'<script>self.__next_f.push('+JSON.stringify([1,'a:'+JSON.stringify({matches})+'\n'])+')</script>';
test('official Worlds roster, complete T1 schedule and SQLite import; incomplete teams rejected',async()=>{
 const c=createRiotCollector(async()=>new Response(markup(source.matches)));
 const teams=await c.teams(2026);assert.equal(teams.length,19);
 const t1=teams.find(t=>t.code==='T1');assert.equal(t1.collectable,true);
 const d=await c.collect({teamId:t1.id,year:2026,color:'#123456'});
 assert.equal(d.matches.length,6);assert.ok(d.matches.every(m=>m.team1===t1.id||m.team2===t1.id));
 const db=openDatabase(':memory:');try{importSchedule(db,d);assert.equal(db.prepare('SELECT count(*) AS n FROM matches WHERE dataset_id=?').get(d.id).n,6);}finally{db.close();}
 const missing=teams.find(t=>t.code==='KC');assert.equal(missing.collectable,false);
 await assert.rejects(()=>c.collect({teamId:missing.id,year:2026,color:'#123456'}),/不完全|不完|불완전/);
 await assert.rejects(()=>c.teams(2025),/검증되지/);
});
test('official source schema mismatch and unexpected roster are not silently accepted',async()=>{
 assert.throws(()=>parseRiotMatches('<html></html>'),/불완전/);
 const bad=structuredClone(source.matches);bad[0].matchTeams[0].teamId='foreign-team';
 const c=createRiotCollector(async()=>new Response(markup(bad)));
 await assert.rejects(()=>c.collect({teamId:source.teams[0].id,year:2026,color:'#123456'}),/참가팀/);
});

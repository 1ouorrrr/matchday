import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSnapshot,readCached} from '../public/cache.js';
test('device snapshot excludes account secrets and notes; ALL derives only current registrations',()=>{
  const entry={meta:{id:'one',title:'Team one',defaultTeam:'A',defaultTeamLabel:'A',sourceName:'fixtures',sourceUrl:'https://example.com',email:'private@example.invalid',password:'secret',personal:true,teams:[{id:'A',name:'A',color:'#123456'},{id:'B',name:'B',color:'#654321'}]},matches:[{id:'match1',dataset_id:'one',starts_at:'2026-01-01T00:00:00Z',date:'2026-01-01',time:'09:00',team1:'A',team2:'B',note:'private memo',saved:1}]};
  const snapshot=makeSnapshot([entry]);const raw=JSON.stringify(snapshot);
  for(const secret of ['private@example.invalid','secret','private memo','"saved"','"personal"'])assert.ok(!raw.includes(secret));
  const detail=readCached(snapshot,'/api/matches/match1','one');assert.equal(detail.note,undefined);assert.equal(detail.team1,'A');
  assert.equal(readCached(snapshot,'/api/all').matches.length,1);
  const removed=makeSnapshot([]);assert.equal(readCached(removed,'/api/all').matches.length,0);
  assert.equal(readCached(snapshot,'/api/meta','another-user'),null);
});

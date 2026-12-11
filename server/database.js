import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import {setupAuth} from './auth.js';

import {datasetDir, validateSchedule} from './schedule.js';
export {datasetDir, validateSchedule, validDate} from './schedule.js';
export function openDatabase(path=process.env.DB_PATH || './data/lck.sqlite',{sync=true}={}) {
  if(path!==':memory:')mkdirSync(dirname(resolve(path)),{recursive:true});
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS datasets(id TEXT PRIMARY KEY, metadata TEXT NOT NULL, digest TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS teams(dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,id TEXT NOT NULL,name TEXT NOT NULL,color TEXT NOT NULL,PRIMARY KEY(dataset_id,id));
    CREATE TABLE IF NOT EXISTS matches(dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,id TEXT NOT NULL,date TEXT NOT NULL,time TEXT NOT NULL,starts_at TEXT NOT NULL,
      team1 TEXT NOT NULL,team2 TEXT NOT NULL,score1 INTEGER,score2 INTEGER,status TEXT NOT NULL,stage TEXT NOT NULL,format TEXT NOT NULL,venue TEXT NOT NULL DEFAULT '',
      PRIMARY KEY(dataset_id,id),FOREIGN KEY(dataset_id,team1) REFERENCES teams(dataset_id,id),FOREIGN KEY(dataset_id,team2) REFERENCES teams(dataset_id,id),CHECK(team1!=team2));
    CREATE INDEX IF NOT EXISTS matches_date ON matches(dataset_id,date,time);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS favorites(session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,dataset_id TEXT NOT NULL,match_id TEXT NOT NULL,note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=300),
      PRIMARY KEY(session_id,dataset_id,match_id),FOREIGN KEY(dataset_id,match_id) REFERENCES matches(dataset_id,id) ON DELETE CASCADE);`);
  if(!db.prepare('PRAGMA table_info(datasets)').all().some(c=>c.name==='owner'))db.exec("ALTER TABLE datasets ADD COLUMN owner TEXT NOT NULL DEFAULT ''");
  if(!db.prepare('PRAGMA table_info(teams)').all().some(c=>c.name==='short_name'))db.exec("ALTER TABLE teams ADD COLUMN short_name TEXT NOT NULL DEFAULT ''");
  setupAuth(db);
  db.exec('CREATE TABLE IF NOT EXISTS hidden_datasets(session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,PRIMARY KEY(session_id,dataset_id))');
  try { if(sync) syncDatasets(db); } catch(e) {db.close();throw e;}
  return db;
}
export function syncDatasets(db) {
  const inputs=readdirSync(datasetDir).filter(x=>x.endsWith('.json')).sort().map(file=>validateSchedule(JSON.parse(readFileSync(new URL(file,datasetDir),'utf8'))));
  if(new Set(inputs.map(x=>x.id)).size!==inputs.length)throw new Error('데이터셋 ID가 중복됩니다.');
  db.exec('BEGIN IMMEDIATE');
  try {
    for(const data of inputs)importSchedule(db,data,{transaction:false});
    // Removed files are hidden, not deleted; favorites survive reinstallation of the same IDs.
    const active=inputs.map(x=>x.id);
    for(const row of db.prepare("SELECT id,metadata FROM datasets WHERE owner=''").all()){
      const meta=JSON.parse(row.metadata);meta.enabled=active.includes(row.id);
      db.prepare('UPDATE datasets SET metadata=? WHERE id=?').run(JSON.stringify(meta),row.id);
    }
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export function importSchedule(db,input,{transaction=true}={}) {
  const d=validateSchedule(input);
  const digest=createHash('sha256').update(JSON.stringify(d)).digest('hex');
  if(db.prepare('SELECT digest FROM datasets WHERE id=?').get(d.id)?.digest===digest)return;
  if(transaction)db.exec('BEGIN IMMEDIATE');
  try {
    const {teams,matches,...meta}=d;
    db.prepare('INSERT INTO datasets(id,metadata,digest) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET metadata=excluded.metadata,digest=excluded.digest').run(d.id,JSON.stringify({...meta,enabled:true}),digest);
    const team=db.prepare('INSERT INTO teams(dataset_id,id,name,color,short_name) VALUES(?,?,?,?,?) ON CONFLICT(dataset_id,id) DO UPDATE SET name=excluded.name,color=excluded.color,short_name=excluded.short_name');
    for(const t of teams)team.run(d.id,t.id,t.name,t.color,t.shortName||t.id);
    const match=db.prepare(`INSERT INTO matches VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(dataset_id,id) DO UPDATE SET date=excluded.date,time=excluded.time,starts_at=excluded.starts_at,team1=excluded.team1,team2=excluded.team2,score1=excluded.score1,score2=excluded.score2,status=excluded.status,stage=excluded.stage,format=excluded.format,venue=excluded.venue`);
    for(const m of matches){
      const utc=new Date(m.startsAt),kst=new Date(utc.getTime()+9*3600000).toISOString();
      match.run(d.id,m.id,kst.slice(0,10),kst.slice(11,16),utc.toISOString(),m.team1,m.team2,m.score1,m.score2,m.status,m.stage,m.format,m.venue||'');
    }
    const wanted=new Set(matches.map(x=>x.id));
    for(const row of db.prepare('SELECT id FROM matches WHERE dataset_id=?').all(d.id))if(!wanted.has(row.id))db.prepare('DELETE FROM matches WHERE dataset_id=? AND id=?').run(d.id,row.id);
    const wantedTeams=new Set(teams.map(x=>x.id));
    for(const row of db.prepare('SELECT id FROM teams WHERE dataset_id=?').all(d.id))if(!wantedTeams.has(row.id))db.prepare('DELETE FROM teams WHERE dataset_id=? AND id=?').run(d.id,row.id);
    if(transaction)db.exec('COMMIT');
  }catch(e){if(transaction)db.exec('ROLLBACK');throw e;}
}

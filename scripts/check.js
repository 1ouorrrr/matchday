import {readdirSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {validateSchedule,datasetDir} from '../server/schedule.js';
for(const file of readdirSync(datasetDir).filter(x=>x.endsWith('.json'))){const d=validateSchedule(JSON.parse(readFileSync(new URL(file,datasetDir),'utf8')));console.log(`VALID ${file}: ${d.matches.length} matches`);}
for(const folder of ['server','public','scripts','tests','api'])for(const file of readdirSync(folder).filter(x=>x.endsWith('.js'))){const result=spawnSync(process.execPath,['--check',`${folder}/${file}`],{stdio:'inherit'});if(result.status)process.exit(result.status);}
console.log('Data and JavaScript syntax checks passed.');

import {readFileSync} from 'node:fs';
import {openDatabase,importSchedule} from '../server/database.js';
const file=process.argv[2];
if(!file) {console.error('사용법: npm run import -- ./data/schedule.json (파일이 DB 일정 전체를 대체합니다)');process.exit(1);}
const db=openDatabase();
try {const data=JSON.parse(readFileSync(file,'utf8'));importSchedule(db,data);console.log(`${data.matches.length}경기를 DB에 반영했습니다. 누락된 기존 경기 및 해당 관심 기록은 삭제됩니다.`);}
finally {db.close();}

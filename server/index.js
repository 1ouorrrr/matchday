import { createSupabaseApp } from './supabase-app.js';
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const server = createSupabaseApp();
server.listen(port,host,()=>console.log(`MATCHDAY (Supabase): http://localhost:${port}`));
function stop(){server.close(()=>process.exit(0));}
process.on('SIGTERM',stop);
process.on('SIGINT',stop);

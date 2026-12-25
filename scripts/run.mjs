import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const web=fileURLToPath(new URL('../apps/web/',import.meta.url));
const next=require.resolve('next/dist/bin/next');
const mode=process.argv[2]==='start'?'start':'dev';
const apiArgs=[...(mode==='dev'?['--watch']:[]),'apps/api/src/server.ts'];
const children=[
  spawn('bun',apiArgs,{cwd:root,stdio:'inherit'}),
  spawn(process.execPath,[next,mode,'--hostname','127.0.0.1'],{cwd:web,stdio:'inherit'})
];
let stopping=false;
function stop(code=0) {
  if(stopping) return;
  stopping=true; process.exitCode=code;
  for(const child of children) child.kill('SIGTERM');
}
for(const child of children) {
  child.on('error',e=>{console.error(e.message);stop(1);});
  child.on('exit',code=>stop(code || 0));
}
process.on('SIGINT',()=>stop());
process.on('SIGTERM',()=>stop());

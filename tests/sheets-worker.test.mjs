import './helpers/render-components.mjs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';

registerHooks({resolve(specifier,context,next){
  const mocks={'server-only':'export {};','@/lib/db':'export const db=()=>globalThis.workerTestDb;'};
  return Object.hasOwn(mocks,specifier)?{url:'data:text/javascript,'+encodeURIComponent(mocks[specifier]),shortCircuit:true}:next(specifier,context);
}});
const {startSheetsWorker}=await import('../src/modules/sheets/worker.ts');

test('el trabajador espera a terminar, se acerca al vencimiento y evita consultas remotas antes de tiempo',async()=>{
  const previous={timeout:globalThis.setTimeout,fetch:globalThis.fetch,token:process.env.GUSTI_INTERNAL_SYNC_TOKEN,worker:process.env.SHEETS_WORKER_ENABLED};
  const timers=[];let requests=0,resolveRequest;
  let schedule={enabled:false,nextRunAt:null};
  globalThis.workerTestDb={sheetsConnection:{findUnique:async()=>schedule}};
  globalThis.setTimeout=(callback,delay)=>{const handle={callback,delay,unref(){}};timers.push(handle);return handle;};
  globalThis.fetch=async()=>{requests++;await new Promise(resolve=>{resolveRequest=resolve;});};
  process.env.SHEETS_WORKER_ENABLED='true';
  try {
    startSheetsWorker();startSheetsWorker();assert.equal(timers.length,1);assert.equal(timers[0].delay,60000);
    await timers.shift().callback();assert.equal(requests,0);assert.equal(timers[0].delay,60000);
    schedule={enabled:true,nextRunAt:new Date(Date.now()+12000)};
    await timers.shift().callback();assert.equal(requests,0);assert.ok(timers[0].delay>10000&&timers[0].delay<=12000);
    schedule={enabled:true,nextRunAt:new Date(0)};
    const running=timers.shift().callback();await Promise.resolve();
    assert.equal(requests,1);assert.equal(timers.length,0);
    resolveRequest();await running;assert.equal(timers.length,1);assert.equal(timers[0].delay,60000);
    // A temporary database failure still schedules a bounded retry.
    globalThis.workerTestDb.sheetsConnection.findUnique=async()=>{throw Error('Temporary database failure');};
    await timers.shift().callback();assert.equal(requests,1);assert.equal(timers[0].delay,60000);
  }finally{
    globalThis.setTimeout=previous.timeout;globalThis.fetch=previous.fetch;
    delete globalThis.sheetsTimer;delete globalThis.workerTestDb;
    for(const [key,value] of [['GUSTI_INTERNAL_SYNC_TOKEN',previous.token],['SHEETS_WORKER_ENABLED',previous.worker]])if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});

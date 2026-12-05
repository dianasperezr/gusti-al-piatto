import './helpers/render-components.mjs';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sheetKeys, sheetFields, defaultColumns, mergeRow, codeSchema, bindingsSchema, spreadsheetId } from '../src/modules/sheets/model.ts';

registerHooks({ resolve(specifier, context, nextResolve) {
  const mocks = {
    'server-only': 'export {};',
    'pg': 'export class Client { async connect() {} async end() {} async query() { return {rows:[{locked:!globalThis.sheetsTest.locked}]}; } }',
    '@/lib/db': 'export function db() { return globalThis.sheetsTest.db; }',
  };
  if (specifier === './google' && context.parentURL?.includes('/sheets/')) return { url: 'data:text/javascript,' + encodeURIComponent('export class SheetsApi { async metadata() { return globalThis.sheetsTest.api.metadata(); } async readMany(titles) { return globalThis.sheetsTest.api.readMany(titles); } async request(path, data) { return globalThis.sheetsTest.api.request(path,data); } }'), shortCircuit: true };
  return Object.hasOwn(mocks,specifier) ? {url:'data:text/javascript,'+encodeURIComponent(mocks[specifier]),shortCircuit:true} : nextResolve(specifier,context);
} });
const { syncSheets, toRow } = await import('../src/modules/sheets/sync.ts');
const category = {id:'category',kind:'CATEGORY',name:'Pastas',description:'Hechas en casa',categoryId:null,archivedAt:null,published:true,active:true,options:{}};
const product = {id:'product',kind:'PRODUCT',sheetCode:1,name:'Pasta',description:'Tomate',categoryId:'category',subcategoryId:null,archivedAt:null,priceCents:10000,published:true,active:true,options:{available:true,details:'',ingredients:[],groups:[]}};
const row = p => sheetKeys.map(k => ({...toRow(p), type:'Principal',group:'',min:'',max:'',rowKey:''})[k] ?? '');
function setup({ remote = true, baseline = true, products = [product] } = {}) {
  const state = { records: structuredClone([category,...products]), config: {id:'main',spreadsheet:'a'.repeat(25),credentials:'encrypted',enabled:true,bindings:[{sheetId:1,categoryId:'category',headerRow:3,columns:defaultColumns,version:2,headers:Object.values(sheetFields)}],baseline:baseline ? {category:toRow(category),...Object.fromEntries(products.map(p => [p.id,toRow(p)]))} : {},pending:{},structure:{version:2,template:{sheetId:99,headerRow:3,columns:defaultColumns,headers:Object.values(sheetFields)}}}, sheets: [{id:1,title:'Pastas',cells:[['Pastas','Hechas en casa','active'],[],Object.values(sheetFields),...(remote ? products.map(row) : [])]}], audits:[], failures:0, writes:0, reserved:[] };
  const db = {
    sheetsConnection: { findUnique:async () => structuredClone(state.config), update:async ({data}) => Object.assign(state.config,structuredClone(data)) },
    content: {
      findMany:async ({where}) => structuredClone(where.kind === 'CATEGORY' ? state.records.filter(r => r.kind==='CATEGORY' && !r.categoryId && !r.archivedAt) : state.records),
      findUnique:async () => null,
      findFirst:async () => null,
      update:async ({where,data}) => {const r=state.records.find(r=>r.id===where.id); Object.assign(r,structuredClone(data)); return structuredClone(r);},
      create:async ({data}) => {const r={id:'new-'+state.records.length, sheetCode:state.records.length,...data}; r.sheetCode ||= state.records.length; state.records.push(r); return structuredClone(r);},
      deleteMany:async ({where}) => {state.records=state.records.filter(r=>!where.id.in.includes(r.id));},
    },
    audit:{create:async ({data}) => state.audits.push(data)},
    $queryRaw:async () => state.reserved,
    $transaction:async callback => { const before=structuredClone({records:state.records,config:state.config}); try {return await callback(db);} catch(e) {Object.assign(state,before); throw e;} },
  };
  state.sheets.push({id:99,title:'Plantilla',cells:[[],[],Object.values(sheetFields)]});state.db=db;
  state.api={
    metadata:async () => ({properties:{title:'Test'},sheets:state.sheets.map(s=>({properties:{sheetId:s.id,title:s.title,gridProperties:{rowCount:1500,columnCount:52}}}))}),
    readMany:async titles => structuredClone(titles.map(title=>state.sheets.find(s=>s.title===title).cells)),
    request:async (_,data) => {
      if(state.failures) {state.failures--;throw new Error('Fallo de conexión simulado');}
      state.writes++;
      const replies=[];
      for(const req of data.requests) {
        if(req.moveDimension) { const {source,destinationIndex}=req.moveDimension;const s=state.sheets.find(s=>s.id===source.sheetId);for(const row of s.cells){while(row.length<52)row.push('');row.splice(destinationIndex>source.startIndex?destinationIndex-1:destinationIndex,0,row.splice(source.startIndex,1)[0]);} }
        if(req.duplicateSheet) {const r=req.duplicateSheet;const source=state.sheets.find(s=>s.id===r.sourceSheetId);const id=100+state.sheets.length;state.sheets.push({id,title:r.newSheetName,cells:structuredClone(source.cells)});replies.push({duplicateSheet:{properties:{sheetId:id}}});}
        if(req.updateSheetProperties) { const p=req.updateSheetProperties.properties; if(p.title) state.sheets.find(s=>s.id===p.sheetId).title=p.title; }
        if(req.updateCells) {const {range,rows}=req.updateCells;const s=state.sheets.find(s=>s.id===range.sheetId);if(!rows){if(range.endRowIndex){for(let r=range.startRowIndex;r<range.endRowIndex;r++)s.cells[r]=[];}else s.cells=s.cells.slice(0,range.startRowIndex);continue;} while(s.cells.length<=range.startRowIndex) s.cells.push([]); const row=s.cells[range.startRowIndex]; while(row.length<=range.startColumnIndex) row.push(''); row[range.startColumnIndex]=rows[0].values[0].userEnteredValue.stringValue;}
      }
      if(state.failAfterWrite) {state.failAfterWrite=false;throw new Error('Respuesta perdida');}
      return {replies};
    },
  };
  state.reads=0;state.catalogReads=0;state.metadataReads=0;
  for(const [object,key,counter] of [[state.api,'readMany','reads'],[state.api,'metadata','metadataReads'],[db.content,'findMany','catalogReads']]) {
    const original=object[key];object[key]=async (...args)=>{state[counter]++;return original(...args);};
  }
  globalThis.sheetsTest=state; return state;
}
test('códigos, enlaces y correspondencia rechazan identificadores y columnas ambiguas', () => {
  assert.equal(codeSchema.parse('007'),7);
  for(const value of ['000','1000','-1','1.2','abc']) assert.throws(()=>codeSchema.parse(value));
  assert.throws(()=>spreadsheetId('https://example.com/'+'x'.repeat(25)));
  assert.throws(()=>bindingsSchema.parse([{sheetId:1,categoryId:'a',headerRow:3,columns:{...defaultColumns,name:0}}]));
});
test('tres versiones fusionan campos distintos y detectan edición simultánea',()=>{
  const base=toRow(product), local={...base,name:'Local'},remote={...base,description:'Remoto'};
  assert.deepEqual(mergeRow(base,local,remote).conflicts,[]);
  assert.equal(mergeRow(base,local,remote).merged.description,'Remoto');
  assert.deepEqual(mergeRow(base,local,{...remote,name:'Otro'}).conflicts,['name']);
});
test('exporta plantilla y conserva columnas ajenas',async()=>{
  const s=setup({remote:false,baseline:false}); s.sheets[0].cells.push(Array(12).fill('')); s.sheets[0].cells[3][20]='Nota privada';
  await syncSheets(true);
  assert.equal(s.sheets[0].cells[3][20],'Nota privada');
  assert.equal(s.sheets[0].cells[4][0],'001');
  assert.deepEqual(s.config.pending,{});
});
test('importa precio y exporta descripción en el mismo ciclo sin tocar fotos ni opciones',async()=>{
  const s=setup(); s.sheets[0].cells[3][6]='120'; s.records[1].description='Desde Gusti'; s.records[1].mediaId='foto';
  await syncSheets(true);
  assert.equal(s.records[1].priceCents,12000); assert.equal(s.records[1].mediaId,'foto');
  assert.equal(s.sheets[0].cells[3][3],'Desde Gusti');
});
test('un conflicto cancela la importación completa sin escribir Google',async()=>{
  const s=setup(); s.sheets[0].cells[3][2]='Remoto'; s.records[1].name='Local';
  await assert.rejects(syncSheets(true),/Conflicto/);
  assert.equal(s.records[1].name,'Local'); assert.equal(s.writes,0); assert.deepEqual(s.config.pending,{});
});
test('alta remota recibe identificador y un reintento de envío no duplica el platillo',async()=>{
  const s=setup(); const fresh=row({...product,name:'Nueva'});fresh[0]='';s.sheets[0].cells.push(fresh);s.failures=1;
  await assert.rejects(syncSheets(true),/simulado/); assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,2);
  assert.ok(s.config.pending.patches.length);
  await syncSheets(true); assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,2);assert.match(s.sheets[0].cells[4][0],/^\d{3}$/);
});
test('respuesta perdida después de escribir se reconoce como entrega ya realizada',async()=>{
  const s=setup();s.records[1].description='Nuevo';s.failAfterWrite=true;
  await assert.rejects(syncSheets(true),/perdida/);
  const writes=s.writes;await syncSheets(true);assert.equal(s.writes,writes);assert.deepEqual(s.config.pending,{});
});
test('un cambio remoto durante una entrega pendiente no se sobrescribe',async()=>{
  const s=setup();s.records[1].description='Nuevo';s.failures=1;
  await assert.rejects(syncSheets(true));s.sheets[0].cells[3][2]='Editado mientras tanto';
  await assert.rejects(syncSheets(true),/entrega pendiente/);assert.equal(s.sheets[0].cells[3][2],'Editado mientras tanto');
});
test('borrado explícito remoto elimina el registro y vacía toda su fila',async()=>{
  const s=setup();s.sheets[0].cells[3][8]='deleted';s.sheets[0].cells[3][20]='Dato del platillo';
  await syncSheets(true);assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,0);assert.equal(s.sheets[0].cells[3][0],'');assert.equal(s.sheets[0].cells[3][20],'');
});
test('eliminar en Gusti limpia la fila y una fila faltante se restaura',async()=>{
  const s=setup();s.records=s.records.filter(r=>r.kind!=='PRODUCT');s.reserved=[{contentId:'product'}];
  await syncSheets(true);assert.equal(s.sheets[0].cells[3][0],'');
  const missing=setup({remote:false});await syncSheets(true);assert.equal(missing.sheets[0].cells[3][0],'001');
});
test('rechaza duplicados, fórmulas y trabajadores concurrentes',async()=>{
  let s=setup();s.sheets[0].cells.push(row(product));await assert.rejects(syncSheets(true),/duplicado/);
  s=setup();s.sheets[0].cells[3][2]='=IMPORTXML("url")';await assert.rejects(syncSheets(true),/fórmulas/);
  s=setup();s.locked=true;await assert.rejects(syncSheets(true),/en curso/);
});
test('el nombre de categoría se sincroniza con su pestaña en ambas direcciones',async()=>{
  let s=setup();s.records[0].name='Pizzas';await syncSheets(true);assert.equal(s.sheets[0].title,'Pizzas');
  s=setup();s.sheets[0].title='Ensaladas';await syncSheets(true);assert.equal(s.records[0].name,'Ensaladas');
});

test('mover un platillo entre pestañas mueve su categoría sin duplicarlo',async()=>{
  const s=setup();
  const other={...category,id:'second',name:'Pizzas'};
  s.records.push(other);s.config.baseline.second=toRow(other);
  s.config.bindings.push({...s.config.bindings[0],sheetId:2,categoryId:'second'});
  const moved=s.sheets[0].cells.pop();s.sheets.push({id:2,title:'Pizzas',cells:[['Pizzas',other.description,'active'],[],Object.values(sheetFields),moved]});
  await syncSheets(true);assert.equal(s.records.find(r=>r.id==='product').categoryId,'second');assert.equal(s.sheets[0].cells.length,3);
  await syncSheets(true);assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,1);
});
test('mover desde Gusti limpia la fila anterior y exporta a la categoría nueva',async()=>{
  const s=setup();const other={...category,id:'second',name:'Pizzas'};
  s.records.push(other);s.config.baseline.second=toRow(other);s.records[1].categoryId='second';
  s.config.bindings.push({...s.config.bindings[0],sheetId:2,categoryId:'second'});
  s.sheets.push({id:2,title:'Pizzas',cells:[['Pizzas',other.description,'active'],[],Object.values(sheetFields)]});
  await syncSheets(true);assert.equal(s.sheets[0].cells[3][0],'');assert.equal(s.sheets.find(s=>s.id===2).cells[3][0],'001');
});
test('las credenciales se cifran y una clave alterada no puede descifrarlas',async()=>{
  const {encryptCredentials,SheetsApi}=await import('../src/modules/sheets/google.ts');
  const old=process.env.SHEETS_ENCRYPTION_KEY;process.env.SHEETS_ENCRYPTION_KEY='ab'.repeat(32);
  try {
    const secret=JSON.stringify({type:'service_account',client_email:'gusti@project.iam.gserviceaccount.com',private_key:'private'.repeat(30)});
    const encrypted=encryptCredentials(secret);assert.ok(!encrypted.includes('private'));assert.ok(!encrypted.includes('gserviceaccount'));
    assert.doesNotThrow(()=>new SheetsApi('test',encrypted));process.env.SHEETS_ENCRYPTION_KEY='cd'.repeat(32);
    assert.throws(()=>new SheetsApi('test',encrypted));
  } finally {if(old) process.env.SHEETS_ENCRYPTION_KEY=old;else delete process.env.SHEETS_ENCRYPTION_KEY;}
});

test('primera vinculación completa los campos vacíos y enlaza por nombre único sin duplicar',async()=>{
  const s=setup({baseline:false});s.sheets[0].cells[3]=['','Principal','Pasta'];
  await syncSheets(true);assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,1);
  assert.equal(s.sheets[0].cells[3][0],'001');assert.equal(s.sheets[0].cells[3][3],'Tomate');assert.equal(s.sheets[0].cells[3][6],'100.00');
});
test('nombres ambiguos no se vinculan ni crean duplicados',async()=>{
  const s=setup({baseline:false});s.records.push({...product,id:'copy',sheetCode:2});s.sheets[0].cells[3]=['','Principal','Pasta'];
  await assert.rejects(syncSheets(true),/varios platillos/);assert.equal(s.writes,0);
});
test('las variantes tienen filas propias y cambian precio y nombre sin perder su fotografía',async()=>{
  const p={...product,options:{...product.options,groups:[{name:'Tamaño',min:1,max:1,choices:[{name:'Grande',cents:2500,mediaId:'58c4e858-06d8-4674-9979-69b4eca168ba'}]}]}};
  const s=setup({products:[p],remote:false});await syncSheets(true);
  assert.equal(s.sheets[0].cells[4][0],'001');assert.equal(s.sheets[0].cells[4][1],'Variante');
  s.sheets[0].cells[4][2]='Extra grande';s.sheets[0].cells[4][6]='35.50';
  await syncSheets(true);const choice=s.records.find(r=>r.id==='product').options.groups[0].choices[0];
  assert.equal(choice.name,'Extra grande');assert.equal(choice.cents,3550);assert.equal(choice.mediaId,p.options.groups[0].choices[0].mediaId);
  await syncSheets(true);assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,1);
});
test('nuevas categorías y platillos sin categoría copian Plantilla sin importar sus ejemplos',async()=>{
  const s=setup();s.records.push({...category,id:'newcat',name:'Postres'},{...product,id:'unassigned',sheetCode:2,categoryId:null});
  s.sheets.find(s=>s.id===99).cells.push(row({...product,name:'Ejemplo de plantilla'}));
  await syncSheets(true);assert.ok(s.sheets.some(s=>s.title==='Postres'));const unassigned=s.sheets.find(s=>s.title==='Sin categoría');
  assert.equal(unassigned.cells[3][0],'002');assert.equal(s.records.find(r=>r.id==='unassigned').categoryId,null);
  assert.ok(!s.records.some(r=>r.name==='Ejemplo de plantilla'));
});
test('columnas movidas se reconocen automáticamente conservando cambios pendientes de Gusti',async()=>{
  const s=setup();s.records[1].description='Actualizado en Gusti';
  s.sheets[0].cells.forEach(r=>r.splice(2,0,''));s.sheets[0].cells[2][2]='Nota ajena';s.sheets[0].cells[3][2]='Conservar';
  await syncSheets(true);assert.equal(s.config.bindings[0].columns.name,3);
  assert.equal(s.sheets[0].cells[3][2],'Conservar');assert.equal(s.sheets[0].cells[3][4],'Actualizado en Gusti');
});
test('escaneo obsoleto se rechaza y Plantilla nunca queda vinculada como categoría',async()=>{
  const {buildScan,applyScan}=await import('../src/modules/sheets/scan.ts');const s=setup();
  s.config.bindings.push({...s.config.bindings[0],sheetId:99,categoryId:'templateCategory'});
  const scan=await buildScan(s.config,s.api);assert.equal(scan.bindings.length,1);
  s.sheets[0].cells[2][2]='Campo desconocido';await assert.rejects(applyScan(s.config,s.api,scan));assert.equal(s.writes,0);
});
test('recuperar una entrega pendiente mediante escaneo conserva cambios remotos nuevos sin duplicar altas',async()=>{
  const {buildScan,applyScan}=await import('../src/modules/sheets/scan.ts');const s=setup();
  const fresh=row({...product,name:'Nuevo'});fresh[0]='';s.sheets[0].cells.push(fresh);s.failures=1;
  await assert.rejects(syncSheets(true));s.sheets[0].cells[4][3]='Editado durante el fallo';
  const scan=await buildScan(s.config,s.api);await applyScan(s.config,s.api,scan);
  // A divergent nonempty initial value is a conflict, never a silent overwrite.
  await assert.rejects(syncSheets(true),/Conflicto/);assert.equal(s.records.filter(r=>r.name==='Nuevo').length,1);
  assert.equal(s.sheets[0].cells[4][3],'Editado durante el fallo');
});

test('solo se admiten las siete frecuencias y se respeta el vencimiento exacto',async()=>{
  const {syncIntervals,intervalSchema,syncIsDue,nextSync}=await import('../src/modules/sheets/schedule.ts');
  const now=new Date('2026-12-01T00:00:00Z');
  assert.deepEqual(syncIntervals.map(([minutes])=>minutes),[1440,720,360,60,30,15,1]);
  for(const [minutes] of syncIntervals) assert.equal(nextSync(minutes,now).getTime()-now.getTime(),minutes*60000);
  for(const value of ['0','2','1.5','abc','-1','10080']) assert.throws(()=>intervalSchema.parse(value));
  assert.equal(intervalSchema.parse('15'),15);
  assert.equal(syncIsDue({enabled:true,nextRunAt:now},now),true);
  assert.equal(syncIsDue({enabled:true,nextRunAt:nextSync(1,now)},now),false);
  assert.equal(syncIsDue({enabled:false},now),false);
});

test('pausa o programación futura no consultan Google ni catálogo ni toman el bloqueo',async()=>{
  for(const enabled of [false,true]) {
    const s=setup();s.config.enabled=enabled;s.config.nextRunAt=new Date(Date.now()+3600000);s.locked=true;
    assert.equal((await syncSheets()).ran,false);
    assert.equal(s.reads+s.metadataReads+s.catalogReads+s.writes,0);
  }
});

test('un ciclo automático reserva la siguiente fecha; el manual puede adelantarlo',async()=>{
  const s=setup();s.config.intervalMinutes=720;
  const before=Date.now();assert.equal((await syncSheets()).ran,true);
  assert.ok(new Date(s.config.nextRunAt).getTime()>=before+720*60000);assert.ok(s.config.lastAttempt);
  const reads=s.reads;assert.equal((await syncSheets()).ran,false);assert.equal(s.reads,reads);
  s.config.enabled=false;assert.equal((await syncSheets(true)).ran,true);assert.equal(s.config.nextRunAt,null);
});

test('un error respeta el intervalo persistido y el reintento manual conserva la entrega',async()=>{
  const s=setup();s.config.intervalMinutes=30;s.records[1].description='Nuevo';s.failures=1;
  const before=Date.now();await assert.rejects(syncSheets(),/simulado/);
  assert.ok(new Date(s.config.nextRunAt).getTime()>=before+30*60000);
  const reads=s.reads;assert.equal((await syncSheets()).ran,false);assert.equal(s.reads,reads);
  await syncSheets(true);assert.equal(s.sheets[0].cells[3][3],'Nuevo');assert.deepEqual(s.config.pending,{});
});

test('sin cambios solo lee las pestañas vinculadas y no escribe en Google',async()=>{
  const s=setup();s.sheets.push({id:77,title:'Notas',cells:[['No importar']]});
  const result=await syncSheets(true);
  assert.equal(result.changed,false);assert.equal(s.writes,0);assert.equal(s.reads,1);assert.equal(s.metadataReads,1);
});

test('Plantilla cambia el orden de columnas completas en todas las categorías sin perder variantes ni notas',async()=>{
  const p={...product,options:{...product.options,groups:[{name:'Tamaño',min:1,max:1,choices:[{name:'Grande',cents:2500}]}]}};
  const s=setup({products:[p],remote:false});await syncSheets(true);
  s.records.push({...category,id:'second',name:'Postres'});await syncSheets(true);
  const original=structuredClone(s.records);
  const sheet=s.sheets[0];for(const i of [2,3])while(sheet.cells[i].length<21)sheet.cells[i].push('');sheet.cells[2][20]='Notas';sheet.cells[3][20]='=SUM(1,2)';
  // Nombre moves C -> D, swapping with Descripción corta, as in the Sheets UI.
  await s.api.request('',{requests:[{moveDimension:{source:{sheetId:99,startIndex:2,endIndex:3},destinationIndex:4}}]});
  await syncSheets(true);
  for(const binding of s.config.bindings){assert.equal(binding.columns.name,3);assert.equal(binding.columns.description,2);}
  assert.equal(sheet.cells[3][3],'Pasta');assert.equal(sheet.cells[3][2],'Tomate');
  assert.equal(sheet.cells[4][3],'Grande');assert.equal(sheet.cells[3][20],'=SUM(1,2)');
  assert.deepEqual(s.records,original);assert.ok(!s.records.some(r=>r.name==='Plantilla'));
  const writes=s.writes;await syncSheets(true);assert.equal(s.writes,writes);
  // Reversal is also safe and restores the original mapping.
  await s.api.request('',{requests:[{moveDimension:{source:{sheetId:99,startIndex:3,endIndex:4},destinationIndex:2}}]});
  await syncSheets(true);assert.equal(s.config.bindings[0].columns.name,2);assert.deepEqual(s.records,original);
});

test('encabezados desconocidos o duplicados detienen la adaptación sin escribir ni importar',async()=>{
  for(const header of ['Campo desconocido','Precio']) {
    const s=setup();s.sheets.find(s=>s.id===99).cells[2][2]=header;
    s.records[1].description='Conservar local';const before=structuredClone(s.records);
    await assert.rejects(syncSheets(true),/encabezados|Encabezados|estructura/);
    assert.equal(s.writes,0);assert.deepEqual(s.records,before);
  }
});

test('movimientos de columnas conservan columnas ajenas incluso con huecos y desplazamientos a la derecha',async()=>{
  const {columnMoves}=await import('../src/modules/sheets/layout.ts');
  const permutations=list=>list.length?list.flatMap((value,index)=>permutations(list.filter((_,i)=>i!==index)).map(rest=>[value,...rest])):[[]];
  for(const target of permutations([0,1,2,3,4])) {
    const original=['a','b','c','nota1','nota2'],order=[...original];
    const layout=columns=>({headerRow:1,columns,headers:[]});
    const requests=columnMoves(1,layout({a:0,b:1,c:2}),layout({a:target[0],b:target[1],c:target[2]}),5);
    for(const {moveDimension:{source,destinationIndex}} of requests) order.splice(destinationIndex>source.startIndex?destinationIndex-1:destinationIndex,0,order.splice(source.startIndex,1)[0]);
    for(const [i,key] of ['a','b','c'].entries()) assert.equal(order[target[i]],key);
    assert.deepEqual(order.filter(x=>x.startsWith('nota')),['nota1','nota2']);
    assert.deepEqual([...order].sort(),[...original].sort());
  }
});

test('inactivo e inactive fuerzan No en ambas direcciones y conservan fotos, precios y variantes',async()=>{
  for(const status of ['inactivo','INACTIVE',' Desactivado ']) {
    const p={...product,mediaId:'foto',options:{...product.options,groups:[{name:'Tamaño',min:1,max:1,choices:[{name:'Grande',cents:2500}]}]}};
    const s=setup({products:[p],remote:false});await syncSheets(true);
    s.sheets[0].cells[3][8]=status;s.sheets[0].cells[3][9]='Sí';
    const result=await syncSheets(true);const stored=s.records.find(r=>r.id==='product');
    assert.equal(result.changed,true);assert.equal(stored.active,false);assert.equal(stored.published,false);assert.equal(stored.options.available,false);
    assert.equal(stored.mediaId,'foto');assert.equal(stored.priceCents,p.priceCents);assert.deepEqual(stored.options.groups,p.options.groups);
    for(const index of [3,4]) {assert.equal(s.sheets[0].cells[index][8],'inactive');assert.equal(s.sheets[0].cells[index][9],'No');}
    const writes=s.writes;assert.equal((await syncSheets(true)).changed,false);assert.equal(s.writes,writes);
  }
  const s=setup();s.records[1].active=false;s.records[1].published=false;
  await syncSheets(true);assert.equal(s.records[1].options.available,false);assert.equal(s.sheets[0].cells[3][9],'No');
});

test('un inactivo antiguo se corrige incluso si aún no tiene fila; activarlo no habilita pedidos por sí solo',async()=>{
  const s=setup({products:[{...product,active:false,published:false}],remote:false});
  await syncSheets(true);assert.equal(s.records[1].options.available,false);assert.equal(s.sheets[0].cells[3][9],'No');
  s.sheets[0].cells[3][8]='activo';await syncSheets(true);
  assert.equal(s.records[1].active,true);assert.equal(s.records[1].options.available,false);
  s.sheets[0].cells[3][9]='si';await syncSheets(true);assert.equal(s.records[1].options.available,true);assert.equal(s.sheets[0].cells[3][9],'Sí');
});

test('eliminar limpia principal, variantes y columnas propias sin alterar las filas vecinas, con reintento duradero',async()=>{
  const p={...product,options:{...product.options,groups:[{name:'Tamaño',min:1,max:1,choices:[{name:'Grande',cents:2500}]}]}};
  const s=setup({products:[p],remote:false});await syncSheets(true);
  for(const i of [3,4])s.sheets[0].cells[i][20]='Dato que debe desaparecer';
  s.sheets[0].cells.push(['','','','','','','','','','','','','','','','','','','','','Nota de otra fila']);
  const neighbor=structuredClone(s.sheets[0].cells[5]);s.sheets[0].cells[3][8]=' ELIMINAR ';s.failures=1;
  await assert.rejects(syncSheets(true),/simulado/);
  assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,0);assert.equal(s.config.pending.clearedRows.length,2);
  assert.ok(s.sheets[0].cells[3].some(Boolean));
  assert.equal((await syncSheets(true)).changed,true);
  assert.ok(!s.sheets[0].cells[3].some(Boolean));assert.ok(!s.sheets[0].cells[4].some(Boolean));assert.deepEqual(s.sheets[0].cells[5],neighbor);
  assert.ok(s.audits.some(a=>a.action==='Google Sheets: eliminar platillo'));
  const writes=s.writes;await syncSheets(true);assert.equal(s.writes,writes);
});

test('eliminar solo exige la identificación, y las dependencias o ediciones locales detienen el borrado',async()=>{
  let s=setup();s.sheets[0].cells[3]=['001','Principal','','','','','','','eliminar'];
  await syncSheets(true);assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,0);
  s=setup();s.sheets[0].cells[3][8]='eliminar';s.db.content.findFirst=async()=>({name:'Paquete con este platillo'});
  await assert.rejects(syncSheets(true),/Paquete/);assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,1);assert.equal(s.writes,0);
  s=setup();s.sheets[0].cells[3][8]='eliminar';s.records[1].description='Edición local reciente';
  await assert.rejects(syncSheets(true),/cambió en Gusti/);assert.equal(s.writes,0);assert.equal(s.records[1].description,'Edición local reciente');
});

test('eliminar en Gusti limpia las filas completas, incluso si Sheets también solicita eliminar',async()=>{
  for(const remoteDelete of [false,true]) {
    const s=setup();s.records=s.records.filter(r=>r.kind!=='PRODUCT');s.reserved=[{contentId:'product'}];
    s.sheets[0].cells[3][20]='Dato propio';if(remoteDelete)s.sheets[0].cells[3][8]='eliminar';
    await syncSheets(true);assert.ok(!s.sheets[0].cells[3].some(Boolean));assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,0);
  }
});

test('eliminar una variante retira solo esa opción y vacía su fila completa',async()=>{
  const p={...product,options:{...product.options,groups:[{name:'Tamaño',min:0,max:1,choices:[{name:'Grande',cents:2500},{name:'Pequeña',cents:500}]}]}};
  const s=setup({products:[p],remote:false});await syncSheets(true);
  s.sheets[0].cells[4][8]='eliminar';s.sheets[0].cells[4][20]='Dato propio';
  await syncSheets(true);assert.equal(s.records.filter(r=>r.kind==='PRODUCT').length,1);
  assert.deepEqual(s.records[1].options.groups[0].choices.map(c=>c.name),['Pequeña']);assert.ok(!s.sheets[0].cells[4].some(Boolean));
  assert.equal(s.sheets[0].cells[5][2],'Pequeña');
});

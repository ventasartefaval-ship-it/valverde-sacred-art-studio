import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const load=(path,require=()=>({}))=>{const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports,require,TextEncoder});return module.exports;};
const tasks=load('src/lib/notes-tasks.ts');
const notion=load('src/lib/notion-sync-model.ts',()=>tasks);
test('las fechas usan Guayaquil incluso alrededor de medianoche UTC y local',()=>{
  assert.equal(tasks.guayaquilToday(new Date('2026-10-29T00:01:00Z')),'2026-10-28');
  assert.equal(tasks.guayaquilToday(new Date('2026-10-29T04:59:59Z')),'2026-10-28');
  assert.equal(tasks.guayaquilToday(new Date('2026-10-29T05:00:00Z')),'2026-10-29');
});
test('filtros y avance respetan estado anterior y excluyen notas, archivo y papelera',()=>{
  const base={kind:'Pendiente',completed:false,due_date:null};
  const records=[base,{...base,due_date:'2026-10-28',status:'En proceso'},{...base,due_date:'2026-10-27'},{...base,due_date:'2026-11-01'},{...base,completed:true},{...base,kind:'Nota'},{...base,archived:true},{...base,deleted_at:'2026-10-28T00:00:00Z'}];
  assert.deepEqual(records.map(t=>tasks.dueBucket(t,'2026-10-28')),['Sin fecha','Hoy','Vencidas','Próximas',null,null,null,null]);
  const summary=tasks.taskSummary(records);
  assert.equal(summary.total,5);assert.equal(summary.enProceso,1);assert.equal(summary.completado,1);assert.equal(summary.percent,20);
  const alerts=tasks.taskAlerts(records,'2026-10-28');assert.equal(alerts.today.length,1);assert.equal(alerts.overdue.length,1);
});
test('Notion conserva texto completo y rechaza límites sin truncar ni romper emojis',()=>{
  for(const input of ['Un apunte\n• Primero\n• Segundo','x'.repeat(200000),'x'.repeat(1999)+'😀fin']) {
    const chunks=notion.richText(input);assert.equal(chunks.map(c=>c.text.content).join(''),input);
    assert.ok(chunks.every(c=>c.text.content.length<=2000));
    assert.ok(chunks.every(c=>!/[\uD800-\uDBFF]$/.test(c.text.content)));
  }
  assert.throws(()=>notion.richText('x'.repeat(200001)),/largo|límite/);
  assert.throws(()=>notion.richText('漢'.repeat(100001)),/largo|límite/);
});
test('la decisión de sincronización exige revisar cambios de ambos lados',()=>{
  const base={localHash:'a',syncedHash:'a',remoteEdited:'2026-10-28T10:00:00Z',storedRemoteEdited:'2026-10-28T10:00:00Z'};
  assert.equal(notion.decideSync(base),'none');
  assert.equal(notion.decideSync({...base,localHash:'b'}),'push');
  assert.equal(notion.decideSync({...base,remoteEdited:'2026-10-28T10:01:00Z'}),'pull');
  assert.equal(notion.decideSync({...base,localHash:'b',remoteEdited:'2026-10-28T10:01:00Z'}),'conflict');
});
test('el mapeo a Notion no contiene adjuntos privados ni datos ajenos al alcance',()=>{
  const mapped=notion.toNotionProperties({title:'Llamar',content:'Revisar fecha',status:'En proceso',priority:'Alta',due_date:'2026-11-01',project_name:'Proyecto ficticio',client_name:'Cliente ficticio',attachments:[{signedUrl:'https://private.invalid/token'}]},'note-id','select');
  assert.equal(mapped.Estado.select.name,'En proceso');
  assert.equal(mapped['Valverde ID'].rich_text[0].text.content,'note-id');
  assert.ok(!JSON.stringify(mapped).includes('private.invalid'));
});

test('0035 conserva versiones y contenido, sincroniza clientes anteriores y aísla vínculos', {skip:!process.env.PGLITE_MODULE},async()=>{
  const {PGlite}=await import(process.env.PGLITE_MODULE);const db=new PGlite();
  const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
  const project='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',client='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  try {
    await db.exec(`CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.owner_id',true),'')::uuid $$;GRANT USAGE ON SCHEMA auth TO authenticated;CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=clock_timestamp();RETURN NEW;END $$;CREATE TABLE public.projects(id uuid PRIMARY KEY,owner_user_id uuid);CREATE TABLE public.clients(id uuid PRIMARY KEY,owner_user_id uuid);GRANT SELECT ON public.projects,public.clients TO authenticated;`);
    await db.exec(readFileSync('drizzle/migrations/0010_notes.sql','utf8'));await db.exec(readFileSync('drizzle/migrations/0033_notes_trash.sql','utf8'));
    await db.query(`INSERT INTO projects VALUES($1,$2);`,[project,a]);await db.query(`INSERT INTO clients VALUES($1,$2)`,[client,b]);
    await db.query(`INSERT INTO work_notes(owner_user_id,title,kind,completed,archived,deleted_at) VALUES($1,'Completada','Pendiente',true,false,null),($1,'Archivada','Pendiente',false,true,null),($1,'Papelera','Nota',false,false,now()),($2,'Ajena','Nota',false,false,null)`,[a,b]);
    const original='id,owner_user_id,title,content,kind,due_date,completed,archived,created_at,updated_at,deleted_at';
    const before=(await db.query(`SELECT ${original} FROM work_notes ORDER BY id`)).rows;
    const sql=readFileSync('docs/pending-migrations/0035_note_tasks_notion.sql','utf8');await db.exec(sql);await db.exec(sql);
    assert.deepEqual((await db.query(`SELECT ${original} FROM work_notes ORDER BY id`)).rows,before);
    await db.exec(`SET ROLE authenticated;SELECT set_config('test.owner_id','${a}',false)`);
    assert.equal((await db.query('SELECT id FROM work_notes')).rows.length,3);
    const note=(await db.query(`INSERT INTO work_notes(title,kind,status,project_id) VALUES('Nueva','Pendiente','En proceso',$1) RETURNING id,completed`,[project])).rows[0];assert.equal(note.completed,false);
    assert.equal((await db.query(`UPDATE work_notes SET completed=true WHERE id=$1 RETURNING status`,[note.id])).rows[0].status,'Completado');
    assert.equal((await db.query(`UPDATE work_notes SET status='En proceso' WHERE id=$1 RETURNING completed`,[note.id])).rows[0].completed,false);
    await assert.rejects(db.query(`UPDATE work_notes SET client_id=$1 WHERE id=$2`,[client,note.id]),/not owned/);
    await assert.rejects(db.query(`UPDATE work_notes SET priority='Urgentísima' WHERE id=$1`,[note.id]),/check constraint/);
    await db.query(`INSERT INTO notion_sync_settings(database_id,data_source_id,consent_at) VALUES('fake-db','fake-source',now())`);
    await db.exec(`SELECT set_config('test.owner_id','${b}',false)`);assert.equal((await db.query('SELECT * FROM notion_sync_settings')).rows.length,0);
  } finally {await db.close();}
});

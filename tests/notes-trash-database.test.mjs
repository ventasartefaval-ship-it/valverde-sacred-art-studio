import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('migración de papelera y políticas de propietario con datos ficticios', {skip:!process.env.PGLITE_MODULE}, async t=>{
  const {PGlite}=await import(process.env.PGLITE_MODULE);
  const db=new PGlite();
  const ownerA='11111111-1111-4111-8111-111111111111',ownerB='22222222-2222-4222-8222-222222222222';
  const noteA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',noteB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  try {
    await db.exec(`
      CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('test.owner_id',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN NEW.updated_at=clock_timestamp(); RETURN NEW; END $$;
    `);
    await db.exec(readFileSync('drizzle/migrations/0010_notes.sql','utf8'));
    await db.query(`INSERT INTO public.work_notes(id,owner_user_id,title,content,kind,due_date,completed,archived)
      VALUES($1,$2,'Apunte anterior','Contenido que se conserva','Pendiente','2026-11-10',true,true),
        ($3,$4,'Otra cuenta','Texto privado de prueba','Nota',null,false,false)`,[noteA,ownerA,noteB,ownerB]);
    const migration=readFileSync('drizzle/migrations/0033_notes_trash.sql','utf8');
    await t.test('se puede aplicar dos veces y no altera los registros existentes',async()=>{
      await db.exec(migration); await db.exec(migration);
      const {rows}=await db.query('SELECT title,content,deleted_at,completed,archived,due_date::text AS due_date FROM public.work_notes WHERE id=$1',[noteA]);
      assert.deepEqual(rows[0],{title:'Apunte anterior',content:'Contenido que se conserva',deleted_at:null,completed:true,archived:true,due_date:'2026-11-10'});
    });
    await db.exec(`CREATE SCHEMA storage;
      CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text REFERENCES storage.buckets(id),name text NOT NULL);
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA storage TO authenticated;
      GRANT SELECT,INSERT ON storage.objects TO authenticated;
      INSERT INTO storage.buckets(id,name,public) VALUES('work-photos','Fotos anteriores',false);
      -- Mirrors the Storage API provisioning step; bucket writes are not application migrations.
      INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES('work-note-attachments','work-note-attachments',false,20971520);
    `);
    await t.test('los adjuntos usan un bucket privado y la migración se puede repetir',async()=>{
      const sql=readFileSync('drizzle/migrations/0034_note_attachments.sql','utf8');
      await db.exec(sql);await db.exec(sql);
      assert.equal((await db.query("SELECT public FROM storage.buckets WHERE id='work-note-attachments'")).rows[0].public,false);
      assert.equal((await db.query("SELECT name FROM storage.buckets WHERE id='work-photos'")).rows[0].name,'Fotos anteriores');
    });
    await db.exec(`SET ROLE authenticated; SELECT set_config('test.owner_id','${ownerA}',false)`);
    await t.test('el propietario solo puede ver sus propias notas',async()=>{
      const {rows}=await db.query('SELECT id FROM public.work_notes');
      assert.deepEqual(rows.map(r=>r.id),[noteA]);
      assert.equal((await db.query('UPDATE public.work_notes SET deleted_at=now() WHERE id=$1 RETURNING id',[noteB])).rows.length,0);
    });
    await t.test('eliminar y recuperar conserva contenido, fecha y estado; una versión obsoleta no sobrescribe',async()=>{
      const old=(await db.query('SELECT updated_at::text AS version FROM public.work_notes WHERE id=$1',[noteA])).rows[0].version;
      const removed=await db.query('UPDATE public.work_notes SET deleted_at=clock_timestamp() WHERE id=$1 AND updated_at=$2::timestamptz RETURNING id',[noteA,old]);
      assert.equal(removed.rows.length,1);
      assert.equal((await db.query('UPDATE public.work_notes SET deleted_at=null WHERE id=$1 AND updated_at=$2::timestamptz RETURNING id',[noteA,old])).rows.length,0);
      const current=(await db.query('SELECT updated_at::text AS version FROM public.work_notes WHERE id=$1',[noteA])).rows[0].version;
      const restored=await db.query('UPDATE public.work_notes SET deleted_at=null WHERE id=$1 AND updated_at=$2::timestamptz RETURNING content,completed,archived,deleted_at',[noteA,current]);
      assert.deepEqual(restored.rows[0],{content:'Contenido que se conserva',completed:true,archived:true,deleted_at:null});
    });
    await t.test('la cuenta no puede purgar ni insertar una nota de otro propietario',async()=>{
      await assert.rejects(db.query('DELETE FROM public.work_notes WHERE id=$1',[noteA]),/permission denied/i);
      await assert.rejects(db.query("INSERT INTO public.work_notes(owner_user_id,title) VALUES($1,'No autorizado')",[ownerB]),/row-level security/i);
      assert.equal((await db.query('SELECT id FROM public.work_notes WHERE id=$1',[noteA])).rows.length,1);
    });
    const hash='a'.repeat(64),path=`${ownerA}/${noteA}/${hash}.pdf`;
    await t.test('adjuntos y archivos son privados y rechazan rutas o notas de otra cuenta',async()=>{
      await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('work-note-attachments',$1)",[path]);
      await db.query("INSERT INTO public.work_note_attachments(owner_user_id,note_id,path,original_name,mime_type,size_bytes,content_hash) VALUES($1,$2,$3,'prueba.pdf','application/pdf',100,$4)",[ownerA,noteA,path,hash]);
      await assert.rejects(db.query("INSERT INTO public.work_note_attachments(owner_user_id,note_id,path,original_name,mime_type,size_bytes,content_hash) VALUES($1,$2,$3,'repetido.pdf','application/pdf',100,$4)",[ownerA,noteA,path,hash]),/unique constraint/i);
      await db.exec(`SELECT set_config('test.owner_id','${ownerB}',false)`);
      assert.equal((await db.query('SELECT id FROM public.work_note_attachments')).rows.length,0);
      assert.equal((await db.query('SELECT name FROM storage.objects')).rows.length,0);
      await assert.rejects(db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('work-note-attachments',$1)",[`${ownerB}/${noteA}/${hash}.pdf`]),/row-level security/i);
      await assert.rejects(db.query("INSERT INTO public.work_note_attachments(owner_user_id,note_id,path,original_name,mime_type,size_bytes,content_hash) VALUES($1,$2,$3,'ajeno.pdf','application/pdf',100,$4)",[ownerB,noteA,`${ownerB}/${noteA}/${hash}.pdf`,hash]),/row-level security/i);
      await db.exec(`SELECT set_config('test.owner_id','${ownerA}',false)`);
    });
    await t.test('la papelera conserva los archivos y bloquea adjuntar hasta restaurar la nota',async()=>{
      await db.query('UPDATE public.work_notes SET deleted_at=now() WHERE id=$1',[noteA]);
      assert.equal((await db.query('SELECT path FROM public.work_note_attachments WHERE note_id=$1',[noteA])).rows[0].path,path);
      assert.equal((await db.query('SELECT name FROM storage.objects')).rows.length,1);
      await assert.rejects(db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('work-note-attachments',$1)",[`${ownerA}/${noteA}/${'b'.repeat(64)}.pdf`]),/row-level security/i);
      await db.query('UPDATE public.work_notes SET deleted_at=null WHERE id=$1',[noteA]);
      assert.equal((await db.query('SELECT count(*)::int AS count FROM public.work_note_attachments WHERE note_id=$1',[noteA])).rows[0].count,1);
      await assert.rejects(db.query('DELETE FROM public.work_note_attachments WHERE note_id=$1',[noteA]),/permission denied/i);
    });
  } finally { await db.close(); }
});

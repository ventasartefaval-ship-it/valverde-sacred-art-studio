import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import ts from 'typescript';
function load(file,dependency=()=>({})) {
 const module={exports:{}};
 vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,
 {module,exports:module.exports,require:dependency,TextDecoder,File,Uint8Array,crypto:webcrypto});
 return module.exports;
}
const model=load('src/lib/notes-attachments-model.ts');
test('admite fotos, PDF, Word y Excel; bloquea vacíos, archivos activos y archivos demasiado grandes',()=>{
 for(const [name,type] of [['foto.heic','image/heic'],['guia.pdf','application/pdf'],['texto.docx',''],['datos.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']]) {
  assert.ok(model.noteAttachmentFormat({name,type,size:10}));
 }
 for(const file of [{name:'pagina.html',type:'text/html',size:10},{name:'foto.svg',type:'image/svg+xml',size:10},{name:'vacio.pdf',type:'application/pdf',size:0},{name:'grande.pdf',type:'application/pdf',size:21*1024*1024},{name:'foto.png',type:'application/pdf',size:10}]) {
  assert.throws(()=>model.noteAttachmentFormat(file));
 }
});
test('compara cabeceras de documentos con su extensión antes de subir',async()=>{
 await model.verifyNoteAttachment(new File(['%PDF-1.4\nFixture'], 'prueba.pdf',{type:'application/pdf'}));
 await model.verifyNoteAttachment(new File([new Uint8Array([0x50,0x4b,3,4])], 'prueba.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 await assert.rejects(model.verifyNoteAttachment(new File(['Not a PDF'],'falso.pdf',{type:'application/pdf'})),/contenido/);
});
function fixture({lostResponse=false}={}) {
 const rows=[],blobs=new Map();let uploads=0;
 const supabase={auth:{getUser:async()=>({data:{user:{id:'owner'}},error:null})},
  storage:{from:()=>({upload:async(path,body)=>{uploads++;if(blobs.has(path))return{error:{statusCode:'409'}};blobs.set(path,body);return{error:null};}})},
  from(){let value,filters={};const q={select(){return q;},eq(k,v){filters[k]=v;return q;},insert(v){value=v;return q;},
   async maybeSingle(){return{error:null,data:rows.find(row=>Object.entries(filters).every(([k,v])=>row[k]===v))??null};},
   async single(){const saved={id:'file-id',...value};rows.push(saved);if(lostResponse)throw new Error('response lost');return{error:null,data:saved};}};return q;}};
 return{rows,blobs,get uploads(){return uploads;},supabase};
}
function repository(f) {
 return load('src/lib/notes-attachments.ts',path=>path.includes('supabase/client')?{supabase:f.supabase}:path.includes('photos/image')?{preparePhoto:()=>assert.fail('document must not be decoded as image')}:model);
}
test('el mismo archivo reenviado crea un único adjunto y una única subida',async()=>{
 const f=fixture(),repo=repository(f),file=new File(['%PDF-1.4\nFixture'],'guia.pdf',{type:'application/pdf'});
 await repo.uploadNoteAttachment('note',file);await repo.uploadNoteAttachment('note',file);
 assert.equal(f.rows.length,1);assert.equal(f.blobs.size,1);assert.equal(f.uploads,1);
 assert.match(f.rows[0].path,/^owner\/note\/[a-f0-9]{64}\.pdf$/);
});
test('una respuesta perdida recupera el adjunto sin borrar su archivo ni duplicarlo',async()=>{
 const f=fixture({lostResponse:true}),repo=repository(f),file=new File(['%PDF-1.4\nFixture'],'guia.pdf',{type:'application/pdf'});
 await repo.uploadNoteAttachment('note',file);await repo.uploadNoteAttachment('note',file);
 assert.equal(f.rows.length,1);assert.equal(f.blobs.size,1);assert.equal(f.uploads,1);
});

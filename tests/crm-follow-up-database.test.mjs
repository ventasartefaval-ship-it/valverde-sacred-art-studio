import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const { PGlite } = await import(process.env.PGLITE_TEST_MODULE ?? "@electric-sql/pglite");
const owner = "10000000-0000-4000-8000-000000000001",
  other = "20000000-0000-4000-8000-000000000002";

async function setup() {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.owner_id',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated,anon;
    CREATE TABLE public.clients(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL DEFAULT auth.uid(), code text,
      name text NOT NULL, phone text NOT NULL DEFAULT '', whatsapp text NOT NULL DEFAULT '', type text NOT NULL DEFAULT 'Parroquia',
      interest text NOT NULL DEFAULT '', stage text NOT NULL DEFAULT 'Nuevo contacto', notes text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_user_id, code));`);
  await db.query("INSERT INTO auth.users VALUES ($1),($2)", [owner, other]);
  // Stubs del almacenamiento privado que usan las políticas de las migraciones.
  await db.exec(`CREATE SCHEMA storage;
    CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE
      AS $$ SELECT string_to_array(name, '/') $$;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id text NOT NULL, name text NOT NULL, owner uuid);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO authenticated, anon;
    GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated;`);
  for (const f of [
    "0038_crm_sales",
    "0039_crm_whatsapp_inbox",
    "0040_crm_unknown_referral",
    "0041_crm_client_link_followups",
    "0042_crm_follow_up_real_send",
    "0042b_crm_follow_up_clock",
  ])
    await db.exec(readFileSync(`docs/pending-migrations/${f}.sql`, "utf8"));
  return db;
}
const state = JSON.stringify({ mode: "automatic", awaitingPiece: false, medallionExplained: false });
// Mensaje ENTRANTE del cliente a una hora concreta (UTC).
async function inbound(db, phone, at, version = null, body = "Hola") {
  const r = await db.query(
    "SELECT public.crm_whatsapp_receive($1,'456',$2,$3,'Contacto ficticio','text',$7,$4::timestamptz,'789',$5,$6::jsonb,NULL,NULL) AS v",
    [owner, phone, "wamid." + randomUUID(), at, version, state, body],
  );
  return r.rows[0].v;
}
const conv = async (db, phone) =>
  (await db.query("SELECT * FROM crm_whatsapp_conversations WHERE customer_id=$1", [phone])).rows[0];
const tick = async (db, at) =>
  (await db.query("SELECT public.crm_follow_up_tick($1,$2::timestamptz) AS r", [owner, at])).rows[0].r;
const queue = async (db) =>
  (await db.query("SELECT attempt,status,send_mode,reason,due_at FROM crm_follow_up_queue ORDER BY created_at, attempt")).rows;
async function rules(db, extra = "") {
  await db.query(
    `INSERT INTO crm_follow_up_rules(owner_user_id,enabled,enroll_after${extra ? "," + extra.split("=")[0] : ""})
     VALUES ($1,true,'2026-01-01'${extra ? "," + extra.split("=")[1] : ""})`,
    [owner],
  );
  await db.query("UPDATE crm_follow_up_rules SET image_path='seguimiento/medallon.jpg'");
}

test("Seguimiento automático en simulación", { timeout: 90000 }, async (t) => {
  await t.test("Pausado: clasifica pero no programa nada", async () => {
    const db = await setup();
    await inbound(db, "593990000001", "2026-11-03T15:00:00Z");
    await db.query("INSERT INTO crm_follow_up_rules(owner_user_id,enabled) VALUES ($1,false)", [owner]);
    assert.equal((await tick(db, "2026-11-04T15:00:00Z")).status, "paused");
    assert.equal((await queue(db)).length, 0);
    await db.close();
  });

  await t.test("Conversaciones anteriores a la activación no entran sin selección", async () => {
    const db = await setup();
    await inbound(db, "593990000002", "2020-01-01T15:00:00Z");
    await rules(db);
    await tick(db, "2026-11-04T15:00:00Z");
    assert.equal((await queue(db)).length, 0);
    const c = await conv(db, "593990000002");
    await db.query("INSERT INTO crm_follow_up_selections(conversation_id,owner_user_id) VALUES ($1,$2)", [c.id, owner]);
    await tick(db, "2026-11-04T15:00:00Z");
    // Seleccionada: se programa, pero pasó de 24 h y no hay plantilla → bloqueado, sin texto libre.
    const q = await queue(db);
    assert.equal(q.length, 1);
    assert.equal(q[0].status, "blocked");
    assert.equal(q[0].send_mode, "template");
    await db.close();
  });

  await t.test("No respondió: día 3 con imagen y día 7; máximo 2; solo plantillas; idempotente", async () => {
    const db = await setup();
    await rules(db);
    await inbound(db, "593990000003", "2026-10-20T15:00:00Z"); // 10:00 Guayaquil
    await tick(db, "2026-10-20T16:00:00Z");
    let q = await queue(db);
    assert.equal(new Date(q[0].due_at).toISOString(), "2026-10-23T15:00:00.000Z"); // día 3
    await tick(db, "2026-10-23T15:00:00Z");
    q = await queue(db);
    assert.deepEqual([q[0].status, q[0].reason], ["blocked", "Falta plantilla aprobada de Meta"]);
    await db.query("UPDATE crm_follow_up_rules SET template_a='seg_a1', template_a2='seg_a2'");
    await tick(db, "2026-10-23T16:00:00Z");
    await tick(db, "2026-10-23T16:00:00Z");
    q = await queue(db);
    assert.deepEqual([q[0].status, q[0].send_mode], ["simulated", "template"]);
    const img = (await db.query("SELECT image_path FROM crm_follow_up_queue WHERE attempt=1")).rows[0].image_path;
    assert.equal(img, "seguimiento/medallon.jpg");
    assert.equal(q.length, 2);
    assert.equal(new Date(q[1].due_at).toISOString(), "2026-10-27T15:00:00.000Z"); // día 7
    await tick(db, "2026-10-27T15:00:00Z");
    q = await queue(db);
    assert.deepEqual([q[1].attempt, q[1].status], [2, "simulated"]);
    const a2 = (await db.query("SELECT image_path, body FROM crm_follow_up_queue WHERE attempt=2")).rows[0];
    assert.equal(a2.image_path, "");
    assert.match(a2.body, /nuevamente/);
    await tick(db, "2026-11-20T15:00:00Z");
    assert.equal((await queue(db)).length, 2); // nunca un tercero
    await db.close();
  });

  await t.test("Sin imagen del medallón el 1.er seguimiento A queda bloqueado", async () => {
    const db = await setup();
    await rules(db, "template_a='seg_a1'");
    await db.query("UPDATE crm_follow_up_rules SET image_path=''");
    await inbound(db, "593990000030", "2026-10-20T15:00:00Z");
    await tick(db, "2026-10-20T16:00:00Z");
    await tick(db, "2026-10-23T15:00:00Z");
    const q = await queue(db);
    assert.deepEqual([q[0].status, q[0].reason], ["blocked", "Falta la imagen del medallón"]);
    await db.close();
  });

  await t.test("Si responde tras el 1.º se recalcula; interesado sin 2.º si está desactivado", async () => {
    const db = await setup();
    await rules(db, "template_a='seg_a1'");
    await db.query("UPDATE crm_follow_up_rules SET template_a2='seg_a2', template_b='seg_b1'");
    await inbound(db, "593990000031", "2026-10-20T15:00:00Z");
    await tick(db, "2026-10-20T16:00:00Z");
    await tick(db, "2026-10-23T15:00:00Z"); // 1.º simulado
    const c = await conv(db, "593990000031");
    await inbound(db, "593990000031", "2026-10-24T15:00:00Z", c.version, "¿Y qué medida tiene el medallón?");
    await db.query("UPDATE crm_lead_labels SET manual_label='Interesado'");
    await tick(db, "2026-10-24T16:00:00Z"); // ahora es «Interesado»; B2 desactivado por defecto
    let q = await queue(db);
    assert.equal(q.length, 1);
    await db.query("UPDATE crm_follow_up_rules SET b2_enabled=true, template_b2='seg_b2'");
    await tick(db, "2026-10-24T17:00:00Z");
    q = await queue(db);
    assert.deepEqual([q.length, new Date(q[1].due_at).toISOString()], [2, "2026-10-27T15:00:00.000Z"]); // 3 días tras su respuesta
    await db.close();
  });

  await t.test("Fuera de horario Guayaquil se aplaza a la apertura", async () => {
    const db = await setup();
    await rules(db, "template_a='seguimiento_consulta_a'");
    await inbound(db, "593990000013", "2026-11-03T11:00:00Z"); // 06:00 Guayaquil
    await tick(db, "2026-11-06T11:00:00Z");
    const q = await queue(db);
    assert.equal(new Date(q[0].due_at).toISOString(), "2026-11-06T14:00:00.000Z");
    await db.close();
  });

  await t.test("Conversación activa aplaza; venta, control humano o baja cancelan", async () => {
    const db = await setup();
    await rules(db, "template_a='seguimiento_consulta_a'");
    await inbound(db, "593990000004", "2026-10-27T15:00:00Z");
    await tick(db, "2026-10-27T16:00:00Z");
    const c = await conv(db, "593990000004");
    await inbound(db, "593990000004", "2026-10-30T10:00:00Z", c.version, "Hola"); // escribió hace 5 h
    await tick(db, "2026-10-30T15:00:00Z");
    let q = await queue(db);
    assert.equal(q.length, 1);
    assert.deepEqual([q[0].status, new Date(q[0].due_at).toISOString()], ["planned", "2026-10-31T10:00:00.000Z"]);
    await db.query("UPDATE crm_opportunities SET stage='Venta confirmada', amount=285, closed_on=current_date, confirmation_note='Prueba ficticia'");
    await tick(db, "2026-10-31T15:00:00Z");
    q = await queue(db);
    assert.deepEqual([q.length, q[0].status, q[0].reason], [1, "cancelled", "Venta confirmada"]);
    await db.close();

    const db2 = await setup();
    await rules(db2);
    await inbound(db2, "593990000005", "2026-11-03T15:00:00Z");
    await tick(db2, "2026-11-03T16:00:00Z");
    await db2.query("UPDATE crm_whatsapp_conversations SET mode='human'");
    await tick(db2, "2026-11-04T15:00:00Z");
    assert.equal((await queue(db2))[0].reason, "Atención personal");
    await db2.query("UPDATE crm_whatsapp_conversations SET mode='automatic'");
    await tick(db2, "2026-11-08T15:00:00Z");
    assert.equal((await queue(db2)).length, 1); // cancelado no se vuelve a programar
    await db2.close();

    const db3 = await setup();
    await rules(db3);
    await inbound(db3, "593990000015", "2026-11-03T15:00:00Z");
    await tick(db3, "2026-11-03T16:00:00Z");
    await db3.query("UPDATE crm_whatsapp_conversations SET mode='stopped'");
    await tick(db3, "2026-11-06T15:00:00Z");
    assert.equal((await queue(db3))[0].reason, "Pidió no recibir mensajes");
    await db3.close();
  });

  await t.test("Pausa por contacto: no se envía mientras está pausado; al reanudar sigue", async () => {
    const db = await setup();
    await rules(db, "template_a='seguimiento_consulta_a'");
    await inbound(db, "593990000020", "2026-10-27T15:00:00Z");
    await tick(db, "2026-10-27T16:00:00Z");
    await db.query("UPDATE crm_lead_labels SET follow_up_paused=true");
    await tick(db, "2026-10-30T15:00:00Z");
    let q = await queue(db);
    assert.deepEqual([q[0].status, new Date(q[0].due_at).toISOString()], ["planned", "2026-10-31T15:00:00.000Z"]);
    await db.query("UPDATE crm_lead_labels SET follow_up_paused=false");
    await tick(db, "2026-10-31T15:00:00Z");
    q = await queue(db);
    assert.deepEqual([q.length, q[0].status], [1, "simulated"]);
    await db.close();
  });

  await t.test("Otra cuenta no ve la cola ni puede ejecutarla para otra propietaria", async () => {
    const db = await setup();
    await rules(db);
    await inbound(db, "593990000006", "2026-11-03T15:00:00Z");
    await tick(db, "2026-11-03T16:00:00Z");
    await db.query("SELECT set_config('test.owner_id',$1,false)", [other]);
    await db.exec("SET ROLE authenticated");
    assert.equal((await db.query("SELECT * FROM crm_follow_up_queue")).rows.length, 0);
    await assert.rejects(db.query("SELECT public.crm_follow_up_tick($1)", [owner]));
    assert.equal((await db.query("SELECT public.crm_follow_up_run_now() AS r")).rows[0].r.status, "paused");
    await db.close();
  });

  await t.test("Clasifica sin tomar una segunda pregunta como compra; tipo A/B; listo para comprar es prioridad", async () => {
    const db = await setup();
    await rules(db, "template_b='seguimiento_interes_b'");
    await inbound(db, "593990000010", "2026-11-03T15:00:00Z", null, "¿Cuánto cuesta el medallón?");
    let c;
    await inbound(db, "593990000011", "2026-11-03T15:00:00Z", null, "¿Cuánto cuesta?");
    c = await conv(db, "593990000011");
    await inbound(db, "593990000011", "2026-11-03T15:05:00Z", c.version, "¿Y qué medida tiene?");
    await inbound(db, "593990000012", "2026-11-03T15:00:00Z", null, "¿Cómo hago el pago y el envío a Quito?");
    await inbound(db, "593990000013", "2026-11-03T15:00:00Z", null, "No quiero pagar todavía, ¿qué medida tiene?");
    await tick(db, "2026-11-03T16:00:00Z");
    const labels = (await db.query("SELECT cv.customer_id, l.auto_label, l.priority_at FROM crm_lead_labels l JOIN crm_whatsapp_conversations cv ON cv.id=l.conversation_id ORDER BY 1")).rows;
    assert.deepEqual(labels.map((l) => l.auto_label), ["Solo consultó", "Interesado", "Listo para comprar", "Solo consultó"]);
    assert.ok(labels[2].priority_at);
    const prio = (await db.query("SELECT o.priority, o.next_action FROM crm_opportunities o JOIN crm_whatsapp_conversations cv ON cv.opportunity_id=o.id WHERE cv.customer_id='593990000012'")).rows[0];
    assert.equal(prio.priority, "Alta");
    assert.match(prio.next_action, /Atención prioritaria/);
    const types = (await db.query("SELECT cv.customer_id, q.follow_up_type FROM crm_follow_up_queue q JOIN crm_whatsapp_conversations cv ON cv.id=q.conversation_id ORDER BY 1")).rows;
    assert.deepEqual(types.map((x) => [x.customer_id, x.follow_up_type]), [["593990000010","A"],["593990000011","B"],["593990000013","A"]]);
    // Por defecto un solo seguimiento: tras simularlo no se programa otro.
    await tick(db, "2026-11-06T15:00:00Z");
    await tick(db, "2026-11-10T14:00:00Z");
    const q = (await db.query("SELECT status, body FROM crm_follow_up_queue WHERE follow_up_type='B'")).rows;
    assert.equal(q.length, 1);
    assert.equal(q[0].status, "simulated");
    assert.match(q[0].body, /blanco o beige/);
    // Corrección manual a «Listo para comprar» cancela lo pendiente.
    await inbound(db, "593990000014", "2026-11-03T18:00:00Z", null, "Información, por favor");
    await tick(db, "2026-11-03T18:30:00Z");
    await db.query("UPDATE crm_lead_labels l SET manual_label='Listo para comprar' FROM crm_whatsapp_conversations cv WHERE cv.id=l.conversation_id AND cv.customer_id='593990000014'");
    await tick(db, "2026-11-04T15:00:00Z");
    const m = (await db.query("SELECT q.status, q.reason FROM crm_follow_up_queue q JOIN crm_whatsapp_conversations cv ON cv.id=q.conversation_id WHERE cv.customer_id='593990000014'")).rows;
    assert.deepEqual([m[0].status, m[0].reason], ["cancelled", "Listo para comprar: atención personal"]);
    await db.close();
  });
});

const asOwner = async (db, id = owner) => db.exec(`SET test.owner_id = '${id}'`);

test("Reloj automático: solo simulación y resultados privados", { timeout: 90000 }, async (t) => {
  await t.test("Registra revisión pausada sin programar ni enviar", async () => {
    const db = await setup();
    await db.query("INSERT INTO crm_follow_up_rules(owner_user_id,enabled) VALUES ($1,false)", [owner]);
    const r = await db.query("SELECT public.crm_follow_up_simulation_clock($1) AS r", [owner]);
    assert.equal(r.rows[0].r.status, "paused");
    assert.equal((await queue(db)).length, 0);
    assert.equal((await db.query("SELECT status FROM crm_follow_up_clock_runs")).rows[0].status, "paused");
    await db.close();
  });
  await t.test("Nunca procesa reglas de envío real, ni tras retirar el bloqueo en una base aislada", async () => {
    const db = await setup();
    await rules(db);
    await db.exec("ALTER TABLE crm_follow_up_rules DROP CONSTRAINT crm_follow_up_rules_dry_run_check");
    await db.query("UPDATE crm_follow_up_rules SET dry_run=false");
    const r = await db.query("SELECT public.crm_follow_up_simulation_clock($1) AS r", [owner]);
    assert.equal(r.rows[0].r.reason, "simulation_required");
    assert.equal((await queue(db)).length, 0);
    assert.equal((await db.query("SELECT status FROM crm_follow_up_clock_runs")).rows[0].status, "blocked");
    await db.close();
  });
  await t.test("Otra cuenta no ve resultados ni ejecuta el reloj", async () => {
    const db = await setup();
    await rules(db);
    await db.query("SELECT public.crm_follow_up_simulation_clock($1)", [owner]);
    await asOwner(db, other);
    await db.exec("SET ROLE authenticated");
    assert.equal((await db.query("SELECT count(*)::int n FROM crm_follow_up_clock_runs")).rows[0].n, 0);
    await assert.rejects(db.query("SELECT public.crm_follow_up_simulation_clock($1)", [owner]), /permission denied/);
    await db.close();
  });
});

test("Emisor real de plantillas aprobadas (0042)", { timeout: 120000 }, async (t) => {
  await t.test("Con la simulación obligatoria nada pasa a la cola de envío real", async () => {
    const db = await setup();
    await rules(db, "template_a='seg_a1'");
    await inbound(db, "593990000021", "2026-10-20T15:00:00Z");
    await tick(db, "2026-10-20T16:00:00Z");
    await tick(db, "2026-10-23T15:00:00Z");
    const q = await queue(db);
    assert.equal(q[0].status, "simulated");
    assert.equal((await db.query("SELECT count(*)::int n FROM crm_follow_up_queue WHERE status='sending'")).rows[0].n, 0);
    await asOwner(db);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.crm_follow_up_pending_send()")).rows[0].n, 0);
    // El bloqueo de la base sigue vigente: no se puede apagar la simulación.
    await assert.rejects(db.query("UPDATE crm_follow_up_rules SET dry_run=false"));
    await db.close();
  });

  await t.test("Sin simulación, el seguimiento aprobado queda en manos del emisor y se envía una vez", async () => {
    const db = await setup();
    await rules(db, "template_a='seg_a1'");
    // Solo en esta prueba aislada: se quita el bloqueo para ejercitar la rama real.
    await db.exec("ALTER TABLE crm_follow_up_rules DROP CONSTRAINT crm_follow_up_rules_dry_run_check");
    await db.query("UPDATE crm_follow_up_rules SET dry_run=false");
    await inbound(db, "593990000022", "2026-10-20T15:00:00Z");
    await tick(db, "2026-10-20T16:00:00Z");
    await tick(db, "2026-10-23T15:00:00Z");
    const row = (await db.query("SELECT id,status,template_name FROM crm_follow_up_queue WHERE attempt=1")).rows[0];
    assert.deepEqual([row.status, row.template_name], ["sending", "seg_a1"]);
    await asOwner(db);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.crm_follow_up_pending_send()")).rows[0].n, 1);
    const claimed = await db.query("SELECT id,template_name,recipient,attempt FROM public.crm_follow_up_claim_send($1)", [row.id]);
    assert.equal(claimed.rows.length, 1);
    assert.deepEqual([claimed.rows[0].template_name, claimed.rows[0].recipient, claimed.rows[0].attempt], ["seg_a1", "593990000022", 1]);
    // Un segundo reclamo no lo entrega a nadie más.
    assert.equal((await db.query("SELECT count(*)::int n FROM public.crm_follow_up_claim_send($1)", [row.id])).rows[0].n, 0);
    await db.query("SELECT public.crm_follow_up_finish_send($1,'sent','wamid.synthetic.1','')", [row.id]);
    const done = (await db.query("SELECT status,provider_message_id,sent_at IS NOT NULL s FROM crm_follow_up_queue WHERE id=$1", [row.id])).rows[0];
    assert.deepEqual([done.status, done.provider_message_id, done.s], ["sent", "wamid.synthetic.1", true]);
    const ev = (await db.query("SELECT event FROM crm_follow_up_events WHERE queue_id=$1 ORDER BY id DESC LIMIT 1", [row.id])).rows[0];
    assert.equal(ev.event, "Enviado");
    await db.close();
  });

  await t.test("Un envío cuyo resultado no se confirmó no se reenvía nunca", async () => {
    const db = await setup();
    await rules(db, "template_a='seg_a1'");
    await inbound(db, "593990000023", "2026-10-20T15:00:00Z");
    await tick(db, "2026-10-20T16:00:00Z");
    await db.query("UPDATE crm_follow_up_queue SET status='processing', updated_at = '2026-10-23T14:40:00Z'::timestamptz");
    await tick(db, "2026-10-23T15:00:00Z");
    const q = await queue(db);
    assert.deepEqual([q[0].status, q[0].reason], ["failed", "Resultado sin confirmar; no se reenvía"]);
    const ev = (await db.query("SELECT event FROM crm_follow_up_events WHERE queue_id=(SELECT id FROM crm_follow_up_queue WHERE attempt=1) ORDER BY id DESC LIMIT 1")).rows[0];
    assert.equal(ev.event, "Error");
    await db.close();
  });

  await t.test("Otra cuenta no puede ver ni reclamar los seguimientos de la propietaria", async () => {
    const db = await setup();
    await rules(db, "template_a='seg_a1'");
    await db.exec("ALTER TABLE crm_follow_up_rules DROP CONSTRAINT crm_follow_up_rules_dry_run_check");
    await db.query("UPDATE crm_follow_up_rules SET dry_run=false");
    await inbound(db, "593990000024", "2026-10-20T15:00:00Z");
    await tick(db, "2026-10-20T16:00:00Z");
    await tick(db, "2026-10-23T15:00:00Z");
    const id = (await db.query("SELECT id FROM crm_follow_up_queue WHERE attempt=1")).rows[0].id;
    await asOwner(db, other);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.crm_follow_up_pending_send()")).rows[0].n, 0);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.crm_follow_up_claim_send($1)", [id])).rows[0].n, 0);
    await db.query("SELECT public.crm_follow_up_finish_send($1,'sent','wamid.robado','')", [id]);
    const still = (await db.query("SELECT status,provider_message_id FROM crm_follow_up_queue WHERE id=$1", [id])).rows[0];
    assert.deepEqual([still.status, still.provider_message_id], ["sending", ""]);
    await db.close();
  });
});

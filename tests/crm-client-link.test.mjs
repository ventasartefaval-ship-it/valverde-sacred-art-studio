import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const { PGlite } = await import(process.env.PGLITE_TEST_MODULE ?? "@electric-sql/pglite");
const owner = "10000000-0000-4000-8000-000000000001",
  other = "20000000-0000-4000-8000-000000000002";

test("0041: vincula oportunidades con fichas por teléfono sin duplicar", { timeout: 60000 }, async (t) => {
  const db = new PGlite();
  try {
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
    for (const f of ["0038_crm_sales", "0039_crm_whatsapp_inbox", "0040_crm_unknown_referral"])
      await db.exec(readFileSync(`docs/pending-migrations/${f}.sql`, "utf8"));
    // Historial previo: una ficha existente, dos oportunidades sin vínculo y una ficha de otra cuenta.
    await db.query("INSERT INTO clients(owner_user_id,code,name,phone) VALUES ($1,'CLI-0007','Ana','099 123 4567'),($2,'CLI-0001','Ajena','0991234567')", [owner, other]);
    const ins = (id, phone, name) =>
      db.query("INSERT INTO crm_opportunities(id,owner_user_id,contact_name,phone,artwork,next_follow_up,next_action) VALUES ($1,$2,$3,$4,'Medallón',current_date,'Revisar')", [id, owner, name, phone]);
    const oldA = randomUUID(), oldB = randomUUID();
    await ins(oldA, "593991234567", "Ana WhatsApp");
    await ins(oldB, "0987654321", "Beto");
    const before = (await db.query("SELECT count(*)::int n FROM crm_opportunities")).rows[0].n;

    const sql = readFileSync("docs/pending-migrations/0041_crm_client_link_followups.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql); // idempotente

    await t.test("El relleno usa la ficha existente y crea solo la que falta", async () => {
      const rows = (await db.query("SELECT o.id, c.code, c.owner_user_id FROM crm_opportunities o JOIN clients c ON c.id=o.client_id")).rows;
      assert.equal(rows.length, before);
      assert.equal(rows.find((r) => r.id === oldA).code, "CLI-0007");
      assert.equal(rows.find((r) => r.id === oldB).code, "CLI-0008");
      assert.ok(rows.every((r) => r.owner_user_id === owner));
    });
    await t.test("Una oportunidad nueva por WhatsApp se vincula a la ficha sin duplicar", async () => {
      await db.query(
        "SELECT public.crm_whatsapp_receive($1,'456','593987654321',$2,'Beto','text','Hola',now(),'789',NULL,$3::jsonb,NULL,NULL)",
        [owner, "wamid." + randomUUID(), JSON.stringify({ mode: "automatic", awaitingPiece: false, medallionExplained: false })],
      );
      const n = (await db.query("SELECT count(*)::int n FROM clients WHERE owner_user_id=$1 AND phone_normalized='593987654321'", [owner])).rows[0].n;
      assert.equal(n, 1);
      const unlinked = (await db.query("SELECT count(*)::int n FROM crm_opportunities WHERE client_id IS NULL")).rows[0].n;
      assert.equal(unlinked, 0);
    });
    await t.test("Hay índice único porque no quedan teléfonos duplicados", async () => {
      const r = await db.query("SELECT 1 FROM pg_indexes WHERE indexname='clients_owner_phone_unique'");
      assert.equal(r.rows.length, 1);
    });
    await t.test("El envío real no se puede activar y la cola es privada", async () => {
      await db.exec("RESET ROLE");
      await db.query("SELECT set_config('test.owner_id',$1,false)", [owner]);
      await db.exec("SET ROLE authenticated");
      await assert.rejects(db.query("INSERT INTO crm_follow_up_rules(dry_run) VALUES (false)"));
      await db.query("INSERT INTO crm_follow_up_rules(a1_day) VALUES (3)");
      await assert.rejects(db.query("INSERT INTO crm_follow_up_queue(opportunity_id,due_at) VALUES ($1,now())", [oldA]));
      await db.exec("RESET ROLE");
      await db.query("SELECT set_config('test.owner_id',$1,false)", [other]);
      await db.exec("SET ROLE authenticated");
      assert.equal((await db.query("SELECT * FROM crm_follow_up_rules")).rows.length, 0);
    });
  } finally {
    await db.close();
  }
});

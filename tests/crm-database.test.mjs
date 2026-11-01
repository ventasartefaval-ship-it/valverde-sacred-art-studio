import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
// Install @electric-sql/pglite@0.5.14 as a temporary test dependency, or pass
// PGLITE_TEST_MODULE as an absolute file URL to an isolated installation.
const { PGlite } = await import(process.env.PGLITE_TEST_MODULE ?? "@electric-sql/pglite");
const migration = readFileSync("docs/pending-migrations/0038_crm_sales.sql", "utf8");
const ownerA = "10000000-0000-4000-8000-000000000001",
  ownerB = "20000000-0000-4000-8000-000000000002";
const clientA = "30000000-0000-4000-8000-000000000003",
  clientB = "40000000-0000-4000-8000-000000000004";
test(
  "CRM PostgreSQL: aislamiento, guardado atómico, reintentos y conservación de datos existentes",
  { timeout: 60000 },
  async (t) => {
    const db = new PGlite();
    try {
      await db.exec(
        "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.owner_id',true),'')::uuid $$; GRANT USAGE ON SCHEMA auth TO authenticated,anon; CREATE TABLE public.clients(id uuid PRIMARY KEY,owner_user_id uuid,name text); CREATE TABLE public.payments(id uuid PRIMARY KEY,owner_user_id uuid,amount numeric); GRANT SELECT ON public.clients TO authenticated;",
      );
      await db.query("INSERT INTO auth.users VALUES ($1),($2)", [ownerA, ownerB]);
      await db.query(
        "INSERT INTO public.clients VALUES ($1,$2,'Contacto existente A'),($3,$4,'Contacto existente B')",
        [clientA, ownerA, clientB, ownerB],
      );
      await db.query("INSERT INTO public.payments VALUES ($1,$2,185)", [randomUUID(), ownerA]);
      const original = JSON.stringify(
        (await db.query("SELECT * FROM public.clients ORDER BY id")).rows,
      );
      const payments = JSON.stringify(
        (await db.query("SELECT * FROM public.payments ORDER BY id")).rows,
      );
      await db.exec(migration);
      const today = (
        await db.query("SELECT (now() AT TIME ZONE 'America/Guayaquil')::date::text AS today")
      ).rows[0].today;
      const draft = () => ({
        client_id: clientA,
        contact_name: "Contacto A",
        phone: "0991234567",
        city: "Guayaquil",
        artwork: "Medallón",
        finish: "Beige",
        amount: 285,
        stage: "Consulta",
        source: "Instagram",
        ad_name: "Anuncio de prueba",
        priority: "Media",
        next_follow_up: today,
        next_action: "Consultar el acabado",
        last_contact_on: null,
        deposit_amount: 0,
        deposit_on: null,
        confirmation_note: "",
        closed_on: null,
        lost_reason: "",
        notes: "",
        archived: false,
      });
      const as = async (owner) => {
        await db.exec("RESET ROLE");
        await db.query("SELECT set_config('test.owner_id',$1,false)", [owner]);
        await db.exec("SET ROLE authenticated");
      };
      const save = async (id, version, request, value, activity = null) =>
        (
          await db.query(
            "SELECT public.save_crm_opportunity($1::uuid,$2::bigint,$3::uuid,$4::jsonb,$5::jsonb) AS value",
            [
              id,
              version,
              request,
              JSON.stringify(value),
              activity ? JSON.stringify(activity) : null,
            ],
          )
        ).rows[0].value;
      const id = randomUUID(),
        request = randomUUID();
      await as(ownerA);
      let row;
      await t.test(
        "Crear y volver a confirmar la misma operación conserva una sola oportunidad y actividad",
        async () => {
          row = await save(id, null, request, draft());
          assert.equal(row.version, 1);
          assert.equal((await save(id, null, request, draft())).version, 1);
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_opportunities")).rows[0].n,
            1,
          );
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_activities")).rows[0].n,
            1,
          );
          await assert.rejects(save(id, null, request, { ...draft(), amount: 370 }), /otros datos/);
          await assert.rejects(save(id, null, randomUUID(), draft()), /ya existe/);
        },
      );
      await t.test(
        "La aplicación no puede escribir tablas directamente ni omitir la validación del servidor",
        async () => {
          await assert.rejects(
            db.query("UPDATE public.crm_opportunities SET stage='Venta confirmada' WHERE id=$1", [
              id,
            ]),
            /permission denied/,
          );
          for (const value of [
            { ...draft(), stage: "Reserva con abono" },
            { ...draft(), stage: "Venta confirmada", closed_on: today },
            { ...draft(), stage: "Cotización enviada", amount: null },
            { ...draft(), amount: 285.005 },
            { ...draft(), amount: -1 },
            { ...draft(), owner_user_id: ownerB },
            { ...draft(), client_id: clientB },
            { ...draft(), next_follow_up: null },
            { ...draft(), stage: "No concretado" },
          ])
            await assert.rejects(save(randomUUID(), null, randomUUID(), value));
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_operations")).rows[0].n,
            1,
          );
        },
      );
      await t.test(
        "La reserva y la actividad se guardan juntas; una versión antigua no sobrescribe",
        async () => {
          const value = {
            ...draft(),
            amount: 370,
            stage: "Reserva con abono",
            deposit_amount: 185,
            deposit_on: today,
            confirmation_note: "Transferencia verificada",
          };
          row = await save(id, 1, randomUUID(), value, {
            channel: "WhatsApp",
            note: "Cliente eligió pintado",
            contacted_on: today,
          });
          assert.equal(row.version, 2);
          assert.equal(Number(row.deposit_amount), 185);
          assert.equal(row.last_contact_on, today);
          await assert.rejects(save(id, 1, randomUUID(), draft()), /otro dispositivo/);
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_activities")).rows[0].n,
            2,
          );
          const next = {
            ...value,
            stage: "Venta confirmada",
            closed_on: today,
            confirmation_note: "Pedido aceptado por WhatsApp",
          };
          row = await save(id, 2, randomUUID(), next);
          assert.equal(row.stage, "Venta confirmada");
          assert.equal(Number(row.amount), 370);
        },
      );
      await t.test(
        "Otro usuario no lee contactos, importes, confirmaciones ni historial; tampoco edita por UUID",
        async () => {
          await as(ownerB);
          for (const table of ["crm_opportunities", "crm_activities", "crm_operations"])
            assert.equal(
              (await db.query("SELECT count(*)::int AS n FROM public." + table)).rows[0].n,
              0,
            );
          await assert.rejects(
            save(id, row.version, randomUUID(), { ...draft(), client_id: clientB }),
            /otro dispositivo/,
          );
          await as("");
          await assert.rejects(save(randomUUID(), null, randomUUID(), draft()), /Inicia sesión/);
          await as(ownerA);
        },
      );
      await t.test(
        "Archivar y restaurar conservan la oportunidad, su importe y todo el historial",
        async () => {
          const clean = Object.fromEntries(Object.keys(draft()).map((k) => [k, row[k]]));
          const archived = await save(id, row.version, randomUUID(), { ...clean, archived: true });
          assert.equal(archived.archived, true);
          const restored = await save(id, archived.version, randomUUID(), {
            ...clean,
            archived: false,
          });
          assert.equal(restored.archived, false);
          assert.equal(Number(restored.amount), 370);
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_activities")).rows[0].n,
            5,
          );
        },
      );
      await db.exec("RESET ROLE");
      assert.equal(
        JSON.stringify((await db.query("SELECT * FROM public.clients ORDER BY id")).rows),
        original,
      );
      assert.equal(
        JSON.stringify((await db.query("SELECT * FROM public.payments ORDER BY id")).rows),
        payments,
      );
    } finally {
      await db.close();
    }
  },
);

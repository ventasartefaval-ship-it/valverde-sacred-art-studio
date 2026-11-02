import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const { PGlite } = await import(process.env.PGLITE_TEST_MODULE ?? "@electric-sql/pglite");
const owner = "10000000-0000-4000-8000-000000000001",
  other = "20000000-0000-4000-8000-000000000002";
test(
  "WhatsApp PostgreSQL: captura durable, derivación y aislamiento",
  { timeout: 60000 },
  async (t) => {
    const db = new PGlite();
    try {
      await db.exec(
        "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.owner_id',true),'')::uuid $$; GRANT USAGE ON SCHEMA auth TO authenticated,anon; CREATE TABLE public.clients(id uuid PRIMARY KEY,owner_user_id uuid,name text);",
      );
      await db.query("INSERT INTO auth.users VALUES ($1),($2)", [owner, other]);
      await db.exec(readFileSync("docs/pending-migrations/0038_crm_sales.sql", "utf8"));
      await db.exec(readFileSync("docs/pending-migrations/0039_crm_whatsapp_inbox.sql", "utf8"));
      await db.exec(readFileSync("docs/pending-migrations/0040_crm_unknown_referral.sql", "utf8"));
      const now = (await db.query("SELECT now()::text AS t")).rows[0].t;
      const state = { mode: "automatic", awaitingPiece: false, medallionExplained: true };
      const as = async (role, id = "") => {
        await db.exec("RESET ROLE");
        await db.query("SELECT set_config('test.owner_id',$1,false)", [id]);
        await db.exec("SET ROLE " + role);
      };
      const save = async (
        id,
        version,
        s = state,
        handoff = null,
        body = "¿Cuánto cuesta el medallón?",
        reply = "El medallón cuesta $285",
      ) =>
        (
          await db.query(
            "SELECT public.crm_whatsapp_receive($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13) AS v",
            [
              owner,
              "456",
              "593991234567",
              id,
              "Contacto ficticio",
              "text",
              body,
              now,
              "789",
              version,
              JSON.stringify(s),
              handoff ? JSON.stringify(handoff) : null,
              reply,
            ],
          )
        ).rows[0].v;
      let conv;
      await as("service_role");
      await t.test(
        "El mismo mensaje de Meta conserva una sola conversación, oportunidad y borrador",
        async () => {
          const a = await save("wamid.test.1", null);
          conv = a.conversation_id;
          const b = await save("wamid.test.1", null);
          assert.equal(b.duplicate, true);
          assert.equal(a.outbox_id, b.outbox_id);
          for (const table of [
            "crm_whatsapp_conversations",
            "crm_whatsapp_messages",
            "crm_whatsapp_outbox",
          ])
            assert.equal(
              (await db.query("SELECT count(*)::int AS n FROM public." + table)).rows[0].n,
              1,
            );
          await assert.rejects(
            save("wamid.test.1", null, state, null, "Mensaje diferente"),
            /reused/,
          );
        },
      );
      await t.test(
        "Las primeras respuestas esperan aprobación y se reclaman una sola vez",
        async () => {
          const outbox = (await db.query("SELECT id FROM public.crm_whatsapp_outbox LIMIT 1"))
            .rows[0].id;
          const claim = async () =>
            (
              await db.query(
                "SELECT public.crm_whatsapp_claim_reply($1,$2,$3,now()-interval '1 hour',true) AS v",
                [owner, outbox, "medallion-2026-11-01-15nov"],
              )
            ).rows[0].v;
          assert.equal(await claim(), null);
          await as("authenticated", owner);
          await db.query("SELECT public.crm_whatsapp_review_reply($1)", [outbox]);
          await assert.rejects(
            db.query(
              "SELECT public.crm_whatsapp_claim_reply($1,$2,$3,now()-interval '1 hour',true)",
              [owner, outbox, "medallion-2026-11-01-15nov"],
            ),
            /permission denied/,
          );
          await as("service_role");
          const claimed = await claim();
          assert.equal(claimed.id, outbox);
          assert.equal(await claim(), null);
          await db.query(
            "SELECT public.crm_whatsapp_finish_reply($1,$2,'accepted','wamid.reply.synthetic')",
            [owner, outbox],
          );
          assert.equal(await claim(), null);
        },
      );
      await t.test(
        "Un cambio concurrente revierte todo y permite que el proveedor reintente sin perder el mensaje",
        async () => {
          await assert.rejects(save("wamid.test.2", 1), /changed/);
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_whatsapp_messages")).rows[0]
              .n,
            1,
          );
        },
      );
      await t.test(
        "Otra obra queda en atención humana y conserva el interés anterior sin arrastrar su precio",
        async () => {
          await save(
            "wamid.test.2",
            2,
            { ...state, mode: "human" },
            {
              reason: "Otra pieza solicitada",
              requestedPiece: "retrato",
              message: "Quiero un retrato",
            },
            "Quiero un retrato",
            "Sí, realizamos obras por encargo",
          );
          const row = (
            await db.query("SELECT * FROM public.crm_whatsapp_conversations WHERE id=$1", [conv])
          ).rows[0];
          assert.equal(row.needs_attention, true);
          assert.equal(row.mode, "human");
          assert.equal(row.original_ad_id, "789");
          await db.exec("RESET ROLE");
          const opportunities = (
            await db.query(
              "SELECT artwork,amount,stage FROM public.crm_opportunities ORDER BY created_at,id",
            )
          ).rows;
          assert.equal(opportunities.length, 2);
          assert.equal(
            Number(opportunities.find((x) => x.artwork === "Medallón Sagrada Familia").amount),
            285,
          );
          const portrait = opportunities.find((x) => x.artwork === "retrato");
          assert.equal(portrait.amount, null);
          assert.equal(portrait.stage, "Consulta");
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.clients")).rows[0].n,
            0,
          );
          await as("service_role");
        },
      );
      await t.test(
        "Otro usuario no lee ni atiende la conversación y no puede invocar la recepción privada",
        async () => {
          await as("authenticated", other);
          for (const table of [
            "crm_whatsapp_conversations",
            "crm_whatsapp_messages",
            "crm_whatsapp_outbox",
          ])
            assert.equal(
              (await db.query("SELECT count(*)::int AS n FROM public." + table)).rows[0].n,
              0,
            );
          await assert.rejects(
            db.query("SELECT public.crm_whatsapp_takeover($1,3)", [conv]),
            /cambió/,
          );
          await assert.rejects(save("wamid.foreign", 3), /permission denied/);
          await assert.rejects(
            db.query(
              "UPDATE public.crm_whatsapp_conversations SET needs_attention=false WHERE id=$1",
              [conv],
            ),
            /permission denied/,
          );
        },
      );
      await t.test(
        "La propietaria atiende y el bot no puede recuperar el control con un plan antiguo",
        async () => {
          await as("authenticated", owner);
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_whatsapp_conversations"))
              .rows[0].n,
            1,
          );
          await db.query("SELECT public.crm_whatsapp_takeover($1,3)", [conv]);
          const row = (
            await db.query("SELECT * FROM public.crm_whatsapp_conversations WHERE id=$1", [conv])
          ).rows[0];
          assert.equal(row.needs_attention, false);
          assert.equal(row.mode, "human");
          assert.equal(row.version, 4);
          await as("service_role");
          await assert.rejects(save("wamid.test.3", 4, state), /Human control/);
          assert.equal(
            (await db.query("SELECT count(*)::int AS n FROM public.crm_whatsapp_messages")).rows[0]
              .n,
            2,
          );
        },
      );
      await t.test(
        "La prueba sin referencia conserva origen WhatsApp, anuncio nulo y revisión humana sin venta",
        async () => {
          await as("service_role");
          const args = [
            owner,
            "456",
            "593990000001",
            "wamid.test.no-referral",
            "Prueba",
            "text",
            "Información del medallón",
            now,
            null,
            null,
            JSON.stringify({ mode: "human", awaitingPiece: false, medallionExplained: false }),
            JSON.stringify({
              reason: "[PRUEBA] Revisar respuesta",
              requestedPiece: "[PRUEBA] Conexión de WhatsApp",
            }),
            "Respuesta de prueba",
          ];
          const receive = () =>
            db.query(
              "SELECT public.crm_whatsapp_receive($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13) AS v",
              args,
            );
          const first = (await receive()).rows[0].v;
          assert.equal((await receive()).rows[0].v.duplicate, true);
          const row = (
            await db.query(
              "SELECT original_ad_id,mode FROM public.crm_whatsapp_conversations WHERE id=$1",
              [first.conversation_id],
            )
          ).rows[0];
          assert.equal(row.original_ad_id, null);
          assert.equal(row.mode, "human");
          await db.exec("RESET ROLE");
          const opportunity = (
            await db.query(
              "SELECT o.source,o.ad_name,o.amount,o.stage FROM public.crm_opportunities o JOIN public.crm_whatsapp_conversations c ON c.opportunity_id=o.id WHERE c.id=$1",
              [first.conversation_id],
            )
          ).rows[0];
          assert.equal(opportunity.source, "WhatsApp");
          assert.equal(opportunity.ad_name, "");
          assert.equal(opportunity.amount, null);
          assert.equal(opportunity.stage, "Consulta");
          await as("service_role");
          assert.equal(
            (
              await db.query(
                "SELECT public.crm_whatsapp_claim_reply($1,$2,$3,now()-interval '1 hour',true) AS v",
                [owner, first.outbox_id, "medallion-2026-11-01-15nov"],
              )
            ).rows[0].v,
            null,
          );
          await as("authenticated", other);
          await assert.rejects(receive(), /permission denied/);
          await as("service_role");
          args[2] = "593990000002";
          args[3] = "wamid.review.second";
          args[10] = JSON.stringify(state);
          args[11] = null;
          const second = (await receive()).rows[0].v;
          const claim = async (id) =>
            (
              await db.query(
                "SELECT public.crm_whatsapp_claim_reply($1,$2,$3,now()-interval '1 hour',true) AS v",
                [owner, id, "medallion-2026-11-01-15nov"],
              )
            ).rows[0].v;
          assert.equal(await claim(second.outbox_id), null);
          await as("authenticated", owner);
          await db.query("SELECT public.crm_whatsapp_review_reply($1)", [second.outbox_id]);
          await as("service_role");
          assert.equal((await claim(second.outbox_id)).id, second.outbox_id);
          await db.query(
            "SELECT public.crm_whatsapp_finish_reply($1,$2,'accepted','wamid.second.accepted')",
            [owner, second.outbox_id],
          );
          args[3] = "wamid.review.third";
          args[9] = 2;
          const third = (await receive()).rows[0].v;
          assert.equal((await claim(third.outbox_id)).id, third.outbox_id);
        },
      );
    } finally {
      await db.close();
    }
  },
);

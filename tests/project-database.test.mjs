import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const modulePath = process.env.PGLITE_MODULE;
test(
  "PostgreSQL real: migraciones, aprobación, costos únicos, inventario y permisos",
  { skip: !modulePath },
  async (t) => {
    const { PGlite } = await import(modulePath);
    const db = new PGlite();
    try {
      await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text); CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('test.role',true) $$;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth,storage TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
 CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text);
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1,'/') $$;`);
      for (const name of readdirSync("drizzle/migrations")
        .filter((x) => x.endsWith(".sql"))
        .sort()) {
        try {
          await db.exec(readFileSync(`drizzle/migrations/${name}`, "utf8"));
        } catch (e) {
          throw new Error(`${name}: ${e.message}`);
        }
      }
      const owner = "10000000-0000-4000-8000-000000000001";
      await db.query("select set_config('test.uid',$1,false)", [owner]);
      await db.exec("SET ROLE authenticated");
      const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
      const client = (
        await one("insert into clients(name) values('Cliente de prueba') returning id")
      ).id;
      const p = (
        await one(
          "insert into projects(name,client_id,project_kind,sketch_requirement) values('Escultura de prueba',$1,'commission','required') returning id",
          [client],
        )
      ).id;
      const photo = async (project, name) =>
        (
          await one(
            "insert into work_photos(entity_kind,entity_id,path,original_name) values('project',$1,$2,$3) returning id",
            [project, `${owner}/${name}`, name],
          )
        ).id;
      const art = await photo(p, "boceto.jpg"),
        evidence = await photo(p, "aceptacion.jpg");
      const version = (await one("select new_project_sketch($1,$2) as id", [p, art])).id;
      await t.test("rechaza aprobación sin evidencia y producción prematura", async () => {
        await assert.rejects(
          db.query(
            "update project_sketches set approved_at=now(),client_id=$2,acceptance='WhatsApp' where id=$1",
            [version, client],
          ),
        );
        await assert.rejects(
          db.query(
            "insert into production_steps(project_id,name,definitive,status) values($1,'Fundición',true,'En proceso')",
            [p],
          ),
          /BOCETO SIN APROBAR/,
        );
      });
      await db.query(
        "update project_sketches set approved_at=now(),client_id=$2,acceptance='WhatsApp',evidence_photo_id=$3 where id=$1",
        [version, client, evidence],
      );
      const step = (
        await one(
          "insert into production_steps(project_id,name,definitive,status) values($1,'Fundición',true,'En proceso') returning id",
          [p],
        )
      ).id;
      await t.test(
        "nueva versión exige otra aprobación y protege evidencia histórica",
        async () => {
          await assert.rejects(
            db.query("update work_photos set deleted_at=now() where id=$1", [evidence]),
            /historial/,
          );
          await db.query("select new_project_sketch($1,$2)", [p, art]);
          assert.equal((await one("select project_sketch_approved($1) as ok", [p])).ok, false);
          await assert.rejects(
            db.query("update project_sketches set acceptance='Correo electrónico' where id=$1", [
              version,
            ]),
            /versión/,
          );
        },
      );
      await t.test("vincular mano de obra no duplica deuda ni cobros", async () => {
        const labor = (
          await one(
            "insert into labor_entries(project_id,person,amount,rate) values($1,'Tulio prueba',100,100) returning id",
            [p],
          )
        ).id;
        const before = await one(
          "select count(*)::int as n,sum(total) as total from supplier_purchases",
        );
        await db.query("update labor_entries set production_step_id=$2 where id=$1", [labor, step]);
        assert.deepEqual(
          await one("select count(*)::int as n,sum(total) as total from supplier_purchases"),
          before,
        );
        const other = (await one("insert into projects(name) values('Otra obra') returning id")).id;
        await assert.rejects(
          db.query(
            "insert into cost_entries(project_id,production_step_id,concept,amount) values($1,$2,'Costo mal vinculado',20)",
            [other, step],
          ),
          /no pertenece/,
        );
      });
      await t.test(
        "inventario conserva costos; venta actualiza comprador y no crea cobros",
        async () => {
          const own = (
            await one(
              "insert into projects(name,project_kind,sketch_requirement,sketch_justification,work_type,status,quality_checks) values('Óleo propio','own','not_applicable','Obra propia sin encargo','Óleo sobre lienzo o tabla','Listo para entrega',$1::jsonb) returning id",
              [
                JSON.stringify([
                  "Soporte y medidas revisados",
                  "Secado verificado antes de barnizar",
                  "Barnizado y acabados verificados",
                  "Control de calidad antes de entregar",
                ]),
              ],
            )
          ).id;
          await db.query(
            "insert into cost_entries(project_id,concept,amount) values($1,'Materiales',50)",
            [own],
          );
          await db.query("select manage_artwork($1,'Terminada')", [own]);
          const stock = await one("select * from artwork_stock where project_id=$1", [own]);
          assert.equal(Number(stock.cost_at_entry), 50);
          await db.query("select manage_artwork($1,'Vendida',$2,200,CURRENT_DATE,$3)", [
            own,
            client,
            stock.updated_at,
          ]);
          assert.equal(
            Number((await one("select price from projects where id=$1", [own])).price),
            200,
          );
          assert.equal(
            (
              await one("select count(*)::int as n from customer_payments where project_id=$1", [
                own,
              ])
            ).n,
            0,
          );
          await assert.rejects(
            db.query("select manage_artwork($1,'Vendida',$2,200,CURRENT_DATE,$3)", [
              own,
              client,
              stock.updated_at,
            ]),
          );
          assert.equal(
            (await one("select count(*)::int as n from artwork_stock where project_id=$1", [own]))
              .n,
            1,
          );
          await assert.rejects(
            db.query("update projects set price=1 where id=$1", [own]),
            /Conserve/,
          );
        },
      );
      await t.test("otro usuario no ve ni modifica la obra ni sus aprobaciones", async () => {
        await db.query("select set_config('test.uid',$1,false)", [
          "20000000-0000-4000-8000-000000000002",
        ]);
        assert.equal((await one("select count(*)::int as n from project_sketches")).n, 0);
        await assert.rejects(
          db.query("select new_project_sketch($1,$2)", [p, art]),
          /no disponible/,
        );
      });
    } finally {
      await db.close();
    }
  },
);

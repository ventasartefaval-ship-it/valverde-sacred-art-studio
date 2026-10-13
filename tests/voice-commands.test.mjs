import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import vm from "node:vm";
import ts from "typescript";
let db, client, project, purchase;
const owner = "10000000-0000-4000-8000-000000000001";
const m = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync("src/lib/valverde/voice-commands.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { module: m, exports: m.exports },
);
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const run = (payload, confirmed = true, id = randomUUID()) =>
  one("select public.confirm_voice_command($1,$2,$3) as id", [
    id,
    JSON.stringify(payload),
    confirmed,
  ]);
const financial = (kind, extra = {}) => ({
  kind,
  project,
  amount: 150,
  date: "2026-10-01",
  method: "Efectivo",
  concept: "Trabajo de prueba",
  name: "Tulio",
  ...extra,
});
before(async () => {
  if (!process.env.PGLITE_MODULE)
    throw Error("Use PGLITE_MODULE; esta suite requiere base aislada");
  const { PGlite } = await import(process.env.PGLITE_MODULE);
  db = new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA storage;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
 GRANT USAGE ON SCHEMA public,auth,storage TO authenticated;
 CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text);ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1,'/') $$;`);
  for (const f of readdirSync("drizzle/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync("drizzle/migrations/" + f, "utf8"));
  await db.query("select set_config('test.uid',$1,false)", [owner]);
  await db.exec("SET ROLE authenticated");
  client = (await one("insert into clients(name) values('Comprador de prueba') returning id")).id;
  project = (
    await one(
      "insert into projects(name,client_id,price) values('San José',$1,1000) returning id",
      [client],
    )
  ).id;
  const supplier = (await one("insert into suppliers(name) values('Tulio') returning id")).id;
  purchase = (
    await one(
      "insert into supplier_purchases(supplier_id,project_id,total,concept) values($1,$2,500,'Mano de obra') returning id",
      [supplier, project],
    )
  ).id;
});
after(async () => {
  await db?.close();
});
test("1: interpreta tres comandos; consultas y datos incompletos no guardan", () => {
  const parse = m.exports.parseVoiceCommand;
  assert.equal(
    parse("Valverde, registra un pago de 150 dólares a Tulio por mano de obra de San José", {
      supplierNames: ["Tulio"],
    }).kind,
    "supplier_payment",
  );
  assert.equal(
    parse("Registra un abono de 500 dólares del padre Julio para San Sebastián").amount,
    "500",
  );
  assert.equal(
    parse("Registra al padre Cedeño de la iglesia María Reina de Puerto Azul como cliente").name,
    "padre Cedeño",
  );
  assert.equal(parse("Cuánto hemos gastado en San Sebastián"), null);
  assert.throws(() => m.exports.commandPayload(parse("Registra un gasto de 150 dólares")));
});
test("2: sin confirmación no escribe", async () => {
  await assert.rejects(run(financial("expense"), false), /Confirme/);
  assert.equal((await one("select count(*)::int as n from cost_entries")).n, 0);
});
test("3: gasto una sola vez incluso con reintento y solicitud nueva repetida", async () => {
  const p = financial("expense"),
    id = randomUUID();
  const a = await run(p, true, id);
  assert.equal((await run(p, true, id)).id, a.id);
  await assert.rejects(run(p), /ya se registró/);
  assert.equal((await one("select count(*)::int as n from cost_entries")).n, 1);
});
test("4: abono real actualiza saldo y rechaza excedentes", async () => {
  const p = financial("income", { amount: 500 }),
    id = randomUUID();
  await assert.rejects(run(p, false, id), /Confirme/);
  const first = await run(p, true, id);
  assert.equal((await run(p, true, id)).id, first.id);
  assert.equal(
    Number(
      (await one("select sum(amount) as n from customer_payments where project_id=$1", [project]))
        .n,
    ),
    500,
  );
  await assert.rejects(
    run(financial("income", { amount: 500, concept: "Otra nota" })),
    /Ya existe un abono/,
  );
  await assert.rejects(run(financial("income", { amount: 600 })), /supera el saldo/);
});
test("5: pago usa cuenta existente, libro financiero y no crea otro costo", async () => {
  const before = (await one("select count(*)::int as n from cost_entries")).n;
  const p = financial("supplier_payment", { purchase, expected_paid: 0 }),
    id = randomUUID();
  await assert.rejects(run(p, false, id), /Confirme/);
  const first = await run(p, true, id);
  assert.equal((await run(p, true, id)).id, first.id);
  assert.equal(
    Number((await one("select paid from supplier_purchases where id=$1", [purchase])).paid),
    150,
  );
  assert.equal(
    (
      await one("select count(*)::int as n from supplier_payment_entries where purchase_id=$1", [
        purchase,
      ])
    ).n,
    1,
  );
  assert.equal((await one("select count(*)::int as n from cost_entries")).n, before);
});
test("duplicado de pago previo al comando se rechaza aunque cambie el concepto", async () => {
  await one("select record_supplier_payment($1,85,'2026-10-13','Pago manual · Efectivo',150)", [
    purchase,
  ]);
  await assert.rejects(
    run(
      financial("supplier_payment", {
        purchase,
        expected_paid: 235,
        amount: 85,
        date: "2026-10-13",
        concept: "Otra nota",
      }),
    ),
    /Ya existe un pago/,
  );
  assert.equal(
    Number((await one("select paid from supplier_purchases where id=$1", [purchase])).paid),
    235,
  );
  assert.equal((await one("select voice_command_status() as available")).available, true);
});
test("6: cliente sin duplicados y aislamiento entre usuarios", async () => {
  const p = { kind: "client", name: "Padre Cedeño", organization: "María Reina" },
    id = randomUUID();
  await assert.rejects(run(p, false, id), /Confirme/);
  const first = await run(p, true, id);
  assert.equal((await run(p, true, id)).id, first.id);
  await assert.rejects(
    run({ kind: "client", name: "padre cedeno", organization: "Otra" }),
    /Ya existe un cliente/,
  );
  await db.query("select set_config('test.uid',$1,false)", [
    "10000000-0000-4000-8000-000000000002",
  ]);
  await assert.rejects(run(financial("income", { amount: 5 })), /Proyecto no disponible/);
  assert.equal((await one("select count(*)::int as n from voice_command_receipts")).n, 0);
});

test("dirección explícita y abonos ambiguos nunca se guardan como ingreso", () => {
  const parse = m.exports.parseVoiceCommand;
  assert.equal(parse("Registra un abono de 85 al proveedor Tulio").kind, "supplier_payment");
  assert.equal(parse("Registra un pago y abono de 85 al proveedor Tulio").kind, "supplier_payment");
  assert.equal(
    parse("Registra un abono de 85 a Tulio", { supplierNames: ["Tulio"] }).kind,
    "supplier_payment",
  );
  assert.equal(parse("Registra un cobro de 85 del cliente").kind, "income");
  assert.equal(parse("Registra un abono de 85").kind, "payment_direction");
  assert.equal(
    parse("Registra un abono de 85 del cliente para el proveedor").kind,
    "payment_direction",
  );
  assert.throws(
    () => m.exports.commandPayload(parse("Registra un abono de 85")),
    /pago a proveedor/,
  );
});
test("fecha y efectivo explícitos; datos omitidos o fecha inválida requieren revisión", () => {
  const parse = m.exports.parseVoiceCommand;
  const d = parse("Registra un abono de 85 al proveedor hoy en efectivo", { today: "2026-10-13" });
  assert.equal(d.date, "2026-10-13");
  assert.equal(d.method, "Efectivo");
  assert.equal(parse("Registra un abono de 85 al proveedor").date, "");
  assert.equal(parse("Registra un pago de 85 ayer", { today: "2026-10-13" }).date, "2026-10-12");
  assert.equal(parse("Registra un pago de 85 el 2026-02-30").date, "");
});

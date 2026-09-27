import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path).exports;
  const module = { exports: {} };
  cache.set(path, module);
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const require = (id) => {
    if (/\.(jpg|png)$/.test(id)) return id;
    const base = id.startsWith("@/")
      ? resolve(root, "src", id.slice(2))
      : resolve(dirname(path), id);
    return load(existsSync(`${base}.ts`) ? `${base}.ts` : `${base}.tsx`);
  };
  vm.runInNewContext(
    code,
    { module, exports: module.exports, require, console },
    { filename: path },
  );
  return module.exports;
}
const { quoteSummary, quoteCurrency, validateQuoteNumbers } = load(
  resolve(root, "src/lib/quote-summary.ts"),
);
const { quoteMath } = load(resolve(root, "src/lib/quote.ts"));
const { mockQuotes } = load(resolve(root, "src/lib/mock-data.ts"));
const base = {
  id: "test",
  code: "TEST",
  clientId: "client",
  workName: "Prueba",
  workType: "Escultura",
  description: "",
  date: "2026-09-24",
  materialsCost: 700,
  laborCost: 250,
  moldCost: 60,
  otherCost: 40,
  indirectPercent: 8,
  multiplier: 3,
  manualPrice: null,
  commissionPercent: 15,
  advancePercent: 50,
  status: "Borrador",
};
const cents = (value) => Math.round(value * 100);

test("ejemplo solicitado: separa producción, indirectos, base y comisión", () => {
  const m = quoteSummary(base);
  for (const [key, value] of Object.entries({
    directCost: 1050,
    indirectCost: 84,
    realCost: 1134,
    basePrice: 3402,
    recommendedPrice: 3802.24,
    finalPrice: 3802.24,
    commissionCost: 400.24,
    profit: 2268,
    advance: 1901.12,
    balance: 1901.12,
  }))
    assert.equal(m[key], value, key);
  assert.equal(cents(m.finalPrice - m.commissionCost), cents(m.basePrice));
  assert.equal(validateQuoteNumbers(base), null);
});

test("0% de comisión: sugerido igual a base y sin comisión duplicada", () => {
  const m = quoteSummary({ ...base, commissionPercent: 0 });
  assert.equal(m.recommendedPrice, 3402);
  assert.equal(m.commissionCost, 0);
  assert.equal(m.profit, 2268);
});

for (const multiplier of [2, 2.5, 3, 3.5, 4, 2.75, 0.5]) {
  test(`multiplicador ×${multiplier}`, () => {
    const q = { ...base, multiplier };
    const m = quoteSummary(q);
    assert.equal(m.basePrice, Math.round(1134 * multiplier * 100) / 100);
    assert.equal(
      m.recommendedPrice,
      Math.round(
        (m.basePrice <= m.realCost ? m.basePrice : m.realCost + (m.basePrice - m.realCost) / 0.85) *
          100,
      ) / 100,
    );
    assert.equal(validateQuoteNumbers(q), null);
  });
}

for (const manualPrice of [3000, 5000, 1000]) {
  test(`precio manual ${manualPrice} recalcula sin alterar el sugerido`, () => {
    const m = quoteSummary({ ...base, manualPrice });
    assert.equal(m.finalPrice, manualPrice);
    assert.equal(m.recommendedPrice, 3802.24);
    assert.equal(m.commissionCost, Math.round(Math.max(manualPrice - 1134, 0) * 15) / 100);
    assert.equal(m.profit, manualPrice - 1134 - m.commissionCost);
    assert.equal(m.margin, (m.profit / manualPrice) * 100);
    assert.equal(m.markup, (m.profit / (1134 + m.commissionCost)) * 100);
    assert.equal(m.advance, manualPrice / 2);
    assert.equal(m.balance, manualPrice / 2);
    assert.equal(m.belowMinimum, manualPrice < m.minPrice);
  });
}

test("cero costos y cero venta no producen divisiones por cero", () => {
  const m = quoteSummary({ ...base, materialsCost: 0, laborCost: 0, moldCost: 0, otherCost: 0 });
  assert.equal(m.margin, 0);
  assert.equal(m.markup, 0);
  for (const value of Object.values(m))
    if (typeof value === "number") assert.ok(Number.isFinite(value));
});

test("redondeos conservan sumas y diferencias a centavos", () => {
  for (const price of [0.01, 1.01, 99.99, 3802.24, 5000.51]) {
    for (const advancePercent of [0, 33, 50, 100]) {
      const m = quoteSummary({
        ...base,
        materialsCost: 13.37,
        indirectPercent: 7.33,
        manualPrice: price,
        advancePercent,
      });
      assert.equal(cents(m.advance) + cents(m.balance), cents(m.finalPrice));
      assert.equal(
        cents(m.realCost) + cents(m.commissionCost) + cents(m.profit),
        cents(m.finalPrice),
      );
      assert.equal(cents(m.directCost) + cents(m.indirectCost), cents(m.realCost));
      assert.equal(cents(m.basePrice), cents(m.realCost * 3));
    }
  }
  assert.match(quoteCurrency(3802.24), /3[.,]802[.,]24/);
});

for (const patch of [
  { multiplier: 0 },
  { multiplier: -2 },
  { multiplier: Infinity },
  { commissionPercent: 100 },
  { commissionPercent: -1 },
  { commissionPercent: NaN },
  { advancePercent: 101 },
  { advancePercent: -1 },
  { indirectPercent: -1 },
  { materialsCost: -1 },
  { laborCost: Infinity },
  { manualPrice: 0 },
  { manualPrice: -1 },
]) {
  test(`rechaza entrada inválida ${Object.keys(patch)[0]}=${Object.values(patch)[0]}`, () => {
    assert.ok(validateQuoteNumbers({ ...base, ...patch }));
  });
}

test("cotizaciones existentes: no muta registros y conserva el cálculo compartido", () => {
  for (const q of [
    ...mockQuotes,
    { ...base, commissionPercent: undefined },
    { ...base, manualPrice: 0 },
  ]) {
    const before = JSON.stringify(q);
    const sharedBefore = JSON.stringify(quoteMath(q));
    const result = quoteSummary(q);
    assert.ok(Number.isFinite(result.finalPrice));
    assert.ok(Math.abs(result.finalPrice - quoteMath(q).finalPrice) < 0.05);
    assert.equal(JSON.stringify(q), before);
    assert.equal(JSON.stringify(quoteMath(q)), sharedBefore);
  }
});

test("venta 5200: comisión solo sobre utilidad después de TODOS los gastos", () => {
  const q = { ...base, manualPrice: 5200 };
  const m = quoteSummary(q);
  assert.equal(m.realCost, 1134);
  assert.equal(m.grossProfit, 4066);
  assert.equal(m.commissionCost, 609.9);
  assert.equal(m.profit, 3456.1);
  assert.deepEqual(quoteSummary(q).commissionCost, quoteMath(q).commissionCost);
  assert.equal(quoteSummary({ ...q, manualPrice: 1000 }).commissionCost, 0);
});

// Rodar: npx tsx src/lib/calendario.test.ts
import assert from "node:assert";
import { formatarDia, gradeDoMes, somarMes } from "./calendario";

const jan = gradeDoMes("2027-01"); // 1º de janeiro de 2027 é sexta
assert.equal(jan[0], "2026-12-27");
assert.equal(jan[5], "2027-01-01");
assert.equal(jan.length, 42);
assert.equal(gradeDoMes("2026-02").length, 28); // começa no domingo e tem 28 dias
assert.ok(gradeDoMes("2028-02").includes("2028-02-29"));
for (let i = 0; i < 48; i++) {
  const g = gradeDoMes(somarMes("2026-01", i));
  assert.equal(g.length % 7, 0);
  assert.equal(new Set(g).size, g.length);
  assert.equal(new Date(`${g[0]}T00:00:00Z`).getUTCDay(), 0);
}
assert.equal(somarMes("2026-12", 1), "2027-01");
assert.equal(somarMes("2027-01", -1), "2026-12");
assert.equal(formatarDia("2027-01-01", { day: "2-digit", month: "2-digit" }), "01/01");
console.log("ok");

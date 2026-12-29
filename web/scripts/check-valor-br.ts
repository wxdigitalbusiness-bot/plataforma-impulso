// Rodar: npx tsx scripts/check-valor-br.ts
import assert from "node:assert";
import { parseValorBR } from "../src/lib/valor-br";

const casos: [string, number | null][] = [
  ["2.535,00", 2535], ["2.535", 2535], ["2535", 2535], ["2535,5", 2535.5], ["2535.00", 2535],
  ["R$ 12.345,67", 12345.67], ["1.234.567", 1234567],
  ["2.17", null], ["1,95", null], ["", null], ["abc", null], ["2.53,00", null], ["-500", null], ["1.2345", null],
];
for (const [texto, esperado] of casos) assert.strictEqual(parseValorBR(texto), esperado, texto);
console.log("ok");

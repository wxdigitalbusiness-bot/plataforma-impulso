import { db } from "@/lib/db";

export async function getNomesEquipe(clienteId: number) {
  const [pizzaiolos, garcons] = await Promise.all([
    db.$queryRaw<{ nome: string }[]>`
      SELECT DISTINCT unnest(pizzaiolos) AS nome FROM eventos_contrato
      WHERE cliente_id = ${clienteId} ORDER BY nome
    `,
    db.$queryRaw<{ nome: string }[]>`
      SELECT DISTINCT unnest(garcons) AS nome FROM eventos_contrato
      WHERE cliente_id = ${clienteId} ORDER BY nome
    `,
  ]);
  return { pizzaiolos: pizzaiolos.map((p) => p.nome), garcons: garcons.map((g) => g.nome) };
}

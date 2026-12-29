// Menor valor aceito: abaixo disso é quase certo erro de ponto ("2.535" lido como 2,53).
const VALOR_MINIMO = 50;

/** Lê "2.535,00", "2.535", "2535,5", "2535.00" ou "R$ 2.535,00". Devolve null se não for um valor plausível. */
export function parseValorBR(texto: string): number | null {
  const s = texto.replace(/R\$|\s/g, "");
  let normalizado: string;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+(,\d{1,2})?$/.test(s)) {
    normalizado = s.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    normalizado = s;
  } else {
    return null;
  }
  const valor = Number(normalizado);
  return valor >= VALOR_MINIMO ? valor : null;
}

export const formatarBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

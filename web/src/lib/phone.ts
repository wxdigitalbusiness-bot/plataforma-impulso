/**
 * Normaliza um telefone BR digitado por humano pro formato esperado pela
 * Evolution API / Meta (DDI 55 + DDD + número, só dígitos).
 *
 * Remove um "0" de discagem interurbana que às vezes sobra na frente do DDD
 * (ex: "0 11 91234-5678") — sem isso, o normalizador grudava esse 0 depois
 * do 55, virando um número que não existe no WhatsApp.
 */
export function normalizarTelefoneBR(input: string): string {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("55")) return digits;
  digits = digits.replace(/^0+/, "");
  return digits ? `55${digits}` : "";
}

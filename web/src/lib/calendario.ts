// Datas como texto ("YYYY-MM-DD" / "YYYY-MM") e contas em UTC: a data do evento
// não tem hora, então fuso local só serviria pra mostrar o dia errado.

/** Dias mostrados na grade do mês, de domingo a sábado, completando com os meses vizinhos. */
export function gradeDoMes(mes: string): string[] {
  const [ano, m] = mes.split("-").map(Number);
  const antes = new Date(Date.UTC(ano, m - 1, 1)).getUTCDay();
  const dias = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  const total = Math.ceil((antes + dias) / 7) * 7;
  return Array.from({ length: total }, (_, i) =>
    new Date(Date.UTC(ano, m - 1, 1 - antes + i)).toISOString().slice(0, 10),
  );
}

export function somarMes(mes: string, n: number): string {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function formatarDia(dia: string, opcoes: Intl.DateTimeFormatOptions): string {
  return new Date(`${dia}T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", ...opcoes });
}

// Níveis do portal do cliente restritos a um subconjunto fixo de páginas.
// Usado tanto no middleware (bloqueia acesso direto por URL) quanto no
// layout do portal (filtra o menu). Qualquer role fora deste mapa
// (admin, operador, ou valores legados) não tem restrição de rota.
export const ABAS_PERMITIDAS_PORTAL: Record<string, string[]> = {
  pizzaiolo: ["/portal/eventos"],
  atendente: ["/portal/leads", "/portal/eventos"],
};

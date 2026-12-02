-- Migration 040 — Agenda de eventos/contratos (ex: Fest Pizza).
-- Cada linha é um contrato fechado com data marcada; itens são as pizzas
-- escolhidas pelo contratante. Pagamento é feito em duas partes (sinal +
-- restante), cada uma com sua própria data de confirmação.

CREATE TABLE IF NOT EXISTS eventos_contrato (
  id                  SERIAL PRIMARY KEY,
  cliente_id          INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  lead_id             TEXT,
  nome_contratante    TEXT NOT NULL,
  whatsapp            TEXT,
  endereco            TEXT,
  data_evento         DATE NOT NULL,
  hora_inicio         TEXT,
  hora_fim            TEXT,
  qtd_convidados      INTEGER,
  qtd_convidados_real INTEGER,
  valor_contrato      NUMERIC(10,2),
  sinal_pago_em       DATE,
  restante_pago_em    DATE,
  observacoes         TEXT,
  status              TEXT NOT NULL DEFAULT 'confirmado',
  criado_por          TEXT,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_eventos_contrato_cliente
  ON eventos_contrato (cliente_id, data_evento);

CREATE TABLE IF NOT EXISTS eventos_contrato_itens (
  id          SERIAL PRIMARY KEY,
  evento_id   INTEGER NOT NULL REFERENCES eventos_contrato(id) ON DELETE CASCADE,
  nome_item   TEXT NOT NULL,
  quantidade  INTEGER NOT NULL DEFAULT 1,
  observacao  TEXT
);

CREATE INDEX IF NOT EXISTS idx_eventos_contrato_itens_evento
  ON eventos_contrato_itens (evento_id);

ALTER TABLE clientes ADD COLUMN IF NOT EXISTS portal_mostrar_eventos BOOLEAN NOT NULL DEFAULT false;

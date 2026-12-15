-- Staging de sugestões de classificação por IA (fase de teste, não grava em fb_leads/crm_lead_tags ainda)
CREATE TABLE IF NOT EXISTS crm_lead_ia_sugestoes (
  id              SERIAL PRIMARY KEY,
  lead_id         TEXT NOT NULL,
  cliente_id      INT NOT NULL REFERENCES clientes(id),
  fase_atual      TEXT NOT NULL,
  fase_sugerida   TEXT NOT NULL,
  resumo          TEXT NOT NULL,
  motivo          TEXT NOT NULL,
  revisado        BOOLEAN NOT NULL DEFAULT false,
  correto         BOOLEAN,
  anotacao        TEXT,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_lead_ia_sugestoes_cliente ON crm_lead_ia_sugestoes (cliente_id, criado_em);
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_lead_ia_sugestoes_lead ON crm_lead_ia_sugestoes (cliente_id, lead_id);

ALTER TABLE clientes ADD COLUMN IF NOT EXISTS crm_ia_ativo BOOLEAN NOT NULL DEFAULT false;

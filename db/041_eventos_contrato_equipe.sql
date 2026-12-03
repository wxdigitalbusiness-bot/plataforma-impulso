-- Equipe do evento (pizzaiolos e garçons), cada um uma lista de nomes.
ALTER TABLE eventos_contrato ADD COLUMN IF NOT EXISTS pizzaiolos TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE eventos_contrato ADD COLUMN IF NOT EXISTS garcons    TEXT[] NOT NULL DEFAULT '{}';

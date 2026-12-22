-- Remove a unicidade (cliente_id, lead_id) em crm_lead_ia_sugestoes.
-- Agora cada lead pode ter várias sugestões ao longo do tempo: quando uma é
-- marcada "errou", o lead volta a ficar elegível e uma nova sugestão é criada
-- na próxima rodada, preservando o histórico de tentativas anteriores.
DROP INDEX IF EXISTS idx_crm_lead_ia_sugestoes_lead;
CREATE INDEX IF NOT EXISTS idx_crm_lead_ia_sugestoes_lead ON crm_lead_ia_sugestoes (cliente_id, lead_id);

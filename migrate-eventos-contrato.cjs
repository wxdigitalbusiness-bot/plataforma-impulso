// node migrate-eventos-contrato.cjs  (rodar da pasta raiz do projeto)
// Ver db/040_eventos_contrato.sql
const { PrismaClient } = require("./web/node_modules/@prisma/client");

const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe(`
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
    )
  `);
  console.log("✓ eventos_contrato criada");

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_eventos_contrato_cliente
      ON eventos_contrato (cliente_id, data_evento)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS eventos_contrato_itens (
      id          SERIAL PRIMARY KEY,
      evento_id   INTEGER NOT NULL REFERENCES eventos_contrato(id) ON DELETE CASCADE,
      nome_item   TEXT NOT NULL,
      quantidade  INTEGER NOT NULL DEFAULT 1,
      observacao  TEXT
    )
  `);
  console.log("✓ eventos_contrato_itens criada");

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_eventos_contrato_itens_evento
      ON eventos_contrato_itens (evento_id)
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE clientes ADD COLUMN IF NOT EXISTS portal_mostrar_eventos BOOLEAN NOT NULL DEFAULT false
  `);
  console.log("✓ clientes.portal_mostrar_eventos criada");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());

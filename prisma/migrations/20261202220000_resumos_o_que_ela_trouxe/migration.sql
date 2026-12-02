-- Observações do Gemini passam a trazer só o que a mentorada contou (salário, países, área, idiomas…), pedido da Eduarda em 02/12/2026.
-- As observações criadas automaticamente no formato antigo (resumo colado) saem e são refeitas na próxima leitura da agenda,
-- a partir dos mesmos documentos do Gemini. Observações escritas pela equipe não são tocadas.
ALTER TABLE "ResumoEncontro" ADD COLUMN "observacaoId" TEXT;

DELETE FROM "Observacao" WHERE "autor" LIKE 'Anotações do Gemini (agenda de %';
DELETE FROM "ResumoEncontro";

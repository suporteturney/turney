-- Formato de cada observação lançada pelo Gemini: as do formato antigo são refeitas sozinhas na próxima leitura da agenda.
ALTER TABLE "ResumoEncontro" ADD COLUMN "versao" INTEGER NOT NULL DEFAULT 1;

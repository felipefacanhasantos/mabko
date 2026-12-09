import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ALL_COURTS, parseCnjNumber, resolveCourtFromRow } from './server/courts.js';
import { queryDataJud } from './server/datajud.js';
import {
  analyzeCitationWithGemini,
  searchJusbrasilProcess,
  searchPublicDjeFallback,
  understandSpreadsheet,
} from './server/gemini.js';
import {
  appendRowsToJob,
  clearBackgroundJob,
  createBackgroundJob,
  getActiveJobMeta,
  getJobRowsPage,
  getJobUpdates,
  initJobStore,
  pauseBackgroundJob,
  resumeBackgroundJob,
  retryFailedBackgroundJob,
  startBackgroundJob,
} from './server/jobs.js';
import {
  processCourtBatchItems,
  type BatchInputRow,
} from './server/processor.js';
import type { GroundingSource, ProcessRowResult } from './src/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '32mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/courts', (_req, res) => {
  res.json({ courts: ALL_COURTS });
});

app.post('/api/understand-sheet', async (req, res) => {
  try {
    const { headers, sampleRows, columnProfiles } = req.body as {
      headers?: string[];
      sampleRows?: Record<string, string>[];
      columnProfiles?: Array<{ header: string; samples: string[] }>;
    };

    if (!Array.isArray(headers) || headers.length === 0) {
      res.status(400).json({ error: 'Cabeçalhos da planilha não informados.' });
      return;
    }

    const understanding = await understandSpreadsheet(
      headers,
      Array.isArray(sampleRows) ? sampleRows : [],
      Array.isArray(columnProfiles) ? columnProfiles : []
    );

    res.json(understanding);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao interpretar planilha com Gemini.';
    res.status(500).json({ error: message });
  }
});

// Background persistent job queue APIs (continues running even if browser sleeps or disconnects)
app.get('/api/jobs/active', (_req, res) => {
  res.json({ job: getActiveJobMeta() });
});

app.post('/api/jobs', (req, res) => {
  try {
    const { fileName, totalRows } = req.body as {
      fileName?: string;
      totalRows?: number;
    };
    const meta = createBackgroundJob({
      fileName: fileName || 'planilha',
      totalRows: Number(totalRows) || 0,
    });
    res.json({ job: meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao criar lote no servidor.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/jobs/:jobId/chunks', (req, res) => {
  try {
    const { jobId } = req.params;
    const { rows, precomputedResults } = req.body as {
      rows?: BatchInputRow[];
      precomputedResults?: ProcessRowResult[];
    };
    const meta = appendRowsToJob(
      jobId,
      Array.isArray(rows) ? rows : [],
      Array.isArray(precomputedResults) ? precomputedResults : undefined
    );
    if (!meta) {
      res.status(404).json({ error: 'Lote não encontrado no servidor.' });
      return;
    }
    res.json({ job: meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao enviar bloco de linhas.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/jobs/:jobId/start', async (req, res) => {
  try {
    const meta = await startBackgroundJob(req.params.jobId);
    if (!meta) {
      res.status(404).json({ error: 'Lote não encontrado no servidor.' });
      return;
    }
    res.json({ job: meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao iniciar lote.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/jobs/:jobId/pause', async (req, res) => {
  try {
    const meta = await pauseBackgroundJob(req.params.jobId);
    if (!meta) {
      res.status(404).json({ error: 'Lote não encontrado no servidor.' });
      return;
    }
    res.json({ job: meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao pausar lote.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/jobs/:jobId/resume', async (req, res) => {
  try {
    const meta = await resumeBackgroundJob(req.params.jobId);
    if (!meta) {
      res.status(404).json({ error: 'Lote não encontrado no servidor.' });
      return;
    }
    res.json({ job: meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao retomar lote.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/jobs/:jobId/retry-failed', async (req, res) => {
  try {
    const meta = await retryFailedBackgroundJob(req.params.jobId);
    if (!meta) {
      res.status(404).json({ error: 'Lote não encontrado no servidor.' });
      return;
    }
    res.json({ job: meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao reprocessar erros do lote.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/jobs/:jobId/updates', (req, res) => {
  const sinceVersion = Number(req.query.sinceVersion ?? 0) || 0;
  const payload = getJobUpdates(req.params.jobId, sinceVersion);
  if (!payload) {
    res.status(404).json({ error: 'Lote não encontrado no servidor.' });
    return;
  }
  res.json(payload);
});

app.get('/api/jobs/:jobId/rows', (req, res) => {
  const offset = Number(req.query.offset ?? 0) || 0;
  const limit = Number(req.query.limit ?? 4000) || 4000;
  const payload = getJobRowsPage(req.params.jobId, offset, limit);
  if (!payload) {
    res.status(404).json({ error: 'Lote não encontrado no servidor.' });
    return;
  }
  res.json(payload);
});

app.delete('/api/jobs/:jobId', async (req, res) => {
  await clearBackgroundJob(req.params.jobId === 'active' ? undefined : req.params.jobId);
  res.json({ ok: true });
});

app.post('/api/resolve-rows', (req, res) => {
  try {
    const { rows } = req.body as { rows?: BatchInputRow[] };
    if (!Array.isArray(rows)) {
      res.status(400).json({ error: 'Lista de linhas não informada.' });
      return;
    }

    const resolved = rows.map((row) => {
      const processInput = String(row.processNumber ?? '').trim();
      const stateInput = String(row.state ?? '').trim();
      const courtInput = String(row.court ?? '').trim();
      const client = String(row.clientName ?? '').trim();

      const parsedCnj = parseCnjNumber(processInput);
      const { court: resolvedCourt, mismatchWarning } = resolveCourtFromRow(
        stateInput,
        courtInput,
        parsedCnj
      );

      const finalWarning =
        mismatchWarning ||
        (parsedCnj.isValidLength && !parsedCnj.isValidCheckDigit
          ? 'Aviso: dígito verificador módulo 97 do número CNJ diverge do padrão oficial.'
          : null);

      const invalidReason = !parsedCnj.isValidLength
        ? 'Número de processo sem os 20 dígitos padrão CNJ.'
        : !resolvedCourt
          ? `Não foi possível identificar o tribunal a partir do estado "${stateInput || 'vazio'}" nem do código CNJ.`
          : null;

      return {
        rowIndex: row.rowIndex,
        digits20: parsedCnj.digits,
        processNumberFormatted: parsedCnj.isValidLength
          ? parsedCnj.formatted
          : processInput || '—',
        isValidLength: parsedCnj.isValidLength,
        invalidReason,
        resolvedCourt: resolvedCourt
          ? {
              alias: resolvedCourt.alias,
              acronym: resolvedCourt.acronym,
              name: resolvedCourt.name,
              uf: resolvedCourt.uf,
              portalUrl: resolvedCourt.portalUrl,
              mismatchWarning: finalWarning,
            }
          : null,
        clientName: client,
      };
    });

    res.json({ resolved });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao resolver linhas.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/process-court-batch', async (req, res) => {
  try {
    const {
      courtAlias,
      rows,
      isFinalAttempt = true,
    } = req.body as {
      courtAlias: string;
      rows: BatchInputRow[];
      isFinalAttempt?: boolean;
    };

    if (!courtAlias || !Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Tribunal ou linhas do lote não informados.' });
      return;
    }

    const courtInfo = ALL_COURTS.find((c) => c.alias === courtAlias);
    if (!courtInfo) {
      res.status(400).json({ error: `Tribunal desconhecido: ${courtAlias}` });
      return;
    }

    const results = await processCourtBatchItems({
      courtInfo,
      rows,
      isFinalAttempt,
    });

    res.json({ results });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao processar lote do tribunal.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/process-row', async (req, res) => {
  try {
    const {
      rowIndex,
      rawRow,
      processNumber,
      state,
      court,
      clientName,
    } = req.body as {
      rowIndex: number;
      rawRow?: Record<string, string>;
      processNumber: string;
      state?: string;
      court?: string;
      clientName?: string;
    };

    const processInput = String(processNumber ?? '').trim();
    const stateInput = String(state ?? '').trim();
    const courtInput = String(court ?? '').trim();
    const client = String(clientName ?? '').trim();

    const parsedCnj = parseCnjNumber(processInput);
    const { court: resolvedCourt, mismatchWarning } = resolveCourtFromRow(
      stateInput,
      courtInput,
      parsedCnj
    );

    if (!parsedCnj.isValidLength) {
      const result: ProcessRowResult = {
        rowIndex,
        rawRow: rawRow ?? {},
        processNumberInput: processInput,
        processNumberFormatted: processInput || '—',
        stateInput,
        courtInput,
        clientName: client,
        resolvedCourt: resolvedCourt
          ? {
              alias: resolvedCourt.alias,
              acronym: resolvedCourt.acronym,
              name: resolvedCourt.name,
              uf: resolvedCourt.uf,
              portalUrl: resolvedCourt.portalUrl,
              mismatchWarning,
            }
          : null,
        status: 'ERRO_CONSULTA',
        hasCitationIssuance: false,
        citationDate: null,
        citationType: null,
        clientAttribution: 'NAO_APLICAVEL',
        explanation:
          'Número de processo inválido. O padrão CNJ completo exige 20 dígitos (NNNNNNN-DD.AAAA.J.TR.OOOO).',
        processMetadata: null,
        relevantMovements: [],
        dataSource: 'Validação CNJ',
        groundingSources: [],
        jusbrasilSearched: false,
        errorMessage: 'Número de processo sem os 20 dígitos padrão CNJ.',
        processedAt: new Date().toISOString(),
      };
      res.json(result);
      return;
    }

    if (!resolvedCourt) {
      const result: ProcessRowResult = {
        rowIndex,
        rawRow: rawRow ?? {},
        processNumberInput: processInput,
        processNumberFormatted: parsedCnj.formatted,
        stateInput,
        courtInput,
        clientName: client,
        resolvedCourt: null,
        status: 'ERRO_CONSULTA',
        hasCitationIssuance: false,
        citationDate: null,
        citationType: null,
        clientAttribution: 'NAO_APLICAVEL',
        explanation: `Não foi possível identificar o tribunal a partir do estado "${stateInput || 'vazio'}" nem do código CNJ "${parsedCnj.cnjCode ?? 'desconhecido'}".`,
        processMetadata: null,
        relevantMovements: [],
        dataSource: 'Roteador de Tribunais',
        groundingSources: [],
        jusbrasilSearched: false,
        errorMessage: 'Estado ou tribunal não reconhecido para esta linha.',
        processedAt: new Date().toISOString(),
      };
      res.json(result);
      return;
    }

    const dataJudHit = await queryDataJud(resolvedCourt.alias, parsedCnj.digits);

    let jusbrasilReport: string | null = null;
    let jusbrasilFound = false;
    let jusbrasilChecked = false;
    let webSearchReport: string | null = null;
    const groundingSources: GroundingSource[] = [];
    const seenSourceUris = new Set<string>();
    const hasCitationMovements = dataJudHit.movements.some((m) => m.isCitationRelated);

    const pushSources = (sources: GroundingSource[]) => {
      for (const s of sources) {
        if (s.uri && !seenSourceUris.has(s.uri)) {
          seenSourceUris.add(s.uri);
          groundingSources.push(s);
        }
      }
    };

    if (!dataJudHit.found) {
      jusbrasilChecked = true;
      try {
        const jbRes = await searchJusbrasilProcess(
          parsedCnj.formatted,
          parsedCnj.digits,
          resolvedCourt.acronym,
          client
        );
        jusbrasilFound = jbRes.foundOnJusbrasil;
        jusbrasilReport = jbRes.searchReport || null;
        pushSources(jbRes.sources);
      } catch {
        jusbrasilReport = null;
      }

      const clientLower = client.trim().toLowerCase();
      const clientMatchedInJb =
        Boolean(clientLower) &&
        Boolean(jusbrasilReport) &&
        jusbrasilReport!.toLowerCase().includes(clientLower);

      if (!jusbrasilFound || !clientMatchedInJb) {
        try {
          const searchRes = await searchPublicDjeFallback(
            parsedCnj.formatted,
            parsedCnj.digits,
            resolvedCourt.acronym,
            client
          );
          webSearchReport = searchRes.searchReport;
          pushSources(searchRes.sources);
        } catch {
          webSearchReport = null;
        }
      }
    } else if (hasCitationMovements || dataJudHit.movements.length === 0) {
      try {
        const searchRes = await searchPublicDjeFallback(
          parsedCnj.formatted,
          parsedCnj.digits,
          resolvedCourt.acronym,
          client
        );
        webSearchReport = searchRes.searchReport;
        pushSources(searchRes.sources);
      } catch {
        webSearchReport = null;
      }
    }

    const analysis = await analyzeCitationWithGemini({
      formattedCnj: parsedCnj.formatted,
      courtName: resolvedCourt.name,
      courtAcronym: resolvedCourt.acronym,
      clientName: client,
      dataJudHit,
      webSearchReport,
      jusbrasilReport,
      jusbrasilChecked,
    });

    const hasWebConfirmation =
      Boolean(webSearchReport) &&
      !webSearchReport!.includes('NENHUM_REGISTRO_PUBLICO_ENCONTRADO');
    const hasJusbrasilConfirmation =
      jusbrasilFound || Boolean(jusbrasilReport && jusbrasilReport.trim().length > 0);

    const dataSource = dataJudHit.found
      ? hasWebConfirmation
        ? `DataJud (${resolvedCourt.acronym}) + Complemento DJe`
        : `DataJud (${resolvedCourt.acronym})`
      : hasJusbrasilConfirmation && hasWebConfirmation
        ? `Jusbrasil + Complemento DJe (${dataJudHit.rateLimited ? 'Tribunal indisponível' : 'após tribunal'})`
        : hasJusbrasilConfirmation
          ? `Jusbrasil (${dataJudHit.rateLimited ? 'Tribunal indisponível' : 'após não localizar no tribunal'})`
          : hasWebConfirmation
            ? `Complemento DJe/Web (${dataJudHit.rateLimited ? 'Tribunal indisponível' : 'após tribunal + Jusbrasil'})`
            : dataJudHit.rateLimited
              ? 'DataJud indisponível + Jusbrasil/DJe (sem registro)'
              : `DataJud (${resolvedCourt.acronym}) + Jusbrasil + DJe`;

    const relevantMovements = dataJudHit.movements.slice(0, 40);

    const finalWarning =
      mismatchWarning ||
      (!parsedCnj.isValidCheckDigit
        ? 'Aviso: dígito verificador módulo 97 do número CNJ diverge do padrão oficial.'
        : null);

    const isRowRateError =
      !dataJudHit.found &&
      dataJudHit.rateLimited &&
      !hasJusbrasilConfirmation &&
      !hasWebConfirmation;

    const result: ProcessRowResult = {
      rowIndex,
      rawRow: rawRow ?? {},
      processNumberInput: processInput,
      processNumberFormatted: parsedCnj.formatted,
      stateInput,
      courtInput,
      clientName: client,
      resolvedCourt: {
        alias: resolvedCourt.alias,
        acronym: resolvedCourt.acronym,
        name: resolvedCourt.name,
        uf: resolvedCourt.uf,
        portalUrl: resolvedCourt.portalUrl,
        mismatchWarning: finalWarning,
      },
      status: isRowRateError ? 'ERRO_CONSULTA' : analysis.citationStatus,
      hasCitationIssuance: analysis.hasCitationIssuance,
      citationDate: analysis.citationDate,
      citationType: analysis.citationType,
      clientAttribution: analysis.clientAttribution,
      explanation: analysis.explanation,
      processMetadata: dataJudHit.found
        ? {
            classe: dataJudHit.classe,
            orgaoJulgador: dataJudHit.orgaoJulgador,
            dataAjuizamento: dataJudHit.dataAjuizamento,
            sistema: dataJudHit.sistema,
            grau: dataJudHit.grau,
            assuntos: dataJudHit.assuntos,
            totalMovements: dataJudHit.movements.length,
          }
        : null,
      relevantMovements,
      dataSource,
      groundingSources: groundingSources.slice(0, 5),
      jusbrasilSearched: jusbrasilChecked,
      errorMessage: isRowRateError ? dataJudHit.errorMessage : null,
      processedAt: new Date().toISOString(),
    };

    res.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro interno ao processar linha da planilha.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  await initJobStore();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`JurisLote server listening on http://0.0.0.0:${port}`);
  });
}

startServer();

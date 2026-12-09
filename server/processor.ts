import { parseCnjNumber, resolveCourtFromRow } from './courts.js';
import { queryDataJudBatch, type DataJudHit } from './datajud.js';
import {
  analyzeCitationWithGemini,
  searchJusbrasilProcess,
  searchPublicDjeFallback,
} from './gemini.js';
import type { CourtInfo, GroundingSource, ProcessRowResult } from '../src/types.js';

export interface BatchInputRow {
  rowIndex: number;
  rawRow?: Record<string, string>;
  processNumber: string;
  state?: string;
  court?: string;
  clientName?: string;
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () =>
    runWorker()
  );
  await Promise.all(workers);
  return results;
}

export async function processCourtBatchItems(params: {
  courtInfo: CourtInfo;
  rows: BatchInputRow[];
  isFinalAttempt?: boolean;
}): Promise<ProcessRowResult[]> {
  const { courtInfo, rows, isFinalAttempt = true } = params;

  const parsedRows = rows.map((row) => {
    const processInput = String(row.processNumber ?? '').trim();
    const stateInput = String(row.state ?? '').trim();
    const courtInput = String(row.court ?? '').trim();
    const client = String(row.clientName ?? '').trim();
    const parsedCnj = parseCnjNumber(processInput);
    const { mismatchWarning } = resolveCourtFromRow(
      stateInput,
      courtInput,
      parsedCnj
    );
    return {
      row,
      processInput,
      stateInput,
      courtInput,
      client,
      parsedCnj,
      finalWarning:
        mismatchWarning ||
        (parsedCnj.isValidLength && !parsedCnj.isValidCheckDigit
          ? 'Aviso: dígito verificador módulo 97 do número CNJ diverge do padrão oficial.'
          : null),
    };
  });

  const validDigits = parsedRows
    .filter((p) => p.parsedCnj.isValidLength)
    .map((p) => p.parsedCnj.digits);

  // 1 single batched DataJud Elasticsearch `terms` query for all processes in this court
  const { hitsByDigits, batchError } = await queryDataJudBatch(
    courtInfo.alias,
    validDigits
  );

  const emptyHit: DataJudHit = {
    found: false,
    rateLimited: batchError?.rateLimited ?? false,
    httpStatus: batchError?.httpStatus ?? 200,
    errorMessage: batchError?.message ?? null,
    classe: null,
    orgaoJulgador: null,
    dataAjuizamento: null,
    sistema: null,
    grau: null,
    assuntos: [],
    movements: [],
  };

  return runWithConcurrency(parsedRows, 4, async (item): Promise<ProcessRowResult> => {
    if (!item.parsedCnj.isValidLength) {
      return {
        rowIndex: item.row.rowIndex,
        rawRow: item.row.rawRow ?? {},
        processNumberInput: item.processInput,
        processNumberFormatted: item.processInput || '—',
        stateInput: item.stateInput,
        courtInput: item.courtInput,
        clientName: item.client,
        resolvedCourt: {
          alias: courtInfo.alias,
          acronym: courtInfo.acronym,
          name: courtInfo.name,
          uf: courtInfo.uf,
          portalUrl: courtInfo.portalUrl,
          mismatchWarning: item.finalWarning,
        },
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
    }

    const dataJudHit = hitsByDigits.get(item.parsedCnj.digits) ?? emptyHit;
    const hasCitationMovements = dataJudHit.movements.some(
      (m) => m.isCitationRelated
    );

    let jusbrasilReport: string | null = null;
    let jusbrasilFound = false;
    let jusbrasilChecked = false;
    let webSearchReport: string | null = null;
    const groundingSources: GroundingSource[] = [];
    const seenSourceUris = new Set<string>();

    const pushSources = (sources: GroundingSource[]) => {
      for (const s of sources) {
        if (s.uri && !seenSourceUris.has(s.uri)) {
          seenSourceUris.add(s.uri);
          groundingSources.push(s);
        }
      }
    };

    // Mandatory Jusbrasil + DJe complement when not located at the Tribunal (DataJud)
    if (!dataJudHit.found && (!dataJudHit.rateLimited || isFinalAttempt)) {
      jusbrasilChecked = true;
      try {
        const jbRes = await searchJusbrasilProcess(
          item.parsedCnj.formatted,
          item.parsedCnj.digits,
          courtInfo.acronym,
          item.client
        );
        jusbrasilFound = jbRes.foundOnJusbrasil;
        jusbrasilReport = jbRes.searchReport || null;
        pushSources(jbRes.sources);
      } catch {
        jusbrasilReport = null;
      }

      const clientLower = item.client.trim().toLowerCase();
      const clientMatchedInJb =
        Boolean(clientLower) &&
        Boolean(jusbrasilReport) &&
        jusbrasilReport!.toLowerCase().includes(clientLower);

      if (!jusbrasilFound || !clientMatchedInJb) {
        try {
          const searchRes = await searchPublicDjeFallback(
            item.parsedCnj.formatted,
            item.parsedCnj.digits,
            courtInfo.acronym,
            item.client
          );
          webSearchReport = searchRes.searchReport;
          pushSources(searchRes.sources);
        } catch {
          webSearchReport = null;
        }
      }
    } else if (
      dataJudHit.found &&
      (hasCitationMovements || dataJudHit.movements.length === 0)
    ) {
      try {
        const searchRes = await searchPublicDjeFallback(
          item.parsedCnj.formatted,
          item.parsedCnj.digits,
          courtInfo.acronym,
          item.client
        );
        webSearchReport = searchRes.searchReport;
        pushSources(searchRes.sources);
      } catch {
        webSearchReport = null;
      }
    }

    const analysis = await analyzeCitationWithGemini({
      formattedCnj: item.parsedCnj.formatted,
      courtName: courtInfo.name,
      courtAcronym: courtInfo.acronym,
      clientName: item.client,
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
        ? `DataJud (${courtInfo.acronym}) + Complemento DJe`
        : `DataJud (${courtInfo.acronym})`
      : hasJusbrasilConfirmation && hasWebConfirmation
        ? `Jusbrasil + Complemento DJe (${dataJudHit.rateLimited ? 'Tribunal indisponível' : 'após tribunal'})`
        : hasJusbrasilConfirmation
          ? `Jusbrasil (${dataJudHit.rateLimited ? 'Tribunal indisponível' : 'após não localizar no tribunal'})`
          : hasWebConfirmation
            ? `Complemento DJe/Web (${dataJudHit.rateLimited ? 'Tribunal indisponível' : 'após tribunal + Jusbrasil'})`
            : dataJudHit.rateLimited
              ? jusbrasilChecked
                ? 'DataJud indisponível + Jusbrasil/DJe (sem registro)'
                : `DataJud indisponível (HTTP ${dataJudHit.httpStatus || 'timeout'})`
              : jusbrasilChecked
                ? `DataJud (${courtInfo.acronym}) + Jusbrasil + DJe`
                : `DataJud (${courtInfo.acronym})`;

    const isBatchRateError =
      !dataJudHit.found &&
      dataJudHit.rateLimited &&
      !hasJusbrasilConfirmation &&
      !hasWebConfirmation;

    const finalExplanation = isBatchRateError
      ? `${dataJudHit.errorMessage ?? 'Servidor do tribunal temporariamente sobrecarregado.'}${jusbrasilChecked ? ' Pesquisas obrigatórias no Jusbrasil e DJe também não encontraram registro público.' : ''} Clique em Reprocessar Erros ou tente novamente.`
      : analysis.explanation;

    return {
      rowIndex: item.row.rowIndex,
      rawRow: item.row.rawRow ?? {},
      processNumberInput: item.processInput,
      processNumberFormatted: item.parsedCnj.formatted,
      stateInput: item.stateInput,
      courtInput: item.courtInput,
      clientName: item.client,
      resolvedCourt: {
        alias: courtInfo.alias,
        acronym: courtInfo.acronym,
        name: courtInfo.name,
        uf: courtInfo.uf,
        portalUrl: courtInfo.portalUrl,
        mismatchWarning: item.finalWarning,
      },
      status: isBatchRateError ? 'ERRO_CONSULTA' : analysis.citationStatus,
      hasCitationIssuance: analysis.hasCitationIssuance,
      citationDate: analysis.citationDate,
      citationType: analysis.citationType,
      clientAttribution: analysis.clientAttribution,
      explanation: finalExplanation,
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
      relevantMovements: dataJudHit.movements.slice(0, 40),
      dataSource,
      groundingSources: groundingSources.slice(0, 5),
      jusbrasilSearched: jusbrasilChecked,
      errorMessage: isBatchRateError ? dataJudHit.errorMessage : null,
      processedAt: new Date().toISOString(),
    };
  });
}

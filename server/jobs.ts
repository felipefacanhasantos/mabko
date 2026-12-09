import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { ALL_COURTS, parseCnjNumber, resolveCourtFromRow } from './courts.js';
import { processCourtBatchItems, type BatchInputRow } from './processor.js';
import type { ProcessRowResult } from '../src/types.js';

export type ServerJobStatus = 'PREPARING' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';

export interface ServerJobMeta {
  jobId: string;
  fileName: string;
  status: ServerJobStatus;
  totalRows: number;
  loadedRows: number;
  completedRows: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface InternalServerJob {
  jobId: string;
  fileName: string;
  status: ServerJobStatus;
  totalRows: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  rows: ProcessRowResult[];
  rowVersions: number[];
  activeRunToken: number | null;
  runToken: number;
}

const CACHE_DIR = path.resolve(process.cwd(), '.jurislote-cache');
const CHECKPOINT_FILE = path.join(CACHE_DIR, 'active-job.json');
const CHECKPOINT_TMP = path.join(CACHE_DIR, 'active-job.json.tmp');

let activeJob: InternalServerJob | null = null;
let persistTimer: NodeJS.Timeout | null = null;
let persistQueue: Promise<void> = Promise.resolve();

function buildInitialRow(input: BatchInputRow): ProcessRowResult {
  const processInput = String(input.processNumber ?? '').trim();
  const stateInput = String(input.state ?? '').trim();
  const courtInput = String(input.court ?? '').trim();
  const client = String(input.clientName ?? '').trim();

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

  const baseCourt = resolvedCourt
    ? {
        alias: resolvedCourt.alias,
        acronym: resolvedCourt.acronym,
        name: resolvedCourt.name,
        uf: resolvedCourt.uf,
        portalUrl: resolvedCourt.portalUrl,
        mismatchWarning: finalWarning,
      }
    : null;

  if (invalidReason || !baseCourt) {
    return {
      rowIndex: input.rowIndex,
      rawRow: input.rawRow ?? {},
      processNumberInput: processInput,
      processNumberFormatted: parsedCnj.isValidLength ? parsedCnj.formatted : processInput || '—',
      stateInput,
      courtInput,
      clientName: client,
      resolvedCourt: baseCourt,
      status: 'ERRO_CONSULTA',
      hasCitationIssuance: false,
      citationDate: null,
      citationType: null,
      clientAttribution: 'NAO_APLICAVEL',
      explanation: invalidReason || 'Tribunal não identificado para esta linha.',
      processMetadata: null,
      relevantMovements: [],
      dataSource: 'Validação CNJ / Roteador',
      groundingSources: [],
      jusbrasilSearched: false,
      errorMessage: invalidReason || 'Tribunal não identificado para esta linha.',
      processedAt: new Date().toISOString(),
    };
  }

  return {
    rowIndex: input.rowIndex,
    rawRow: input.rawRow ?? {},
    processNumberInput: processInput,
    processNumberFormatted: parsedCnj.formatted,
    stateInput,
    courtInput,
    clientName: client,
    resolvedCourt: baseCourt,
    status: 'AGUARDANDO',
    hasCitationIssuance: false,
    citationDate: null,
    citationType: null,
    clientAttribution: 'NAO_APLICAVEL',
    explanation: '',
    processMetadata: null,
    relevantMovements: [],
    dataSource: '',
    groundingSources: [],
    jusbrasilSearched: false,
    errorMessage: null,
    processedAt: null,
  };
}

function getJobMeta(job: InternalServerJob): ServerJobMeta {
  let completed = 0;
  for (let i = 0; i < job.rows.length; i++) {
    const s = job.rows[i].status;
    if (s !== 'AGUARDANDO' && s !== 'CONSULTANDO') {
      completed++;
    }
  }
  return {
    jobId: job.jobId,
    fileName: job.fileName,
    status: job.status,
    totalRows: Math.max(job.totalRows, job.rows.length),
    loadedRows: job.rows.length,
    completedRows: completed,
    version: job.version,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function serializeCheckpoint(job: InternalServerJob): string {
  return JSON.stringify({
    jobId: job.jobId,
    fileName: job.fileName,
    status: job.status,
    totalRows: job.totalRows,
    version: job.version,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    rows: job.rows,
    rowVersions: job.rowVersions,
  });
}

function flushPersistNow(): Promise<void> {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }

  const snapshot = activeJob ? serializeCheckpoint(activeJob) : null;
  persistQueue = persistQueue
    .then(async () => {
      if (!snapshot) {
        if (fs.existsSync(CHECKPOINT_FILE)) {
          await fs.promises.unlink(CHECKPOINT_FILE).catch(() => {});
        }
        return;
      }
      await fs.promises.mkdir(CACHE_DIR, { recursive: true });
      await fs.promises.writeFile(CHECKPOINT_TMP, snapshot, 'utf8');
      await fs.promises.rename(CHECKPOINT_TMP, CHECKPOINT_FILE);
    })
    .catch((err) => {
      console.error('Erro ao salvar checkpoint do lote:', err);
    });

  return persistQueue;
}

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushPersistNow();
  }, 2500);
}

async function runJobLoop(job: InternalServerJob): Promise<void> {
  if (job.activeRunToken !== null && job.activeRunToken === job.runToken) {
    return;
  }
  const myToken = ++job.runToken;
  job.activeRunToken = myToken;

  try {
    const pendingItems = job.rows.filter(
      (r) => r.status === 'AGUARDANDO' && Boolean(r.resolvedCourt)
    );

    if (pendingItems.length === 0) {
      if (job.status === 'RUNNING') {
        job.status = 'COMPLETED';
        job.updatedAt = new Date().toISOString();
        job.version++;
        await flushPersistNow();
      }
      return;
    }

    const byCourt = new Map<string, ProcessRowResult[]>();
    for (const item of pendingItems) {
      const alias = item.resolvedCourt!.alias;
      const list = byCourt.get(alias) ?? [];
      list.push(item);
      byCourt.set(alias, list);
    }

    const batches: Array<{ courtAlias: string; items: ProcessRowResult[] }> = [];
    const BATCH_SIZE = 12;
    for (const [courtAlias, items] of byCourt.entries()) {
      for (let i = 0; i < items.length; i += BATCH_SIZE) {
        batches.push({
          courtAlias,
          items: items.slice(i, i + BATCH_SIZE),
        });
      }
    }

    let nextBatchIdx = 0;
    const runWorker = async () => {
      while (true) {
        if (
          activeJob !== job ||
          job.runToken !== myToken ||
          job.status !== 'RUNNING'
        ) {
          break;
        }

        const idx = nextBatchIdx++;
        if (idx >= batches.length) break;

        const batch = batches[idx];
        const courtInfo = ALL_COURTS.find((c) => c.alias === batch.courtAlias);
        if (!courtInfo) continue;

        let remainingItems = [...batch.items];

        for (let clientTry = 0; clientTry < 2; clientTry++) {
          if (
            remainingItems.length === 0 ||
            activeJob !== job ||
            job.runToken !== myToken ||
            job.status !== 'RUNNING'
          ) {
            break;
          }

          if (clientTry > 0) {
            await new Promise((r) => setTimeout(r, 1500));
            if (
              activeJob !== job ||
              job.runToken !== myToken ||
              job.status !== 'RUNNING'
            ) {
              break;
            }
          }

          // Mark rows in this batch as CONSULTANDO
          job.version++;
          const vConsult = job.version;
          for (const item of remainingItems) {
            const target = job.rows[item.rowIndex];
            if (target) {
              target.status = 'CONSULTANDO';
              job.rowVersions[item.rowIndex] = vConsult;
            }
          }
          job.updatedAt = new Date().toISOString();

          try {
            const batchResults = await processCourtBatchItems({
              courtInfo,
              isFinalAttempt: clientTry === 1,
              rows: remainingItems.map((item) => ({
                rowIndex: item.rowIndex,
                rawRow: item.rawRow,
                processNumber: item.processNumberInput,
                state: item.stateInput,
                court: item.courtInput,
                clientName: item.clientName,
              })),
            });

            if (activeJob !== job || job.runToken !== myToken) {
              break;
            }

            const resultMap = new Map(batchResults.map((r) => [r.rowIndex, r]));
            const failedRows: ProcessRowResult[] = [];

            job.version++;
            const vDone = job.version;

            for (const item of remainingItems) {
              const res = resultMap.get(item.rowIndex);
              if (!res) continue;

              if (res.status === 'ERRO_CONSULTA' && clientTry === 0) {
                failedRows.push(item);
              } else {
                job.rows[item.rowIndex] = res;
                job.rowVersions[item.rowIndex] = vDone;
              }
            }

            if (clientTry === 1 && failedRows.length > 0) {
              for (const item of failedRows) {
                const res = resultMap.get(item.rowIndex);
                if (res) {
                  job.rows[item.rowIndex] = res;
                  job.rowVersions[item.rowIndex] = vDone;
                }
              }
            }

            job.updatedAt = new Date().toISOString();
            schedulePersist();

            remainingItems = clientTry === 0 ? failedRows : [];
          } catch (err) {
            if (clientTry === 1) {
              const msg =
                err instanceof Error
                  ? err.message
                  : 'Erro ao consultar lote do tribunal no servidor.';
              job.version++;
              const vErr = job.version;
              for (const item of remainingItems) {
                const existing = job.rows[item.rowIndex];
                if (existing) {
                  job.rows[item.rowIndex] = {
                    ...existing,
                    status: 'ERRO_CONSULTA',
                    explanation: msg,
                    errorMessage: msg,
                    dataSource: 'Erro na requisição',
                    processedAt: new Date().toISOString(),
                  };
                  job.rowVersions[item.rowIndex] = vErr;
                }
              }
              job.updatedAt = new Date().toISOString();
              schedulePersist();
              remainingItems = [];
            }
          }
        }
      }
    };

    const CONCURRENCY = 2;
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, batches.length) }, () =>
        runWorker()
      )
    );

    if (
      activeJob === job &&
      job.runToken === myToken &&
      job.status === 'RUNNING'
    ) {
      const stillPending = job.rows.some(
        (r) => r.status === 'AGUARDANDO' || r.status === 'CONSULTANDO'
      );
      if (!stillPending) {
        job.status = 'COMPLETED';
        job.version++;
        job.updatedAt = new Date().toISOString();
      }
      await flushPersistNow();
    }
  } finally {
    if (job.activeRunToken === myToken) {
      job.activeRunToken = null;
    }
  }
}

export async function initJobStore(): Promise<void> {
  try {
    if (!fs.existsSync(CHECKPOINT_FILE)) return;
    const raw = await fs.promises.readFile(CHECKPOINT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      jobId: string;
      fileName: string;
      status: ServerJobStatus;
      totalRows: number;
      version: number;
      createdAt: string;
      updatedAt: string;
      rows: ProcessRowResult[];
      rowVersions: number[];
    };

    if (!parsed || !parsed.jobId || !Array.isArray(parsed.rows)) return;

    // Reset any rows interrupted mid-flight back to AGUARDANDO
    let resetCount = 0;
    const nextVersion = (parsed.version || 1) + 1;
    const rowVersions = Array.isArray(parsed.rowVersions)
      ? parsed.rowVersions
      : parsed.rows.map(() => 1);

    for (let i = 0; i < parsed.rows.length; i++) {
      if (parsed.rows[i]?.status === 'CONSULTANDO') {
        parsed.rows[i].status = 'AGUARDANDO';
        rowVersions[i] = nextVersion;
        resetCount++;
      }
    }

    const restored: InternalServerJob = {
      jobId: parsed.jobId,
      fileName: parsed.fileName || 'planilha',
      status: parsed.status === 'CANCELLED' ? 'CANCELLED' : parsed.status,
      totalRows: parsed.totalRows || parsed.rows.length,
      version: resetCount > 0 ? nextVersion : parsed.version || 1,
      createdAt: parsed.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      rows: parsed.rows,
      rowVersions,
      activeRunToken: null,
      runToken: 0,
    };

    activeJob = restored;

    if (restored.status === 'RUNNING') {
      console.log(
        `[JurisLote] Retomando lote em segundo plano (${restored.fileName}, ${restored.rows.length} linhas)...`
      );
      void runJobLoop(restored);
    }
  } catch (err) {
    console.error('Falha ao restaurar lote salvo em disco:', err);
  }
}

export function createBackgroundJob(params: {
  fileName: string;
  totalRows: number;
}): ServerJobMeta {
  // Cancel previous job if any
  if (activeJob) {
    activeJob.status = 'CANCELLED';
    activeJob.runToken++;
  }

  const now = new Date().toISOString();
  const job: InternalServerJob = {
    jobId: randomUUID(),
    fileName: params.fileName || 'planilha',
    status: 'PREPARING',
    totalRows: Math.max(0, Number(params.totalRows) || 0),
    version: 1,
    createdAt: now,
    updatedAt: now,
    rows: [],
    rowVersions: [],
    activeRunToken: null,
    runToken: 0,
  };
  activeJob = job;
  return getJobMeta(job);
}

export function appendRowsToJob(
  jobId: string,
  inputRows: BatchInputRow[],
  precomputedResults?: ProcessRowResult[]
): ServerJobMeta | null {
  if (!activeJob || activeJob.jobId !== jobId) return null;
  const job = activeJob;

  if (Array.isArray(precomputedResults) && precomputedResults.length > 0) {
    for (const row of precomputedResults) {
      job.rows[row.rowIndex] = row;
      job.rowVersions[row.rowIndex] = job.version;
    }
  } else {
    for (const input of inputRows) {
      const built = buildInitialRow(input);
      job.rows[built.rowIndex] = built;
      job.rowVersions[built.rowIndex] = job.version;
    }
  }

  job.updatedAt = new Date().toISOString();
  return getJobMeta(job);
}

export async function startBackgroundJob(jobId: string): Promise<ServerJobMeta | null> {
  if (!activeJob || activeJob.jobId !== jobId) return null;
  const job = activeJob;

  // Compact any sparse slots just in case
  job.rows = job.rows.filter(Boolean);
  job.totalRows = job.rows.length;
  job.status = 'RUNNING';
  job.version++;
  job.updatedAt = new Date().toISOString();
  await flushPersistNow();

  void runJobLoop(job);
  return getJobMeta(job);
}

export async function pauseBackgroundJob(jobId: string): Promise<ServerJobMeta | null> {
  if (!activeJob || activeJob.jobId !== jobId) return null;
  const job = activeJob;
  job.status = 'PAUSED';
  job.runToken++;
  job.version++;
  const vPause = job.version;
  for (let i = 0; i < job.rows.length; i++) {
    if (job.rows[i].status === 'CONSULTANDO') {
      job.rows[i].status = 'AGUARDANDO';
      job.rowVersions[i] = vPause;
    }
  }
  job.updatedAt = new Date().toISOString();
  await flushPersistNow();
  return getJobMeta(job);
}

export async function resumeBackgroundJob(jobId: string): Promise<ServerJobMeta | null> {
  if (!activeJob || activeJob.jobId !== jobId) return null;
  const job = activeJob;
  job.version++;
  const vResume = job.version;
  for (let i = 0; i < job.rows.length; i++) {
    if (job.rows[i].status === 'CONSULTANDO') {
      job.rows[i].status = 'AGUARDANDO';
      job.rowVersions[i] = vResume;
    }
  }
  job.status = 'RUNNING';
  job.updatedAt = new Date().toISOString();
  await flushPersistNow();

  void runJobLoop(job);
  return getJobMeta(job);
}

export async function retryFailedBackgroundJob(
  jobId: string
): Promise<ServerJobMeta | null> {
  if (!activeJob || activeJob.jobId !== jobId) return null;
  const job = activeJob;
  job.version++;
  const vRetry = job.version;
  let resetCount = 0;
  for (let i = 0; i < job.rows.length; i++) {
    if (job.rows[i].status === 'ERRO_CONSULTA') {
      job.rows[i] = {
        ...job.rows[i],
        status: 'AGUARDANDO',
        errorMessage: null,
      };
      job.rowVersions[i] = vRetry;
      resetCount++;
    }
  }
  if (resetCount > 0) {
    job.status = 'RUNNING';
    job.runToken++;
    job.updatedAt = new Date().toISOString();
    await flushPersistNow();
    void runJobLoop(job);
  }
  return getJobMeta(job);
}

export async function clearBackgroundJob(jobId?: string): Promise<void> {
  if (jobId && activeJob && activeJob.jobId !== jobId) return;
  if (activeJob) {
    activeJob.status = 'CANCELLED';
    activeJob.runToken++;
    activeJob = null;
  }
  await flushPersistNow();
}

export function getActiveJobMeta(): ServerJobMeta | null {
  if (!activeJob || activeJob.status === 'CANCELLED') return null;
  return getJobMeta(activeJob);
}

export function getJobUpdates(
  jobId: string,
  sinceVersion: number
): {
  meta: ServerJobMeta;
  requiresFullSync: boolean;
  updates: ProcessRowResult[];
} | null {
  if (!activeJob || activeJob.jobId !== jobId) return null;
  const job = activeJob;
  const meta = getJobMeta(job);

  if (sinceVersion <= 0 && job.rows.length > 4000) {
    return {
      meta,
      requiresFullSync: true,
      updates: [],
    };
  }

  const updates: ProcessRowResult[] = [];
  for (let i = 0; i < job.rows.length; i++) {
    if ((job.rowVersions[i] ?? 0) > sinceVersion) {
      updates.push(job.rows[i]);
    }
  }

  return {
    meta,
    requiresFullSync: false,
    updates,
  };
}

export function getJobRowsPage(
  jobId: string,
  offset: number,
  limit: number
): {
  meta: ServerJobMeta;
  rows: ProcessRowResult[];
  hasMore: boolean;
} | null {
  if (!activeJob || activeJob.jobId !== jobId) return null;
  const job = activeJob;
  const safeOffset = Math.max(0, offset);
  const safeLimit = Math.max(1, Math.min(5000, limit));
  const slice = job.rows.slice(safeOffset, safeOffset + safeLimit);
  return {
    meta: getJobMeta(job),
    rows: slice,
    hasMore: safeOffset + slice.length < job.rows.length,
  };
}

import type { ColumnMapping, ProcessRowResult } from '../types';

export interface TimeEstimateSummary {
  totalRows: number;
  validCnjRows: number;
  totalBatches: number;
  uniqueCourts: number;
  heavyShardCourts: string[];
  minSeconds: number;
  maxSeconds: number;
  formattedRange: string;
}

const HEAVY_SHARD_COURTS = new Set(['TJRJ', 'TJSP', 'TJMG', 'TJRS', 'TJPR', 'TJBA']);

const CNJ_TR_TO_UF_CODE: Record<string, string> = {
  '01': 'TJAC',
  '02': 'TJAL',
  '03': 'TJAP',
  '04': 'TJAM',
  '05': 'TJBA',
  '06': 'TJCE',
  '07': 'TJDFT',
  '08': 'TJES',
  '09': 'TJGO',
  '10': 'TJMA',
  '11': 'TJMT',
  '12': 'TJMS',
  '13': 'TJMG',
  '14': 'TJPA',
  '15': 'TJPB',
  '16': 'TJPR',
  '17': 'TJPE',
  '18': 'TJPI',
  '19': 'TJRJ',
  '20': 'TJRN',
  '21': 'TJRS',
  '22': 'TJRO',
  '23': 'TJRR',
  '24': 'TJSC',
  '25': 'TJSE',
  '26': 'TJSP',
  '27': 'TJTO',
};

const STATE_ABBR_TO_TJ: Record<string, string> = {
  AC: 'TJAC',
  AL: 'TJAL',
  AP: 'TJAP',
  AM: 'TJAM',
  BA: 'TJBA',
  CE: 'TJCE',
  DF: 'TJDFT',
  ES: 'TJES',
  GO: 'TJGO',
  MA: 'TJMA',
  MT: 'TJMT',
  MS: 'TJMS',
  MG: 'TJMG',
  PA: 'TJPA',
  PB: 'TJPB',
  PR: 'TJPR',
  PE: 'TJPE',
  PI: 'TJPI',
  RJ: 'TJRJ',
  RN: 'TJRN',
  RS: 'TJRS',
  RO: 'TJRO',
  RR: 'TJRR',
  SC: 'TJSC',
  SP: 'TJSP',
  SE: 'TJSE',
  TO: 'TJTO',
};

function inferCourtAcronymQuick(
  processRaw: string,
  stateRaw: string,
  courtRaw: string
): { acronym: string; isValidCnj: boolean } {
  const explicit = processRaw.match(/\d{6,7}\s*-\s*\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/);
  let digits = (explicit ? explicit[0] : processRaw).replace(/\D/g, '');
  if (digits.length >= 16 && digits.length < 20) {
    digits = digits.padStart(20, '0');
  }

  const isValidCnj = digits.length === 20;
  if (isValidCnj) {
    const j = digits.slice(13, 14);
    const tr = digits.slice(14, 16);
    if (j === '8' && CNJ_TR_TO_UF_CODE[tr]) {
      return { acronym: CNJ_TR_TO_UF_CODE[tr], isValidCnj: true };
    }
    if (j === '4' && Number(tr) >= 1 && Number(tr) <= 6) {
      return { acronym: `TRF${Number(tr)}`, isValidCnj: true };
    }
    if (j === '5') {
      if (tr === '00') return { acronym: 'TST', isValidCnj: true };
      if (Number(tr) >= 1 && Number(tr) <= 24) {
        return { acronym: `TRT${Number(tr)}`, isValidCnj: true };
      }
    }
    if (j === '6') {
      if (tr === '00') return { acronym: 'TSE', isValidCnj: true };
      if (CNJ_TR_TO_UF_CODE[tr]) {
        return {
          acronym: `TRE-${CNJ_TR_TO_UF_CODE[tr].replace('TJ', '').slice(0, 2)}`,
          isValidCnj: true,
        };
      }
    }
    if (j === '3' && tr === '00') return { acronym: 'STJ', isValidCnj: true };
    if (j === '7' && tr === '00') return { acronym: 'STM', isValidCnj: true };
    if (j === '9') {
      if (tr === '13') return { acronym: 'TJMMG', isValidCnj: true };
      if (tr === '21') return { acronym: 'TJMRS', isValidCnj: true };
      if (tr === '26') return { acronym: 'TJMSP', isValidCnj: true };
    }
  }

  const ct = courtRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (ct && (ct.startsWith('TJ') || ct.startsWith('TRF') || ct.startsWith('TRT') || ct.startsWith('TRE'))) {
    return { acronym: ct, isValidCnj };
  }

  const st = stateRaw.trim().toUpperCase();
  if (STATE_ABBR_TO_TJ[st]) {
    return { acronym: STATE_ABBR_TO_TJ[st], isValidCnj };
  }

  return { acronym: 'OUTRO', isValidCnj };
}

export function formatDurationPtBr(totalSeconds: number): string {
  const secs = Math.max(1, Math.round(totalSeconds));
  if (secs < 60) {
    return `${secs} s`;
  }
  const mins = Math.floor(secs / 60);
  const remSecs = secs % 60;
  if (mins < 60) {
    return remSecs >= 5 ? `${mins} min ${remSecs} s` : `${mins} min`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours} h ${remMins} min` : `${hours} h`;
}

function buildEstimateFromCourtCounts(
  totalRows: number,
  validCnjRows: number,
  countsByCourt: Map<string, number>
): TimeEstimateSummary {
  const BATCH_SIZE = 12;
  const CONCURRENCY = 2;

  let totalBatches = 0;
  let fastBatchSecondsSum = 0;
  let slowBatchSecondsSum = 0;
  const heavyDetected: string[] = [];

  for (const [acronym, count] of countsByCourt.entries()) {
    const batches = Math.ceil(count / BATCH_SIZE);
    totalBatches += batches;
    const isHeavy = HEAVY_SHARD_COURTS.has(acronym);
    if (isHeavy) {
      heavyDetected.push(acronym);
    }

    // Per-batch wall-time contributions:
    // - Normal courts: ~3.5s (fast) to ~12s (with Jusbrasil/DJe + retries)
    // - Heavy-shard courts (TJRJ, TJSP, TJMG...): ~14s (fast) to ~42s (with shard retries + Jusbrasil/DJe)
    const fastPerBatch = isHeavy ? 14 : 3.5;
    const slowPerBatch = isHeavy ? 42 : 12;

    fastBatchSecondsSum += batches * fastPerBatch;
    slowBatchSecondsSum += batches * slowPerBatch;
  }

  // Account for concurrency = 2 (except when all rows belong to a single court with per-court throttling)
  const effectiveConcurrency =
    countsByCourt.size <= 1 && heavyDetected.length === 1 ? 1.2 : CONCURRENCY;

  const minSeconds =
    totalRows === 0
      ? 0
      : Math.max(4, Math.round(fastBatchSecondsSum / effectiveConcurrency));
  const maxSeconds =
    totalRows === 0
      ? 0
      : Math.max(minSeconds + 6, Math.round(slowBatchSecondsSum / effectiveConcurrency));

  const formattedRange =
    totalRows === 0
      ? '—'
      : `~${formatDurationPtBr(minSeconds)} a ${formatDurationPtBr(maxSeconds)}`;

  return {
    totalRows,
    validCnjRows,
    totalBatches,
    uniqueCourts: countsByCourt.size,
    heavyShardCourts: heavyDetected,
    minSeconds,
    maxSeconds,
    formattedRange,
  };
}

export function estimateBatchVerificationTimeFromRows(
  rows: Record<string, string>[],
  mapping: ColumnMapping
): TimeEstimateSummary {
  const countsByCourt = new Map<string, number>();
  let validCnjRows = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const proc = mapping.processColumn ? row[mapping.processColumn] ?? '' : '';
    const st = mapping.stateColumn ? row[mapping.stateColumn] ?? '' : '';
    const ct = mapping.courtColumn ? row[mapping.courtColumn] ?? '' : '';

    const { acronym, isValidCnj } = inferCourtAcronymQuick(proc, st, ct);
    if (isValidCnj) {
      validCnjRows++;
      countsByCourt.set(acronym, (countsByCourt.get(acronym) ?? 0) + 1);
    }
  }

  return buildEstimateFromCourtCounts(rows.length, validCnjRows, countsByCourt);
}

export function estimateRemainingTimeFromResults(
  results: ProcessRowResult[]
): TimeEstimateSummary {
  const countsByCourt = new Map<string, number>();
  let pendingCount = 0;

  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === 'AGUARDANDO' || r.status === 'CONSULTANDO') {
      pendingCount++;
      const acronym = r.resolvedCourt?.acronym || 'OUTRO';
      countsByCourt.set(acronym, (countsByCourt.get(acronym) ?? 0) + 1);
    }
  }

  return buildEstimateFromCourtCounts(pendingCount, pendingCount, countsByCourt);
}

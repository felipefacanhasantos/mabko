import type { MovementRecord } from '../src/types.js';

const DEFAULT_DATAJUD_PUBLIC_API_KEY =
  'cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==';

export interface DataJudHit {
  found: boolean;
  rateLimited: boolean;
  httpStatus: number;
  errorMessage: string | null;
  classe: string | null;
  orgaoJulgador: string | null;
  dataAjuizamento: string | null;
  sistema: string | null;
  grau: string | null;
  assuntos: string[];
  movements: MovementRecord[];
}

const CITATION_KEYWORDS = [
  'citação',
  'citacao',
  'citatório',
  'citatorio',
  'carta de citação',
  'carta de citacao',
  'mandado de citação',
  'mandado de citacao',
  'citação eletrônica',
  'citacao eletronica',
  'citação por edital',
  'citacao por edital',
  'expedição de citação',
  'expedicao de citacao',
  'expedição de carta',
  'expedicao de carta',
  'expedição de mandado',
  'expedicao de mandado',
  'expedição de documento',
  'expedicao de documento',
  'cite-se',
  'intimação',
  'intimacao',
  'ar juntado',
  'aviso de recebimento',
  'oficial de justiça',
  'oficial de justica',
];

export function isCitationSignalText(text: string): boolean {
  const lower = text.toLowerCase();
  return CITATION_KEYWORDS.some((kw) => lower.includes(kw));
}

function formatComplement(complementos: unknown): string | null {
  if (!Array.isArray(complementos) || complementos.length === 0) return null;
  const parts = complementos
    .map((item: unknown) => {
      if (!item || typeof item !== 'object') return '';
      const rec = item as Record<string, unknown>;
      const nome = typeof rec.nome === 'string' ? rec.nome : '';
      const desc = typeof rec.descricao === 'string' ? rec.descricao : '';
      if (nome && desc && nome !== desc) return `${desc}: ${nome}`;
      return nome || desc;
    })
    .filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface RawDataJudSource {
  numeroProcesso?: string;
  classe?: { nome?: string };
  orgaoJulgador?: { nome?: string };
  dataAjuizamento?: string;
  sistema?: { nome?: string };
  grau?: string;
  assuntos?: Array<{ nome?: string }>;
  movimentos?: Array<{
    codigo?: number;
    nome?: string;
    dataHora?: string;
    complementosTabelados?: unknown;
  }>;
}

function buildHitFromSources(sources: RawDataJudSource[]): DataJudHit {
  if (sources.length === 0) {
    return {
      found: false,
      rateLimited: false,
      httpStatus: 200,
      errorMessage: null,
      classe: null,
      orgaoJulgador: null,
      dataAjuizamento: null,
      sistema: null,
      grau: null,
      assuntos: [],
      movements: [],
    };
  }

  const primary = sources[0];
  const allMovements: MovementRecord[] = [];
  const seenKeys = new Set<string>();

  for (const src of sources) {
    if (!src.movimentos) continue;
    for (const mov of src.movimentos) {
      const name = mov.nome?.trim() || 'Movimento sem descrição';
      const date = mov.dataHora ?? null;
      const code = typeof mov.codigo === 'number' ? mov.codigo : null;
      const complement = formatComplement(mov.complementosTabelados);
      const key = `${date ?? ''}|${code ?? ''}|${name}|${complement ?? ''}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const textToCheck = `${name} ${complement ?? ''}`;
      allMovements.push({
        date,
        code,
        name,
        complement,
        isCitationRelated: isCitationSignalText(textToCheck),
      });
    }
  }

  allMovements.sort((a, b) => {
    const ta = a.date ? Date.parse(a.date) : 0;
    const tb = b.date ? Date.parse(b.date) : 0;
    return tb - ta;
  });

  const assuntos = Array.isArray(primary.assuntos)
    ? primary.assuntos.map((a) => a.nome || '').filter(Boolean)
    : [];

  return {
    found: true,
    rateLimited: false,
    httpStatus: 200,
    errorMessage: null,
    classe: primary.classe?.nome ?? null,
    orgaoJulgador: primary.orgaoJulgador?.nome ?? null,
    dataAjuizamento: primary.dataAjuizamento ?? null,
    sistema: primary.sistema?.nome ?? null,
    grau: primary.grau ?? null,
    assuntos,
    movements: allMovements,
  };
}

const DATAJUD_HTTP_TIMEOUT_MS = 90000;
const DATAJUD_ES_TIMEOUT = '70s';

function getEffectiveDataJudKey(): string {
  return process.env.DATAJUD_API_KEY || DEFAULT_DATAJUD_PUBLIC_API_KEY;
}

// Per-court throttle map so overloaded courts (e.g., TJRJ, TJSP) aren't hit concurrently after 429 or shard rejection
const courtNextAllowedAt = new Map<string, number>();

async function waitForCourtSlot(courtAlias: string): Promise<void> {
  const now = Date.now();
  const nextAt = courtNextAllowedAt.get(courtAlias) ?? 0;
  if (nextAt > now) {
    await new Promise((r) => setTimeout(r, nextAt - now));
  }
}

function registerCourtCooldown(courtAlias: string, cooldownMs: number): void {
  const target = Date.now() + cooldownMs;
  const current = courtNextAllowedAt.get(courtAlias) ?? 0;
  if (target > current) {
    courtNextAllowedAt.set(courtAlias, target);
  }
}

interface DataJudSearchOutcome {
  confirmed: boolean;
  foundDigits: Set<string>;
  rateLimited: boolean;
  httpStatus: number;
  failedShards: number;
  totalShards: number;
  errorMessage: string | null;
}

async function executeDataJudSearch(
  courtAlias: string,
  apiKey: string,
  digitsChunk: string[],
  hitsByDigits: Map<string, DataJudHit>
): Promise<DataJudSearchOutcome> {
  const endpoint = `https://api-publica.datajud.cnj.jus.br/api_publica_${courtAlias}/_search`;

  await waitForCourtSlot(courtAlias);

  const query =
    digitsChunk.length === 1
      ? { term: { numeroProcesso: digitsChunk[0] } }
      : { terms: { numeroProcesso: digitsChunk } };

  const body = JSON.stringify({
    timeout: DATAJUD_ES_TIMEOUT,
    track_total_hits: false,
    size: Math.min(100, Math.max(5, digitsChunk.length * 3)),
    _source: [
      'numeroProcesso',
      'classe.nome',
      'orgaoJulgador.nome',
      'dataAjuizamento',
      'sistema.nome',
      'grau',
      'assuntos.nome',
      'movimentos',
    ],
    query,
  });

  try {
    const response = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: `APIKey ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body,
      },
      DATAJUD_HTTP_TIMEOUT_MS
    );

    if (response.status === 429) {
      registerCourtCooldown(courtAlias, 2500);
      return {
        confirmed: false,
        foundDigits: new Set(),
        rateLimited: true,
        httpStatus: 429,
        failedShards: 0,
        totalShards: 0,
        errorMessage: `DataJud (${courtAlias.toUpperCase()}) retornou HTTP 429 — fila pública do CNJ temporariamente saturada.`,
      };
    }

    if (response.status >= 500) {
      registerCourtCooldown(courtAlias, 2000);
      return {
        confirmed: false,
        foundDigits: new Set(),
        rateLimited: true,
        httpStatus: response.status,
        failedShards: 0,
        totalShards: 0,
        errorMessage: `DataJud (${courtAlias.toUpperCase()}) retornou HTTP ${response.status} (instabilidade ou timeout no gateway do CNJ).`,
      };
    }

    if (response.status === 401 || response.status === 403) {
      const text = await response.text().catch(() => '');
      return {
        confirmed: false,
        foundDigits: new Set(),
        rateLimited: false,
        httpStatus: response.status,
        failedShards: 0,
        totalShards: 0,
        errorMessage: `DataJud (${courtAlias.toUpperCase()}) retornou HTTP ${response.status}: ${text.slice(0, 120)}`,
      };
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return {
        confirmed: false,
        foundDigits: new Set(),
        rateLimited: false,
        httpStatus: response.status,
        failedShards: 0,
        totalShards: 0,
        errorMessage: `DataJud (${courtAlias.toUpperCase()}) retornou HTTP ${response.status}: ${text.slice(0, 120)}`,
      };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      registerCourtCooldown(courtAlias, 1500);
      return {
        confirmed: false,
        foundDigits: new Set(),
        rateLimited: true,
        httpStatus: response.status,
        failedShards: 0,
        totalShards: 0,
        errorMessage: `Resposta não-JSON recebida do gateway DataJud (${courtAlias.toUpperCase()}).`,
      };
    }

    const json = (await response.json()) as {
      timed_out?: boolean;
      _shards?: {
        total?: number;
        successful?: number;
        failed?: number;
      };
      hits?: {
        hits?: Array<{
          _source?: RawDataJudSource;
        }>;
      };
    };

    const grouped = new Map<string, RawDataJudSource[]>();
    for (const hit of json?.hits?.hits ?? []) {
      const src = hit._source;
      if (!src?.numeroProcesso) continue;
      const clean = String(src.numeroProcesso).replace(/\D/g, '').padStart(20, '0');
      const list = grouped.get(clean) ?? [];
      list.push(src);
      grouped.set(clean, list);
    }

    const failedShards = json?._shards?.failed ?? 0;
    const totalShards = json?._shards?.total ?? 0;
    const incompleteSearch = Boolean(json?.timed_out) || failedShards > 0;
    const foundDigits = new Set<string>();

    for (const digits of digitsChunk) {
      const sources = grouped.get(digits) ?? [];
      if (sources.length > 0) {
        hitsByDigits.set(digits, buildHitFromSources(sources));
        foundDigits.add(digits);
      } else if (!incompleteSearch) {
        hitsByDigits.set(digits, buildHitFromSources([]));
        foundDigits.add(digits);
      }
    }

    if (incompleteSearch) {
      registerCourtCooldown(courtAlias, 1800);
    }

    const allConfirmed = foundDigits.size === digitsChunk.length;
    return {
      confirmed: allConfirmed,
      foundDigits,
      rateLimited: !allConfirmed,
      httpStatus: 200,
      failedShards,
      totalShards,
      errorMessage: allConfirmed
        ? null
        : failedShards > 0
          ? `DataJud (${courtAlias.toUpperCase()}) respondeu com falha parcial em ${failedShards} de ${totalShards} shards (sobrecarga temporária na fila do CNJ).`
          : `DataJud (${courtAlias.toUpperCase()}) atingiu timeout interno de busca nos shards.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    registerCourtCooldown(courtAlias, 2000);
    return {
      confirmed: false,
      foundDigits: new Set(),
      rateLimited: true,
      httpStatus: 0,
      failedShards: 0,
      totalShards: 0,
      errorMessage: msg.includes('abort')
        ? `Tempo limite excedido (90s) ao aguardar resposta do DataJud (${courtAlias.toUpperCase()}).`
        : `Falha de rede ao consultar DataJud: ${msg}`,
    };
  }
}

/**
 * Queries DataJud CNJ Public API for a batch of process numbers from the same court.
 * Uses 90s HTTP timeout, per-court cooldown throttling, and automatically splits failed
 * shard responses into smaller sub-batches/single-process lookups before giving up.
 */
export async function queryDataJudBatch(
  courtAlias: string,
  digitsList: string[]
): Promise<{
  hitsByDigits: Map<string, DataJudHit>;
  batchError: { rateLimited: boolean; httpStatus: number; message: string } | null;
}> {
  const uniqueDigits = Array.from(new Set(digitsList.filter(Boolean)));
  const hitsByDigits = new Map<string, DataJudHit>();

  if (uniqueDigits.length === 0) {
    return { hitsByDigits, batchError: null };
  }

  const apiKey = getEffectiveDataJudKey();

  let pendingDigits = [...uniqueDigits];
  let lastStatus = 0;
  let lastError = '';
  let lastShardFailure = false;

  // Progressive retry schedule:
  // - Attempts 0-1: full batch (up to 12)
  // - Attempts 2-3: split into smaller sub-batches of 4 (lower shard load)
  // - Attempt 4: single-process lookup (1 at a time) for any stubborn shard rejects
  const RETRY_PLAN: Array<{ delayMs: number; chunkSize: number }> = [
    { delayMs: 0, chunkSize: 12 },
    { delayMs: 1800, chunkSize: 12 },
    { delayMs: 2800, chunkSize: 4 },
    { delayMs: 4200, chunkSize: 4 },
    { delayMs: 5500, chunkSize: 1 },
  ];

  for (let attempt = 0; attempt < RETRY_PLAN.length; attempt++) {
    if (pendingDigits.length === 0) break;

    const { delayMs, chunkSize } = RETRY_PLAN[attempt];
    if (delayMs > 0) {
      await new Promise((r) =>
        setTimeout(r, delayMs + Math.floor(Math.random() * 500))
      );
    }

    const nextPending: string[] = [];
    for (let i = 0; i < pendingDigits.length; i += chunkSize) {
      const subChunk = pendingDigits.slice(i, i + chunkSize);
      const outcome = await executeDataJudSearch(
        courtAlias,
        apiKey,
        subChunk,
        hitsByDigits
      );

      if (outcome.httpStatus) {
        lastStatus = outcome.httpStatus;
      }

      // Immediate fatal 4xx error (not 429) — don't waste retries
      if (!outcome.confirmed && !outcome.rateLimited && outcome.httpStatus >= 400 && outcome.httpStatus < 500) {
        return {
          hitsByDigits,
          batchError: {
            rateLimited: false,
            httpStatus: outcome.httpStatus,
            message: outcome.errorMessage || `DataJud retornou HTTP ${outcome.httpStatus}.`,
          },
        };
      }

      if (outcome.failedShards > 0) {
        lastShardFailure = true;
      }
      if (outcome.errorMessage) {
        lastError = outcome.errorMessage;
      }

      for (const d of subChunk) {
        if (!outcome.foundDigits.has(d)) {
          nextPending.push(d);
        }
      }
    }

    pendingDigits = nextPending;
  }

  if (pendingDigits.length === 0) {
    return { hitsByDigits, batchError: null };
  }

  for (const digits of pendingDigits) {
    hitsByDigits.set(digits, {
      found: false,
      rateLimited: true,
      httpStatus: lastStatus || (lastShardFailure ? 206 : 0),
      errorMessage:
        lastError ||
        `Não foi possível confirmar no DataJud (${courtAlias.toUpperCase()}) após múltiplas tentativas.`,
      classe: null,
      orgaoJulgador: null,
      dataAjuizamento: null,
      sistema: null,
      grau: null,
      assuntos: [],
      movements: [],
    });
  }

  return {
    hitsByDigits,
    batchError: {
      rateLimited: true,
      httpStatus: lastStatus,
      message:
        lastError ||
        `Falha ao consultar DataJud (${courtAlias.toUpperCase()}) após múltiplas tentativas.`,
    },
  };
}

export async function queryDataJud(
  courtAlias: string,
  digits20: string
): Promise<DataJudHit> {
  const { hitsByDigits, batchError } = await queryDataJudBatch(courtAlias, [digits20]);
  const hit = hitsByDigits.get(digits20);
  if (hit) return hit;

  return {
    found: false,
    rateLimited: batchError?.rateLimited ?? false,
    httpStatus: batchError?.httpStatus ?? 0,
    errorMessage: batchError?.message ?? null,
    classe: null,
    orgaoJulgador: null,
    dataAjuizamento: null,
    sistema: null,
    grau: null,
    assuntos: [],
    movements: [],
  };
}

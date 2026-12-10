import * as XLSX from 'xlsx';
import type { ColumnMapping, ProcessRowResult } from '../types';

export interface ColumnProfile {
  header: string;
  samples: string[];
}

export interface SheetDiagnostics {
  xmlRowCount: number;
  hiddenRowCount: number;
  recoveredFromXml: boolean;
}

export interface ParsedSheetData {
  rawMatrix: string[][];
  headerRowIndex: number;
  headers: string[];
  rows: Record<string, string>[];
  columnProfiles: ColumnProfile[];
  diagnostics?: SheetDiagnostics;
}

export interface ParsedWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, ParsedSheetData>;
  hasPivotTables?: boolean;
  hasExternalData?: boolean;
}

const HEADER_KEYWORDS = [
  'processo',
  'cnj',
  'autos',
  'numero',
  'número',
  'num',
  'nr',
  'npu',
  'estado',
  'uf',
  'sigla',
  'tribunal',
  'orgao',
  'órgão',
  'justica',
  'justiça',
  'comarca',
  'vara',
  'foro',
  'cliente',
  'contratante',
  'credor',
  'devedor',
  'parte',
  'autor',
  'reu',
  'réu',
  'requerente',
  'requerido',
  'reclamante',
  'reclamado',
  'exequente',
  'executado',
  'adverso',
  'interessado',
  'favorecido',
  'nome',
  'razao',
  'razão',
  'pasta',
];

const BRAZILIAN_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

const BRAZILIAN_STATE_NAMES = new Set([
  'acre', 'alagoas', 'amapa', 'amazonas', 'bahia', 'ceara',
  'distrito federal', 'espirito santo', 'goias', 'maranhao',
  'mato grosso', 'mato grosso do sul', 'minas gerais', 'para',
  'paraiba', 'parana', 'pernambuco', 'piaui', 'rio de janeiro',
  'rio grande do norte', 'rio grande do sul', 'rondonia', 'roraima',
  'santa catarina', 'sao paulo', 'sergipe', 'tocantins',
]);

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Some ERP/reporting Excel exporters emit an incorrect <dimension ref="A1:F30"/> tag
 * even when the sheet contains thousands of rows. Recompute !ref from actual cell keys.
 */
function fixWorksheetRange(worksheet: XLSX.WorkSheet): void {
  let minR = Infinity;
  let minC = Infinity;
  let maxR = -1;
  let maxC = -1;

  for (const key of Object.keys(worksheet)) {
    if (key.startsWith('!') || !/^[A-Z]{1,3}\d+$/.test(key)) continue;
    const decoded = XLSX.utils.decode_cell(key);
    if (decoded.r < minR) minR = decoded.r;
    if (decoded.c < minC) minC = decoded.c;
    if (decoded.r > maxR) maxR = decoded.r;
    if (decoded.c > maxC) maxC = decoded.c;
  }

  if (maxR >= 0 && maxC >= 0) {
    const rawRef =
      typeof worksheet['!fullref'] === 'string' && worksheet['!fullref']
        ? worksheet['!fullref']
        : worksheet['!ref'];
    const existing = rawRef ? XLSX.utils.decode_range(rawRef) : null;
    const validExisting =
      existing &&
      Number.isFinite(existing.s.r) &&
      Number.isFinite(existing.s.c) &&
      Number.isFinite(existing.e.r) &&
      Number.isFinite(existing.e.c) &&
      existing.s.r >= 0 &&
      existing.e.r >= existing.s.r;

    const finalRange: XLSX.Range = {
      s: {
        r: validExisting ? Math.min(existing!.s.r, minR) : minR,
        c: validExisting ? Math.min(existing!.s.c, minC) : minC,
      },
      e: {
        r: validExisting ? Math.max(existing!.e.r, maxR) : maxR,
        c: validExisting ? Math.max(existing!.e.c, maxC) : maxC,
      },
    };
    worksheet['!ref'] = XLSX.utils.encode_range(finalRange);
  }
}

function normalizeMatrix(matrix: unknown[][]): string[][] {
  const result: string[][] = new Array(matrix.length);
  for (let i = 0; i < matrix.length; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) {
      result[i] = [];
      continue;
    }
    const normalized = new Array<string>(row.length);
    for (let j = 0; j < row.length; j++) {
      const cell = row[j];
      if (cell instanceof Date) {
        normalized[j] = cell.toISOString().slice(0, 10);
      } else {
        normalized[j] = String(cell ?? '').trim();
      }
    }
    result[i] = normalized;
  }
  return result;
}

export function detectHeaderRowIndex(rawMatrix: string[][]): number {
  const limit = Math.min(rawMatrix.length, 25);
  if (limit === 0) return 0;

  let maxCols = 0;
  for (let r = 0; r < limit; r++) {
    let count = 0;
    for (let c = 0; c < rawMatrix[r].length; c++) {
      if (rawMatrix[r][c] !== '') count++;
    }
    if (count > maxCols) maxCols = count;
  }

  let bestIdx = 0;
  let bestScore = -Infinity;

  for (let r = 0; r < limit; r++) {
    const row = rawMatrix[r];
    const nonEmpty = row.filter((c) => c !== '');
    if (nonEmpty.length === 0) continue;

    let score = 0;

    if (nonEmpty.length <= 1 && maxCols >= 3) {
      score -= 50;
    }

    score += nonEmpty.length * 3;

    for (const cell of nonEmpty) {
      const lower = cell.toLowerCase();
      const digitsOnly = cell.replace(/\D/g, '');

      if (digitsOnly.length >= 15 || /\d{7}-\d{2}\.\d{4}/.test(cell)) {
        score -= 12;
        continue;
      }

      if (/^\d{2}\/\d{2}\/\d{2,4}$/.test(cell) || /^\d+$/.test(cell)) {
        score -= 5;
        continue;
      }

      if (/[a-zA-ZÀ-ÿ]/.test(cell) && cell.length <= 48) {
        score += 2;
      }

      if (HEADER_KEYWORDS.some((kw) => lower.includes(kw))) {
        score += 8;
      }
    }

    for (let nextR = r + 1; nextR < Math.min(rawMatrix.length, r + 4); nextR++) {
      const nextNonEmpty = rawMatrix[nextR].filter((c) => c !== '');
      if (nextNonEmpty.length > 0) {
        if (nextNonEmpty.length >= Math.max(2, nonEmpty.length - 1)) {
          score += 5;
        }
        const hasCnjOrDigitsInNext = nextNonEmpty.some(
          (c) => c.replace(/\D/g, '').length >= 15 || /\d{7}-\d{2}\.\d{4}/.test(c)
        );
        if (hasCnjOrDigitsInNext) {
          score += 12;
        }
        break;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }

  return bestIdx;
}

export function extractSheetTable(
  rawMatrix: string[][],
  headerRowIndex: number
): Omit<ParsedSheetData, 'rawMatrix'> {
  if (rawMatrix.length === 0 || headerRowIndex >= rawMatrix.length) {
    return {
      headerRowIndex: 0,
      headers: [],
      rows: [],
      columnProfiles: [],
    };
  }

  const headerRow = rawMatrix[headerRowIndex] ?? [];
  const dataStart = headerRowIndex + 1;

  // Iterative max column span (safe for 30,000+ rows without Math.max spread stack limits)
  let maxColCount = headerRow.length;
  for (let r = dataStart; r < rawMatrix.length; r++) {
    if (rawMatrix[r].length > maxColCount) {
      maxColCount = rawMatrix[r].length;
    }
  }

  const activeColIndices: number[] = [];
  for (let c = 0; c < maxColCount; c++) {
    const hVal = (headerRow[c] ?? '').trim();
    let hasData = false;
    if (hVal === '') {
      for (let r = dataStart; r < rawMatrix.length; r++) {
        if ((rawMatrix[r][c] ?? '') !== '') {
          hasData = true;
          break;
        }
      }
    }
    if (hVal !== '' || hasData) {
      activeColIndices.push(c);
    }
  }

  const headers: string[] = [];
  const seenHeaders = new Set<string>();
  const colIndexToHeader = new Map<number, string>();

  activeColIndices.forEach((colIdx, pos) => {
    let label = (headerRow[colIdx] ?? '').trim();
    if (!label) label = `Coluna ${pos + 1}`;
    let uniqueLabel = label;
    let counter = 2;
    while (seenHeaders.has(uniqueLabel)) {
      uniqueLabel = `${label} (${counter++})`;
    }
    seenHeaders.add(uniqueLabel);
    headers.push(uniqueLabel);
    colIndexToHeader.set(colIdx, uniqueLabel);
  });

  const rows: Record<string, string>[] = [];
  for (let r = dataStart; r < rawMatrix.length; r++) {
    const rawRow = rawMatrix[r];
    const record: Record<string, string> = {};
    let hasAnyValue = false;

    for (let i = 0; i < activeColIndices.length; i++) {
      const colIdx = activeColIndices[i];
      const headerName = headers[i];
      const strVal = (rawRow[colIdx] ?? '').trim();
      if (strVal !== '') hasAnyValue = true;
      record[headerName] = strVal;
    }

    if (hasAnyValue) {
      rows.push(record);
    }
  }

  const columnProfiles: ColumnProfile[] = headers.map((header) => {
    const samples: string[] = [];
    const seen = new Set<string>();
    const scanLimit = Math.min(rows.length, 400);
    for (let r = 0; r < scanLimit; r++) {
      const val = (rows[r][header] ?? '').trim();
      if (val && !seen.has(val)) {
        seen.add(val);
        samples.push(val);
        if (samples.length >= 12) break;
      }
    }
    return { header, samples };
  });

  return {
    headerRowIndex,
    headers,
    rows,
    columnProfiles,
  };
}

const NON_CLIENT_HEADER_HINTS = [
  'observa',
  'obs',
  'status',
  'situacao',
  'fase',
  'vara',
  'comarca',
  'foro',
  'assunto',
  'classe',
  'objeto',
  'tipo',
  'data',
  'valor',
  'advogad',
  'escritorio',
  'pasta',
  'contrato',
  'carteira',
  'juiz',
  'sistema',
  'grau',
  'instancia',
  'motivo',
  'resultado',
];

/**
 * High-precision local column classifier for Brazilian legal Excel templates.
 * Automatically identifies Process CNJ, UF/State, Court, and Client without manual user input.
 */
export function guessColumnMappingLocally(
  headers: string[],
  columnProfiles: ColumnProfile[]
): ColumnMapping {
  const isStateSample = (s: string): 'exact_uf' | 'state_name' | 'trailing_uf' | false => {
    const up = s.trim().toUpperCase();
    if (BRAZILIAN_UFS.has(up)) return 'exact_uf';
    const norm = normalizeForMatch(s);
    if (BRAZILIAN_STATE_NAMES.has(norm)) return 'state_name';
    // Patterns like "Campinas - SP", "Belo Horizonte/MG", "São Paulo (SP)"
    const tokens = Array.from(up.matchAll(/(?:^|[\s\-/|(])([A-Z]{2})(?:$|[\s|)])/g)).map(
      (m) => m[1]
    );
    if (tokens.some((t) => BRAZILIAN_UFS.has(t))) return 'trailing_uf';
    for (const st of BRAZILIAN_STATE_NAMES) {
      if (norm.includes(st)) return 'state_name';
    }
    return false;
  };

  const isCourtSample = (s: string): boolean => {
    const compact = normalizeForMatch(s).replace(/[^a-z0-9]/g, '');
    return /^(tj[a-z]{2,3}|trf[1-6]|trt\d{1,2})$/.test(compact);
  };

  const scoreProcess = (h: string, samples: string[]) => {
    const norm = normalizeForMatch(h);
    let score = 0;
    if (norm.includes('processo') || norm.includes('npu')) score += 14;
    if (norm.includes('cnj') || norm.includes('numeracao unica')) score += 14;
    if (norm.includes('autos')) score += 10;
    if ((norm.includes('num') || norm.startsWith('nr')) && !norm.includes('pasta')) score += 4;
    if (norm.includes('pasta') || norm.includes('contrato') || norm.includes('cpf') || norm.includes('cnpj')) {
      score -= 10;
    }

    let cnjMatches = 0;
    for (const s of samples) {
      const digits = s.replace(/\D/g, '');
      if (/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/.test(s)) {
        score += 20;
        cnjMatches++;
      } else if (digits.length === 20 || (digits.length >= 16 && digits.length <= 20 && s.includes('.'))) {
        score += 14;
        cnjMatches++;
      } else if (digits.length === 11 || digits.length === 14) {
        // Likely CPF or CNPJ rather than CNJ
        score -= 4;
      }
    }
    if (samples.length > 0 && cnjMatches >= Math.ceil(samples.length / 2)) {
      score += 15;
    }
    return score;
  };

  const scoreState = (h: string, samples: string[]) => {
    const norm = normalizeForMatch(h);
    let score = 0;
    if (norm === 'uf' || norm === 'estado' || norm === 'estado/uf' || norm === 'uf/estado') {
      score += 22;
    } else if (norm.includes('estado') || /\buf\b/.test(norm)) {
      score += 14;
    }
    if (norm.includes('comarca') || norm.includes('localidade') || norm.includes('jurisd') || norm.includes('regiao')) {
      score += 6;
    }

    let stateMatches = 0;
    for (const s of samples) {
      const kind = isStateSample(s);
      if (kind === 'exact_uf') {
        score += 14;
        stateMatches++;
      } else if (kind === 'state_name') {
        score += 12;
        stateMatches++;
      } else if (kind === 'trailing_uf') {
        score += 6;
        stateMatches++;
      }
    }
    if (samples.length > 0 && stateMatches >= Math.ceil(samples.length / 2)) {
      score += 12;
    }
    return score;
  };

  const scoreCourt = (h: string, samples: string[]) => {
    const norm = normalizeForMatch(h);
    let score = 0;
    if (norm.includes('tribunal') || norm === 'tj' || norm.includes('orgao')) score += 14;
    let courtMatches = 0;
    for (const s of samples) {
      if (isCourtSample(s)) {
        score += 14;
        courtMatches++;
      }
    }
    if (samples.length > 0 && courtMatches >= Math.ceil(samples.length / 2)) {
      score += 10;
    }
    return score;
  };

  const scoreClient = (h: string, samples: string[]) => {
    const norm = normalizeForMatch(h);
    let score = 0;
    if (norm === 'cliente' || norm === 'nome do cliente' || norm === 'nosso cliente') {
      score += 26;
    } else if (norm.includes('cliente') || norm.includes('contratante')) {
      score += 20;
    } else if (norm.includes('parte') && !norm.includes('contrari') && !norm.includes('advers')) {
      score += 12;
    } else if (
      norm.includes('autor') ||
      norm.includes('reu') ||
      norm.includes('requerido') ||
      norm.includes('requerente') ||
      norm.includes('reclamante') ||
      norm.includes('reclamado') ||
      norm.includes('executado') ||
      norm.includes('exequente') ||
      norm.includes('interessado') ||
      norm.includes('favorecido')
    ) {
      score += 11;
    } else if (norm.includes('nome') || norm.includes('razao social') || norm.includes('empresa') || norm.includes('banco')) {
      score += 8;
    }

    if (norm.includes('advers') || norm.includes('contrari')) {
      score -= 8;
    }
    if (NON_CLIENT_HEADER_HINTS.some((kw) => norm.includes(kw))) {
      score -= 15;
    }

    for (const s of samples) {
      const trimmed = s.trim();
      if (!trimmed) continue;
      if (isStateSample(trimmed) === 'exact_uf' || isCourtSample(trimmed)) {
        score -= 6;
        continue;
      }
      if (/^\d{2}\/\d{2}\/\d{2,4}$/.test(trimmed) || /^R\$\s*[\d.,]+$/.test(trimmed)) {
        score -= 5;
        continue;
      }
      if (trimmed.length > 90) {
        score -= 3;
        continue;
      }
      if (
        /[a-zA-ZÀ-ÿ]{3,}/.test(trimmed) &&
        trimmed.replace(/\D/g, '').length < 8
      ) {
        score += 2;
      }
    }
    return score;
  };

  let bestProc = '';
  let bestProcScore = 4;
  let bestState = '';
  let bestStateScore = 4;
  let bestCourt = '';
  let bestCourtScore = 8;
  let bestClient = '';
  let bestClientScore = 3;

  for (const h of headers) {
    const samples = columnProfiles.find((p) => p.header === h)?.samples ?? [];
    const ps = scoreProcess(h, samples);
    if (ps > bestProcScore) {
      bestProcScore = ps;
      bestProc = h;
    }
  }

  for (const h of headers) {
    if (h === bestProc) continue;
    const samples = columnProfiles.find((p) => p.header === h)?.samples ?? [];
    const ss = scoreState(h, samples);
    if (ss > bestStateScore) {
      bestStateScore = ss;
      bestState = h;
    }
  }

  for (const h of headers) {
    if (h === bestProc || h === bestState) continue;
    const samples = columnProfiles.find((p) => p.header === h)?.samples ?? [];
    const cs = scoreCourt(h, samples);
    if (cs > bestCourtScore) {
      bestCourtScore = cs;
      bestCourt = h;
    }
  }

  for (const h of headers) {
    if (h === bestProc || h === bestState || h === bestCourt) continue;
    const samples = columnProfiles.find((p) => p.header === h)?.samples ?? [];
    const cls = scoreClient(h, samples);
    if (cls > bestClientScore) {
      bestClientScore = cls;
      bestClient = h;
    }
  }

  return {
    processColumn: bestProc,
    stateColumn: bestState || bestCourt,
    clientColumn: bestClient,
    courtColumn: bestCourt && bestCourt !== bestState ? bestCourt : '',
  };
}

type WorkbookFilesMap = Record<string, { content?: Uint8Array | number[] | string }>;

function decodeZipFileText(
  files: WorkbookFilesMap | undefined,
  filePath: string
): string | null {
  if (!files) return null;
  const entry =
    files[filePath] ??
    files[filePath.replace(/^\//, '')] ??
    files[`/${filePath.replace(/^\//, '')}`];
  if (!entry || entry.content == null) return null;
  if (typeof entry.content === 'string') return entry.content;
  const bytes =
    entry.content instanceof Uint8Array
      ? entry.content
      : new Uint8Array(entry.content);
  return new TextDecoder('utf-8').decode(bytes);
}

function unescapeXmlEntities(str: string): string {
  if (!str || !str.includes('&')) return str;
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10))
    )
    .replace(/&amp;/g, '&');
}

function parseSharedStringsXml(xml: string | null): string[] {
  if (!xml) return [];
  const result: string[] = [];
  const siRegex = /<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g;
  const tRegex = /<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    let combined = '';
    tRegex.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      combined += unescapeXmlEntities(tMatch[1]);
    }
    result.push(combined);
  }
  return result;
}

function mapSheetNamesToXmlPaths(
  files: WorkbookFilesMap | undefined
): Record<string, string> {
  const map: Record<string, string> = {};
  if (!files) return map;

  const workbookXml = decodeZipFileText(files, 'xl/workbook.xml');
  const relsXml = decodeZipFileText(files, 'xl/_rels/workbook.xml.rels');
  if (!workbookXml || !relsXml) return map;

  const relTargets: Record<string, string> = {};
  const relRegex = /<(?:\w+:)?Relationship\b([^>]*)\/?>/g;
  let relMatch: RegExpExecArray | null;
  while ((relMatch = relRegex.exec(relsXml)) !== null) {
    const attrs = relMatch[1];
    const id = /\bId=["']([^"']+)["']/.exec(attrs)?.[1];
    const target = /\bTarget=["']([^"']+)["']/.exec(attrs)?.[1];
    if (id && target) {
      const normalized = target.startsWith('/')
        ? target.slice(1)
        : target.startsWith('xl/')
          ? target
          : `xl/${target.replace(/^\.\//, '')}`;
      relTargets[id] = normalized;
    }
  }

  const sheetRegex = /<(?:\w+:)?sheet\b([^>]*)\/?>/g;
  let sheetMatch: RegExpExecArray | null;
  while ((sheetMatch = sheetRegex.exec(workbookXml)) !== null) {
    const attrs = sheetMatch[1];
    const name = /\bname=["']([^"']+)["']/.exec(attrs)?.[1];
    const rid = /\b(?:\w+:)?id=["']([^"']+)["']/.exec(attrs)?.[1];
    if (name && rid && relTargets[rid]) {
      map[unescapeXmlEntities(name)] = relTargets[rid];
    }
  }

  return map;
}

function inspectSheetXmlStats(xml: string): {
  xmlRowCount: number;
  hiddenRowCount: number;
} {
  const rowTagMatches = xml.match(/<(?:\w+:)?row\b[^>]*>/g);
  if (!rowTagMatches) return { xmlRowCount: 0, hiddenRowCount: 0 };
  let hiddenRowCount = 0;
  for (let i = 0; i < rowTagMatches.length; i++) {
    if (/\bhidden=["']1["']/.test(rowTagMatches[i])) {
      hiddenRowCount++;
    }
  }
  return {
    xmlRowCount: rowTagMatches.length,
    hiddenRowCount,
  };
}

function decodeColLetters(letters: string): number {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function parseSheetXmlFallback(
  xml: string,
  sharedStrings: string[]
): string[][] {
  const sdStart = xml.search(/<(?:\w+:)?sheetData\b[^>]*>/);
  if (sdStart === -1) return [];
  const sdOpenEnd = xml.indexOf('>', sdStart);
  if (sdOpenEnd === -1) return [];
  const sdClose = xml.search(/<\/(?:\w+:)?sheetData>/);
  const sheetData =
    sdClose > sdOpenEnd ? xml.slice(sdOpenEnd + 1, sdClose) : xml.slice(sdOpenEnd + 1);

  const matrix: string[][] = [];
  const rowRegex = /<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g;
  const cellRegex = /<(?:\w+:)?c\b([^>]*)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
  const vRegex = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/;
  const tRegex = /<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g;

  let rowMatch: RegExpExecArray | null;
  let nextRowIdx = 0;

  while ((rowMatch = rowRegex.exec(sheetData)) !== null) {
    const rowAttrs = rowMatch[1];
    const rowBody = rowMatch[2];
    const rAttr = /\br=["'](\d+)["']/.exec(rowAttrs)?.[1];
    const rowIdx = rAttr ? parseInt(rAttr, 10) - 1 : nextRowIdx;
    nextRowIdx = rowIdx + 1;
    if (rowIdx < 0) continue;

    const rowArr: string[] = [];
    let nextColIdx = 0;
    cellRegex.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const cAttrs = cellMatch[1];
      const cBody = cellMatch[2] ?? '';
      const refAttr = /\br=["']([A-Z]+)\d+["']/.exec(cAttrs)?.[1];
      const colIdx = refAttr ? decodeColLetters(refAttr) : nextColIdx;
      nextColIdx = colIdx + 1;
      if (colIdx < 0) continue;

      const cellType = /\bt=["']([^"']+)["']/.exec(cAttrs)?.[1] ?? 'n';
      let value = '';

      if (cellType === 'inlineStr') {
        tRegex.lastIndex = 0;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(cBody)) !== null) {
          value += unescapeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = vRegex.exec(cBody);
        const rawVal = vMatch ? unescapeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = parseInt(rawVal, 10);
          value = Number.isFinite(idx) ? (sharedStrings[idx] ?? '') : '';
        } else if (cellType === 'b') {
          value = rawVal === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = rawVal;
        }
      }

      if (value !== '') {
        rowArr[colIdx] = value.trim();
      }
    }

    if (rowArr.length > 0) {
      matrix[rowIdx] = rowArr;
    }
  }

  // Compact undefined gaps while preserving row alignment cleanly
  return matrix.filter((r) => Array.isArray(r) && r.some((c) => (c ?? '') !== ''));
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedWorkbook> {
  const buffer = await file.arrayBuffer();
  const isCsv = /\.csv$/i.test(file.name);
  let workbook = XLSX.read(buffer, {
    type: 'array',
    raw: false,
    cellText: true,
    cellDates: true,
    bookFiles: !isCsv,
  });

  // Handle Brazilian semicolon-separated CSVs if SheetJS parsed everything into 1 column
  if (isCsv && workbook.SheetNames.length > 0) {
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    if (firstSheet) {
      fixWorksheetRange(firstSheet);
      const probe = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
        header: 1,
        defval: '',
        raw: false,
      });
      const looksSemicolon =
        probe.length > 0 &&
        probe.slice(0, 5).every((r) => Array.isArray(r) && r.length <= 1) &&
        probe.slice(0, 5).some((r) => String(r[0] ?? '').includes(';'));
      if (looksSemicolon) {
        const text = new TextDecoder('utf-8').decode(buffer);
        workbook = XLSX.read(text, {
          type: 'string',
          FS: ';',
          raw: false,
          cellText: true,
          cellDates: true,
        });
      }
    }
  }

  const files = (workbook as unknown as { files?: WorkbookFilesMap }).files;
  const fileKeys = files ? Object.keys(files) : [];
  const hasPivotTables = fileKeys.some(
    (k) => k.includes('pivotTables/') || k.includes('pivotCache/')
  );
  const hasExternalData = fileKeys.some(
    (k) =>
      k.includes('connections.xml') ||
      k.includes('queryTables/') ||
      k.includes('xl/model/')
  );
  const sheetXmlPaths = mapSheetNamesToXmlPaths(files);
  let sharedStringsCache: string[] | null = null;

  const sheets: Record<string, ParsedSheetData> = {};

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    const xmlPath = sheetXmlPaths[sheetName];
    const xmlText = xmlPath ? decodeZipFileText(files, xmlPath) : null;
    const xmlStats = xmlText
      ? inspectSheetXmlStats(xmlText)
      : { xmlRowCount: 0, hiddenRowCount: 0 };

    let rawMatrix: string[][] = [];
    let recoveredFromXml = false;

    if (worksheet) {
      // Recompute !ref from actual cell keys in case the Excel generator wrote a truncated range
      fixWorksheetRange(worksheet);
      const rawUnknown = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        defval: '',
        raw: false,
      });
      rawMatrix = normalizeMatrix(rawUnknown);
    }

    // If SheetJS silently dropped this sheet (WTF: false) OR stopped parsing far short of the XML <row> count,
    // recover all rows directly from the worksheet XML + sharedStrings.xml.
    const nonEmptyCount = rawMatrix.filter((r) => r.some((c) => c !== '')).length;
    if (
      xmlText &&
      ((!worksheet && xmlStats.xmlRowCount > 0) ||
        (nonEmptyCount <= 150 && xmlStats.xmlRowCount > nonEmptyCount + 10))
    ) {
      if (!sharedStringsCache) {
        sharedStringsCache = parseSharedStringsXml(
          decodeZipFileText(files, 'xl/sharedStrings.xml')
        );
      }
      const fallbackMatrix = parseSheetXmlFallback(xmlText, sharedStringsCache);
      if (fallbackMatrix.length > nonEmptyCount) {
        rawMatrix = fallbackMatrix;
        recoveredFromXml = true;
      }
    }

    const hasAnyRow = rawMatrix.some((r) => r.some((c) => c !== ''));
    if (!hasAnyRow) {
      sheets[sheetName] = {
        rawMatrix: [],
        headerRowIndex: 0,
        headers: [],
        rows: [],
        columnProfiles: [],
        diagnostics: {
          xmlRowCount: xmlStats.xmlRowCount,
          hiddenRowCount: xmlStats.hiddenRowCount,
          recoveredFromXml,
        },
      };
      continue;
    }

    const headerRowIndex = detectHeaderRowIndex(rawMatrix);
    const extracted = extractSheetTable(rawMatrix, headerRowIndex);

    sheets[sheetName] = {
      rawMatrix,
      ...extracted,
      diagnostics: {
        xmlRowCount: xmlStats.xmlRowCount,
        hiddenRowCount: xmlStats.hiddenRowCount,
        recoveredFromXml,
      },
    };
  }

  return {
    fileName: file.name,
    sheetNames: workbook.SheetNames.filter((name) => Boolean(sheets[name])),
    sheets,
    hasPivotTables,
    hasExternalData,
  };
}

export function getSampleWorkbook(): ParsedWorkbook {
  const headers = ['Nº do Processo', 'Estado', 'Cliente', 'Observação'];
  const rows: Record<string, string>[] = [
    {
      'Nº do Processo': '0000001-89.2020.8.26.0000',
      Estado: 'SP',
      Cliente: 'Banco Paulista S.A.',
      Observação: 'Carteira Cível - Lote 01',
    },
    {
      'Nº do Processo': '0001234-56.2023.8.19.0001',
      Estado: 'Rio de Janeiro',
      Cliente: 'Construtora Atlântico Ltda.',
      Observação: 'Conferir citação inicial',
    },
    {
      'Nº do Processo': '5001234-12.2023.8.13.0024',
      Estado: 'MG',
      Cliente: 'Comercial Mineira S.A.',
      Observação: 'Cobrança',
    },
    {
      'Nº do Processo': '0701234-45.2023.8.07.0001',
      Estado: 'DF',
      Cliente: 'Brasília Serviços Empresariais Ltda.',
      Observação: 'Execução de título',
    },
  ];

  const rawMatrix = [
    headers,
    ...rows.map((r) => headers.map((h) => r[h] ?? '')),
  ];

  const extracted = extractSheetTable(rawMatrix, 0);

  return {
    fileName: 'exemplo_processos_citacao.xlsx',
    sheetNames: ['Processos'],
    sheets: {
      Processos: {
        rawMatrix,
        ...extracted,
      },
    },
  };
}

export function downloadSampleTemplate(): void {
  const sample = getSampleWorkbook();
  const sheetData = sample.sheets.Processos;
  const ws = XLSX.utils.json_to_sheet(sheetData.rows, {
    header: sheetData.headers,
  });
  ws['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 36 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Processos');
  XLSX.writeFile(wb, 'modelo_consulta_citacoes.xlsx');
}

const STATUS_LABELS: Record<string, string> = {
  AGUARDANDO: 'Aguardando',
  CONSULTANDO: 'Consultando',
  EXPEDIDA: 'Citação Expedida',
  CONFERENCIA_NECESSARIA: 'Conferência Necessária',
  NAO_LOCALIZADA: 'Sem Expedição de Citação',
  PROCESSO_NAO_ENCONTRADO: 'Processo Não Localizado',
  ERRO_CONSULTA: 'Erro / Não Concluído',
};

const ATTRIBUTION_LABELS: Record<string, string> = {
  CONFIRMADA_NA_FONTE: 'Confirmada na fonte pública',
  POSSIVEL_DESTINATARIO_OCULTO_LGPD: 'Destinatário oculto (LGPD/DataJud)',
  NAO_APLICAVEL: 'Não aplicável',
};

export function buildResultsExcelBlob(
  results: ProcessRowResult[],
  sourceFileName: string
): { blob: Blob; fileName: string } {
  const exportRows = results.map((item) => {
    return {
      ...item.rawRow,
      'CNJ Padronizado': item.processNumberFormatted,
      'UF Identificada': item.resolvedCourt?.uf ?? item.stateInput ?? '',
      'Tribunal Consultado': item.resolvedCourt
        ? `${item.resolvedCourt.acronym} — ${item.resolvedCourt.name}`
        : 'Não identificado',
      'Status Citação': STATUS_LABELS[item.status] ?? item.status,
      'Expedição de Citação': item.hasCitationIssuance ? 'Sim' : 'Não',
      'Data da Citação': item.citationDate ?? '',
      'Modalidade da Citação': item.citationType ?? '',
      'Vínculo com Cliente':
        ATTRIBUTION_LABELS[item.clientAttribution] ?? item.clientAttribution,
      'Resumo da Análise': item.explanation,
      'Classe Processual': item.processMetadata?.classe ?? '',
      'Órgão Julgador': item.processMetadata?.orgaoJulgador ?? '',
      'Fonte da Consulta': item.dataSource,
      'Portal do Tribunal': item.resolvedCourt?.portalUrl ?? '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Resultado Citações');

  const baseName = sourceFileName.replace(/\.(xlsx|xls|csv)$/i, '') || 'planilha';
  const fileName = `${baseName}_citacoes_analisadas.xlsx`;
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return { blob, fileName };
}

export function exportResultsToExcel(
  results: ProcessRowResult[],
  sourceFileName: string
): void {
  const { blob, fileName } = buildResultsExcelBlob(results, sourceFileName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type CitationStatus =
  | 'AGUARDANDO'
  | 'CONSULTANDO'
  | 'EXPEDIDA'
  | 'CONFERENCIA_NECESSARIA'
  | 'NAO_LOCALIZADA'
  | 'PROCESSO_NAO_ENCONTRADO'
  | 'ERRO_CONSULTA';

export type ClientAttribution =
  | 'CONFIRMADA_NA_FONTE'
  | 'POSSIVEL_DESTINATARIO_OCULTO_LGPD'
  | 'NAO_APLICAVEL';

export type StatusFilterKey =
  | 'TODOS'
  | 'EXPEDIDA'
  | 'CONFERENCIA'
  | 'NAO_LOCALIZADA'
  | 'NAO_ENCONTRADOS'
  | 'ERROS';

export type SourceFilterKey = 'TODOS' | 'DATAJUD' | 'JUSBRASIL' | 'DJE';

export type AttributionFilterKey =
  | 'TODOS'
  | 'CONFIRMADA_NA_FONTE'
  | 'POSSIVEL_DESTINATARIO_OCULTO_LGPD';

export interface ColumnMapping {
  processColumn: string;
  stateColumn: string;
  clientColumn: string;
  courtColumn?: string;
}

export interface SheetUnderstanding {
  mapping: ColumnMapping;
  confidence: 'alta' | 'media' | 'baixa';
  summary: string;
  notes: string[];
}

export interface MovementRecord {
  date: string | null;
  code: number | null;
  name: string;
  complement: string | null;
  isCitationRelated: boolean;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ProcessRowResult {
  rowIndex: number;
  rawRow: Record<string, string>;
  processNumberInput: string;
  processNumberFormatted: string;
  stateInput: string;
  courtInput: string;
  clientName: string;
  resolvedCourt: {
    alias: string;
    acronym: string;
    name: string;
    uf: string;
    portalUrl: string;
    mismatchWarning: string | null;
  } | null;
  status: CitationStatus;
  hasCitationIssuance: boolean;
  citationDate: string | null;
  citationType: string | null;
  clientAttribution: ClientAttribution;
  explanation: string;
  processMetadata: {
    classe: string | null;
    orgaoJulgador: string | null;
    dataAjuizamento: string | null;
    sistema: string | null;
    grau: string | null;
    assuntos: string[];
    totalMovements: number;
  } | null;
  relevantMovements: MovementRecord[];
  dataSource: string;
  groundingSources: GroundingSource[];
  jusbrasilSearched?: boolean;
  errorMessage: string | null;
  processedAt: string | null;
}

export interface CourtInfo {
  alias: string;
  acronym: string;
  name: string;
  uf: string;
  branch: 'Estadual' | 'Federal' | 'Trabalho' | 'Eleitoral' | 'Militar' | 'Superior';
  cnjCode: string;
  portalUrl: string;
}

import React, { useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  Play,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Clock,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ColumnMapping, SheetUnderstanding } from '../types';
import type { ParsedWorkbook } from '../utils/excel';
import type { DriveItem } from '../utils/googleDrive';
import { estimateBatchVerificationTimeFromRows } from '../utils/timeEstimate';
import { GoogleDrivePanel } from './GoogleDrivePanel';

interface UploadWorkspaceProps {
  workbook: ParsedWorkbook | null;
  selectedSheet: string;
  onSelectSheet: (sheetName: string) => void;
  onFileSelected: (file: File) => void | Promise<void>;
  onLoadSample: () => void;
  onDownloadTemplate: () => void;
  understanding: SheetUnderstanding | null;
  isAnalyzingSheet: boolean;
  sheetError: string | null;
  mapping: ColumnMapping;
  onReanalyzeSheet: () => void;
  onStartAutomation: () => void;
  driveUser: User | null;
  driveToken: string | null;
  isSigningInDrive: boolean;
  mabkoFolder: DriveItem | null;
  onMabkoFolderResolved: (folder: DriveItem | null) => void;
  onDriveSignIn: () => void;
  onDriveSignOut: () => void;
  onDriveAuthExpired: () => void;
}

const CNJ_TR_TO_TJ: Record<string, { acronym: string; uf: string }> = {
  '01': { acronym: 'TJAC', uf: 'AC' },
  '02': { acronym: 'TJAL', uf: 'AL' },
  '03': { acronym: 'TJAP', uf: 'AP' },
  '04': { acronym: 'TJAM', uf: 'AM' },
  '05': { acronym: 'TJBA', uf: 'BA' },
  '06': { acronym: 'TJCE', uf: 'CE' },
  '07': { acronym: 'TJDFT', uf: 'DF' },
  '08': { acronym: 'TJES', uf: 'ES' },
  '09': { acronym: 'TJGO', uf: 'GO' },
  '10': { acronym: 'TJMA', uf: 'MA' },
  '11': { acronym: 'TJMT', uf: 'MT' },
  '12': { acronym: 'TJMS', uf: 'MS' },
  '13': { acronym: 'TJMG', uf: 'MG' },
  '14': { acronym: 'TJPA', uf: 'PA' },
  '15': { acronym: 'TJPB', uf: 'PB' },
  '16': { acronym: 'TJPR', uf: 'PR' },
  '17': { acronym: 'TJPE', uf: 'PE' },
  '18': { acronym: 'TJPI', uf: 'PI' },
  '19': { acronym: 'TJRJ', uf: 'RJ' },
  '20': { acronym: 'TJRN', uf: 'RN' },
  '21': { acronym: 'TJRS', uf: 'RS' },
  '22': { acronym: 'TJRO', uf: 'RO' },
  '23': { acronym: 'TJRR', uf: 'RR' },
  '24': { acronym: 'TJSC', uf: 'SC' },
  '25': { acronym: 'TJSE', uf: 'SE' },
  '26': { acronym: 'TJSP', uf: 'SP' },
  '27': { acronym: 'TJTO', uf: 'TO' },
};

const VALID_UFS = new Set(Object.values(CNJ_TR_TO_TJ).map((v) => v.uf));

function isStatePlaceholder(raw: string): boolean {
  const norm = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!norm || norm === '-' || norm === '—' || norm === 'n/a' || norm === 's/i' || norm === 's/n') {
    return true;
  }
  return (
    norm.includes('nao localiz') ||
    norm.includes('nao encontrad') ||
    norm.includes('nao informad') ||
    norm.includes('nao identificad') ||
    norm.includes('nao se aplica') ||
    norm.includes('sem uf') ||
    norm.includes('sem estado') ||
    norm.includes('desconhecid') ||
    norm.includes('indefinid')
  );
}

function inferFromCnjPreview(processRaw: string): { acronym: string; uf: string | null } | null {
  const explicit = processRaw.match(/\d{6,7}\s*-\s*\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/);
  let digits = (explicit ? explicit[0] : processRaw).replace(/\D/g, '');
  if (digits.length >= 16 && digits.length < 20) {
    digits = digits.padStart(20, '0');
  }
  if (digits.length !== 20) return null;
  const j = digits.slice(13, 14);
  const tr = digits.slice(14, 16);
  if (j === '8' && CNJ_TR_TO_TJ[tr]) {
    return CNJ_TR_TO_TJ[tr];
  }
  if (j === '4' && Number(tr) >= 1 && Number(tr) <= 6) {
    return { acronym: `TRF${Number(tr)}`, uf: null };
  }
  if (j === '5') {
    if (tr === '00') return { acronym: 'TST', uf: null };
    if (Number(tr) >= 1 && Number(tr) <= 24) {
      return { acronym: `TRT${Number(tr)}`, uf: null };
    }
  }
  if (j === '6') {
    if (tr === '00') return { acronym: 'TSE', uf: null };
    if (CNJ_TR_TO_TJ[tr]) {
      return { acronym: `TRE-${CNJ_TR_TO_TJ[tr].uf}`, uf: CNJ_TR_TO_TJ[tr].uf };
    }
  }
  if (j === '3' && tr === '00') return { acronym: 'STJ', uf: null };
  if (j === '7' && tr === '00') return { acronym: 'STM', uf: null };
  if (j === '9') {
    if (tr === '13') return { acronym: 'TJMMG', uf: 'MG' };
    if (tr === '21') return { acronym: 'TJMRS', uf: 'RS' };
    if (tr === '26') return { acronym: 'TJMSP', uf: 'SP' };
  }
  return null;
}

function previewCourtLabel(stateRaw: string, processRaw: string): string {
  const s = stateRaw.trim().toUpperCase();
  const placeholder = isStatePlaceholder(stateRaw);
  const fromCnj = inferFromCnjPreview(processRaw);

  if (!placeholder) {
    if (/^[A-Z]{2}$/.test(s) && VALID_UFS.has(s)) {
      if (fromCnj && (fromCnj.acronym.startsWith('TRF') || fromCnj.acronym.startsWith('TRT'))) {
        return fromCnj.acronym;
      }
      return s === 'DF' ? 'TJDFT' : `TJ${s}`;
    }
    if (/\bTJ[A-Z]{2,3}\b/.test(s)) return s;
  }

  if (fromCnj) {
    return placeholder ? `${fromCnj.acronym} (via CNJ)` : fromCnj.acronym;
  }
  return placeholder ? 'Inferido pelo CNJ' : stateRaw;
}

export const UploadWorkspace: React.FC<UploadWorkspaceProps> = ({
  workbook,
  selectedSheet,
  onSelectSheet,
  onFileSelected,
  onLoadSample,
  onDownloadTemplate,
  understanding,
  isAnalyzingSheet,
  sheetError,
  mapping,
  onReanalyzeSheet,
  onStartAutomation,
  driveUser,
  driveToken,
  isSigningInDrive,
  mabkoFolder,
  onMabkoFolderResolved,
  onDriveSignIn,
  onDriveSignOut,
  onDriveAuthExpired,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const activeSheet =
    workbook && selectedSheet ? workbook.sheets[selectedSheet] : null;
  const headers = activeSheet?.headers ?? [];
  const rows = activeSheet?.rows ?? [];
  const headerRowIndex = activeSheet?.headerRowIndex ?? 0;
  const columnProfiles = activeSheet?.columnProfiles ?? [];
  const diagnostics = activeSheet?.diagnostics;

  const getSampleHint = (colName?: string): string => {
    if (!colName) return '';
    const profile = columnProfiles.find((p) => p.header === colName);
    if (!profile || profile.samples.length === 0) return '';
    return `Ex: ${profile.samples[0]}`;
  };

  const isMappingComplete = Boolean(mapping.processColumn) && rows.length > 0;

  const timeEstimate = useMemo(() => {
    if (!isMappingComplete) return null;
    return estimateBatchVerificationTimeFromRows(rows, mapping);
  }, [isMappingComplete, rows, mapping]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Automação de Consulta e Expedição de Citações
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Envie sua planilha Excel. A plataforma identifica automaticamente todas as colunas, consulta o tribunal correspondente e realiza obrigatoriamente a pesquisa no Jusbrasil e o complemento no DJe para localizar citações e partes.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onDownloadTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Baixar Modelo (.xlsx)
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Carregar Exemplo
          </button>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`bg-white dark:bg-slate-900 border rounded-lg p-6 transition-colors ${
          isDragging
            ? 'border-blue-700 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFileSelected(file);
            e.target.value = '';
          }}
        />

        {!workbook ? (
          <div className="py-10 flex flex-col items-center text-center">
            <div className="w-11 h-11 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 mb-4">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Arraste sua planilha Excel ou selecione um arquivo
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md">
              Formatos aceitos: .xlsx, .xls ou .csv. Suporta planilhas extensas (dezenas de milhares de linhas) e reconhece automaticamente processo, UF e cliente sem configuração manual.
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Selecionar Arquivo Excel
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-800 dark:text-blue-400 shrink-0">
                  <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {workbook.fileName}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{rows.length.toLocaleString('pt-BR')} linhas detectadas</span>
                    <span aria-hidden="true">·</span>
                    <span>{headers.length} colunas</span>
                    <span aria-hidden="true">·</span>
                    <span>Cabeçalho na linha {headerRowIndex + 1}</span>
                    {workbook.sheetNames.length > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{workbook.sheetNames.length} abas</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {workbook.sheetNames.length > 1 && (
                  <select
                    aria-label="Selecionar aba da planilha"
                    value={selectedSheet}
                    onChange={(e) => onSelectSheet(e.target.value)}
                    className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                  >
                    {workbook.sheetNames.map((name) => {
                      const count = workbook.sheets[name]?.rows.length ?? 0;
                      return (
                        <option key={name} value={name}>
                          Aba: {name} ({count.toLocaleString('pt-BR')} linhas)
                        </option>
                      );
                    })}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Trocar Arquivo
                </button>
              </div>
            </div>

            {diagnostics && diagnostics.hiddenRowCount > 0 && (
              <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md px-3 py-2">
                {diagnostics.hiddenRowCount.toLocaleString('pt-BR')} linhas estavam ocultas ou filtradas no Excel e foram incluídas automaticamente na leitura.
              </p>
            )}

            {rows.length > 0 &&
              rows.length <= 50 &&
              (workbook.hasPivotTables || workbook.hasExternalData) && (
                <div className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md px-3.5 py-2.5 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Este arquivo possui apenas {rows.length} linhas gravadas na grade desta aba e utiliza Tabela Dinâmica, Power Query ou conexão externa. Para processar toda a base, abra o Excel, copie os dados ou exporte a base completa como valores (.xlsx ou .csv).
                  </span>
                </div>
              )}
          </div>
        )}
      </div>

      {/* Google Drive MABKO Folder Access */}
      <GoogleDrivePanel
        user={driveUser}
        accessToken={driveToken}
        isSigningIn={isSigningInDrive}
        mabkoFolder={mabkoFolder}
        onMabkoFolderResolved={onMabkoFolderResolved}
        onSignIn={onDriveSignIn}
        onSignOut={onDriveSignOut}
        onAuthExpired={onDriveAuthExpired}
        onFileLoadedFromDrive={async (file) => {
          await onFileSelected(file);
        }}
      />

      {/* How it works strip when no workbook loaded */}
      {!workbook && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-400 mb-1.5">
              01. Leitura Autônoma da Planilha
            </p>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Reconhecimento automático de colunas
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Identifica sozinha o cabeçalho real e as colunas de número CNJ, UF/Estado, tribunal e cliente pelo conteúdo das células — sem preenchimento manual.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-400 mb-1.5">
              02. Tribunal + Jusbrasil + DJe
            </p>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Consulta completa obrigatória
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Consulta o tribunal do estado em lotes persistentes, pesquisa obrigatoriamente no Jusbrasil quando não localizado e executa o complemento DJe para publicações e partes.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-400 mb-1.5">
              03. Verificação de Citação
            </p>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Painel separado e exportação
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Separa citações expedidas, conferências necessárias, não localizados e erros, gerando uma planilha Excel final pronta para o escritório.
            </p>
          </div>
        </div>
      )}

      {/* Automatic Column Identification Summary (Read-Only, Zero Manual Input) */}
      {workbook && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles
                  className="w-4 h-4 text-blue-800 dark:text-blue-400 shrink-0"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Leitura Automática da Estrutura da Planilha
                </h2>
                {understanding && !isAnalyzingSheet && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    · Confiança {understanding.confidence}
                  </span>
                )}
              </div>
              {isAnalyzingSheet ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Identificando automaticamente as colunas de processo, estado/UF, tribunal e cliente...
                </p>
              ) : understanding ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {understanding.summary}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Colunas identificadas automaticamente a partir do padrão CNJ, siglas de UF e nomes das partes.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onReanalyzeSheet}
              disabled={isAnalyzingSheet || headers.length === 0}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isAnalyzingSheet ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Reanalisar Planilha
            </button>
          </div>

          {sheetError && (
            <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle
                  className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>
                  {sheetError} A leitura estrutural automática local já identificou as colunas da planilha.
                </span>
              </div>
              <button
                type="button"
                onClick={onReanalyzeSheet}
                disabled={isAnalyzingSheet}
                className="font-semibold text-amber-900 dark:text-amber-200 underline hover:no-underline whitespace-nowrap shrink-0"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {!isMappingComplete && !isAnalyzingSheet && (
            <div className="px-5 py-3 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Não foi possível localizar uma coluna com números de processo (padrão CNJ) nesta aba. Verifique se a planilha contém os números dos processos ou selecione outra aba acima.
              </span>
            </div>
          )}

          {understanding && understanding.notes.length > 0 && !isAnalyzingSheet && (
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
              {understanding.notes.map((note, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0"
                    aria-hidden="true"
                  />
                  {note}
                </span>
              ))}
            </div>
          )}

          {/* Read-only Auto-Detected Columns Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Coluna de Processo (CNJ)
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {mapping.processColumn || 'Não localizada'}
              </p>
              {getSampleHint(mapping.processColumn) && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                  {getSampleHint(mapping.processColumn)}
                </p>
              )}
            </div>

            <div className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Coluna de Estado (UF)
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {mapping.stateColumn || 'Inferido pelo código CNJ'}
              </p>
              {getSampleHint(mapping.stateColumn) && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {getSampleHint(mapping.stateColumn)}
                </p>
              )}
            </div>

            <div className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Coluna de Cliente / Parte
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {mapping.clientColumn || 'Não informada na planilha'}
              </p>
              {getSampleHint(mapping.clientColumn) && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {getSampleHint(mapping.clientColumn)}
                </p>
              )}
            </div>

            <div className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Coluna de Tribunal
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {mapping.courtColumn || 'Roteado via UF / CNJ'}
              </p>
              {mapping.courtColumn && getSampleHint(mapping.courtColumn) ? (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {getSampleHint(mapping.courtColumn)}
                </p>
              ) : (
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Jusbrasil + DJe obrigatórios na consulta
                </p>
              )}
            </div>
          </div>

          {/* Preview of loaded rows */}
          <div className="bg-slate-50 dark:bg-slate-950/60 px-4 py-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              Pré-visualização das linhas extraídas ({Math.min(rows.length, 100).toLocaleString('pt-BR')} de{' '}
              {rows.length.toLocaleString('pt-BR')})
            </span>
            {rows.length > 100 && (
              <span className="text-slate-500 dark:text-slate-400">
                Todas as {rows.length.toLocaleString('pt-BR')} linhas serão processadas ao iniciar
              </span>
            )}
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950">
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 w-14">Linha</th>
                  <th className="py-2.5 px-4">Processo Extraído</th>
                  <th className="py-2.5 px-4">Estado</th>
                  <th className="py-2.5 px-4">Tribunal de Destino</th>
                  <th className="py-2.5 px-4">Cliente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {rows.slice(0, 100).map((row, idx) => {
                  const proc = mapping.processColumn ? row[mapping.processColumn] : '—';
                  const st = mapping.stateColumn ? row[mapping.stateColumn] : '';
                  const rawCt = mapping.courtColumn ? row[mapping.courtColumn] : '';
                  const ct = rawCt && !isStatePlaceholder(rawCt) ? rawCt : '';
                  const cli = mapping.clientColumn ? row[mapping.clientColumn] : '—';
                  const cnjInferred = inferFromCnjPreview(proc);
                  const stDisplay =
                    isStatePlaceholder(st) && cnjInferred?.uf
                      ? `${st || '—'} → ${cnjInferred.uf}`
                      : st || (cnjInferred?.uf ?? '—');
                  return (
                    <tr
                      key={idx}
                      className="h-10 hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {proc || '—'}
                      </td>
                      <td className="px-4 text-slate-700 dark:text-slate-300">
                        {stDisplay}
                      </td>
                      <td className="px-4 text-slate-700 dark:text-slate-300 font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          <ArrowRight
                            className="w-3 h-3 text-slate-400 dark:text-slate-500"
                            aria-hidden="true"
                          />
                          {ct || previewCourtLabel(st, proc)}
                        </span>
                      </td>
                      <td className="px-4 text-slate-900 dark:text-slate-100">
                        {cli || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pre-Run Time Estimation Breakdown */}
          {timeEstimate && timeEstimate.validCnjRows > 0 && (
            <div className="px-5 py-4 bg-white dark:bg-slate-900 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock
                    className="w-4 h-4 text-blue-800 dark:text-blue-400 shrink-0"
                    aria-hidden="true"
                  />
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Cálculo Estimado de Tempo para Verificação de Andamentos
                  </h3>
                </div>
                <span className="text-sm font-semibold font-mono tabular-nums text-blue-800 dark:text-blue-400">
                  {timeEstimate.formattedRange}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <span>
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {timeEstimate.validCnjRows.toLocaleString('pt-BR')}
                  </strong>{' '}
                  processos CNJ válidos
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {timeEstimate.totalBatches.toLocaleString('pt-BR')}
                  </strong>{' '}
                  lotes DataJud (até 12/lote, 2 simultâneos)
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {timeEstimate.uniqueCourts}
                  </strong>{' '}
                  {timeEstimate.uniqueCourts === 1 ? 'tribunal identificado' : 'tribunais identificados'}
                </span>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                O limite inferior considera localização direta no DataJud; o superior inclui o complemento obrigatório no Jusbrasil e DJe quando não localizado na API do tribunal.
                {timeEstimate.heavyShardCourts.length > 0 && (
                  <>
                    {' '}
                    Tribunais de grande acervo detectados ({timeEstimate.heavyShardCourts.join(', ')}) contam com espera estendida de 90s e fracionamento automático caso algum shard do CNJ falhe.
                  </>
                )}
              </p>
            </div>
          )}

          {/* Action Footer */}
          <div className="p-5 bg-slate-50 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              Pronto para processar{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {rows.length.toLocaleString('pt-BR')}
              </strong>{' '}
              {rows.length === 1 ? 'linha' : 'linhas'} nos tribunais com execução contínua no servidor (mesmo se a tela desligar).
            </p>
            <button
              type="button"
              disabled={!isMappingComplete || isAnalyzingSheet}
              onClick={onStartAutomation}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              Iniciar Consulta nos Tribunais
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

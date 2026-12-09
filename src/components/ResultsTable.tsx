import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  MinusCircle,
  XCircle,
  Loader2,
  Clock,
  Search,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  Filter,
  RotateCcw,
  Download,
} from 'lucide-react';
import type {
  AttributionFilterKey,
  CitationStatus,
  ProcessRowResult,
  SourceFilterKey,
  StatusFilterKey,
} from '../types';

interface ResultsTableProps {
  results: ProcessRowResult[];
  statusFilter: StatusFilterKey;
  onStatusFilterChange: (next: StatusFilterKey) => void;
  selectedRowIndex: number | null;
  onSelectRow: (row: ProcessRowResult) => void;
  onExportFiltered: (filteredRows: ProcessRowResult[]) => void;
  onGoToUpload: () => void;
}

const PAGE_SIZE = 100;

export function renderStatusLabel(status: CitationStatus): React.ReactNode {
  switch (status) {
    case 'EXPEDIDA':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Citação Expedida
        </span>
      );
    case 'CONFERENCIA_NECESSARIA':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Conferir Autos
        </span>
      );
    case 'NAO_LOCALIZADA':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Sem Expedição
        </span>
      );
    case 'PROCESSO_NAO_ENCONTRADO':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Não Localizado
        </span>
      );
    case 'ERRO_CONSULTA':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Erro / Indisponível
        </span>
      );
    case 'CONSULTANDO':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 dark:text-blue-400 whitespace-nowrap">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          Consultando tribunal
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Na fila
        </span>
      );
  }
}

export const ResultsTable: React.FC<ResultsTableProps> = ({
  results,
  statusFilter,
  onStatusFilterChange,
  selectedRowIndex,
  onSelectRow,
  onExportFiltered,
  onGoToUpload,
}) => {
  const [search, setSearch] = useState('');
  const [ufFilter, setUfFilter] = useState<string>('TODOS');
  const [courtFilter, setCourtFilter] = useState<string>('TODOS');
  const [sourceFilter, setSourceFilter] = useState<SourceFilterKey>('TODOS');
  const [attributionFilter, setAttributionFilter] =
    useState<AttributionFilterKey>('TODOS');
  const [page, setPage] = useState(1);

  const { counts, ufOptions, courtOptions, sourceCounts } = useMemo(() => {
    let expedida = 0;
    let conferencia = 0;
    let naoLocalizada = 0;
    let naoEncontrados = 0;
    let erros = 0;
    let datajud = 0;
    let jusbrasil = 0;
    let dje = 0;

    const ufMap = new Map<string, number>();
    const courtMap = new Map<string, number>();

    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const s = r.status;
      if (s === 'EXPEDIDA') expedida++;
      else if (s === 'CONFERENCIA_NECESSARIA') conferencia++;
      else if (s === 'NAO_LOCALIZADA') naoLocalizada++;
      else if (s === 'PROCESSO_NAO_ENCONTRADO') naoEncontrados++;
      else if (s === 'ERRO_CONSULTA') erros++;

      const uf = (r.resolvedCourt?.uf || r.stateInput || '').trim();
      if (uf && uf.length <= 16) {
        ufMap.set(uf, (ufMap.get(uf) ?? 0) + 1);
      }

      const court = r.resolvedCourt?.acronym;
      if (court) {
        courtMap.set(court, (courtMap.get(court) ?? 0) + 1);
      }

      const srcLower = (r.dataSource || '').toLowerCase();
      if (srcLower.includes('datajud') && !srcLower.includes('indispon')) {
        datajud++;
      }
      if (
        srcLower.includes('jusbrasil') &&
        !srcLower.includes('sem registro')
      ) {
        jusbrasil++;
      }
      if (srcLower.includes('dje')) {
        dje++;
      }
    }

    const sortedUfs = Array.from(ufMap.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
    const sortedCourts = Array.from(courtMap.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );

    return {
      counts: {
        TODOS: results.length,
        EXPEDIDA: expedida,
        CONFERENCIA: conferencia,
        NAO_LOCALIZADA: naoLocalizada,
        NAO_ENCONTRADOS: naoEncontrados,
        ERROS: erros,
      },
      ufOptions: sortedUfs,
      courtOptions: sortedCourts,
      sourceCounts: { datajud, jusbrasil, dje },
    };
  }, [results]);

  const hasActiveFilters =
    statusFilter !== 'TODOS' ||
    ufFilter !== 'TODOS' ||
    courtFilter !== 'TODOS' ||
    sourceFilter !== 'TODOS' ||
    attributionFilter !== 'TODOS' ||
    search.trim().length > 0;

  const handleResetFilters = () => {
    onStatusFilterChange('TODOS');
    setUfFilter('TODOS');
    setCourtFilter('TODOS');
    setSourceFilter('TODOS');
    setAttributionFilter('TODOS');
    setSearch('');
  };

  const filteredResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((row) => {
      if (statusFilter === 'EXPEDIDA' && row.status !== 'EXPEDIDA') return false;
      if (
        statusFilter === 'CONFERENCIA' &&
        row.status !== 'CONFERENCIA_NECESSARIA'
      ) {
        return false;
      }
      if (statusFilter === 'NAO_LOCALIZADA' && row.status !== 'NAO_LOCALIZADA') {
        return false;
      }
      if (
        statusFilter === 'NAO_ENCONTRADOS' &&
        row.status !== 'PROCESSO_NAO_ENCONTRADO'
      ) {
        return false;
      }
      if (statusFilter === 'ERROS' && row.status !== 'ERRO_CONSULTA') {
        return false;
      }

      if (ufFilter !== 'TODOS') {
        const rowUf = (row.resolvedCourt?.uf || row.stateInput || '').trim();
        if (rowUf !== ufFilter) return false;
      }

      if (courtFilter !== 'TODOS') {
        if (row.resolvedCourt?.acronym !== courtFilter) return false;
      }

      if (sourceFilter !== 'TODOS') {
        const srcLower = (row.dataSource || '').toLowerCase();
        if (
          sourceFilter === 'DATAJUD' &&
          (!srcLower.includes('datajud') || srcLower.includes('indispon'))
        ) {
          return false;
        }
        if (
          sourceFilter === 'JUSBRASIL' &&
          (!srcLower.includes('jusbrasil') || srcLower.includes('sem registro'))
        ) {
          return false;
        }
        if (sourceFilter === 'DJE' && !srcLower.includes('dje')) {
          return false;
        }
      }

      if (
        attributionFilter !== 'TODOS' &&
        row.clientAttribution !== attributionFilter
      ) {
        return false;
      }

      if (!q) return true;
      return (
        row.processNumberFormatted.toLowerCase().includes(q) ||
        row.processNumberInput.toLowerCase().includes(q) ||
        row.clientName.toLowerCase().includes(q) ||
        row.stateInput.toLowerCase().includes(q) ||
        (row.resolvedCourt?.acronym.toLowerCase().includes(q) ?? false) ||
        (row.citationType?.toLowerCase().includes(q) ?? false) ||
        row.explanation.toLowerCase().includes(q)
      );
    });
  }, [
    results,
    statusFilter,
    ufFilter,
    courtFilter,
    sourceFilter,
    attributionFilter,
    search,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredResults.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [
    statusFilter,
    ufFilter,
    courtFilter,
    sourceFilter,
    attributionFilter,
    search,
  ]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageSlice = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredResults.slice(start, start + PAGE_SIZE);
  }, [filteredResults, page]);

  if (results.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Nenhuma consulta executada ainda
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Importe uma planilha Excel para que a plataforma identifique automaticamente as colunas de processo, estado e cliente e consulte os tribunais e o Jusbrasil.
        </p>
        <button
          type="button"
          onClick={onGoToUpload}
          className="mt-5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 transition-colors whitespace-nowrap"
        >
          Ir para Importação de Planilha
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      {/* Row 1: Status Tabs + Search Input */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
          role="tablist"
          aria-label="Filtrar por status da citação"
        >
          {(
            [
              { key: 'TODOS', label: 'Todos' },
              { key: 'EXPEDIDA', label: 'Expedidas' },
              { key: 'CONFERENCIA', label: 'Conferências' },
              { key: 'NAO_LOCALIZADA', label: 'Sem Expedição' },
              { key: 'NAO_ENCONTRADOS', label: 'Não Localizados' },
              { key: 'ERROS', label: 'Erros' },
            ] as Array<{ key: StatusFilterKey; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              onClick={() => onStatusFilterChange(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                statusFilter === tab.key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label} ({counts[tab.key].toLocaleString('pt-BR')})
            </button>
          ))}
        </div>

        <div className="relative w-full xl:w-80 shrink-0">
          <Search
            className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar processo, cliente, tribunal ou análise..."
            aria-label="Buscar processo, cliente, tribunal ou análise"
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-700"
          />
        </div>
      </div>

      {/* Row 2: Multi-Criteria Panel Filters (UF, Tribunal, Fonte, Vínculo, Exportar Filtrados) */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            <Filter className="w-3.5 h-3.5" aria-hidden="true" />
            Filtros do painel:
          </span>

          <select
            aria-label="Filtrar por Estado ou UF"
            value={ufFilter}
            onChange={(e) => setUfFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-700"
          >
            <option value="TODOS">Estado / UF: Todos</option>
            {ufOptions.map(([uf, count]) => (
              <option key={uf} value={uf}>
                {uf} ({count.toLocaleString('pt-BR')})
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por Tribunal"
            value={courtFilter}
            onChange={(e) => setCourtFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-700"
          >
            <option value="TODOS">Tribunal: Todos</option>
            {courtOptions.map(([acronym, count]) => (
              <option key={acronym} value={acronym}>
                {acronym} ({count.toLocaleString('pt-BR')})
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por fonte da consulta"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as SourceFilterKey)}
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-700"
          >
            <option value="TODOS">Fonte: Todas</option>
            <option value="DATAJUD">
              DataJud / Tribunal ({sourceCounts.datajud.toLocaleString('pt-BR')})
            </option>
            <option value="JUSBRASIL">
              Jusbrasil ({sourceCounts.jusbrasil.toLocaleString('pt-BR')})
            </option>
            <option value="DJE">
              Busca DJe / Web ({sourceCounts.dje.toLocaleString('pt-BR')})
            </option>
          </select>

          <select
            aria-label="Filtrar por vínculo com o cliente"
            value={attributionFilter}
            onChange={(e) =>
              setAttributionFilter(e.target.value as AttributionFilterKey)
            }
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-700"
          >
            <option value="TODOS">Vínculo Cliente: Todos</option>
            <option value="CONFIRMADA_NA_FONTE">Confirmado na fonte</option>
            <option value="POSSIVEL_DESTINATARIO_OCULTO_LGPD">
              Destinatário oculto (LGPD)
            </option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Limpar Filtros
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
          {hasActiveFilters && (
            <span className="text-slate-600 dark:text-slate-400">
              Exibindo{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {filteredResults.length.toLocaleString('pt-BR')}
              </strong>{' '}
              de {results.length.toLocaleString('pt-BR')}
            </span>
          )}
          {hasActiveFilters && filteredResults.length > 0 && (
            <button
              type="button"
              onClick={() => onExportFiltered(filteredResults)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Exportar Filtrados ({filteredResults.length.toLocaleString('pt-BR')})
            </button>
          )}
        </div>
      </div>

      {/* High-Density Data Grid */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
              <th className="py-2.5 px-3 w-14 text-right">#</th>
              <th className="py-2.5 px-3">Nº do Processo (CNJ)</th>
              <th className="py-2.5 px-3">Estado / Tribunal</th>
              <th className="py-2.5 px-3">Cliente</th>
              <th className="py-2.5 px-3">Status da Citação</th>
              <th className="py-2.5 px-3">Data / Modalidade</th>
              <th className="py-2.5 px-3">Retorno da Análise</th>
              <th className="py-2.5 px-3 w-20 text-right">Autos</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {pageSlice.map((row) => {
              const isSelected = selectedRowIndex === row.rowIndex;
              return (
                <tr
                  key={row.rowIndex}
                  onClick={() => onSelectRow(row)}
                  className={`h-11 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-blue-50/70 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <td className="px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {row.rowIndex + 1}
                  </td>
                  <td className="px-3 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {row.processNumberFormatted}
                  </td>
                  <td className="px-3 whitespace-nowrap">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {row.resolvedCourt?.acronym ?? '—'}
                    </span>
                    {(() => {
                      const rawState = (row.stateInput || '').trim();
                      const normState = rawState
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '')
                        .toLowerCase();
                      const isPlaceholder =
                        !rawState ||
                        normState.includes('nao localiz') ||
                        normState.includes('nao encontrad') ||
                        normState.includes('nao informad') ||
                        normState === 'n/a' ||
                        normState === '-';
                      const displayState =
                        isPlaceholder && row.resolvedCourt?.uf
                          ? `${row.resolvedCourt.uf} (via CNJ)`
                          : rawState;
                      return displayState ? (
                        <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                          · {displayState}
                        </span>
                      ) : null;
                    })()}
                  </td>
                  <td
                    className="px-3 text-slate-900 dark:text-slate-100 max-w-[200px] truncate"
                    title={row.clientName}
                  >
                    {row.clientName || '—'}
                  </td>
                  <td className="px-3">{renderStatusLabel(row.status)}</td>
                  <td className="px-3 whitespace-nowrap">
                    {row.citationDate || row.citationType ? (
                      <div className="text-slate-700 dark:text-slate-300">
                        {row.citationDate && (
                          <span className="font-mono tabular-nums mr-1.5">
                            {row.citationDate}
                          </span>
                        )}
                        {row.citationType && (
                          <span className="text-slate-500 dark:text-slate-400">
                            · {row.citationType}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-600">—</span>
                    )}
                  </td>
                  <td
                    className="px-3 text-slate-600 dark:text-slate-400 max-w-[280px] truncate"
                    title={row.explanation}
                  >
                    {row.explanation || 'Aguardando execução na fila...'}
                  </td>
                  <td
                    className="px-3 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center justify-end gap-2">
                      {row.resolvedCourt?.portalUrl && (
                        <a
                          href={row.resolvedCourt.portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Abrir portal público do ${row.resolvedCourt.acronym}`}
                          aria-label={`Abrir portal público do ${row.resolvedCourt.acronym}`}
                          className="p-1 text-slate-500 dark:text-slate-400 hover:text-blue-800 dark:hover:text-blue-400 rounded"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectRow(row)}
                        aria-label="Ver detalhes do processo"
                        className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}

            {filteredResults.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                >
                  Nenhum processo corresponde aos filtros aplicados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar (supports 30,000+ rows smoothly) */}
      {filteredResults.length > PAGE_SIZE && (
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          <span>
            Mostrando {((page - 1) * PAGE_SIZE + 1).toLocaleString('pt-BR')}–
            {Math.min(page * PAGE_SIZE, filteredResults.length).toLocaleString('pt-BR')} de{' '}
            {filteredResults.length.toLocaleString('pt-BR')} registros
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Anterior
            </button>
            <span className="font-mono px-1">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              Próxima
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo } from 'react';
import { Play, Pause, RotateCcw, Download, UploadCloud } from 'lucide-react';
import type { ProcessRowResult, StatusFilterKey } from '../types';
import { estimateRemainingTimeFromResults } from '../utils/timeEstimate';

interface BatchProgressStripProps {
  results: ProcessRowResult[];
  isRunning: boolean;
  isPaused: boolean;
  activeStatusFilter: StatusFilterKey;
  onSelectStatusFilter: (filter: StatusFilterKey) => void;
  onStartOrResume: () => void;
  onPause: () => void;
  onRetryFailed: () => void;
  onExport: () => void;
  onSaveToDrive?: () => void;
  driveFolderName?: string;
}

export const BatchProgressStrip: React.FC<BatchProgressStripProps> = ({
  results,
  isRunning,
  isPaused,
  activeStatusFilter,
  onSelectStatusFilter,
  onStartOrResume,
  onPause,
  onRetryFailed,
  onExport,
  onSaveToDrive,
  driveFolderName = 'MABKO',
}) => {
  const total = results.length;
  const completed = results.filter(
    (r) => r.status !== 'AGUARDANDO' && r.status !== 'CONSULTANDO'
  ).length;
  const issuedCount = results.filter((r) => r.status === 'EXPEDIDA').length;
  const reviewCount = results.filter(
    (r) => r.status === 'CONFERENCIA_NECESSARIA'
  ).length;
  const notFoundCount = results.filter(
    (r) => r.status === 'PROCESSO_NAO_ENCONTRADO'
  ).length;
  const errorCount = results.filter((r) => r.status === 'ERRO_CONSULTA').length;
  const pendingCount = results.filter(
    (r) => r.status === 'AGUARDANDO' || r.status === 'CONSULTANDO'
  ).length;

  const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;

  const remainingEstimate = useMemo(() => {
    if (pendingCount === 0) return null;
    return estimateRemainingTimeFromResults(results);
  }, [pendingCount, results]);

  const toggleStatus = (target: StatusFilterKey) => {
    if (total === 0) return;
    if (target === 'TODOS') {
      onSelectStatusFilter('TODOS');
      return;
    }
    onSelectStatusFilter(activeStatusFilter === target ? 'TODOS' : target);
  };

  return (
    <div className="space-y-4">
      {/* 6-column interactive KPI filter strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleStatus('TODOS')}
          disabled={total === 0}
          aria-pressed={activeStatusFilter === 'TODOS'}
          className={`p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
            activeStatusFilter === 'TODOS' && total > 0
              ? 'bg-slate-50 dark:bg-slate-800/70'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          } disabled:cursor-default`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total na Planilha
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {total.toLocaleString('pt-BR')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleStatus('TODOS')}
          disabled={total === 0}
          className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 disabled:cursor-default"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Consultados
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              {completed.toLocaleString('pt-BR')}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              ({progressPct}%)
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleStatus('EXPEDIDA')}
          disabled={total === 0}
          aria-pressed={activeStatusFilter === 'EXPEDIDA'}
          title="Filtrar apenas Citações Expedidas"
          className={`p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
            activeStatusFilter === 'EXPEDIDA'
              ? 'bg-emerald-50/80 dark:bg-emerald-950/40 ring-1 ring-inset ring-emerald-700/40 dark:ring-emerald-400/40'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          } disabled:cursor-default`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Citações Expedidas
          </p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
            {issuedCount.toLocaleString('pt-BR')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleStatus('CONFERENCIA')}
          disabled={total === 0}
          aria-pressed={activeStatusFilter === 'CONFERENCIA'}
          title="Filtrar apenas Conferências Necessárias"
          className={`p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
            activeStatusFilter === 'CONFERENCIA'
              ? 'bg-amber-50/80 dark:bg-amber-950/40 ring-1 ring-inset ring-amber-700/40 dark:ring-amber-400/40'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          } disabled:cursor-default`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Conferências
          </p>
          <p className="mt-1 text-2xl font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
            {reviewCount.toLocaleString('pt-BR')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleStatus('NAO_ENCONTRADOS')}
          disabled={total === 0}
          aria-pressed={activeStatusFilter === 'NAO_ENCONTRADOS'}
          title="Filtrar apenas Processos Não Localizados"
          className={`p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
            activeStatusFilter === 'NAO_ENCONTRADOS'
              ? 'bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-inset ring-blue-700/40 dark:ring-blue-400/40'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          } disabled:cursor-default`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Não Localizados
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-700 dark:text-slate-300 font-mono tabular-nums">
            {notFoundCount.toLocaleString('pt-BR')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleStatus('ERROS')}
          disabled={total === 0}
          aria-pressed={activeStatusFilter === 'ERROS'}
          title="Filtrar apenas Erros / Não Concluídos"
          className={`p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
            activeStatusFilter === 'ERROS'
              ? 'bg-red-50/80 dark:bg-red-950/40 ring-1 ring-inset ring-red-700/40 dark:ring-red-400/40'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          } disabled:cursor-default`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Erros / Fila
          </p>
          <p className="mt-1 text-2xl font-semibold text-red-700 dark:text-red-400 font-mono tabular-nums">
            {errorCount.toLocaleString('pt-BR')}
          </p>
        </button>
      </div>

      {/* Progress & Action Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {isRunning && !isPaused
                ? 'Processando em segundo plano no servidor — continua ativo mesmo se a tela desligar ou o navegador fechar.'
                : isPaused
                  ? 'Automação pausada pelo usuário (progresso salvo)'
                  : pendingCount === 0 && total > 0
                    ? 'Avaliação concluída — utilize os cartões ou filtros abaixo para segmentar os processos'
                    : 'Pronto para iniciar consultas'}
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {completed.toLocaleString('pt-BR')} / {total.toLocaleString('pt-BR')}
              {remainingEstimate && pendingCount > 0
                ? ` · Restante: ${remainingEstimate.formattedRange}`
                : ''}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
            <div
              className="h-full bg-blue-800 dark:bg-blue-500 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isRunning && !isPaused ? (
            <button
              type="button"
              onClick={onPause}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              Pausar
            </button>
          ) : (
            pendingCount > 0 && (
              <button
                type="button"
                onClick={onStartOrResume}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {isPaused ? 'Retomar Fila' : 'Iniciar Consultas'}
              </button>
            )
          )}

          {errorCount > 0 && !isRunning && (
            <button
              type="button"
              onClick={onRetryFailed}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reprocessar Erros ({errorCount.toLocaleString('pt-BR')})
            </button>
          )}

          {completed > 0 && onSaveToDrive && (
            <button
              type="button"
              onClick={onSaveToDrive}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
              Salvar em {driveFolderName}
            </button>
          )}

          {completed > 0 && (
            <button
              type="button"
              onClick={onExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 rounded-md hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Exportar Todos (.xlsx)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

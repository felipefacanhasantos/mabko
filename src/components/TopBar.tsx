import React from 'react';
import { Upload, Download } from 'lucide-react';

export type AppView = 'upload' | 'results' | 'courts';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  hasResults: boolean;
  onTriggerImport: () => void;
  onExportResults: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onNavigate,
  hasResults,
  onTriggerImport,
  onExportResults,
}) => {
  return (
    <header className="h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-8 shrink-0">
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('upload');
        }}
        className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
      >
        JurisLote
      </a>

      <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
            activeView === 'upload'
              ? 'border-blue-700 dark:border-blue-400 text-slate-900 dark:text-slate-100'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          Planilha e Mapeamento
        </button>
        <button
          type="button"
          onClick={() => onNavigate('results')}
          className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
            activeView === 'results'
              ? 'border-blue-700 dark:border-blue-400 text-slate-900 dark:text-slate-100'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          Resultados da Consulta
        </button>
        <button
          type="button"
          onClick={() => onNavigate('courts')}
          className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
            activeView === 'courts'
              ? 'border-blue-700 dark:border-blue-400 text-slate-900 dark:text-slate-100'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          Tribunais Integrados
        </button>
      </nav>

      <div className="flex items-center gap-3 shrink-0">
        {activeView === 'results' && hasResults ? (
          <button
            type="button"
            onClick={onExportResults}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Exportar Excel
          </button>
        ) : (
          <button
            type="button"
            onClick={onTriggerImport}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Importar Planilha
          </button>
        )}
      </div>
    </header>
  );
};

import React, { useEffect, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import type { CourtInfo } from '../types';

export const CourtsDirectoryView: React.FC = () => {
  const [courts, setCourts] = useState<CourtInfo[]>([]);
  const [branchFilter, setBranchFilter] = useState<
    'TODOS' | 'Estadual' | 'Federal' | 'Trabalho' | 'Eleitoral' | 'Militar' | 'Superior'
  >('TODOS');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/courts')
      .then((res) => res.json())
      .then((data: { courts?: CourtInfo[] }) => {
        if (active && Array.isArray(data.courts)) {
          setCourts(data.courts);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = courts.filter((c) => {
    if (branchFilter !== 'TODOS' && c.branch !== branchFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.acronym.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.uf.toLowerCase().includes(q) ||
      c.cnjCode.includes(q)
    );
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Tribunais Integrados ao Roteamento
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          Ao ler cada linha da planilha, o motor identifica o estado ou o código CNJ e direciona a consulta para o respectivo endpoint oficial na API Pública DataJud/CNJ.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(
              ['TODOS', 'Estadual', 'Federal', 'Trabalho', 'Eleitoral', 'Militar', 'Superior'] as const
            ).map((branch) => (
              <button
                key={branch}
                type="button"
                onClick={() => setBranchFilter(branch)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  branchFilter === branch
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {branch === 'TODOS' ? 'Todos' : branch}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar por UF, sigla ou código..."
              aria-label="Filtrar tribunais"
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4">Sigla</th>
                <th className="py-2.5 px-4">Tribunal</th>
                <th className="py-2.5 px-4">UF / Região</th>
                <th className="py-2.5 px-4">Ramo</th>
                <th className="py-2.5 px-4">Código CNJ</th>
                <th className="py-2.5 px-4">Endpoint DataJud</th>
                <th className="py-2.5 px-4 text-right">Portal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    Carregando diretório de tribunais...
                  </td>
                </tr>
              ) : (
                filtered.map((court) => (
                  <tr
                    key={court.alias}
                    className="h-10 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {court.acronym}
                    </td>
                    <td className="px-4 text-slate-800 dark:text-slate-200">
                      {court.name}
                    </td>
                    <td className="px-4 text-slate-600 dark:text-slate-400">
                      {court.uf}
                    </td>
                    <td className="px-4 text-slate-600 dark:text-slate-400">
                      {court.branch}
                    </td>
                    <td className="px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {court.cnjCode}
                    </td>
                    <td className="px-4 font-mono text-slate-500 dark:text-slate-400">
                      api_publica_{court.alias}
                    </td>
                    <td className="px-4 text-right">
                      <a
                        href={court.portalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-800 dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        Acessar
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

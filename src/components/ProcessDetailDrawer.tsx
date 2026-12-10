import React, { useEffect, useState } from 'react';
import { X, ExternalLink, AlertTriangle, FileText, Copy, Check } from 'lucide-react';
import type { ProcessRowResult } from '../types';
import { renderStatusLabel } from './ResultsTable';

interface ProcessDetailDrawerProps {
  row: ProcessRowResult | null;
  onClose: () => void;
}

const ATTRIBUTION_TEXT: Record<string, string> = {
  CONFIRMADA_NA_FONTE:
    'Nome do cliente localizado explicitamente na fonte pública analisada.',
  POSSIVEL_DESTINATARIO_OCULTO_LGPD:
    'A API pública do DataJud (CNJ) registra a expedição do ato, mas oculta o nome do destinatário por diretriz da LGPD/Resolução CNJ 121. Recomenda-se validar o mandado/carta no portal do tribunal.',
  NAO_APLICAVEL: 'Sem expedição de citação identificada para atribuição.',
};

function formatDateBr(iso: string | null): string {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return iso;
}

export const ProcessDetailDrawer: React.FC<ProcessDetailDrawerProps> = ({
  row,
  onClose,
}) => {
  const [copiedCnj, setCopiedCnj] = useState(false);

  useEffect(() => {
    setCopiedCnj(false);
  }, [row?.rowIndex]);

  if (!row) return null;

  const hasValidCnj = Boolean(row.processNumberFormatted && row.processNumberFormatted !== '—');

  const handleCopyCnj = () => {
    if (!hasValidCnj) return;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(row.processNumberFormatted).catch(() => {});
    }
    setCopiedCnj(true);
    window.setTimeout(() => setCopiedCnj(false), 2200);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 dark:bg-slate-950/70"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-xl bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        aria-label="Detalhes da consulta processual"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Linha {row.rowIndex + 1} · {row.resolvedCourt?.acronym ?? 'Tribunal não identificado'}
            </p>
            <h2 className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums truncate">
              {row.processNumberFormatted}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
              Cliente:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {row.clientName || 'Não informado'}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel de detalhes"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          {/* Warning if state vs CNJ diverges */}
          {row.resolvedCourt?.mismatchWarning && (
            <div className="px-6 py-3 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
              <AlertTriangle
                className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{row.resolvedCourt.mismatchWarning}</span>
            </div>
          )}

          {/* Citation Verdict */}
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Resultado sobre Expedição de Citação
              </h3>
              {renderStatusLabel(row.status)}
            </div>

            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {row.explanation || 'Processo ainda aguardando consulta.'}
            </p>

            <div className="grid grid-cols-2 gap-4 pt-2 text-xs">
              <div>
                <span className="block text-slate-500 dark:text-slate-400">
                  Data da Citação
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                  {formatDateBr(row.citationDate)}
                </span>
              </div>
              <div>
                <span className="block text-slate-500 dark:text-slate-400">
                  Modalidade
                </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {row.citationType || '—'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="block text-slate-500 dark:text-slate-400">
                  Vínculo com o Cliente
                </span>
                <span className="text-slate-800 dark:text-slate-200">
                  {ATTRIBUTION_TEXT[row.clientAttribution] ?? row.clientAttribution}
                </span>
              </div>
              <div className="col-span-2">
                <span className="block text-slate-500 dark:text-slate-400">
                  Fonte Consultada
                </span>
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {row.dataSource || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Court Metadata */}
          {row.processMetadata && (
            <div className="p-6 space-y-3">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Metadados do Processo ({row.resolvedCourt?.acronym})
              </h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    Classe Processual
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {row.processMetadata.classe || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    Órgão Julgador
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {row.processMetadata.orgaoJulgador || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    Ajuizamento
                  </dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatDateBr(row.processMetadata.dataAjuizamento)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    Sistema / Grau
                  </dt>
                  <dd className="text-slate-900 dark:text-slate-100">
                    {[row.processMetadata.sistema, row.processMetadata.grau]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </dd>
                </div>
                {row.processMetadata.assuntos.length > 0 && (
                  <div className="col-span-2">
                    <dt className="text-slate-500 dark:text-slate-400">Assuntos</dt>
                    <dd className="text-slate-900 dark:text-slate-100">
                      {row.processMetadata.assuntos.join(' · ')}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {/* Grounding Web Sources (Jusbrasil / DJe fallback) */}
          {row.groundingSources.length > 0 && (
            <div className="p-6 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Fontes no Jusbrasil e Diários Públicos
              </h3>
              <ul className="space-y-2 text-xs">
                {row.groundingSources.map((src, idx) => (
                  <li key={idx}>
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-blue-800 dark:text-blue-400 hover:underline break-all"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{src.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Movements Timeline */}
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Movimentações Processuais Recentes
              </h3>
              {row.processMetadata && (
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {row.relevantMovements.length} de {row.processMetadata.totalMovements}
                </span>
              )}
            </div>

            {row.relevantMovements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhuma movimentação pública retornada na API do tribunal para este processo.
              </p>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-200 dark:divide-slate-800">
                {row.relevantMovements.map((mov, idx) => (
                  <div
                    key={idx}
                    className={`p-3 text-xs ${
                      mov.isCitationRelated
                        ? 'bg-amber-50/70 dark:bg-amber-950/30'
                        : 'bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                        {mov.isCitationRelated && (
                          <FileText
                            className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {mov.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {formatDateBr(mov.date)}
                      </span>
                    </div>
                    {(mov.complement || mov.code) && (
                      <p className="mt-1 text-slate-600 dark:text-slate-400">
                        {mov.code ? `Cód. TPU ${mov.code}` : ''}
                        {mov.code && mov.complement ? ' · ' : ''}
                        {mov.complement ?? ''}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              Conferência direta nos portais e com extensão Loy Trust
            </span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {hasValidCnj && (
                <button
                  type="button"
                  onClick={handleCopyCnj}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedCnj ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {copiedCnj ? 'CNJ Copiado' : 'Copiar CNJ'}
                </button>
              )}
              {hasValidCnj && (
                <a
                  href={`https://www.jusbrasil.com.br/consulta-processual/busca?q=${encodeURIComponent(row.processNumberFormatted)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Abrir Jusbrasil
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
              {row.resolvedCourt?.portalUrl && (
                <a
                  href={row.resolvedCourt.portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleCopyCnj}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0"
                >
                  Abrir {row.resolvedCourt.acronym}
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};

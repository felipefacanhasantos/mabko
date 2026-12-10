import React, { useCallback, useEffect, useState } from 'react';
import {
  FolderOpen,
  FileSpreadsheet,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  LogOut,
  AlertCircle,
  Loader2,
  X,
  UploadCloud,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  downloadDriveSpreadsheetAsFile,
  DriveAuthExpiredError,
  findFolderByName,
  listDriveFolderContents,
  type DriveItem,
} from '../utils/googleDrive';

export const GoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled, label = 'Entrar com o Google' }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="inline-flex items-center justify-center gap-3 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
  >
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
    <span>{label}</span>
  </button>
);

interface GoogleDrivePanelProps {
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  mabkoFolder: DriveItem | null;
  onMabkoFolderResolved: (folder: DriveItem | null) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
  onFileLoadedFromDrive: (file: File) => Promise<void>;
}

function formatIsoDate(iso?: string): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export const GoogleDrivePanel: React.FC<GoogleDrivePanelProps> = ({
  user,
  accessToken,
  isSigningIn,
  mabkoFolder,
  onMabkoFolderResolved,
  onSignIn,
  onSignOut,
  onAuthExpired,
  onFileLoadedFromDrive,
}) => {
  const [breadcrumbs, setBreadcrumbs] = useState<DriveItem[]>([]);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFolder = useCallback(
    async (token: string, targetFolder: DriveItem, stack: DriveItem[]) => {
      setIsLoading(true);
      setError(null);
      try {
        const contents = await listDriveFolderContents(token, targetFolder.id);
        setBreadcrumbs(stack);
        setItems(contents);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          onAuthExpired();
          setError(err.message);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Falha ao carregar arquivos da pasta no Google Drive.'
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [onAuthExpired]
  );

  const initializeMabko = useCallback(
    async (token: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const found = await findFolderByName(token, 'MABKO');
        onMabkoFolderResolved(found);
        if (!found) {
          setBreadcrumbs([]);
          setItems([]);
          setError(
            'Nenhuma pasta chamada "MABKO" foi localizada nesta conta do Google Drive. Verifique se a pasta existe ou está compartilhada com este usuário.'
          );
          return;
        }
        await loadFolder(token, found, [found]);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          onAuthExpired();
          setError(err.message);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Falha ao conectar à pasta MABKO no Google Drive.'
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [loadFolder, onAuthExpired, onMabkoFolderResolved]
  );

  useEffect(() => {
    if (accessToken) {
      void initializeMabko(accessToken);
    } else {
      setBreadcrumbs([]);
      setItems([]);
      onMabkoFolderResolved(null);
    }
  }, [accessToken, initializeMabko, onMabkoFolderResolved]);

  const handleOpenSubfolder = async (folder: DriveItem) => {
    if (!accessToken) return;
    await loadFolder(accessToken, folder, [...breadcrumbs, folder]);
  };

  const handleBreadcrumbClick = async (idx: number) => {
    if (!accessToken) return;
    const target = breadcrumbs[idx];
    if (!target) return;
    await loadFolder(accessToken, target, breadcrumbs.slice(0, idx + 1));
  };

  const handleImportDriveFile = async (item: DriveItem) => {
    if (!accessToken) return;
    setLoadingFileId(item.id);
    setError(null);
    try {
      const file = await downloadDriveSpreadsheetAsFile(accessToken, item);
      await onFileLoadedFromDrive(file);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onAuthExpired();
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível importar esta planilha do Google Drive.'
        );
      }
    } finally {
      setLoadingFileId(null);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
      <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-blue-800 dark:text-blue-400 shrink-0">
            <FolderOpen className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Google Drive · Pasta MABKO
            </h2>
            {accessToken && user ? (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                Conectado como {user.displayName || user.email}
                {mabkoFolder ? ` · Pasta MABKO localizada` : ''}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Conecte sua conta Google para abrir planilhas diretamente da pasta MABKO e salvar os relatórios analisados de volta no Drive.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {accessToken ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const current = breadcrumbs[breadcrumbs.length - 1];
                  if (current) {
                    void loadFolder(accessToken, current, breadcrumbs);
                  } else {
                    void initializeMabko(accessToken);
                  }
                }}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Atualizar
              </button>
              {mabkoFolder?.webViewLink && (
                <a
                  href={mabkoFolder.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Abrir MABKO
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sair
              </button>
            </>
          ) : (
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={
                isSigningIn
                  ? 'Conectando...'
                  : user
                    ? 'Reconectar Pasta MABKO'
                    : 'Entrar com o Google'
              }
            />
          )}
        </div>
      </div>

      {error && (
        <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {accessToken && mabkoFolder && (
        <div>
          {breadcrumbs.length > 0 && (
            <div className="px-5 py-2 bg-slate-50 dark:bg-slate-950/60 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 overflow-x-auto">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  {idx > 0 && (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  )}
                  <button
                    type="button"
                    onClick={() => void handleBreadcrumbClick(idx)}
                    className={`hover:underline whitespace-nowrap ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : ''
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          {isLoading ? (
            <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Carregando planilhas da pasta MABKO...
            </div>
          ) : items.length === 0 ? (
            <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
              Nenhuma planilha (.xlsx, .xls, .csv ou Planilhas Google) nem subpasta encontrada neste diretório.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <th className="py-2 px-5">Arquivo / Pasta</th>
                    <th className="py-2 px-4">Formato</th>
                    <th className="py-2 px-4">Modificado</th>
                    <th className="py-2 px-5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className="h-10 hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-5 font-medium text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-2">
                          {item.isFolder ? (
                            <FolderOpen
                              className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <FileSpreadsheet
                              className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate max-w-xs" title={item.name}>
                            {item.name}
                          </span>
                        </span>
                      </td>
                      <td className="px-4 text-slate-500 dark:text-slate-400">
                        {item.isFolder
                          ? 'Subpasta'
                          : item.isGoogleSheet
                            ? 'Planilha Google'
                            : 'Arquivo Excel/CSV'}
                      </td>
                      <td className="px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatIsoDate(item.modifiedTime)}
                      </td>
                      <td className="px-5 text-right">
                        {item.isFolder ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenSubfolder(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline whitespace-nowrap"
                          >
                            Abrir Pasta
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={loadingFileId === item.id}
                            onClick={() => void handleImportDriveFile(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded hover:bg-blue-900 dark:hover:bg-blue-600 disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            {loadingFileId === item.id && (
                              <Loader2
                                className="w-3 h-3 animate-spin"
                                aria-hidden="true"
                              />
                            )}
                            {loadingFileId === item.id
                              ? 'Baixando...'
                              : 'Carregar Planilha'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface SaveToMabkoModalProps {
  isOpen: boolean;
  folderName: string;
  targetFileName: string;
  rowCount: number;
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const SaveToMabkoModal: React.FC<SaveToMabkoModalProps> = ({
  isOpen,
  folderName,
  targetFileName,
  rowCount,
  isSaving,
  error,
  onCancel,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/75"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-mabko-title"
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <UploadCloud
              className="w-4 h-4 text-blue-800 dark:text-blue-400 shrink-0"
              aria-hidden="true"
            />
            <h3
              id="save-mabko-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Confirmar Envio para o Google Drive
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            aria-label="Fechar confirmação"
            className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs text-slate-700 dark:text-slate-300">
          <p>
            Deseja criar e salvar o arquivo de resultados na sua pasta{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {folderName}
            </strong>{' '}
            do Google Drive?
          </p>
          <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md p-3 space-y-1.5 tabular-nums">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Pasta de destino</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {folderName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Arquivo</span>
              <span className="font-mono text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                {targetFileName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Linhas exportadas</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {rowCount.toLocaleString('pt-BR')}
              </span>
            </div>
          </div>

          {error && (
            <p className="text-red-700 dark:text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 dark:bg-blue-700 rounded-md hover:bg-blue-900 dark:hover:bg-blue-600 disabled:opacity-50 transition-colors"
          >
            {isSaving && (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            )}
            {isSaving ? 'Salvando no Drive...' : 'Confirmar e Salvar no Drive'}
          </button>
        </div>
      </div>
    </div>
  );
};

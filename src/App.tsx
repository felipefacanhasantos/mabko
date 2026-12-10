import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Trash2,
  CheckCircle2,
  Circle,
  Globe,
  Moon,
  Sun,
  FolderOpen,
  ExternalLink,
  LogOut,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { TopBar, type AppView } from './components/TopBar';
import { UploadWorkspace } from './components/UploadWorkspace';
import { BatchProgressStrip } from './components/BatchProgressStrip';
import { ResultsTable } from './components/ResultsTable';
import { ProcessDetailDrawer } from './components/ProcessDetailDrawer';
import { CourtsDirectoryView } from './components/CourtsDirectoryView';
import {
  GoogleSignInButton,
  SaveToMabkoModal,
} from './components/GoogleDrivePanel';
import {
  buildResultsExcelBlob,
  downloadSampleTemplate,
  exportResultsToExcel,
  getSampleWorkbook,
  guessColumnMappingLocally,
  parseSpreadsheetFile,
  type ParsedWorkbook,
} from './utils/excel';
import {
  clearGoogleAccessToken,
  initGoogleAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from './utils/googleAuth';
import {
  DriveAuthExpiredError,
  findFolderByName,
  uploadExcelToDriveFolder,
  type DriveItem,
} from './utils/googleDrive';
import {
  clearBatchSnapshot,
  loadBatchSnapshot,
  saveBatchSnapshot,
} from './utils/storage';
import type {
  ColumnMapping,
  ProcessRowResult,
  SheetUnderstanding,
  StatusFilterKey,
} from './types';

const STORAGE_KEY_RESULTS = 'jurislote_last_results_v1';
const STORAGE_KEY_FILENAME = 'jurislote_last_filename_v1';
const STORAGE_KEY_THEME = 'jurislote_theme_v1';

interface ServerJobMeta {
  jobId: string;
  fileName: string;
  status: 'PREPARING' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
  totalRows: number;
  loadedRows: number;
  completedRows: number;
  version: number;
}

const EMPTY_MAPPING: ColumnMapping = {
  processColumn: '',
  stateColumn: '',
  clientColumn: '',
  courtColumn: '',
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('upload');
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_THEME) === 'dark';
    } catch {
      return false;
    }
  });

  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [understanding, setUnderstanding] = useState<SheetUnderstanding | null>(null);
  const [isAnalyzingSheet, setIsAnalyzingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>(EMPTY_MAPPING);

  const [results, setResults] = useState<ProcessRowResult[]>([]);
  const [lastFileName, setLastFileName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_FILENAME) || 'planilha';
    } catch {
      return 'planilha';
    }
  });

  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('TODOS');
  const [selectedRow, setSelectedRow] = useState<ProcessRowResult | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Google Drive (MABKO) integration state (access token kept strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [mabkoFolder, setMabkoFolder] = useState<DriveItem | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [isSavingToDrive, setIsSavingToDrive] = useState(false);
  const [saveToDriveError, setSaveToDriveError] = useState<string | null>(null);
  const [savedDriveFile, setSavedDriveFile] = useState<{
    name: string;
    webViewLink?: string;
  } | null>(null);

  const activeJobIdRef = useRef<string | null>(null);
  const lastVersionRef = useRef<number>(0);
  const isRunningRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const resultsRef = useRef<ProcessRowResult[]>([]);
  const lastFileNameRef = useRef<string>(lastFileName);
  const pollTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const idbSaveTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const hiddenFileInputRef = useRef<HTMLInputElement | null>(null);
  const openSaveModalAfterSignInRef = useRef<boolean>(false);

  useEffect(() => {
    resultsRef.current = results;
  }, [results]);

  useEffect(() => {
    lastFileNameRef.current = lastFileName;
    try {
      localStorage.setItem(STORAGE_KEY_FILENAME, lastFileName);
    } catch {
      // ignore
    }
  }, [lastFileName]);

  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEY_THEME, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  useEffect(() => {
    return initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleAccessToken(token);
      },
      (user) => {
        setGoogleUser(user);
        setGoogleAccessToken(null);
      }
    );
  }, []);

  const handleDriveSignIn = useCallback(async () => {
    setIsSigningInGoogle(true);
    setGlobalError(null);
    setSaveToDriveError(null);
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      setGoogleUser(user);
      setGoogleAccessToken(accessToken);

      if (openSaveModalAfterSignInRef.current) {
        openSaveModalAfterSignInRef.current = false;
        const folder = await findFolderByName(accessToken, 'MABKO');
        setMabkoFolder(folder);
        if (!folder) {
          setGlobalError(
            'A pasta "MABKO" não foi localizada neste Google Drive. Verifique se ela existe ou está compartilhada com esta conta.'
          );
        } else {
          setSaveModalOpen(true);
        }
      }
    } catch (err) {
      openSaveModalAfterSignInRef.current = false;
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a autenticação com o Google Drive.';
      setGlobalError(msg);
    } finally {
      setIsSigningInGoogle(false);
    }
  }, []);

  const handleDriveSignOut = useCallback(async () => {
    setMabkoFolder(null);
    setGoogleAccessToken(null);
    setSaveModalOpen(false);
    await signOutGoogleDrive();
  }, []);

  const handleDriveAuthExpired = useCallback(() => {
    clearGoogleAccessToken();
    setGoogleAccessToken(null);
  }, []);

  const persistIdbNow = useCallback(
    (
      overrideResults?: ProcessRowResult[],
      overrideStatus?: 'PREPARING' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'IDLE'
    ) => {
      if (idbSaveTimerRef.current) {
        window.clearTimeout(idbSaveTimerRef.current);
        idbSaveTimerRef.current = null;
      }
      const rowsToSave = overrideResults ?? resultsRef.current;
      if (rowsToSave.length === 0) return;

      const status =
        overrideStatus ??
        (isRunningRef.current
          ? 'RUNNING'
          : isPausedRef.current
            ? 'PAUSED'
            : rowsToSave.some((r) => r.status === 'AGUARDANDO' || r.status === 'CONSULTANDO')
              ? 'IDLE'
              : 'COMPLETED');

      void saveBatchSnapshot({
        jobId: activeJobIdRef.current,
        fileName: lastFileNameRef.current,
        status,
        results: rowsToSave,
        updatedAt: new Date().toISOString(),
      });
    },
    []
  );

  const scheduleIdbSave = useCallback(() => {
    if (idbSaveTimerRef.current) return;
    idbSaveTimerRef.current = window.setTimeout(() => {
      idbSaveTimerRef.current = null;
      persistIdbNow();
    }, 1200);
  }, [persistIdbNow]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const uploadAndStartServerJob = useCallback(
    async (params: {
      fileName: string;
      rows: ProcessRowResult[];
      preservePrecomputed: boolean;
    }): Promise<string> => {
      const { fileName, rows, preservePrecomputed } = params;
      const normalizedRows = preservePrecomputed
        ? rows.map((r) =>
            r.status === 'CONSULTANDO' ? { ...r, status: 'AGUARDANDO' as const } : r
          )
        : rows;

      const createRes = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName,
          totalRows: normalizedRows.length,
        }),
      });
      const createData = (await createRes.json()) as { job?: ServerJobMeta; error?: string };
      if (!createRes.ok || !createData.job) {
        throw new Error(createData.error || 'Falha ao iniciar lote em segundo plano no servidor.');
      }

      const jobId = createData.job.jobId;
      activeJobIdRef.current = jobId;
      lastVersionRef.current = 0;

      const CHUNK_SIZE = 2000;
      for (let i = 0; i < normalizedRows.length; i += CHUNK_SIZE) {
        const chunk = normalizedRows.slice(i, i + CHUNK_SIZE);
        const chunkRes = await fetch(`/api/jobs/${jobId}/chunks`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            preservePrecomputed
              ? { precomputedResults: chunk }
              : {
                  rows: chunk.map((item) => ({
                    rowIndex: item.rowIndex,
                    rawRow: item.rawRow,
                    processNumber: item.processNumberInput,
                    state: item.stateInput,
                    court: item.courtInput,
                    clientName: item.clientName,
                  })),
                }
          ),
        });
        if (!chunkRes.ok) {
          const errBody = (await chunkRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'Erro ao enviar lote de processos para o servidor.');
        }
      }

      const startRes = await fetch(`/api/jobs/${jobId}/start`, {
        method: 'POST',
      });
      if (!startRes.ok) {
        const errBody = (await startRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Erro ao iniciar processamento no servidor.');
      }

      return jobId;
    },
    []
  );

  const syncFromServer = useCallback(async () => {
    const jobId = activeJobIdRef.current;
    if (!jobId || isSyncingRef.current) return;
    isSyncingRef.current = true;

    try {
      const res = await fetch(
        `/api/jobs/${jobId}/updates?sinceVersion=${lastVersionRef.current}`
      );

      if (res.status === 404) {
        // Server lost in-memory job (e.g., container recycle). Auto-recover from IndexedDB!
        const currentRows = resultsRef.current;
        const hasPending = currentRows.some(
          (r) => r.status === 'AGUARDANDO' || r.status === 'CONSULTANDO'
        );
        if (hasPending && isRunningRef.current && !isPausedRef.current) {
          const newJobId = await uploadAndStartServerJob({
            fileName: lastFileNameRef.current,
            rows: currentRows,
            preservePrecomputed: true,
          });
          activeJobIdRef.current = newJobId;
          return;
        }
        stopPolling();
        setIsRunning(false);
        return;
      }

      if (!res.ok) return;

      const payload = (await res.json()) as {
        meta: ServerJobMeta;
        requiresFullSync: boolean;
        updates: ProcessRowResult[];
      };

      const { meta } = payload;
      setLastFileName(meta.fileName);

      if (payload.requiresFullSync) {
        const fullRows: ProcessRowResult[] = [];
        let offset = 0;
        let hasMore = true;
        while (hasMore) {
          const pageRes = await fetch(
            `/api/jobs/${jobId}/rows?offset=${offset}&limit=4000`
          );
          if (!pageRes.ok) break;
          const pageData = (await pageRes.json()) as {
            rows: ProcessRowResult[];
            hasMore: boolean;
          };
          fullRows.push(...pageData.rows);
          offset += pageData.rows.length;
          hasMore = pageData.hasMore && pageData.rows.length > 0;
        }
        if (fullRows.length > 0) {
          resultsRef.current = fullRows;
          setResults(fullRows);
          lastVersionRef.current = meta.version;
          persistIdbNow(
            fullRows,
            meta.status === 'RUNNING'
              ? 'RUNNING'
              : meta.status === 'PAUSED'
                ? 'PAUSED'
                : 'COMPLETED'
          );
        }
      } else if (payload.updates.length > 0) {
        const nextRows = [...resultsRef.current];
        const updatesByIdx = new Map<number, ProcessRowResult>();
        for (const u of payload.updates) {
          nextRows[u.rowIndex] = u;
          updatesByIdx.set(u.rowIndex, u);
        }
        resultsRef.current = nextRows;
        setResults(nextRows);
        setSelectedRow((curr) =>
          curr ? (updatesByIdx.get(curr.rowIndex) ?? curr) : null
        );
        lastVersionRef.current = meta.version;
        scheduleIdbSave();
      } else {
        lastVersionRef.current = Math.max(lastVersionRef.current, meta.version);
      }

      if (meta.status === 'RUNNING') {
        setIsRunning(true);
        setIsPaused(false);
      } else if (meta.status === 'PAUSED') {
        setIsRunning(false);
        setIsPaused(true);
        stopPolling();
        persistIdbNow(resultsRef.current, 'PAUSED');
      } else if (meta.status === 'COMPLETED' || meta.status === 'CANCELLED') {
        setIsRunning(false);
        setIsPaused(false);
        stopPolling();
        persistIdbNow(resultsRef.current, 'COMPLETED');
      }
    } catch {
      // Transient network wake-up error: keep polling silently without stopping!
    } finally {
      isSyncingRef.current = false;
    }
  }, [persistIdbNow, scheduleIdbSave, stopPolling, uploadAndStartServerJob]);

  const startPolling = useCallback(() => {
    stopPolling();
    void syncFromServer();
    pollTimerRef.current = window.setInterval(() => {
      void syncFromServer();
    }, 1500);
  }, [stopPolling, syncFromServer]);

  // Initial hydration from IndexedDB + active server job check
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const snapshot = await loadBatchSnapshot();
      if (cancelled) return;

      if (snapshot && snapshot.results.length > 0) {
        resultsRef.current = snapshot.results;
        setResults(snapshot.results);
        setLastFileName(snapshot.fileName || 'planilha');
        if (snapshot.jobId) {
          activeJobIdRef.current = snapshot.jobId;
        }
        if (snapshot.status === 'PAUSED') {
          setIsPaused(true);
        }
      } else {
        // Fallback migration from any legacy localStorage snapshot
        try {
          const legacy = localStorage.getItem(STORAGE_KEY_RESULTS);
          if (legacy) {
            const parsed = JSON.parse(legacy) as ProcessRowResult[];
            if (Array.isArray(parsed) && parsed.length > 0) {
              resultsRef.current = parsed;
              setResults(parsed);
            }
          }
        } catch {
          // ignore
        }
      }

      try {
        const activeRes = await fetch('/api/jobs/active');
        if (cancelled) return;

        if (activeRes.ok) {
          const { job } = (await activeRes.json()) as { job: ServerJobMeta | null };
          if (cancelled) return;

          if (job && job.status !== 'CANCELLED') {
            const isSameJob = snapshot?.jobId === job.jobId && (snapshot?.results.length ?? 0) > 0;
            activeJobIdRef.current = job.jobId;
            // If same job and we already hydrated results, force full sync only if version could differ
            lastVersionRef.current = isSameJob ? 0 : 0;
            setLastFileName(job.fileName);

            if (job.status === 'RUNNING') {
              setIsRunning(true);
              setIsPaused(false);
              setActiveView('results');
              startPolling();
            } else if (job.status === 'PAUSED') {
              setIsRunning(false);
              setIsPaused(true);
              await syncFromServer();
            } else if (job.status === 'COMPLETED') {
              setIsRunning(false);
              setIsPaused(false);
              await syncFromServer();
            }
            return;
          }
        }
      } catch {
        // ignore transient startup network issue
      }

      // If server had no active job (e.g. cold restart) but IndexedDB was RUNNING with pending rows, auto-resume!
      if (
        !cancelled &&
        snapshot &&
        snapshot.status === 'RUNNING' &&
        snapshot.results.some(
          (r) => r.status === 'AGUARDANDO' || r.status === 'CONSULTANDO'
        )
      ) {
        try {
          setIsRunning(true);
          setIsPaused(false);
          setActiveView('results');
          await uploadAndStartServerJob({
            fileName: snapshot.fileName,
            rows: snapshot.results,
            preservePrecomputed: true,
          });
          startPolling();
        } catch {
          setIsRunning(false);
          setIsPaused(true);
        }
      }
    }

    void hydrate();

    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [startPolling, stopPolling, syncFromServer, uploadAndStartServerJob]);

  // Keep screen awake if supported while watching, AND immediately re-sync when computer/screen wakes up
  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (
          isRunning &&
          !isPaused &&
          document.visibilityState === 'visible' &&
          nav.wakeLock &&
          !wakeLockRef.current
        ) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // Unsupported or denied — server continues processing regardless
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // ignore
        }
        wakeLockRef.current = null;
      }
    };

    if (isRunning && !isPaused) {
      void requestWakeLock();
    } else {
      void releaseWakeLock();
    }

    const handleWakeOrFocus = () => {
      if (document.visibilityState === 'visible') {
        if (isRunningRef.current && !isPausedRef.current) {
          void requestWakeLock();
        }
        if (activeJobIdRef.current) {
          void syncFromServer();
        }
      }
    };

    const handleOnline = () => {
      if (activeJobIdRef.current) {
        void syncFromServer();
      }
    };

    document.addEventListener('visibilitychange', handleWakeOrFocus);
    window.addEventListener('focus', handleWakeOrFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleWakeOrFocus);
      window.removeEventListener('focus', handleWakeOrFocus);
      window.removeEventListener('online', handleOnline);
      void releaseWakeLock();
    };
  }, [isRunning, isPaused, syncFromServer]);

  const analyzeSheetColumns = useCallback(
    async (wb: ParsedWorkbook, sheetName: string) => {
      const sheet = wb.sheets[sheetName];
      if (!sheet || sheet.headers.length === 0) {
        setMapping(EMPTY_MAPPING);
        setUnderstanding(null);
        return;
      }

      const localGuess = guessColumnMappingLocally(
        sheet.headers,
        sheet.columnProfiles
      );
      setMapping(localGuess);
      setIsAnalyzingSheet(true);
      setSheetError(null);

      try {
        const response = await fetch('/api/understand-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            headers: sheet.headers,
            sampleRows: sheet.rows.slice(0, 6),
            columnProfiles: sheet.columnProfiles,
          }),
        });

        const data = (await response.json()) as SheetUnderstanding & { error?: string };
        if (!response.ok) {
          throw new Error(data.error || 'Falha ao interpretar cabeçalhos da planilha.');
        }

        setUnderstanding(data);
        setMapping({
          processColumn: data.mapping.processColumn || localGuess.processColumn,
          stateColumn: data.mapping.stateColumn || localGuess.stateColumn,
          clientColumn: data.mapping.clientColumn || localGuess.clientColumn,
          courtColumn: data.mapping.courtColumn || localGuess.courtColumn,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Não foi possível analisar a planilha com IA.';
        setSheetError(msg);
        setUnderstanding(null);
      } finally {
        setIsAnalyzingSheet(false);
      }
    },
    []
  );

  const handleWorkbookLoaded = useCallback(
    async (wb: ParsedWorkbook) => {
      setGlobalError(null);
      setWorkbook(wb);
      if (!isRunningRef.current) {
        stopPolling();
        activeJobIdRef.current = null;
        lastVersionRef.current = 0;
        resultsRef.current = [];
        setResults([]);
        setSelectedRow(null);
        setStatusFilter('TODOS');
        setIsPaused(false);
        void clearBatchSnapshot();
        try {
          localStorage.removeItem(STORAGE_KEY_RESULTS);
        } catch {
          // ignore
        }
      }
      // Prefer the sheet with the most rows if multiple sheets exist
      let defaultSheet = wb.sheetNames[0] ?? '';
      let maxRows = -1;
      for (const name of wb.sheetNames) {
        const count = wb.sheets[name]?.rows.length ?? 0;
        if (count > maxRows) {
          maxRows = count;
          defaultSheet = name;
        }
      }
      setSelectedSheet(defaultSheet);
      setLastFileName(wb.fileName);
      setActiveView('upload');
      if (defaultSheet) {
        await analyzeSheetColumns(wb, defaultSheet);
      }
    },
    [analyzeSheetColumns, stopPolling]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      try {
        setGlobalError(null);
        const parsed = await parseSpreadsheetFile(file);
        if (parsed.sheetNames.length === 0) {
          setGlobalError('Nenhuma aba válida encontrada no arquivo enviado.');
          return;
        }
        await handleWorkbookLoaded(parsed);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Erro ao ler o arquivo Excel.';
        setGlobalError(msg);
      }
    },
    [handleWorkbookLoaded]
  );

  const handleSelectSheet = useCallback(
    async (sheetName: string) => {
      setSelectedSheet(sheetName);
      if (workbook) {
        await analyzeSheetColumns(workbook, sheetName);
      }
    },
    [workbook, analyzeSheetColumns]
  );

  const handleLoadSample = useCallback(async () => {
    const sample = getSampleWorkbook();
    await handleWorkbookLoaded(sample);
  }, [handleWorkbookLoaded]);

  const handleStartAutomation = useCallback(async () => {
    if (!workbook || !selectedSheet) return;
    const sheet = workbook.sheets[selectedSheet];
    if (!sheet) return;

    const prepared: ProcessRowResult[] = sheet.rows.map((row, idx) => {
      const processNumberInput = mapping.processColumn
        ? row[mapping.processColumn] ?? ''
        : '';
      const stateInput = mapping.stateColumn ? row[mapping.stateColumn] ?? '' : '';
      const courtInput = mapping.courtColumn ? row[mapping.courtColumn] ?? '' : '';
      const clientName = mapping.clientColumn ? row[mapping.clientColumn] ?? '' : '';

      return {
        rowIndex: idx,
        rawRow: row,
        processNumberInput,
        processNumberFormatted: processNumberInput || '—',
        stateInput,
        courtInput,
        clientName,
        resolvedCourt: null,
        status: 'AGUARDANDO',
        hasCitationIssuance: false,
        citationDate: null,
        citationType: null,
        clientAttribution: 'NAO_APLICAVEL',
        explanation: '',
        processMetadata: null,
        relevantMovements: [],
        dataSource: '',
        groundingSources: [],
        errorMessage: null,
        processedAt: null,
      };
    });

    resultsRef.current = prepared;
    setResults(prepared);
    setStatusFilter('TODOS');
    setSelectedRow(null);
    setIsPaused(false);
    setIsRunning(true);
    setGlobalError(null);
    setActiveView('results');

    try {
      await uploadAndStartServerJob({
        fileName: workbook.fileName,
        rows: prepared,
        preservePrecomputed: false,
      });
      persistIdbNow(prepared, 'RUNNING');
      startPolling();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar o processamento em segundo plano.';
      setGlobalError(msg);
      setIsRunning(false);
    }
  }, [workbook, selectedSheet, mapping, uploadAndStartServerJob, persistIdbNow, startPolling]);

  const handlePause = useCallback(async () => {
    stopPolling();
    setIsPaused(true);
    setIsRunning(false);
    const jobId = activeJobIdRef.current;
    if (jobId) {
      try {
        await fetch(`/api/jobs/${jobId}/pause`, { method: 'POST' });
        await syncFromServer();
      } catch {
        // ignore
      }
    }
    persistIdbNow(resultsRef.current, 'PAUSED');
  }, [stopPolling, syncFromServer, persistIdbNow]);

  const handleResume = useCallback(async () => {
    setGlobalError(null);
    setIsPaused(false);
    setIsRunning(true);
    const jobId = activeJobIdRef.current;

    try {
      if (jobId) {
        const res = await fetch(`/api/jobs/${jobId}/resume`, { method: 'POST' });
        if (res.ok) {
          persistIdbNow(resultsRef.current, 'RUNNING');
          startPolling();
          return;
        }
      }
      // If server job expired or didn't exist, recreate from saved IndexedDB rows!
      await uploadAndStartServerJob({
        fileName: lastFileNameRef.current,
        rows: resultsRef.current,
        preservePrecomputed: true,
      });
      persistIdbNow(resultsRef.current, 'RUNNING');
      startPolling();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao retomar processamento.';
      setGlobalError(msg);
      setIsRunning(false);
      setIsPaused(true);
    }
  }, [persistIdbNow, startPolling, uploadAndStartServerJob]);

  const handleRetryFailed = useCallback(async () => {
    setGlobalError(null);
    setIsPaused(false);
    setIsRunning(true);
    const updated = resultsRef.current.map((r) =>
      r.status === 'ERRO_CONSULTA'
        ? { ...r, status: 'AGUARDANDO' as const, errorMessage: null }
        : r
    );
    resultsRef.current = updated;
    setResults(updated);

    const jobId = activeJobIdRef.current;
    try {
      if (jobId) {
        const res = await fetch(`/api/jobs/${jobId}/retry-failed`, {
          method: 'POST',
        });
        if (res.ok) {
          persistIdbNow(updated, 'RUNNING');
          startPolling();
          return;
        }
      }
      await uploadAndStartServerJob({
        fileName: lastFileNameRef.current,
        rows: updated,
        preservePrecomputed: true,
      });
      persistIdbNow(updated, 'RUNNING');
      startPolling();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao reprocessar erros.';
      setGlobalError(msg);
      setIsRunning(false);
    }
  }, [persistIdbNow, startPolling, uploadAndStartServerJob]);

  const handleClearBatch = useCallback(async () => {
    stopPolling();
    const jobId = activeJobIdRef.current;
    activeJobIdRef.current = null;
    lastVersionRef.current = 0;

    setIsRunning(false);
    setIsPaused(false);
    resultsRef.current = [];
    setResults([]);
    setStatusFilter('TODOS');
    setSelectedRow(null);
    setWorkbook(null);
    setUnderstanding(null);
    setMapping(EMPTY_MAPPING);

    void clearBatchSnapshot();
    try {
      localStorage.removeItem(STORAGE_KEY_RESULTS);
      localStorage.removeItem(STORAGE_KEY_FILENAME);
    } catch {
      // ignore
    }

    if (jobId) {
      void fetch(`/api/jobs/${jobId}`, { method: 'DELETE' }).catch(() => {});
    } else {
      void fetch('/api/jobs/active', { method: 'DELETE' }).catch(() => {});
    }
    setActiveView('upload');
  }, [stopPolling]);

  const handleExport = useCallback(() => {
    if (results.length === 0) return;
    exportResultsToExcel(results, lastFileName);
  }, [results, lastFileName]);

  const handleExportFiltered = useCallback(
    (filteredRows: ProcessRowResult[]) => {
      if (filteredRows.length === 0) return;
      const baseName = lastFileName.replace(/\.(xlsx|xls|csv)$/i, '') || 'planilha';
      exportResultsToExcel(filteredRows, `${baseName}_filtrado.xlsx`);
    },
    [lastFileName]
  );

  const targetDriveFileName = useMemo(() => {
    const baseName = lastFileName.replace(/\.(xlsx|xls|csv)$/i, '') || 'planilha';
    return `${baseName}_citacoes_analisadas.xlsx`;
  }, [lastFileName]);

  const handleOpenSaveToMabko = useCallback(async () => {
    if (results.length === 0) return;
    setGlobalError(null);
    setSaveToDriveError(null);
    setSavedDriveFile(null);

    if (!googleAccessToken) {
      openSaveModalAfterSignInRef.current = true;
      await handleDriveSignIn();
      return;
    }

    let targetFolder = mabkoFolder;
    if (!targetFolder) {
      try {
        targetFolder = await findFolderByName(googleAccessToken, 'MABKO');
        setMabkoFolder(targetFolder);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          handleDriveAuthExpired();
          openSaveModalAfterSignInRef.current = true;
          await handleDriveSignIn();
          return;
        }
        setGlobalError(
          err instanceof Error
            ? err.message
            : 'Erro ao localizar a pasta MABKO no Google Drive.'
        );
        return;
      }
    }

    if (!targetFolder) {
      setGlobalError(
        'Nenhuma pasta chamada "MABKO" foi localizada no seu Google Drive.'
      );
      return;
    }

    setSaveModalOpen(true);
  }, [
    results.length,
    googleAccessToken,
    mabkoFolder,
    handleDriveSignIn,
    handleDriveAuthExpired,
  ]);

  const handleConfirmSaveToMabko = useCallback(async () => {
    if (!googleAccessToken || !mabkoFolder || results.length === 0) return;
    setIsSavingToDrive(true);
    setSaveToDriveError(null);
    try {
      const { blob, fileName } = buildResultsExcelBlob(results, lastFileName);
      const uploaded = await uploadExcelToDriveFolder({
        accessToken: googleAccessToken,
        folderId: mabkoFolder.id,
        fileName,
        blob,
      });
      setSavedDriveFile({
        name: uploaded.name,
        webViewLink: uploaded.webViewLink,
      });
      setSaveModalOpen(false);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleDriveAuthExpired();
      }
      setSaveToDriveError(
        err instanceof Error
          ? err.message
          : 'Erro ao enviar o relatório para a pasta MABKO no Google Drive.'
      );
    } finally {
      setIsSavingToDrive(false);
    }
  }, [
    googleAccessToken,
    mabkoFolder,
    results,
    lastFileName,
    handleDriveAuthExpired,
  ]);

  const completedCount = results.filter(
    (r) => r.status !== 'AGUARDANDO' && r.status !== 'CONSULTANDO'
  ).length;
  const issuedCount = results.filter((r) => r.status === 'EXPEDIDA').length;

  const step1Done = Boolean(workbook);
  const step2Done = Boolean(mapping.processColumn);
  const step3Done = results.length > 0 && completedCount === results.length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <input
        ref={hiddenFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFileSelected(file);
          e.target.value = '';
        }}
      />

      <TopBar
        activeView={activeView}
        onNavigate={setActiveView}
        hasResults={completedCount > 0}
        onTriggerImport={() => hiddenFileInputRef.current?.click()}
        onExportResults={handleExport}
      />

      {/* Mobile View Navigation + Dark Toggle */}
      <div className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2">
          {(
            [
              { id: 'upload', label: 'Planilha' },
              { id: 'results', label: 'Resultados' },
              { id: 'courts', label: 'Tribunais' },
            ] as Array<{ id: AppView; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                activeView === item.id
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setIsDark((d) => !d)}
          aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
          className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar (Canto Esquerdo) */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-5">
          <div className="space-y-6">
            <div>
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                Fluxo da Automação
              </h2>
              <ol className="space-y-2.5 text-xs">
                <li className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                  {step1Done ? (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="w-4 h-4 text-slate-300 dark:text-slate-700 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>1. Importar planilha Excel</span>
                </li>
                <li className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                  {step2Done ? (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="w-4 h-4 text-slate-300 dark:text-slate-700 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>2. Leitura automática das colunas</span>
                </li>
                <li className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                  {step3Done ? (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="w-4 h-4 text-slate-300 dark:text-slate-700 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>3. Consultar tribunais / Jusbrasil</span>
                </li>
                <li className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                  <Circle
                    className="w-4 h-4 text-slate-300 dark:text-slate-700 shrink-0"
                    aria-hidden="true"
                  />
                  <span>4. Exportar citações</span>
                </li>
              </ol>
            </div>

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <h2 className="font-semibold text-slate-500 dark:text-slate-400">
                Fontes Obrigatórias
              </h2>
              <div className="space-y-2 text-slate-700 dark:text-slate-300">
                <div className="flex items-start gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100">Tribunal (DataJud)</strong>: consulta oficial das movimentações.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Globe
                    className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100">Pesquisa no Jusbrasil</strong>: obrigatória quando não localizado no tribunal.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100">Complemento DJe</strong>: verificação obrigatória de diários públicos e destinatários (LGPD).
                  </span>
                </div>
              </div>
            </div>

            {results.length > 0 && (
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <h2 className="font-semibold text-slate-500 dark:text-slate-400">
                  Resumo do Lote
                </h2>
                <div className="flex justify-between text-slate-700 dark:text-slate-300">
                  <span>Arquivo</span>
                  <span
                    className="font-medium truncate max-w-[130px]"
                    title={lastFileName}
                  >
                    {lastFileName}
                  </span>
                </div>
                <div className="flex justify-between text-slate-700 dark:text-slate-300 tabular-nums">
                  <span>Progresso</span>
                  <span className="font-mono">
                    {completedCount.toLocaleString('pt-BR')}/
                    {results.length.toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="flex justify-between text-slate-700 dark:text-slate-300 tabular-nums">
                  <span>Citações expedidas</span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {issuedCount.toLocaleString('pt-BR')}
                  </span>
                </div>
              </div>
            )}

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-blue-800 dark:text-blue-400" aria-hidden="true" />
                  Google Drive · MABKO
                </h2>
              </div>
              {googleAccessToken && googleUser ? (
                <div className="space-y-2">
                  <p className="text-slate-700 dark:text-slate-300 truncate" title={googleUser.email ?? undefined}>
                    {googleUser.displayName || googleUser.email}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {mabkoFolder ? 'Pasta MABKO conectada' : 'Buscando pasta MABKO...'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleDriveSignOut()}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                  >
                    <LogOut className="w-3 h-3" aria-hidden="true" />
                    Desconectar conta Google
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Acesse e salve planilhas diretamente na sua pasta MABKO.
                  </p>
                  <GoogleSignInButton
                    onClick={() => void handleDriveSignIn()}
                    disabled={isSigningInGoogle}
                    label={
                      isSigningInGoogle
                        ? 'Conectando...'
                        : googleUser
                          ? 'Reconectar Drive'
                          : 'Entrar com o Google'
                    }
                  />
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            {(workbook || results.length > 0) && (
              <button
                type="button"
                onClick={handleClearBatch}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Limpar Lote Atual
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                {isDark ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                )}
                {isDark ? 'Modo Claro' : 'Modo Escuro'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {isDark ? 'Ativo' : 'Opcional'}
              </span>
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-6 lg:p-8 overflow-y-auto">
          {globalError && (
            <div className="max-w-6xl mx-auto mb-6 p-4 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => setGlobalError(null)}
                className="font-semibold hover:underline shrink-0"
              >
                Dispensar
              </button>
            </div>
          )}

          {savedDriveFile && (
            <div className="max-w-6xl mx-auto mb-6 p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-3">
              <span>
                Relatório <strong>{savedDriveFile.name}</strong> salvo com sucesso na pasta <strong>MABKO</strong> do Google Drive.
              </span>
              <div className="flex items-center gap-3 shrink-0">
                {savedDriveFile.webViewLink && (
                  <a
                    href={savedDriveFile.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline hover:no-underline"
                  >
                    Abrir no Google Drive
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSavedDriveFile(null)}
                  className="font-semibold hover:underline"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}

          {activeView === 'upload' && (
            <UploadWorkspace
              workbook={workbook}
              selectedSheet={selectedSheet}
              onSelectSheet={handleSelectSheet}
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              onDownloadTemplate={downloadSampleTemplate}
              understanding={understanding}
              isAnalyzingSheet={isAnalyzingSheet}
              sheetError={sheetError}
              mapping={mapping}
              onReanalyzeSheet={() => {
                if (workbook && selectedSheet) {
                  void analyzeSheetColumns(workbook, selectedSheet);
                }
              }}
              onStartAutomation={handleStartAutomation}
              driveUser={googleUser}
              driveToken={googleAccessToken}
              isSigningInDrive={isSigningInGoogle}
              mabkoFolder={mabkoFolder}
              onMabkoFolderResolved={setMabkoFolder}
              onDriveSignIn={() => void handleDriveSignIn()}
              onDriveSignOut={() => void handleDriveSignOut()}
              onDriveAuthExpired={handleDriveAuthExpired}
            />
          )}

          {activeView === 'results' && (
            <div className="max-w-6xl mx-auto space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Painel de Citações e Andamentos
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Acompanhe a consulta individual em cada tribunal e clique em qualquer linha para abrir as movimentações e o vínculo com o cliente.
                </p>
              </div>

              <BatchProgressStrip
                results={results}
                isRunning={isRunning}
                isPaused={isPaused}
                activeStatusFilter={statusFilter}
                onSelectStatusFilter={setStatusFilter}
                onStartOrResume={handleResume}
                onPause={handlePause}
                onRetryFailed={handleRetryFailed}
                onExport={handleExport}
                onSaveToDrive={() => void handleOpenSaveToMabko()}
                driveFolderName={mabkoFolder?.name ?? 'MABKO'}
              />

              <ResultsTable
                results={results}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                selectedRowIndex={selectedRow?.rowIndex ?? null}
                onSelectRow={setSelectedRow}
                onExportFiltered={handleExportFiltered}
                onGoToUpload={() => setActiveView('upload')}
              />
            </div>
          )}

          {activeView === 'courts' && <CourtsDirectoryView />}
        </main>
      </div>

      <ProcessDetailDrawer
        row={selectedRow}
        onClose={() => setSelectedRow(null)}
      />

      <SaveToMabkoModal
        isOpen={saveModalOpen}
        folderName={mabkoFolder?.name ?? 'MABKO'}
        targetFileName={targetDriveFileName}
        rowCount={results.length}
        isSaving={isSavingToDrive}
        error={saveToDriveError}
        onCancel={() => {
          if (!isSavingToDrive) {
            setSaveModalOpen(false);
            setSaveToDriveError(null);
          }
        }}
        onConfirm={() => void handleConfirmSaveToMabko()}
      />
    </div>
  );
}

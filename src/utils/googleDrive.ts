export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  isFolder: boolean;
  isGoogleSheet: boolean;
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const GOOGLE_FOLDER_MIME = 'application/vnd.google-apps.folder';
const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Sessão do Google Drive expirada. Entre novamente.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }

  return res;
}

export async function findFolderByName(
  accessToken: string,
  folderName: string
): Promise<DriveItem | null> {
  const escaped = folderName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = `mimeType = '${GOOGLE_FOLDER_MIME}' and name = '${escaped}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Erro ao localizar pasta "${folderName}" no Google Drive (${res.status}): ${errText.slice(0, 140)}`
    );
  }

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      modifiedTime?: string;
      webViewLink?: string;
    }>;
  };

  const first = data.files?.[0];
  if (!first) {
    // Try case-insensitive match across accessible folders as fallback
    const fallbackParams = new URLSearchParams({
      q: `mimeType = '${GOOGLE_FOLDER_MIME}' and trashed = false`,
      fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
      pageSize: '200',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const fbRes = await driveFetch(
      `${DRIVE_API}/files?${fallbackParams.toString()}`,
      accessToken
    );
    if (fbRes.ok) {
      const fbData = (await fbRes.json()) as {
        files?: Array<{
          id: string;
          name: string;
          mimeType: string;
          modifiedTime?: string;
          webViewLink?: string;
        }>;
      };
      const targetLower = folderName.trim().toLowerCase();
      const matched = (fbData.files ?? []).find(
        (f) => f.name.trim().toLowerCase() === targetLower
      );
      if (matched) {
        return {
          ...matched,
          isFolder: true,
          isGoogleSheet: false,
        };
      }
    }
    return null;
  }

  return {
    ...first,
    isFolder: true,
    isGoogleSheet: false,
  };
}

export async function listDriveFolderContents(
  accessToken: string,
  folderId: string
): Promise<DriveItem[]> {
  const q = `'${folderId}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'folder,modifiedTime desc',
    pageSize: '100',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Erro ao listar arquivos da pasta no Google Drive (${res.status}): ${errText.slice(0, 140)}`
    );
  }

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
    }>;
  };

  return (data.files ?? [])
    .map((f) => {
      const isFolder = f.mimeType === GOOGLE_FOLDER_MIME;
      const isGoogleSheet = f.mimeType === GOOGLE_SHEET_MIME;
      return {
        ...f,
        isFolder,
        isGoogleSheet,
      };
    })
    .filter((f) => {
      if (f.isFolder || f.isGoogleSheet) return true;
      return /\.(xlsx|xls|csv)$/i.test(f.name);
    });
}

export async function downloadDriveSpreadsheetAsFile(
  accessToken: string,
  item: DriveItem
): Promise<File> {
  if (item.isGoogleSheet) {
    const exportUrl = `${DRIVE_API}/files/${encodeURIComponent(item.id)}/export?mimeType=${encodeURIComponent(XLSX_MIME)}`;
    const res = await driveFetch(exportUrl, accessToken);
    if (!res.ok) {
      throw new Error(`Falha ao exportar Planilha Google (${res.status}).`);
    }
    const blob = await res.blob();
    const safeName = /\.(xlsx|xls|csv)$/i.test(item.name)
      ? item.name
      : `${item.name}.xlsx`;
    return new File([blob], safeName, { type: XLSX_MIME });
  }

  const downloadUrl = `${DRIVE_API}/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`;
  const res = await driveFetch(downloadUrl, accessToken);
  if (!res.ok) {
    throw new Error(`Falha ao baixar arquivo do Google Drive (${res.status}).`);
  }
  const blob = await res.blob();
  return new File([blob], item.name, {
    type: item.mimeType || XLSX_MIME,
  });
}

export async function uploadExcelToDriveFolder(params: {
  accessToken: string;
  folderId: string;
  fileName: string;
  blob: Blob;
}): Promise<{ id: string; name: string; webViewLink?: string }> {
  const { accessToken, folderId, fileName, blob } = params;
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: XLSX_MIME,
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', blob, fileName);

  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink`,
    accessToken,
    {
      method: 'POST',
      body: form,
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Falha ao enviar planilha para o Google Drive (${res.status}): ${errText.slice(0, 140)}`
    );
  }

  return (await res.json()) as { id: string; name: string; webViewLink?: string };
}

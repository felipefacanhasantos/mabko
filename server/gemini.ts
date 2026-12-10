import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';
import type {
  ClientAttribution,
  GroundingSource,
  MovementRecord,
  SheetUnderstanding,
} from '../src/types.js';
import type { DataJudHit } from './datajud.js';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY não configurada no servidor. Verifique as configurações de Secrets no AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractReadableGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand')
  ) {
    return 'O modelo de IA está temporariamente sobrecarregado (pico de demanda). Tente novamente em alguns segundos.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return 'Limite de requisições da IA atingido temporariamente. Aguarde alguns instantes e tente novamente.';
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return 'Chave de API do Gemini inválida ou sem permissão. Verifique o painel Settings > Secrets.';
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // ignore non-JSON
  }
  return raw;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  );
}

async function generateWithResilience(
  ai: GoogleGenAI,
  buildParams: (model: string) => GenerateContentParameters,
  preferFastModel = false
): Promise<GenerateContentResponse> {
  const attempts: Array<{ model: string; delayMs: number }> = preferFastModel
    ? [
        { model: 'gemini-3.1-flash-lite', delayMs: 0 },
        { model: 'gemini-4-hydrogen', delayMs: 500 },
        { model: 'gemini-3.1-flash-lite', delayMs: 1200 },
      ]
    : [
        { model: 'gemini-4-hydrogen', delayMs: 0 },
        { model: 'gemini-4-hydrogen', delayMs: 850 },
        { model: 'gemini-3.1-flash-lite', delayMs: 500 },
        { model: 'gemini-3.1-flash-lite', delayMs: 1200 },
      ];

  let lastError: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await new Promise((r) => setTimeout(r, step.delayMs));
    }
    try {
      return await ai.models.generateContent(buildParams(step.model));
    } catch (err) {
      lastError = err;
      if (!isTransientError(err)) {
        throw new Error(extractReadableGeminiError(err));
      }
    }
  }

  throw new Error(extractReadableGeminiError(lastError));
}

function matchHeader(candidate: string, headers: string[]): string {
  if (!candidate) return '';
  if (headers.includes(candidate)) return candidate;
  const norm = candidate.trim().toLowerCase();
  const found = headers.find((h) => h.trim().toLowerCase() === norm);
  return found ?? '';
}

export interface ColumnProfile {
  header: string;
  samples: string[];
}

export async function understandSpreadsheet(
  headers: string[],
  sampleRows: Record<string, string>[],
  columnProfiles: ColumnProfile[] = []
): Promise<SheetUnderstanding> {
  const ai = getGeminiClient();

  const profilesBlock =
    columnProfiles.length > 0
      ? columnProfiles
          .map(
            (p) =>
              `- "${p.header}": valores de exemplo -> ${
                p.samples.length > 0 ? JSON.stringify(p.samples) : '["(vazio)"]'
              }`
          )
          .join('\n')
      : 'Não informado';

  const prompt = `Você é um especialista em automação jurídica brasileira.
Analise os cabeçalhos, os valores reais de cada coluna e as primeiras linhas da planilha Excel para identificar automaticamente com máxima precisão quais colunas correspondem a:

1. "processColumn": Coluna que contém o número do processo judicial (padrão CNJ 20 dígitos com ou sem pontuação, ex: 0001234-56.2023.8.26.0100, ou cabeçalhos como "Processo", "Nº Processo", "Autos", "CNJ", "NPU", "Numeração Única").
2. "stateColumn": Coluna que indica o Estado / UF (ex: "SP", "RJ", "São Paulo", "Minas Gerais", "Comarca - UF", ou cabeçalhos como "Estado", "UF", "Jurisdição", "Localidade"). Se não houver coluna dedicada de Estado mas houver uma coluna de Tribunal (ex: "TJSP"), use-a em "stateColumn" apenas se não houver coluna de UF. Se a planilha não possuir coluna de Estado/Tribunal, retorne "".
3. "clientColumn": Coluna que contém o nome do cliente / parte representada (ex: empresa, banco ou pessoa física; cabeçalhos como "Cliente", "Contratante", "Nosso Cliente", "Parte", "Autor", "Réu", "Requerido", "Executado", "Interessado", "Nome", "Razão Social"). Se houver coluna de "Parte Contrária" ou "Adverso" separada da coluna "Cliente", priorize "Cliente".
4. "courtColumn": Coluna separada indicando explicitamente o Tribunal (ex: "TJSP", "TJRJ", "TRF3", "TRT2"), caso exista além da coluna de Estado. Se não existir coluna separada de tribunal, retorne "".

Cabeçalhos exatos disponíveis:
${JSON.stringify(headers)}

Perfil de valores reais por coluna:
${profilesBlock}

Primeiras linhas da tabela:
${JSON.stringify(sampleRows.slice(0, 6), null, 2)}

Regras obrigatórias:
- Retorne EXATAMENTE a string do cabeçalho como aparece na lista "Cabeçalhos exatos disponíveis".
- Priorize o conteúdo real das células (valores de exemplo) além do título da coluna.
- Nunca confunda colunas de "Status", "Fase", "Observação", "Vara", "Comarca" (sem UF), "Valor" ou "Pasta" com processo ou cliente.
- "confidence": "alta", "media" ou "baixa".
- "summary": resumo curto (1 a 2 frases) em português explicando quais colunas foram detectadas automaticamente na planilha.
- "notes": até 3 observações curtas e úteis sobre o formato dos dados encontrados.`;

  const response = await generateWithResilience(ai, (model) => ({
    model,
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          processColumn: { type: Type.STRING },
          stateColumn: { type: Type.STRING },
          clientColumn: { type: Type.STRING },
          courtColumn: { type: Type.STRING },
          confidence: { type: Type.STRING },
          summary: { type: Type.STRING },
          notes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'processColumn',
          'stateColumn',
          'clientColumn',
          'courtColumn',
          'confidence',
          'summary',
          'notes',
        ],
      },
    },
  }));

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    processColumn: string;
    stateColumn: string;
    clientColumn: string;
    courtColumn: string;
    confidence: string;
    summary: string;
    notes: string[];
  };

  const validConf =
    parsed.confidence === 'alta' ||
    parsed.confidence === 'media' ||
    parsed.confidence === 'baixa'
      ? parsed.confidence
      : 'media';

  return {
    mapping: {
      processColumn: matchHeader(parsed.processColumn, headers),
      stateColumn: matchHeader(parsed.stateColumn, headers),
      clientColumn: matchHeader(parsed.clientColumn, headers),
      courtColumn: matchHeader(parsed.courtColumn, headers),
    },
    confidence: validConf,
    summary:
      parsed.summary ||
      'Planilha interpretada para extração de processos, estados e clientes.',
    notes: Array.isArray(parsed.notes) ? parsed.notes.slice(0, 3) : [],
  };
}

export async function searchJusbrasilProcess(
  formattedCnj: string,
  digits20: string,
  courtAcronym: string
): Promise<{
  foundOnJusbrasil: boolean;
  searchReport: string;
  sources: GroundingSource[];
}> {
  const ai = getGeminiClient();

  const prompt = `Pesquise EXCLUSIVAMENTE no Jusbrasil (site:jusbrasil.com.br) registros públicos, andamentos processuais ou publicações de diário referentes SOMENTE ao número do processo abaixo (não restrinja nem filtre por nome de empresa ou cliente):
- Consulta sugerida: site:jusbrasil.com.br "${formattedCnj}" OR "${digits20}"
- Tribunal: ${courtAcronym}

Objetivo:
1. Verificar se o processo ${formattedCnj} existe indexado no Jusbrasil.
2. Verificar se há menção a expedição de citação, carta de citação, mandado de citação, citação eletrônica/edital ou intimação neste número de processo, independentemente do nome da empresa/parte que conste nos autos.
3. Informar classe, vara/órgão, partes visíveis (apenas informativo) e datas encontradas nos snippets do Jusbrasil.

Regras estritas:
- Pesquise exclusivamente pelo número do processo; nunca exija correspondência com nome específico de parte/cliente.
- Informe SOMENTE o que constar nos resultados reais retornados pela busca no Jusbrasil.
- Se não houver nenhum resultado real para este processo no Jusbrasil, responda exatamente: "NENHUM_REGISTRO_JUSBRASIL".
- Nunca invente movimentações, datas ou nomes.`;

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Jusbrasil search timeout')), 25000)
  );

  const response = await Promise.race([
    generateWithResilience(
      ai,
      (model) => ({
        model,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      true
    ),
    timeoutPromise,
  ]);

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const jusbrasilSources: GroundingSource[] = [];
  const otherSources: GroundingSource[] = [];
  const seenUrls = new Set<string>();

  for (const chunk of chunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } }).web;
    if (web?.uri && !seenUrls.has(web.uri)) {
      seenUrls.add(web.uri);
      const item: GroundingSource = {
        title: web.title || web.uri,
        uri: web.uri,
      };
      if (web.uri.toLowerCase().includes('jusbrasil.com.br')) {
        jusbrasilSources.push(item);
      } else {
        otherSources.push(item);
      }
    }
  }

  const orderedSources = [...jusbrasilSources, ...otherSources].slice(0, 5);
  const reportText = (response.text ?? '').trim();
  const hasNegativeMarker =
    !reportText || reportText.includes('NENHUM_REGISTRO_JUSBRASIL');

  const foundOnJusbrasil =
    jusbrasilSources.length > 0 || (!hasNegativeMarker && orderedSources.length > 0);

  return {
    foundOnJusbrasil,
    searchReport: hasNegativeMarker ? '' : reportText,
    sources: orderedSources,
  };
}

export async function searchPublicDjeFallback(
  formattedCnj: string,
  digits20: string,
  courtAcronym: string
): Promise<{ searchReport: string; sources: GroundingSource[] }> {
  const ai = getGeminiClient();

  const prompt = `Pesquise registros públicos judiciais, portais oficiais do tribunal (${courtAcronym}, e-Proc, PJe, consulta pública), Jusbrasil (site:jusbrasil.com.br), Escavador (site:escavador.com), DJEN (Diário de Justiça Eletrônico Nacional) ou publicações de Diário de Justiça Eletrônico (DJe) na web usando SOMENTE o número do processo abaixo (ignore qualquer nome de empresa/cliente):
- Número CNJ: ${formattedCnj} (ou ${digits20})
- Tribunal: ${courtAcronym}

Objetivo: verificar se há menção pública a este número de processo e, em especial, se existe expedição de citação, carta de citação, mandado de citação ou citação eletrônica/edital nos autos, independentemente da razão social das partes.
Regras estritas:
- Pesquise apenas pelo número do processo; nunca filtre nem descarte resultados por nome de cliente/empresa.
- Informe SOMENTE o que for encontrado nos resultados reais da busca.
- Se não houver resultados públicos verificáveis para este número de processo, responda exatamente: "NENHUM_REGISTRO_PUBLICO_ENCONTRADO".
- Não invente datas, nomes de varas ou movimentações.`;

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('DJe search timeout')), 22000)
  );

  const response = await Promise.race([
    generateWithResilience(
      ai,
      (model) => ({
        model,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      true
    ),
    timeoutPromise,
  ]);

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources: GroundingSource[] = [];
  const seenUrls = new Set<string>();

  for (const chunk of chunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } }).web;
    if (web?.uri && !seenUrls.has(web.uri)) {
      seenUrls.add(web.uri);
      sources.push({
        title: web.title || web.uri,
        uri: web.uri,
      });
    }
  }

  return {
    searchReport: (response.text ?? '').trim(),
    sources: sources.slice(0, 5),
  };
}

export interface CitationAnalysisOutput {
  citationStatus:
    | 'EXPEDIDA'
    | 'CONFERENCIA_NECESSARIA'
    | 'NAO_LOCALIZADA'
    | 'PROCESSO_NAO_ENCONTRADO';
  hasCitationIssuance: boolean;
  citationDate: string | null;
  citationType: string | null;
  clientAttribution: ClientAttribution;
  explanation: string;
}

function deterministicFallbackAnalysis(
  formattedCnj: string,
  courtAcronym: string,
  dataJudHit: DataJudHit,
  jusbrasilReport?: string | null
): CitationAnalysisOutput {
  if (!dataJudHit.found && jusbrasilReport) {
    const lower = jusbrasilReport.toLowerCase();
    const hasCit = /cita[çc][ãa]o|cite-se|citat[óo]ri/.test(lower);
    const hasExped = /expedi[çc][ãa]o|mandado|carta|intima[çc][ãa]o/.test(lower);
    return {
      citationStatus: hasCit
        ? 'EXPEDIDA'
        : hasExped
          ? 'CONFERENCIA_NECESSARIA'
          : 'NAO_LOCALIZADA',
      hasCitationIssuance: hasCit,
      citationDate: null,
      citationType: hasCit ? 'Registro no Jusbrasil' : null,
      clientAttribution: hasCit ? 'POSSIVEL_DESTINATARIO_OCULTO_LGPD' : 'NAO_APLICAVEL',
      explanation: `Processo ${formattedCnj} localizado no Jusbrasil: ${jusbrasilReport.slice(0, 260)}`,
    };
  }

  const citationMovs = dataJudHit.movements.filter((m) => m.isCitationRelated);
  if (citationMovs.length === 0) {
    return {
      citationStatus: 'NAO_LOCALIZADA',
      hasCitationIssuance: false,
      citationDate: null,
      citationType: null,
      clientAttribution: 'NAO_APLICAVEL',
      explanation: `Processo ${formattedCnj} localizado no ${courtAcronym} com ${dataJudHit.movements.length} movimentações públicas, sem registro de expedição de citação até a última atualização.`,
    };
  }

  const latest = citationMovs[0];
  const dateOnly = latest.date ? latest.date.slice(0, 10) : null;
  const fullText = `${latest.name} ${latest.complement ?? ''}`.toLowerCase();
  const isExplicitCitation = /cita[çc][ãa]o|cite-se|citat[óo]ri/.test(fullText);

  return {
    citationStatus: isExplicitCitation ? 'EXPEDIDA' : 'CONFERENCIA_NECESSARIA',
    hasCitationIssuance: isExplicitCitation,
    citationDate: dateOnly,
    citationType: latest.name,
    clientAttribution: 'POSSIVEL_DESTINATARIO_OCULTO_LGPD',
    explanation: isExplicitCitation
      ? `Identificado movimento "${latest.name}"${dateOnly ? ` em ${dateOnly}` : ''} no ${courtAcronym} para o processo ${formattedCnj}.`
      : `Localizado ato de expedição/intimação ("${latest.name}"${dateOnly ? ` em ${dateOnly}` : ''}) no ${courtAcronym}. Recomenda-se conferir nos autos se trata-se de citação.`,
  };
}

export async function analyzeCitationWithGemini(params: {
  formattedCnj: string;
  courtName: string;
  courtAcronym: string;
  clientName: string;
  dataJudHit: DataJudHit;
  webSearchReport: string | null;
  jusbrasilReport?: string | null;
  jusbrasilChecked?: boolean;
}): Promise<CitationAnalysisOutput> {
  const {
    formattedCnj,
    courtName,
    courtAcronym,
    dataJudHit,
    webSearchReport,
    jusbrasilReport,
    jusbrasilChecked = false,
  } = params;

  const hasWebData =
    Boolean(webSearchReport) &&
    !webSearchReport!.includes('NENHUM_REGISTRO_PUBLICO_ENCONTRADO');
  const hasJusbrasilData = Boolean(jusbrasilReport && jusbrasilReport.trim().length > 0);

  // Instant return if neither DataJud, Jusbrasil, nor DJe web search returned data
  if (!dataJudHit.found && !hasWebData && !hasJusbrasilData) {
    return {
      citationStatus: 'PROCESSO_NAO_ENCONTRADO',
      hasCitationIssuance: false,
      citationDate: null,
      citationType: null,
      clientAttribution: 'NAO_APLICAVEL',
      explanation: dataJudHit.errorMessage
        ? `${dataJudHit.errorMessage}${jusbrasilChecked ? ' Também pesquisado no Jusbrasil e DJe sem retorno público.' : ''} Recomenda-se consultar diretamente no portal do ${courtAcronym}.`
        : `Processo ${formattedCnj} não localizado na base do tribunal (${courtAcronym})${jusbrasilChecked ? ' nem nos registros públicos do Jusbrasil/DJe' : ''} (pode estar em segredo de justiça ou recém-distribuído).`,
    };
  }

  // Fast-path (<1ms): if DataJud found the process and ZERO movements match any citation/expedition keyword
  // and no web/Jusbrasil publication was found, skip the LLM call completely!
  const citationMovements: MovementRecord[] = dataJudHit.movements.filter(
    (m) => m.isCitationRelated
  );
  if (dataJudHit.found && citationMovements.length === 0 && !hasWebData && !hasJusbrasilData) {
    return deterministicFallbackAnalysis(
      formattedCnj,
      courtAcronym,
      dataJudHit
    );
  }

  const ai = getGeminiClient();
  const recentMovements = dataJudHit.movements.slice(0, 25);

  const mergedMap = new Map<string, MovementRecord>();
  for (const m of [...citationMovements, ...recentMovements]) {
    const k = `${m.date ?? ''}|${m.code ?? ''}|${m.name}`;
    if (!mergedMap.has(k)) mergedMap.set(k, m);
  }
  const movementsForPrompt = Array.from(mergedMap.values()).slice(0, 35);

  const prompt = `Você é um advogado especialista em contencioso e análise de andamentos processuais brasileiros (Tabelas Processuais Unificadas - TPU/CNJ).

Analise os dados REAIS obtidos exclusivamente pelo número do processo abaixo para responder se há EXPEDIÇÃO DE CITAÇÃO (ignore variações de razão social ou nome de empresa/cliente da planilha):

- Número CNJ: ${formattedCnj}
- Tribunal: ${courtName} (${courtAcronym})
- Dados do DataJud (CNJ): ${
    dataJudHit.found
      ? `Encontrado | Classe: ${dataJudHit.classe ?? 'N/I'} | Órgão Julgador: ${dataJudHit.orgaoJulgador ?? 'N/I'} | Total de movimentações: ${dataJudHit.movements.length}`
      : `Não retornou registro (${dataJudHit.errorMessage ?? '0 hits'})`
  }

Movimentações relevantes extraídas do DataJud:
${movementsForPrompt.length > 0 ? JSON.stringify(movementsForPrompt, null, 2) : 'Nenhuma movimentação retornada.'}

${hasJusbrasilData ? `Resultado da busca automática no Jusbrasil:\n${jusbrasilReport}` : ''}

${hasWebData ? `Resultado da busca pública complementar (DJe / portais):\n${webSearchReport}` : ''}

Critérios de decisão obrigatórios:
1. "EXPEDIDA": Quando houver movimento explícito de expedição/realização de citação (ex: "Expedição de Carta de Citação", "Expedição de Mandado de Citação", "Citação Eletrônica", "Citação por Edital", "Citação", "Carta Precatória Citatória", "Juntada de AR - Citação") nos movimentos do DataJud, no Jusbrasil ou na publicação DJe, independentemente do nome da parte/empresa citada.
2. "CONFERENCIA_NECESSARIA": Quando houver movimento genérico de expedição (ex: "Expedição de documento", "Expedição de mandado", "Ato ordinatório", "Expedição de carta") sem especificar se é citação ou intimação.
3. "NAO_LOCALIZADA": Quando o processo foi encontrado (no DataJud, no Jusbrasil ou DJe) com dados válidos, mas nenhum andamento ou trecho indica expedição de citação.
4. "PROCESSO_NAO_ENCONTRADO": Quando não há dados suficientes do processo em nenhuma das bases.

Sobre "clientAttribution":
- "CONFIRMADA_NA_FONTE": quando o texto/publicação identificar o destinatário da citação nos autos.
- "POSSIVEL_DESTINATARIO_OCULTO_LGPD": quando houver expedição de citação no processo sem identificação explícita do destinatário na base pública.
- "NAO_APLICAVEL": quando não houver expedição de citação.

Regras para "citationDate" e "citationType":
- "citationDate": data da expedição de citação mais recente encontrada no formato YYYY-MM-DD, ou string vazia "" se não houver.
- "citationType": modalidade identificada (ex: "Carta de Citação", "Mandado de Citação", "Citação Eletrônica", "Citação por Edital", "Expedição de Documento"), ou string vazia "" se não houver.
- "explanation": escreva de 2 a 3 frases objetivas em português explicando exatamente o que consta nos autos públicos (DataJud, Jusbrasil ou DJe) para este número de processo, citando o nome do movimento e a data (se houver).`;

  try {
    const response = await generateWithResilience(
      ai,
      (model) => ({
        model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              citationStatus: { type: Type.STRING },
              hasCitationIssuance: { type: Type.BOOLEAN },
              citationDate: { type: Type.STRING },
              citationType: { type: Type.STRING },
              clientAttribution: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
            required: [
              'citationStatus',
              'hasCitationIssuance',
              'citationDate',
              'citationType',
              'clientAttribution',
              'explanation',
            ],
          },
        },
      }),
      true
    );

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as {
      citationStatus: string;
      hasCitationIssuance: boolean;
      citationDate: string;
      citationType: string;
      clientAttribution: string;
      explanation: string;
    };

    const validStatus =
      parsed.citationStatus === 'EXPEDIDA' ||
      parsed.citationStatus === 'CONFERENCIA_NECESSARIA' ||
      parsed.citationStatus === 'NAO_LOCALIZADA' ||
      parsed.citationStatus === 'PROCESSO_NAO_ENCONTRADO'
        ? parsed.citationStatus
        : 'CONFERENCIA_NECESSARIA';

    const validAttr: ClientAttribution =
      parsed.clientAttribution === 'CONFIRMADA_NA_FONTE' ||
      parsed.clientAttribution === 'POSSIVEL_DESTINATARIO_OCULTO_LGPD' ||
      parsed.clientAttribution === 'NAO_APLICAVEL'
        ? parsed.clientAttribution
        : parsed.hasCitationIssuance
          ? 'POSSIVEL_DESTINATARIO_OCULTO_LGPD'
          : 'NAO_APLICAVEL';

    return {
      citationStatus: validStatus,
      hasCitationIssuance: Boolean(parsed.hasCitationIssuance),
      citationDate: parsed.citationDate ? parsed.citationDate : null,
      citationType: parsed.citationType ? parsed.citationType : null,
      clientAttribution: validAttr,
      explanation:
        parsed.explanation ||
        'Análise concluída a partir das movimentações públicas consultadas.',
    };
  } catch {
    // Graceful deterministic fallback if Gemini rate-limits mid-batch
    return deterministicFallbackAnalysis(
      formattedCnj,
      courtAcronym,
      dataJudHit,
      jusbrasilReport
    );
  }
}

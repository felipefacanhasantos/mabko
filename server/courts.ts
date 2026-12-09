import type { CourtInfo } from '../src/types.js';

export const STATE_COURTS: CourtInfo[] = [
  { alias: 'tjac', acronym: 'TJAC', name: 'Tribunal de Justiça do Acre', uf: 'AC', branch: 'Estadual', cnjCode: '8.01', portalUrl: 'https://esaj.tjac.jus.br/cpopg/open.do' },
  { alias: 'tjal', acronym: 'TJAL', name: 'Tribunal de Justiça de Alagoas', uf: 'AL', branch: 'Estadual', cnjCode: '8.02', portalUrl: 'https://www2.tjal.jus.br/cpopg/open.do' },
  { alias: 'tjap', acronym: 'TJAP', name: 'Tribunal de Justiça do Amapá', uf: 'AP', branch: 'Estadual', cnjCode: '8.03', portalUrl: 'https://tucujuris.tjap.jus.br/tucujuris/pages/consultar-processo/consultar-processo.html' },
  { alias: 'tjam', acronym: 'TJAM', name: 'Tribunal de Justiça do Amazonas', uf: 'AM', branch: 'Estadual', cnjCode: '8.04', portalUrl: 'https://consultasaj.tjam.jus.br/cpopg/open.do' },
  { alias: 'tjba', acronym: 'TJBA', name: 'Tribunal de Justiça da Bahia', uf: 'BA', branch: 'Estadual', cnjCode: '8.05', portalUrl: 'https://consultapublicapje.tjba.jus.br/pje/ConsultaPublica/listView.seam' },
  { alias: 'tjce', acronym: 'TJCE', name: 'Tribunal de Justiça do Ceará', uf: 'CE', branch: 'Estadual', cnjCode: '8.06', portalUrl: 'https://esaj.tjce.jus.br/cpopg/open.do' },
  { alias: 'tjdft', acronym: 'TJDFT', name: 'Tribunal de Justiça do Distrito Federal e dos Territórios', uf: 'DF', branch: 'Estadual', cnjCode: '8.07', portalUrl: 'https://pje-consultapublica.tjdft.jus.br/' },
  { alias: 'tjes', acronym: 'TJES', name: 'Tribunal de Justiça do Espírito Santo', uf: 'ES', branch: 'Estadual', cnjCode: '8.08', portalUrl: 'https://sistemas.tjes.jus.br/pje/ConsultaPublica/listView.seam' },
  { alias: 'tjgo', acronym: 'TJGO', name: 'Tribunal de Justiça de Goiás', uf: 'GO', branch: 'Estadual', cnjCode: '8.09', portalUrl: 'https://projudi.tjgo.jus.br/BuscaProcesso' },
  { alias: 'tjma', acronym: 'TJMA', name: 'Tribunal de Justiça do Maranhão', uf: 'MA', branch: 'Estadual', cnjCode: '8.10', portalUrl: 'https://pje.tjma.jus.br/pje/ConsultaPublica/listView.seam' },
  { alias: 'tjmt', acronym: 'TJMT', name: 'Tribunal de Justiça de Mato Grosso', uf: 'MT', branch: 'Estadual', cnjCode: '8.11', portalUrl: 'https://consultapublica.tjmt.jus.br/' },
  { alias: 'tjms', acronym: 'TJMS', name: 'Tribunal de Justiça de Mato Grosso do Sul', uf: 'MS', branch: 'Estadual', cnjCode: '8.12', portalUrl: 'https://esaj.tjms.jus.br/cpopg/open.do' },
  { alias: 'tjmg', acronym: 'TJMG', name: 'Tribunal de Justiça de Minas Gerais', uf: 'MG', branch: 'Estadual', cnjCode: '8.13', portalUrl: 'https://pje-consulta-publica.tjmg.jus.br/' },
  { alias: 'tjpa', acronym: 'TJPA', name: 'Tribunal de Justiça do Pará', uf: 'PA', branch: 'Estadual', cnjCode: '8.14', portalUrl: 'https://consulta-processual-unificada-pje.tjpa.jus.br/' },
  { alias: 'tjpb', acronym: 'TJPB', name: 'Tribunal de Justiça da Paraíba', uf: 'PB', branch: 'Estadual', cnjCode: '8.15', portalUrl: 'https://consultapublica.tjpb.jus.br/pje/ConsultaPublica/listView.seam' },
  { alias: 'tjpr', acronym: 'TJPR', name: 'Tribunal de Justiça do Paraná', uf: 'PR', branch: 'Estadual', cnjCode: '8.16', portalUrl: 'https://consulta.tjpr.jus.br/projudi/' },
  { alias: 'tjpe', acronym: 'TJPE', name: 'Tribunal de Justiça de Pernambuco', uf: 'PE', branch: 'Estadual', cnjCode: '8.17', portalUrl: 'https://srv01.tjpe.jus.br/consultaprocessualunificada/' },
  { alias: 'tjpi', acronym: 'TJPI', name: 'Tribunal de Justiça do Piauí', uf: 'PI', branch: 'Estadual', cnjCode: '8.18', portalUrl: 'https://pje.tjpi.jus.br/1g/ConsultaPublica/listView.seam' },
  { alias: 'tjrj', acronym: 'TJRJ', name: 'Tribunal de Justiça do Rio de Janeiro', uf: 'RJ', branch: 'Estadual', cnjCode: '8.19', portalUrl: 'https://www3.tjrj.jus.br/consultaprocessual/' },
  { alias: 'tjrn', acronym: 'TJRN', name: 'Tribunal de Justiça do Rio Grande do Norte', uf: 'RN', branch: 'Estadual', cnjCode: '8.20', portalUrl: 'https://pje1gconsulta.tjrn.jus.br/' },
  { alias: 'tjrs', acronym: 'TJRS', name: 'Tribunal de Justiça do Rio Grande do Sul', uf: 'RS', branch: 'Estadual', cnjCode: '8.21', portalUrl: 'https://consulta.tjrs.jus.br/consulta-processual/' },
  { alias: 'tjro', acronym: 'TJRO', name: 'Tribunal de Justiça de Rondônia', uf: 'RO', branch: 'Estadual', cnjCode: '8.22', portalUrl: 'https://pjepg.tjro.jus.br/consulta/ConsultaPublica/listView.seam' },
  { alias: 'tjrr', acronym: 'TJRR', name: 'Tribunal de Justiça de Roraima', uf: 'RR', branch: 'Estadual', cnjCode: '8.23', portalUrl: 'https://projudi.tjrr.jus.br/projudi/' },
  { alias: 'tjsc', acronym: 'TJSC', name: 'Tribunal de Justiça de Santa Catarina', uf: 'SC', branch: 'Estadual', cnjCode: '8.24', portalUrl: 'https://eproc1g.tjsc.jus.br/eproc/externo_controlador.php?acao=processo_consulta_publica' },
  { alias: 'tjse', acronym: 'TJSE', name: 'Tribunal de Justiça de Sergipe', uf: 'SE', branch: 'Estadual', cnjCode: '8.25', portalUrl: 'https://www.tjse.jus.br/portal/consultas/consulta-processual' },
  { alias: 'tjsp', acronym: 'TJSP', name: 'Tribunal de Justiça de São Paulo', uf: 'SP', branch: 'Estadual', cnjCode: '8.26', portalUrl: 'https://esaj.tjsp.jus.br/cpopg/open.do' },
  { alias: 'tjto', acronym: 'TJTO', name: 'Tribunal de Justiça do Tocantins', uf: 'TO', branch: 'Estadual', cnjCode: '8.27', portalUrl: 'https://eproc1.tjto.jus.br/eprocV2_prod_1g/externo_controlador.php?acao=processo_consulta_publica' },
];

export const FEDERAL_COURTS: CourtInfo[] = [
  { alias: 'trf1', acronym: 'TRF1', name: 'Tribunal Regional Federal da 1ª Região', uf: 'DF/MG/GO/BA/MT/PA/AM/AC/AP/RO/RR/TO/MA/PI', branch: 'Federal', cnjCode: '4.01', portalUrl: 'https://pje1g.trf1.jus.br/consultapublica/ConsultaPublica/listView.seam' },
  { alias: 'trf2', acronym: 'TRF2', name: 'Tribunal Regional Federal da 2ª Região', uf: 'RJ/ES', branch: 'Federal', cnjCode: '4.02', portalUrl: 'https://eproc.trf2.jus.br/eproc/externo_controlador.php?acao=processo_consulta_publica' },
  { alias: 'trf3', acronym: 'TRF3', name: 'Tribunal Regional Federal da 3ª Região', uf: 'SP/MS', branch: 'Federal', cnjCode: '4.03', portalUrl: 'https://pje1g.trf3.jus.br/pje/ConsultaPublica/listView.seam' },
  { alias: 'trf4', acronym: 'TRF4', name: 'Tribunal Regional Federal da 4ª Região', uf: 'RS/SC/PR', branch: 'Federal', cnjCode: '4.04', portalUrl: 'https://eproc.trf4.jus.br/eproc2trf4/externo_controlador.php?acao=processo_consulta_publica' },
  { alias: 'trf5', acronym: 'TRF5', name: 'Tribunal Regional Federal da 5ª Região', uf: 'PE/CE/AL/PB/RN/SE', branch: 'Federal', cnjCode: '4.05', portalUrl: 'https://pje.trf5.jus.br/pjeconsulta/ConsultaPublica/listView.seam' },
  { alias: 'trf6', acronym: 'TRF6', name: 'Tribunal Regional Federal da 6ª Região', uf: 'MG', branch: 'Federal', cnjCode: '4.06', portalUrl: 'https://eproc1g.trf6.jus.br/eproc/externo_controlador.php?acao=processo_consulta_publica' },
];

export const LABOR_COURTS: CourtInfo[] = Array.from({ length: 24 }, (_, idx) => {
  const num = idx + 1;
  const code = String(num).padStart(2, '0');
  return {
    alias: `trt${num}`,
    acronym: `TRT${num}`,
    name: `Tribunal Regional do Trabalho da ${num}ª Região`,
    uf: 'BR',
    branch: 'Trabalho' as const,
    cnjCode: `5.${code}`,
    portalUrl: `https://pje.trt${num}.jus.br/consultaprocessual/`,
  };
});

export const ELECTORAL_COURTS: CourtInfo[] = [
  { alias: 'tre-ac', acronym: 'TRE-AC', name: 'Tribunal Regional Eleitoral do Acre', uf: 'AC', branch: 'Eleitoral', cnjCode: '6.01', portalUrl: 'https://www.tre-ac.jus.br/' },
  { alias: 'tre-al', acronym: 'TRE-AL', name: 'Tribunal Regional Eleitoral de Alagoas', uf: 'AL', branch: 'Eleitoral', cnjCode: '6.02', portalUrl: 'https://www.tre-al.jus.br/' },
  { alias: 'tre-ap', acronym: 'TRE-AP', name: 'Tribunal Regional Eleitoral do Amapá', uf: 'AP', branch: 'Eleitoral', cnjCode: '6.03', portalUrl: 'https://www.tre-ap.jus.br/' },
  { alias: 'tre-am', acronym: 'TRE-AM', name: 'Tribunal Regional Eleitoral do Amazonas', uf: 'AM', branch: 'Eleitoral', cnjCode: '6.04', portalUrl: 'https://www.tre-am.jus.br/' },
  { alias: 'tre-ba', acronym: 'TRE-BA', name: 'Tribunal Regional Eleitoral da Bahia', uf: 'BA', branch: 'Eleitoral', cnjCode: '6.05', portalUrl: 'https://www.tre-ba.jus.br/' },
  { alias: 'tre-ce', acronym: 'TRE-CE', name: 'Tribunal Regional Eleitoral do Ceará', uf: 'CE', branch: 'Eleitoral', cnjCode: '6.06', portalUrl: 'https://www.tre-ce.jus.br/' },
  { alias: 'tre-df', acronym: 'TRE-DF', name: 'Tribunal Regional Eleitoral do Distrito Federal', uf: 'DF', branch: 'Eleitoral', cnjCode: '6.07', portalUrl: 'https://www.tre-df.jus.br/' },
  { alias: 'tre-es', acronym: 'TRE-ES', name: 'Tribunal Regional Eleitoral do Espírito Santo', uf: 'ES', branch: 'Eleitoral', cnjCode: '6.08', portalUrl: 'https://www.tre-es.jus.br/' },
  { alias: 'tre-go', acronym: 'TRE-GO', name: 'Tribunal Regional Eleitoral de Goiás', uf: 'GO', branch: 'Eleitoral', cnjCode: '6.09', portalUrl: 'https://www.tre-go.jus.br/' },
  { alias: 'tre-ma', acronym: 'TRE-MA', name: 'Tribunal Regional Eleitoral do Maranhão', uf: 'MA', branch: 'Eleitoral', cnjCode: '6.10', portalUrl: 'https://www.tre-ma.jus.br/' },
  { alias: 'tre-mt', acronym: 'TRE-MT', name: 'Tribunal Regional Eleitoral de Mato Grosso', uf: 'MT', branch: 'Eleitoral', cnjCode: '6.11', portalUrl: 'https://www.tre-mt.jus.br/' },
  { alias: 'tre-ms', acronym: 'TRE-MS', name: 'Tribunal Regional Eleitoral de Mato Grosso do Sul', uf: 'MS', branch: 'Eleitoral', cnjCode: '6.12', portalUrl: 'https://www.tre-ms.jus.br/' },
  { alias: 'tre-mg', acronym: 'TRE-MG', name: 'Tribunal Regional Eleitoral de Minas Gerais', uf: 'MG', branch: 'Eleitoral', cnjCode: '6.13', portalUrl: 'https://www.tre-mg.jus.br/' },
  { alias: 'tre-pa', acronym: 'TRE-PA', name: 'Tribunal Regional Eleitoral do Pará', uf: 'PA', branch: 'Eleitoral', cnjCode: '6.14', portalUrl: 'https://www.tre-pa.jus.br/' },
  { alias: 'tre-pb', acronym: 'TRE-PB', name: 'Tribunal Regional Eleitoral da Paraíba', uf: 'PB', branch: 'Eleitoral', cnjCode: '6.15', portalUrl: 'https://www.tre-pb.jus.br/' },
  { alias: 'tre-pr', acronym: 'TRE-PR', name: 'Tribunal Regional Eleitoral do Paraná', uf: 'PR', branch: 'Eleitoral', cnjCode: '6.16', portalUrl: 'https://www.tre-pr.jus.br/' },
  { alias: 'tre-pe', acronym: 'TRE-PE', name: 'Tribunal Regional Eleitoral de Pernambuco', uf: 'PE', branch: 'Eleitoral', cnjCode: '6.17', portalUrl: 'https://www.tre-pe.jus.br/' },
  { alias: 'tre-pi', acronym: 'TRE-PI', name: 'Tribunal Regional Eleitoral do Piauí', uf: 'PI', branch: 'Eleitoral', cnjCode: '6.18', portalUrl: 'https://www.tre-pi.jus.br/' },
  { alias: 'tre-rj', acronym: 'TRE-RJ', name: 'Tribunal Regional Eleitoral do Rio de Janeiro', uf: 'RJ', branch: 'Eleitoral', cnjCode: '6.19', portalUrl: 'https://www.tre-rj.jus.br/' },
  { alias: 'tre-rn', acronym: 'TRE-RN', name: 'Tribunal Regional Eleitoral do Rio Grande do Norte', uf: 'RN', branch: 'Eleitoral', cnjCode: '6.20', portalUrl: 'https://www.tre-rn.jus.br/' },
  { alias: 'tre-rs', acronym: 'TRE-RS', name: 'Tribunal Regional Eleitoral do Rio Grande do Sul', uf: 'RS', branch: 'Eleitoral', cnjCode: '6.21', portalUrl: 'https://www.tre-rs.jus.br/' },
  { alias: 'tre-ro', acronym: 'TRE-RO', name: 'Tribunal Regional Eleitoral de Rondônia', uf: 'RO', branch: 'Eleitoral', cnjCode: '6.22', portalUrl: 'https://www.tre-ro.jus.br/' },
  { alias: 'tre-rr', acronym: 'TRE-RR', name: 'Tribunal Regional Eleitoral de Roraima', uf: 'RR', branch: 'Eleitoral', cnjCode: '6.23', portalUrl: 'https://www.tre-rr.jus.br/' },
  { alias: 'tre-sc', acronym: 'TRE-SC', name: 'Tribunal Regional Eleitoral de Santa Catarina', uf: 'SC', branch: 'Eleitoral', cnjCode: '6.24', portalUrl: 'https://www.tre-sc.jus.br/' },
  { alias: 'tre-se', acronym: 'TRE-SE', name: 'Tribunal Regional Eleitoral de Sergipe', uf: 'SE', branch: 'Eleitoral', cnjCode: '6.25', portalUrl: 'https://www.tre-se.jus.br/' },
  { alias: 'tre-sp', acronym: 'TRE-SP', name: 'Tribunal Regional Eleitoral de São Paulo', uf: 'SP', branch: 'Eleitoral', cnjCode: '6.26', portalUrl: 'https://www.tre-sp.jus.br/' },
  { alias: 'tre-to', acronym: 'TRE-TO', name: 'Tribunal Regional Eleitoral do Tocantins', uf: 'TO', branch: 'Eleitoral', cnjCode: '6.27', portalUrl: 'https://www.tre-to.jus.br/' },
];

export const MILITARY_COURTS: CourtInfo[] = [
  { alias: 'tjmmg', acronym: 'TJMMG', name: 'Tribunal de Justiça Militar de Minas Gerais', uf: 'MG', branch: 'Militar', cnjCode: '9.13', portalUrl: 'https://www.tjmmg.jus.br/' },
  { alias: 'tjmrs', acronym: 'TJMRS', name: 'Tribunal de Justiça Militar do Rio Grande do Sul', uf: 'RS', branch: 'Militar', cnjCode: '9.21', portalUrl: 'https://www.tjmrs.jus.br/' },
  { alias: 'tjmsp', acronym: 'TJMSP', name: 'Tribunal de Justiça Militar de São Paulo', uf: 'SP', branch: 'Militar', cnjCode: '9.26', portalUrl: 'https://www.tjmsp.jus.br/' },
];

export const SUPERIOR_COURTS: CourtInfo[] = [
  { alias: 'stj', acronym: 'STJ', name: 'Superior Tribunal de Justiça', uf: 'BR', branch: 'Superior', cnjCode: '3.00', portalUrl: 'https://processo.stj.jus.br/processo/pesquisa/' },
  { alias: 'tst', acronym: 'TST', name: 'Tribunal Superior do Trabalho', uf: 'BR', branch: 'Superior', cnjCode: '5.00', portalUrl: 'https://consultaprocessual.tst.jus.br/consultaProcessual/' },
  { alias: 'tse', acronym: 'TSE', name: 'Tribunal Superior Eleitoral', uf: 'BR', branch: 'Superior', cnjCode: '6.00', portalUrl: 'https://www.tse.jus.br/' },
  { alias: 'stm', acronym: 'STM', name: 'Superior Tribunal Militar', uf: 'BR', branch: 'Superior', cnjCode: '7.00', portalUrl: 'https://www.stm.jus.br/' },
];

export const ALL_COURTS: CourtInfo[] = [
  ...STATE_COURTS,
  ...FEDERAL_COURTS,
  ...LABOR_COURTS,
  ...ELECTORAL_COURTS,
  ...MILITARY_COURTS,
  ...SUPERIOR_COURTS,
];

const STATE_NAME_TO_UF: Record<string, string> = {
  acre: 'AC',
  alagoas: 'AL',
  amapa: 'AP',
  amazonas: 'AM',
  bahia: 'BA',
  ceara: 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  goias: 'GO',
  maranhao: 'MA',
  'mato grosso': 'MT',
  'mato grosso do sul': 'MS',
  'minas gerais': 'MG',
  para: 'PA',
  paraiba: 'PB',
  parana: 'PR',
  pernambuco: 'PE',
  piaui: 'PI',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rio grande do sul': 'RS',
  rondonia: 'RO',
  roraima: 'RR',
  'santa catarina': 'SC',
  'sao paulo': 'SP',
  sergipe: 'SE',
  tocantins: 'TO',
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isUnlocatedOrPlaceholder(normValue: string): boolean {
  if (!normValue) return true;
  const compact = normValue.replace(/[^a-z0-9/]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!compact || compact === '-' || compact === 'n/a' || compact === 'na' || compact === 's/i' || compact === 's/n' || compact === 'nd' || compact === 'n/d') {
    return true;
  }
  return (
    compact.includes('nao localiz') ||
    compact.includes('nao encontrad') ||
    compact.includes('nao informad') ||
    compact.includes('nao identificad') ||
    compact.includes('nao se aplica') ||
    compact.includes('sem uf') ||
    compact.includes('sem estado') ||
    compact.includes('desconhecid') ||
    compact.includes('indefinid') ||
    compact === 'null' ||
    compact === 'none' ||
    compact === 'vazio'
  );
}

export interface ParsedCnj {
  raw: string;
  digits: string;
  formatted: string;
  isValidLength: boolean;
  isValidCheckDigit: boolean;
  branchDigit: string | null; // J
  tribunalDigits: string | null; // TR
  cnjCode: string | null; // J.TR
}

export function parseCnjNumber(input: string): ParsedCnj {
  const raw = String(input ?? '').trim();

  // Prefer extracting an explicit CNJ pattern first so trailing notes/varas don't add extra digits
  const explicitMatch = raw.match(/\d{6,7}\s*-\s*\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/);
  let digits = (explicitMatch ? explicitMatch[0] : raw).replace(/\D/g, '');

  // Handle spreadsheets that stripped leading zeros on 18-19 digit numeric cells
  if (digits.length >= 16 && digits.length < 20) {
    digits = digits.padStart(20, '0');
  }

  if (digits.length !== 20) {
    return {
      raw,
      digits,
      formatted: raw,
      isValidLength: false,
      isValidCheckDigit: false,
      branchDigit: null,
      tribunalDigits: null,
      cnjCode: null,
    };
  }

  const nnnnnnn = digits.slice(0, 7);
  const dd = digits.slice(7, 9);
  const aaaa = digits.slice(9, 13);
  const j = digits.slice(13, 14);
  const tr = digits.slice(14, 16);
  const oooo = digits.slice(16, 20);

  const formatted = `${nnnnnnn}-${dd}.${aaaa}.${j}.${tr}.${oooo}`;
  let isValidCheckDigit = false;
  try {
    const checkNum = BigInt(`${nnnnnnn}${aaaa}${j}${tr}${oooo}${dd}`);
    isValidCheckDigit = checkNum % 97n === 1n;
  } catch {
    isValidCheckDigit = false;
  }

  return {
    raw,
    digits,
    formatted,
    isValidLength: true,
    isValidCheckDigit,
    branchDigit: j,
    tribunalDigits: tr,
    cnjCode: `${j}.${tr}`,
  };
}

export function resolveCourtFromRow(
  stateInput: string,
  courtInput: string,
  parsedCnj: ParsedCnj
): { court: CourtInfo | null; mismatchWarning: string | null } {
  const rawNormCourt = normalizeText(courtInput);
  const normCourt = isUnlocatedOrPlaceholder(rawNormCourt)
    ? ''
    : rawNormCourt.replace(/[^a-z0-9]/g, '');

  const normState = normalizeText(stateInput);
  const stateIsMissingOrUnlocated = isUnlocatedOrPlaceholder(normState);

  // Resolve authoritative court from CNJ code J.TR (e.g. 8.19 -> TJRJ, 8.26 -> TJSP, 4.02 -> TRF2, 5.01 -> TRT1, 6.19 -> TRE-RJ)
  const cnjCourt = parsedCnj.cnjCode
    ? ALL_COURTS.find((c) => c.cnjCode === parsedCnj.cnjCode) ?? null
    : null;

  // 1. Explicit court column (e.g., TJSP, TJRJ, TRF2, TRT1, TRE-RJ)
  if (normCourt) {
    const byExplicitCourt = ALL_COURTS.find(
      (c) =>
        c.alias.replace(/[^a-z0-9]/g, '') === normCourt ||
        c.acronym.toLowerCase().replace(/[^a-z0-9]/g, '') === normCourt
    );
    if (byExplicitCourt) {
      if (cnjCourt && cnjCourt.alias !== byExplicitCourt.alias) {
        return {
          court: cnjCourt,
          mismatchWarning: `A planilha informou ${byExplicitCourt.acronym}, mas o código CNJ (${parsedCnj.cnjCode}) pertence ao ${cnjCourt.acronym}; consulta direcionada ao ${cnjCourt.acronym}.`,
        };
      }
      return { court: byExplicitCourt, mismatchWarning: null };
    }
  }

  // 2. State input might itself contain a court acronym (e.g. "TJSP", "TJ-RJ", "TRF2")
  if (!stateIsMissingOrUnlocated) {
    const normStateCompact = normState.replace(/[^a-z0-9]/g, '');
    if (normStateCompact) {
      const byAcronymInState = ALL_COURTS.find(
        (c) =>
          c.alias.replace(/[^a-z0-9]/g, '') === normStateCompact ||
          c.acronym.toLowerCase().replace(/[^a-z0-9]/g, '') === normStateCompact
      );
      if (byAcronymInState) {
        if (cnjCourt && cnjCourt.alias !== byAcronymInState.alias) {
          return {
            court: cnjCourt,
            mismatchWarning: `A planilha informou ${byAcronymInState.acronym}, mas o código CNJ (${parsedCnj.cnjCode}) pertence ao ${cnjCourt.acronym}; consulta direcionada ao ${cnjCourt.acronym}.`,
          };
        }
        return { court: byAcronymInState, mismatchWarning: null };
      }
    }
  }

  // 3. Resolve UF from state input (either 2-letter UF or full state name), skipping placeholders like "não localizado"
  let uf: string | null = null;
  if (!stateIsMissingOrUnlocated) {
    const upperState = normState.toUpperCase();
    if (/^[A-Z]{2}$/.test(upperState) && STATE_COURTS.some((c) => c.uf === upperState)) {
      uf = upperState;
    } else if (STATE_NAME_TO_UF[normState]) {
      uf = STATE_NAME_TO_UF[normState];
    } else {
      // Check all 2-letter tokens (preferring rightmost valid UF, e.g. "Comarca de Campinas - SP")
      const tokens = Array.from(stateInput.toUpperCase().matchAll(/\b([A-Z]{2})\b/g)).map(
        (m) => m[1]
      );
      for (let i = tokens.length - 1; i >= 0; i--) {
        if (STATE_COURTS.some((c) => c.uf === tokens[i])) {
          uf = tokens[i];
          break;
        }
      }
      if (!uf) {
        // Substring match for full state names (e.g. "Foro de Minas Gerais")
        for (const [stateName, stateUf] of Object.entries(STATE_NAME_TO_UF)) {
          if (normState.includes(stateName)) {
            uf = stateUf;
            break;
          }
        }
      }
    }
  }

  if (uf) {
    const stateTj = STATE_COURTS.find((c) => c.uf === uf) ?? null;

    // Always respect the authoritative J.TR tribunal code inside the 20-digit CNJ number
    if (cnjCourt) {
      if (stateTj && cnjCourt.alias !== stateTj.alias) {
        const isSameUfBranch =
          cnjCourt.branch === 'Federal' ||
          cnjCourt.branch === 'Trabalho' ||
          cnjCourt.branch === 'Eleitoral' ||
          cnjCourt.branch === 'Militar' ||
          cnjCourt.branch === 'Superior';
        return {
          court: cnjCourt,
          mismatchWarning: isSameUfBranch
            ? `Processo identificado pelo CNJ como Justiça ${cnjCourt.branch} (${cnjCourt.acronym}) para ${uf}.`
            : `Atenção: o estado informado foi ${uf} (${stateTj.acronym}), mas o número CNJ (${parsedCnj.cnjCode}) pertence ao ${cnjCourt.acronym}; roteado para ${cnjCourt.acronym}.`,
        };
      }
      return { court: cnjCourt, mismatchWarning: null };
    }

    if (stateTj) {
      return { court: stateTj, mismatchWarning: null };
    }
  }

  // 4. Fallback: infer TJ / TRF / TRT / TRE / Superior directly from the CNJ number when UF is "não localizado", empty, or unrecognized
  if (cnjCourt) {
    return {
      court: cnjCourt,
      mismatchWarning:
        stateInput && !stateIsMissingOrUnlocated
          ? `Estado "${stateInput}" não reconhecido; roteado automaticamente pelo número do processo (${cnjCourt.acronym}).`
          : null,
    };
  }

  return { court: null, mismatchWarning: null };
}

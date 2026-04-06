// ─── Definições de schema para contract testing estrito ─────────────────────

/**
 * Validador de campo: string typeof ('string', 'number', etc.) ou predicado.
 */
export type ValidadorCampo = string | ((valor: unknown) => boolean);

export interface DefinicaoSchema {
  [campo: string]: ValidadorCampo;
}

// ─── Predicados reutilizáveis ───────────────────────────────────────────────

export const ehArray = (v: unknown): boolean => Array.isArray(v);

export const ehStringOuArrayDeStrings = (v: unknown): boolean =>
  typeof v === 'string' ||
  (Array.isArray(v) && v.every((item) => typeof item === 'string'));

export const ehRecordStringNumero = (v: unknown): boolean =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v as Record<string, unknown>).every((val) => typeof val === 'number');

export const ehIsoTimestamp = (v: unknown): boolean => {
  if (typeof v !== 'string') return false;
  try {
    return new Date(v).toISOString() === v;
  } catch {
    return false;
  }
};

// ─── Schemas ────────────────────────────────────────────────────────────────

export const SCHEMA_VEICULO: DefinicaoSchema = {
  id: 'number',
  placa: 'string',
  renavam: 'string',
  proprietario: 'string',
  modelo: 'string',
  ano: 'number',
  cor: 'string',
  criadoEm: 'string',
};

export const SCHEMA_DEBITO_CALCULADO: DefinicaoSchema = {
  id: 'number',
  tipo: 'string',
  descricao: 'string',
  valor: 'number',
  percentualMulta: 'number',
  percentualJuros: 'number',
  vencimento: 'string',
  status: 'string',
  criadoEm: 'string',
  veiculoId: 'number',
  valorMulta: 'number',
  valorJuros: 'number',
  valorTotal: 'number',
};

export const SCHEMA_LISTAGEM: DefinicaoSchema = {
  data: ehArray,
  total: 'number',
  page: 'number',
  limit: 'number',
};

export const SCHEMA_RESPOSTA_ERRO: DefinicaoSchema = {
  codigoStatus: 'number',
  erro: 'string',
  mensagem: ehStringOuArrayDeStrings,
  caminho: 'string',
  metodo: 'string',
  timestamp: ehIsoTimestamp,
};

export const SCHEMA_RESUMO: DefinicaoSchema = {
  placa: 'string',
  proprietario: 'string',
  totalDebitos: 'number',
  valorTotal: 'number',
  porTipo: ehRecordStringNumero,
};

export const SCHEMA_RELATORIO_INADIMPLENCIA: DefinicaoSchema = {
  veiculos: ehArray,
  totalVeiculos: 'number',
  valorTotalGeral: 'number',
};

export const SCHEMA_ITEM_INADIMPLENCIA: DefinicaoSchema = {
  placa: 'string',
  proprietario: 'string',
  modelo: 'string',
  totalDebitosVencidos: 'number',
  valorTotalVencido: 'number',
};

export const SCHEMA_LOGIN: DefinicaoSchema = {
  token: 'string',
};

/** GET /v1/debitos/:id retorna a relação veiculo junto ao débito calculado */
export const SCHEMA_DEBITO_CALCULADO_COM_VEICULO: DefinicaoSchema = {
  ...SCHEMA_DEBITO_CALCULADO,
  veiculo: (v: unknown): boolean =>
    typeof v === 'object' && v !== null && !Array.isArray(v),
};

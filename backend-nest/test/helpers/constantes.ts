// ─── Constantes compartilhadas entre arquivos e2e ──────────────────────────

export const PLACA_INEXISTENTE = 'ZZZ0000';
export const ID_INEXISTENTE = 999999;

export const PLACAS_INVALIDAS = [
  { valor: '123ABCD', descricao: 'números antes de letras' },
  { valor: 'AB12345', descricao: 'apenas 2 letras iniciais' },
  { valor: 'ABCD123', descricao: '4 letras iniciais' },
  { valor: 'ABC-1234', descricao: 'contém hífen' },
  { valor: '12345', descricao: 'apenas dígitos' },
  { valor: 'A1B2C3D', descricao: 'letras e dígitos alternados' },
];

export const MENSAGEM_PLACA_INVALIDA = 'Placa inválida. Formatos aceitos: ABC1234 ou ABC1D23';

export const CAMPOS_DEBITO_CALCULADO = [
  'id', 'tipo', 'descricao', 'valor', 'percentualMulta', 'percentualJuros',
  'vencimento', 'status', 'criadoEm', 'veiculoId', 'valorMulta', 'valorJuros', 'valorTotal',
] as const;

export const CAMPOS_VEICULO = ['id', 'placa', 'renavam', 'proprietario', 'modelo', 'ano', 'cor', 'criadoEm'] as const;
export const CAMPOS_LISTAGEM = ['data', 'total', 'page', 'limit'] as const;

export const CAMPOS_ITEM_INADIMPLENCIA = [
  'placa', 'proprietario', 'modelo', 'totalDebitosVencidos', 'valorTotalVencido',
] as const;

export const CAMPOS_RELATORIO_INADIMPLENCIA = ['veiculos', 'totalVeiculos', 'valorTotalGeral'] as const;

export const CAMPOS_RESUMO = ['placa', 'proprietario', 'totalDebitos', 'valorTotal', 'porTipo'] as const;
export const CAMPOS_LOGIN = ['token'] as const;
export const CAMPOS_RESPOSTA_ERRO = ['codigoStatus', 'erro', 'mensagem', 'caminho', 'metodo', 'timestamp'] as const;

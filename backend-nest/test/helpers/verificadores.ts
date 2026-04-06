import {
  DefinicaoSchema,
  SCHEMA_VEICULO,
  SCHEMA_DEBITO_CALCULADO,
  SCHEMA_LISTAGEM,
  SCHEMA_RESPOSTA_ERRO,
} from './schemas';

// ─── Verificador genérico de schema estrito ─────────────────────────────────

/**
 * Verifica que:
 * 1. TODOS os campos do schema existem no objeto
 * 2. NENHUM campo extra existe além do schema
 * 3. Cada campo passa na validação de tipo/predicado
 */
export function verificarSchemaEstrito(
  objeto: Record<string, unknown>,
  schema: DefinicaoSchema,
  contexto = 'objeto',
): void {
  const camposEsperados = Object.keys(schema);
  const camposRecebidos = Object.keys(objeto);

  // Campos extras não permitidos
  const extras = camposRecebidos.filter((c) => !camposEsperados.includes(c));
  if (extras.length > 0) {
    throw new Error(`${contexto}: campos inesperados encontrados: [${extras.join(', ')}]`);
  }

  // Campos ausentes
  const ausentes = camposEsperados.filter((c) => !camposRecebidos.includes(c));
  if (ausentes.length > 0) {
    throw new Error(`${contexto}: campos obrigatórios ausentes: [${ausentes.join(', ')}]`);
  }

  // Validação de tipo para cada campo
  for (const [campo, validador] of Object.entries(schema)) {
    const valor = objeto[campo];
    if (typeof validador === 'string') {
      expect(typeof valor).toBe(validador);
    } else if (typeof validador === 'function') {
      if (!validador(valor)) {
        throw new Error(
          `${contexto}.${campo}: valor ${JSON.stringify(valor)} não passou na validação`,
        );
      }
    }
  }
}

// ─── Facades retrocompatíveis ───────────────────────────────────────────────

export function verificarFormatoRespostaErro(
  corpo: Record<string, unknown>,
  codigoEsperado: number,
): void {
  verificarSchemaEstrito(corpo, SCHEMA_RESPOSTA_ERRO, 'RespostaErro');
  expect(corpo.codigoStatus).toBe(codigoEsperado);
}

export function verificarEstruturaVeiculo(veiculo: Record<string, unknown>): void {
  verificarSchemaEstrito(veiculo, SCHEMA_VEICULO, 'Veiculo');
}

export function verificarEstruturaPaginacao(corpo: Record<string, unknown>): void {
  verificarSchemaEstrito(corpo, SCHEMA_LISTAGEM, 'ListagemPaginada');
}

export function verificarEstruturaDebitoCalculado(corpo: Record<string, unknown>): void {
  verificarSchemaEstrito(corpo, SCHEMA_DEBITO_CALCULADO, 'DebitoCalculado');
}

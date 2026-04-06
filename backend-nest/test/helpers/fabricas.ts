import { INestApplication } from '@nestjs/common';
import request from 'supertest';

// ─── Geração de placas únicas ───────────────────────────────────────────────

let contadorGlobal = 0;

export function gerarPlacaUnica(prefixo = 'TST'): string {
  contadorGlobal++;
  const digitos = String(contadorGlobal).padStart(4, '0');
  return `${prefixo}${digitos}`;
}

// ─── Fábricas de criação via API ────────────────────────────────────────────

export async function criarVeiculoViaApi(
  app: INestApplication,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const placa = (overrides.placa as string) || gerarPlacaUnica();

  const dados = {
    renavam: `${Date.now()}${contadorGlobal}`,
    proprietario: 'Proprietário Teste',
    modelo: 'Modelo Teste',
    ano: 2022,
    cor: 'Prata',
    ...overrides,
    placa,
  };

  const resposta = await request(app.getHttpServer())
    .post('/v1/veiculos')
    .set('Authorization', `Bearer ${token}`)
    .send(dados);

  expect(resposta.status).toBe(201);
  return resposta.body;
}

export async function criarDebitoViaApi(
  app: INestApplication,
  token: string,
  veiculoId: number,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const dados = {
    veiculoId,
    tipo: 'IPVA',
    descricao: 'Débito de teste',
    valor: 1000,
    percentualMulta: 10,
    percentualJuros: 5,
    vencimento: '2025-12-31',
    ...overrides,
  };

  const resposta = await request(app.getHttpServer())
    .post('/v1/debitos')
    .set('Authorization', `Bearer ${token}`)
    .send(dados);

  expect(resposta.status).toBe(201);
  return resposta.body;
}

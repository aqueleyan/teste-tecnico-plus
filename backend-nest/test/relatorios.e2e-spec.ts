import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { criarAppTeste, limparBanco, loginComoAdmin } from './setup-e2e';

// ─── Constantes ──────────────────────────────────────────────────────────────

const CAMPOS_ITEM_INADIMPLENCIA = [
  'placa', 'proprietario', 'modelo', 'totalDebitosVencidos', 'valorTotalVencido',
] as const;

const CAMPOS_RELATORIO_INADIMPLENCIA = ['veiculos', 'totalVeiculos', 'valorTotalGeral'] as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

let contadorVeiculo = 0;

function gerarPlacaUnica(): string {
  contadorVeiculo++;
  const digitos = String(contadorVeiculo).padStart(4, '0');
  return `REL${digitos}`;
}

async function criarVeiculoViaApi(
  app: INestApplication,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const placa = gerarPlacaUnica();

  const dados = {
    placa,
    renavam: `${Date.now()}${contadorVeiculo}`,
    proprietario: 'Proprietário Teste',
    modelo: 'Modelo Teste',
    ano: 2022,
    cor: 'Prata',
    ...overrides,
  };

  const resposta = await request(app.getHttpServer())
    .post('/v1/veiculos')
    .set('Authorization', `Bearer ${token}`)
    .send(dados);

  expect(resposta.status).toBe(201);
  return resposta.body;
}

async function criarDebitoViaApi(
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

function verificarFormatoRespostaErro(
  corpo: Record<string, unknown>,
  codigoEsperado: number,
): void {
  expect(corpo).toHaveProperty('codigoStatus', codigoEsperado);
  expect(corpo).toHaveProperty('erro');
  expect(corpo).toHaveProperty('mensagem');
  expect(corpo).toHaveProperty('caminho');
  expect(corpo).toHaveProperty('metodo');
  expect(corpo).toHaveProperty('timestamp');

  expect(typeof corpo.erro).toBe('string');
  expect(typeof corpo.caminho).toBe('string');
  expect(typeof corpo.metodo).toBe('string');
  expect(typeof corpo.timestamp).toBe('string');
  expect(new Date(corpo.timestamp as string).toISOString()).toBe(corpo.timestamp);
}

/**
 * Filtra os veículos do relatório para considerar apenas os criados
 * pelos testes (placa com prefixo REL), isolando dos dados do seed.
 */
function filtrarVeiculosCriados(
  veiculos: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  return veiculos.filter((v) => (v.placa as string).startsWith('REL'));
}

// ─── Testes ──────────────────────────────────────────────────────────────────

describe('Relatórios E2E', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    app = await criarAppTeste();
    await limparBanco(app);
    token = await loginComoAdmin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  // ─── GET /v1/relatorios/inadimplencia ─────────────────────────────────────

  describe('GET /v1/relatorios/inadimplencia', () => {

    // ─── Com dados controlados ────────────────────────────────────────────

    describe('com dados controlados', () => {
      let veiculoA: Record<string, unknown>;
      let veiculoB: Record<string, unknown>;
      let veiculoC: Record<string, unknown>;

      beforeAll(async () => {
        await limparBanco(app);
        token = await loginComoAdmin(app);

        veiculoA = await criarVeiculoViaApi(app, token, {
          proprietario: 'Proprietário A',
          modelo: 'Modelo A',
        });

        veiculoB = await criarVeiculoViaApi(app, token, {
          proprietario: 'Proprietário B',
          modelo: 'Modelo B',
        });

        veiculoC = await criarVeiculoViaApi(app, token, {
          proprietario: 'Proprietário C',
          modelo: 'Modelo C',
        });

        // veiculoA: débito1 VENCIDO → valorTotal = 1000 + 100 + 50 = 1150
        await criarDebitoViaApi(app, token, veiculoA.id as number, {
          tipo: 'IPVA',
          status: 'VENCIDO',
          valor: 1000,
          percentualMulta: 10,
          percentualJuros: 5,
        });

        // veiculoA: débito2 VENCIDO → valorTotal = 500 + 0 + 0 = 500
        await criarDebitoViaApi(app, token, veiculoA.id as number, {
          tipo: 'MULTA',
          status: 'VENCIDO',
          valor: 500,
          percentualMulta: 0,
          percentualJuros: 0,
        });

        // veiculoB: débito3 VENCIDO → valorTotal = 2000 + 100 + 0 = 2100
        await criarDebitoViaApi(app, token, veiculoB.id as number, {
          tipo: 'IPVA',
          status: 'VENCIDO',
          valor: 2000,
          percentualMulta: 5,
          percentualJuros: 0,
        });

        // veiculoC: débito4 PAGO → NÃO deve aparecer
        await criarDebitoViaApi(app, token, veiculoC.id as number, {
          tipo: 'MULTA',
          status: 'PAGO',
          valor: 300,
          percentualMulta: 0,
          percentualJuros: 0,
        });

        // veiculoA: débito5 PENDENTE → NÃO deve aparecer
        await criarDebitoViaApi(app, token, veiculoA.id as number, {
          tipo: 'LICENCIAMENTO',
          status: 'PENDENTE',
          valor: 100,
          percentualMulta: 0,
          percentualJuros: 0,
        });
      });

      it('deve retornar 200 com estrutura correta do relatório', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);

        for (const campo of CAMPOS_RELATORIO_INADIMPLENCIA) {
          expect(resposta.body).toHaveProperty(campo);
        }

        expect(Array.isArray(resposta.body.veiculos)).toBe(true);
        expect(typeof resposta.body.totalVeiculos).toBe('number');
        expect(typeof resposta.body.valorTotalGeral).toBe('number');
      });

      it('deve incluir apenas veículos com débitos VENCIDOS', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        const veiculosCriados = filtrarVeiculosCriados(resposta.body.veiculos);

        // Apenas veiculoA e veiculoB têm débitos VENCIDOS entre os controlados
        expect(veiculosCriados).toHaveLength(2);

        const placas = veiculosCriados.map((v) => v.placa);
        expect(placas).toContain(veiculoA.placa);
        expect(placas).toContain(veiculoB.placa);
        expect(placas).not.toContain(veiculoC.placa);
      });

      it('deve ordenar veículos por valorTotalVencido decrescente', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        const veiculos = resposta.body.veiculos as Array<Record<string, unknown>>;

        // Verificar ordenação global: cada item tem valor >= próximo
        for (let i = 0; i < veiculos.length - 1; i++) {
          expect(veiculos[i].valorTotalVencido as number)
            .toBeGreaterThanOrEqual(veiculos[i + 1].valorTotalVencido as number);
        }

        // veiculoB (2100) deve vir antes de veiculoA (1650)
        const indiceB = veiculos.findIndex((v) => v.placa === veiculoB.placa);
        const indiceA = veiculos.findIndex((v) => v.placa === veiculoA.placa);
        expect(indiceB).toBeLessThan(indiceA);
      });

      it('deve calcular totalDebitosVencidos por veículo', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        const veiculos = resposta.body.veiculos as Array<Record<string, unknown>>;

        const itemB = veiculos.find((v) => v.placa === veiculoB.placa);
        const itemA = veiculos.find((v) => v.placa === veiculoA.placa);

        expect(itemB!.totalDebitosVencidos).toBe(1);
        expect(itemA!.totalDebitosVencidos).toBe(2);
      });

      it('deve calcular valorTotalVencido com multa e juros inclusos', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        const veiculos = resposta.body.veiculos as Array<Record<string, unknown>>;

        const itemB = veiculos.find((v) => v.placa === veiculoB.placa);
        const itemA = veiculos.find((v) => v.placa === veiculoA.placa);

        // veiculoB: 2000 + 2000*5/100 + 0 = 2100
        expect(itemB!.valorTotalVencido).toBeCloseTo(2100, 2);

        // veiculoA: (1000 + 100 + 50) + (500 + 0 + 0) = 1650
        expect(itemA!.valorTotalVencido).toBeCloseTo(1650, 2);
      });

      it('deve calcular valorTotalGeral como soma de todos os veículos', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        const veiculosCriados = filtrarVeiculosCriados(resposta.body.veiculos);
        const somaCriados = veiculosCriados.reduce(
          (acc, v) => acc + (v.valorTotalVencido as number), 0,
        );

        // A soma dos veículos controlados (2100 + 1650 = 3750)
        expect(somaCriados).toBeCloseTo(3750, 2);

        // totalVeiculos e valorTotalGeral incluem seed + criados, devem ser >= nossos valores
        expect(resposta.body.totalVeiculos).toBeGreaterThanOrEqual(2);
        expect(resposta.body.valorTotalGeral).toBeGreaterThanOrEqual(3750);

        // Verificar consistência: totalVeiculos === veiculos.length
        expect(resposta.body.totalVeiculos).toBe(resposta.body.veiculos.length);

        // Verificar consistência: valorTotalGeral === soma de todos
        const somaTotal = (resposta.body.veiculos as Array<Record<string, unknown>>)
          .reduce((acc, v) => acc + (v.valorTotalVencido as number), 0);
        expect(resposta.body.valorTotalGeral).toBeCloseTo(somaTotal, 2);
      });

      it('deve incluir placa, proprietário e modelo de cada veículo', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        const veiculos = resposta.body.veiculos as Array<Record<string, unknown>>;

        for (const item of veiculos) {
          for (const campo of CAMPOS_ITEM_INADIMPLENCIA) {
            expect(item).toHaveProperty(campo);
          }

          expect(typeof item.placa).toBe('string');
          expect(typeof item.proprietario).toBe('string');
          expect(typeof item.modelo).toBe('string');
          expect(typeof item.totalDebitosVencidos).toBe('number');
          expect(typeof item.valorTotalVencido).toBe('number');
        }

        const itemA = veiculos.find((v) => v.placa === veiculoA.placa);
        const itemB = veiculos.find((v) => v.placa === veiculoB.placa);

        expect(itemA!.proprietario).toBe('Proprietário A');
        expect(itemA!.modelo).toBe('Modelo A');
        expect(itemB!.proprietario).toBe('Proprietário B');
        expect(itemB!.modelo).toBe('Modelo B');
      });

      it('deve ignorar débitos com status PENDENTE ou PAGO', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        const veiculos = resposta.body.veiculos as Array<Record<string, unknown>>;

        // veiculoA tem débito5 PENDENTE que NÃO deve inflar a contagem (continua 2)
        const itemA = veiculos.find((v) => v.placa === veiculoA.placa);
        expect(itemA!.totalDebitosVencidos).toBe(2);

        // veiculoC tem apenas débito PAGO e NÃO deve aparecer
        const placas = veiculos.map((v) => v.placa);
        expect(placas).not.toContain(veiculoC.placa);
      });
    });

    // ─── Quando não há débitos vencidos (nos veículos controlados) ────────

    describe('quando não há débitos vencidos nos veículos criados', () => {
      let veiculoSemVencidos: Record<string, unknown>;

      beforeAll(async () => {
        await limparBanco(app);
        token = await loginComoAdmin(app);

        veiculoSemVencidos = await criarVeiculoViaApi(app, token);
        await criarDebitoViaApi(app, token, veiculoSemVencidos.id as number, {
          status: 'PAGO',
          valor: 500,
        });
      });

      it('deve não incluir veículo que só possui débitos PAGO', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia')
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);

        const placas = (resposta.body.veiculos as Array<Record<string, unknown>>)
          .map((v) => v.placa);
        expect(placas).not.toContain(veiculoSemVencidos.placa);

        // Verificar estrutura mantém-se correta mesmo sem nossos veículos
        for (const campo of CAMPOS_RELATORIO_INADIMPLENCIA) {
          expect(resposta.body).toHaveProperty(campo);
        }
        expect(Array.isArray(resposta.body.veiculos)).toBe(true);
        expect(typeof resposta.body.totalVeiculos).toBe('number');
        expect(typeof resposta.body.valorTotalGeral).toBe('number');

        // totalVeiculos deve bater com o tamanho do array
        expect(resposta.body.totalVeiculos).toBe(resposta.body.veiculos.length);
      });
    });

    // ─── Proteção por autenticação (JwtAuthGuard) ─────────────────────────

    describe('Proteção por autenticação (JwtAuthGuard)', () => {
      it('deve retornar 401 para GET /v1/relatorios/inadimplencia sem token', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/relatorios/inadimplencia');

        expect(resposta.status).toBe(401);
      });
    });
  });
});

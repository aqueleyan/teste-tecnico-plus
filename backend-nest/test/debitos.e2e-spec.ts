import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { criarAppTeste, limparBanco, loginComoAdmin } from './setup-e2e';

// ─── Constantes ──────────────────────────────────────────────────────────────

const PLACA_INEXISTENTE = 'ZZZ0000';
const ID_INEXISTENTE = 999999;

const PLACAS_INVALIDAS = [
  { valor: '123ABCD', descricao: 'numeros antes de letras' },
  { valor: 'ABCD123', descricao: '4 letras iniciais' },
  { valor: 'ABC-1234', descricao: 'contem hifen' },
];

const MENSAGEM_PLACA_INVALIDA = 'Placa inválida. Formatos aceitos: ABC1234 ou ABC1D23';

const CAMPOS_DEBITO_CALCULADO = [
  'id', 'tipo', 'descricao', 'valor', 'percentualMulta', 'percentualJuros',
  'vencimento', 'status', 'criadoEm', 'veiculoId', 'valorMulta', 'valorJuros', 'valorTotal',
] as const;

const TIPOS_DEBITO = ['IPVA', 'MULTA', 'LICENCIAMENTO', 'DPVAT'] as const;
const STATUS_DEBITO = ['PENDENTE', 'PAGO', 'VENCIDO'] as const;

const ROTAS_DEBITOS = [
  { metodo: 'get' as const, caminho: '/v1/debitos/veiculo/ABC1234' },
  { metodo: 'get' as const, caminho: '/v1/debitos/resumo?placa=ABC1234' },
  { metodo: 'get' as const, caminho: '/v1/debitos/1' },
  { metodo: 'post' as const, caminho: '/v1/debitos' },
  { metodo: 'patch' as const, caminho: '/v1/debitos/1/status' },
  { metodo: 'patch' as const, caminho: '/v1/debitos/1/quitar' },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

let contadorVeiculo = 0;

async function criarVeiculoViaApi(
  app: INestApplication,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  contadorVeiculo++;
  const idx = String(contadorVeiculo).padStart(4, '0');
  const placa = `TST${idx.slice(0, 4)}`;
  // Formato ABC1234: 3 letras + 4 digitos
  const placaGerada = `TST${idx}`;

  const dados = {
    placa: placaGerada,
    renavam: `${Date.now()}${contadorVeiculo}`,
    proprietario: 'Proprietario Teste',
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
    descricao: 'Debito de teste',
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

function verificarEstruturaDebitoCalculado(corpo: Record<string, unknown>): void {
  for (const campo of CAMPOS_DEBITO_CALCULADO) {
    expect(corpo).toHaveProperty(campo);
  }

  expect(typeof corpo.id).toBe('number');
  expect(typeof corpo.tipo).toBe('string');
  expect(typeof corpo.descricao).toBe('string');
  expect(typeof corpo.valor).toBe('number');
  expect(typeof corpo.percentualMulta).toBe('number');
  expect(typeof corpo.percentualJuros).toBe('number');
  expect(typeof corpo.vencimento).toBe('string');
  expect(typeof corpo.status).toBe('string');
  expect(typeof corpo.criadoEm).toBe('string');
  expect(typeof corpo.veiculoId).toBe('number');
  expect(typeof corpo.valorMulta).toBe('number');
  expect(typeof corpo.valorJuros).toBe('number');
  expect(typeof corpo.valorTotal).toBe('number');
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

// ─── Testes ──────────────────────────────────────────────────────────────────

describe('Debitos E2E', () => {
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

  // ─── POST /v1/debitos ────────────────────────────────────────────────────

  describe('POST /v1/debitos', () => {
    let veiculoBase: Record<string, unknown>;

    beforeAll(async () => {
      await limparBanco(app);
      token = await loginComoAdmin(app);
      veiculoBase = await criarVeiculoViaApi(app, token);
    });

    describe('quando o body e valido', () => {
      it('deve retornar 201 com debito calculado contendo valorMulta, valorJuros e valorTotal', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            veiculoId: veiculoBase.id,
            tipo: 'IPVA',
            descricao: 'IPVA 2025',
            valor: 1000,
            percentualMulta: 10,
            percentualJuros: 5,
            vencimento: '2025-12-31',
          });

        expect(resposta.status).toBe(201);
        expect(resposta.body.valorMulta).toBeCloseTo(100, 2);
        expect(resposta.body.valorJuros).toBeCloseTo(50, 2);
        expect(resposta.body.valorTotal).toBeCloseTo(1150, 2);
        verificarEstruturaDebitoCalculado(resposta.body);
      });

      it('deve usar defaults para percentualMulta=0, percentualJuros=0 e status=PENDENTE quando omitidos', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            veiculoId: veiculoBase.id,
            tipo: 'MULTA',
            descricao: 'Multa teste',
            valor: 500,
            vencimento: '2025-06-30',
          });

        expect(resposta.status).toBe(201);
        expect(resposta.body.percentualMulta).toBe(0);
        expect(resposta.body.percentualJuros).toBe(0);
        expect(resposta.body.status).toBe('PENDENTE');
        expect(resposta.body.valorMulta).toBeCloseTo(0, 2);
        expect(resposta.body.valorJuros).toBeCloseTo(0, 2);
        expect(resposta.body.valorTotal).toBeCloseTo(500, 2);
      });

      it.each(TIPOS_DEBITO)(
        'deve aceitar o tipo de debito %s',
        async (tipo) => {
          const resposta = await request(app.getHttpServer())
            .post('/v1/debitos')
            .set('Authorization', `Bearer ${token}`)
            .send({
              veiculoId: veiculoBase.id,
              tipo,
              descricao: `Debito tipo ${tipo}`,
              valor: 100,
              vencimento: '2025-12-31',
            });

          expect(resposta.status).toBe(201);
          expect(resposta.body.tipo).toBe(tipo);
        },
      );

      it.each(STATUS_DEBITO)(
        'deve aceitar o status %s quando informado explicitamente',
        async (status) => {
          const resposta = await request(app.getHttpServer())
            .post('/v1/debitos')
            .set('Authorization', `Bearer ${token}`)
            .send({
              veiculoId: veiculoBase.id,
              tipo: 'IPVA',
              descricao: `Debito status ${status}`,
              valor: 100,
              vencimento: '2025-12-31',
              status,
            });

          expect(resposta.status).toBe(201);
          expect(resposta.body.status).toBe(status);
        },
      );
    });

    describe('quando o veiculoId nao existe', () => {
      it('deve retornar 404 para veiculoId inexistente', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            veiculoId: ID_INEXISTENTE,
            tipo: 'IPVA',
            descricao: 'IPVA inexistente',
            valor: 1000,
            vencimento: '2025-12-31',
          });

        expect(resposta.status).toBe(404);
      });
    });

    describe('quando o body falha na validacao', () => {
      it('deve retornar 400 quando o body esta vazio', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({});

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando veiculoId esta ausente', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            tipo: 'IPVA',
            descricao: 'Sem veiculoId',
            valor: 1000,
            vencimento: '2025-12-31',
          });

        expect(resposta.status).toBe(400);
      });

      it('deve retornar 400 quando tipo e invalido', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            veiculoId: veiculoBase.id,
            tipo: 'INVALIDO',
            descricao: 'Tipo invalido',
            valor: 1000,
            vencimento: '2025-12-31',
          });

        expect(resposta.status).toBe(400);
      });

      it('deve retornar 400 quando valor e negativo', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            veiculoId: veiculoBase.id,
            tipo: 'IPVA',
            descricao: 'Valor negativo',
            valor: -100,
            vencimento: '2025-12-31',
          });

        expect(resposta.status).toBe(400);
      });

      it('deve retornar 400 quando vencimento nao e data valida', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/debitos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            veiculoId: veiculoBase.id,
            tipo: 'IPVA',
            descricao: 'Data invalida',
            valor: 1000,
            vencimento: 'nao-e-data',
          });

        expect(resposta.status).toBe(400);
      });
    });
  });

  // ─── GET /v1/debitos/:id ─────────────────────────────────────────────────

  describe('GET /v1/debitos/:id', () => {
    let debitoCriado: Record<string, unknown>;

    beforeAll(async () => {
      await limparBanco(app);
      token = await loginComoAdmin(app);
      const veiculo = await criarVeiculoViaApi(app, token);
      debitoCriado = await criarDebitoViaApi(app, token, veiculo.id as number, {
        valor: 1000,
        percentualMulta: 10,
        percentualJuros: 5,
      });
    });

    it('deve retornar 200 com debito calculado para id existente', async () => {
      const resposta = await request(app.getHttpServer())
        .get(`/v1/debitos/${debitoCriado.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(200);
      expect(resposta.body.valorMulta).toBeCloseTo(100, 2);
      expect(resposta.body.valorJuros).toBeCloseTo(50, 2);
      expect(resposta.body.valorTotal).toBeCloseTo(1150, 2);
      verificarEstruturaDebitoCalculado(resposta.body);
    });

    it('deve retornar 404 para id inexistente', async () => {
      const resposta = await request(app.getHttpServer())
        .get(`/v1/debitos/${ID_INEXISTENTE}`)
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(404);
    });
  });

  // ─── GET /v1/debitos/veiculo/:placa ──────────────────────────────────────

  describe('GET /v1/debitos/veiculo/:placa', () => {
    let veiculoA: Record<string, unknown>;

    beforeAll(async () => {
      await limparBanco(app);
      token = await loginComoAdmin(app);
      veiculoA = await criarVeiculoViaApi(app, token);

      await criarDebitoViaApi(app, token, veiculoA.id as number, {
        tipo: 'IPVA',
        status: 'PENDENTE',
        valor: 1000,
        percentualMulta: 10,
        percentualJuros: 5,
        descricao: 'IPVA Pendente',
      });
      await criarDebitoViaApi(app, token, veiculoA.id as number, {
        tipo: 'MULTA',
        status: 'VENCIDO',
        valor: 500,
        percentualMulta: 20,
        percentualJuros: 0,
        descricao: 'Multa Vencida',
      });
      await criarDebitoViaApi(app, token, veiculoA.id as number, {
        tipo: 'IPVA',
        status: 'PAGO',
        valor: 200,
        percentualMulta: 0,
        percentualJuros: 0,
        descricao: 'IPVA Pago',
      });
    });

    describe('listagem completa', () => {
      it('deve retornar 200 com todos os debitos do veiculo', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoA.placa}`)
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body).toHaveLength(3);
      });

      it('deve retornar debitos com calculos corretos de valorMulta, valorJuros e valorTotal', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoA.placa}`)
          .set('Authorization', `Bearer ${token}`);

        const debitos = resposta.body as Record<string, unknown>[];

        const ipvaPendente = debitos.find((d) => d.descricao === 'IPVA Pendente');
        expect(ipvaPendente).toBeDefined();
        expect((ipvaPendente as Record<string, unknown>).valorTotal).toBeCloseTo(1150, 2);

        const multaVencida = debitos.find((d) => d.descricao === 'Multa Vencida');
        expect(multaVencida).toBeDefined();
        expect((multaVencida as Record<string, unknown>).valorTotal).toBeCloseTo(600, 2);

        const ipvaPago = debitos.find((d) => d.descricao === 'IPVA Pago');
        expect(ipvaPago).toBeDefined();
        expect((ipvaPago as Record<string, unknown>).valorTotal).toBeCloseTo(200, 2);
      });
    });

    describe('filtro por status', () => {
      it('deve filtrar debitos com status=PENDENTE', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoA.placa}`)
          .query({ status: 'PENDENTE' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body).toHaveLength(1);
      });

      it('deve filtrar debitos com status=VENCIDO', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoA.placa}`)
          .query({ status: 'VENCIDO' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body).toHaveLength(1);
      });
    });

    describe('filtro por tipo', () => {
      it('deve filtrar debitos com tipo=IPVA', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoA.placa}`)
          .query({ tipo: 'IPVA' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body).toHaveLength(2);
      });

      it('deve filtrar debitos com tipo=MULTA', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoA.placa}`)
          .query({ tipo: 'MULTA' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body).toHaveLength(1);
      });
    });

    describe('filtros combinados', () => {
      it('deve filtrar por tipo e status simultaneamente', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoA.placa}`)
          .query({ tipo: 'IPVA', status: 'PENDENTE' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body).toHaveLength(1);
      });
    });

    describe('quando o veiculo nao possui debitos no filtro', () => {
      it('deve retornar array vazio para veiculo sem debitos do status filtrado', async () => {
        const veiculoSemDebitos = await criarVeiculoViaApi(app, token);

        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${veiculoSemDebitos.placa}`)
          .query({ status: 'PAGO' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body).toHaveLength(0);
      });
    });

    describe('quando a placa nao existe', () => {
      it('deve retornar 404 para placa valida inexistente', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/debitos/veiculo/${PLACA_INEXISTENTE}`)
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(404);
      });
    });

    describe('quando a placa tem formato invalido', () => {
      it.each(PLACAS_INVALIDAS)(
        'deve retornar 400 para placa: $descricao',
        async ({ valor }) => {
          const resposta = await request(app.getHttpServer())
            .get(`/v1/debitos/veiculo/${valor}`)
            .set('Authorization', `Bearer ${token}`);

          expect(resposta.status).toBe(400);
          expect(resposta.body.mensagem).toBe(MENSAGEM_PLACA_INVALIDA);
        },
      );
    });
  });

  // ─── GET /v1/debitos/resumo ──────────────────────────────────────────────

  describe('GET /v1/debitos/resumo', () => {
    let veiculoResumo: Record<string, unknown>;

    beforeAll(async () => {
      await limparBanco(app);
      token = await loginComoAdmin(app);
      veiculoResumo = await criarVeiculoViaApi(app, token);

      await criarDebitoViaApi(app, token, veiculoResumo.id as number, {
        tipo: 'IPVA',
        valor: 1000,
        percentualMulta: 10,
        percentualJuros: 5,
      });
      await criarDebitoViaApi(app, token, veiculoResumo.id as number, {
        tipo: 'MULTA',
        valor: 500,
        percentualMulta: 0,
        percentualJuros: 0,
      });
    });

    it('deve retornar 200 com estrutura completa do resumo', async () => {
      const resposta = await request(app.getHttpServer())
        .get('/v1/debitos/resumo')
        .query({ placa: veiculoResumo.placa })
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(200);
      expect(resposta.body.placa).toBe(veiculoResumo.placa);
      expect(resposta.body.proprietario).toBe('Proprietario Teste');
      expect(resposta.body.totalDebitos).toBe(2);
      expect(resposta.body.valorTotal).toBeCloseTo(1650, 2);
      expect(resposta.body.porTipo.IPVA).toBeCloseTo(1150, 2);
      expect(resposta.body.porTipo.MULTA).toBeCloseTo(500, 2);
    });

    it('deve retornar resumo vazio para veiculo sem debitos', async () => {
      const veiculoVazio = await criarVeiculoViaApi(app, token);

      const resposta = await request(app.getHttpServer())
        .get('/v1/debitos/resumo')
        .query({ placa: veiculoVazio.placa })
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(200);
      expect(resposta.body.totalDebitos).toBe(0);
      expect(resposta.body.valorTotal).toBe(0);
      expect(resposta.body.porTipo).toEqual({});
    });

    it('deve retornar 404 para placa inexistente', async () => {
      const resposta = await request(app.getHttpServer())
        .get('/v1/debitos/resumo')
        .query({ placa: PLACA_INEXISTENTE })
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(404);
    });
  });

  // ─── PATCH /v1/debitos/:id/status ────────────────────────────────────────

  describe('PATCH /v1/debitos/:id/status', () => {
    let veiculoMut: Record<string, unknown>;
    let debitoMut: Record<string, unknown>;

    beforeEach(async () => {
      await limparBanco(app);
      token = await loginComoAdmin(app);
      veiculoMut = await criarVeiculoViaApi(app, token);
      debitoMut = await criarDebitoViaApi(app, token, veiculoMut.id as number);
    });

    it('deve atualizar status de PENDENTE para VENCIDO com sucesso', async () => {
      const resposta = await request(app.getHttpServer())
        .patch(`/v1/debitos/${debitoMut.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'VENCIDO' });

      expect(resposta.status).toBe(200);

      const verificacao = await request(app.getHttpServer())
        .get(`/v1/debitos/${debitoMut.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(verificacao.body.status).toBe('VENCIDO');
    });

    it('deve atualizar status de PENDENTE para PAGO com sucesso', async () => {
      const resposta = await request(app.getHttpServer())
        .patch(`/v1/debitos/${debitoMut.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'PAGO' });

      expect(resposta.status).toBe(200);

      const verificacao = await request(app.getHttpServer())
        .get(`/v1/debitos/${debitoMut.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(verificacao.body.status).toBe('PAGO');
    });

    it('deve retornar 404 para id inexistente', async () => {
      const resposta = await request(app.getHttpServer())
        .patch(`/v1/debitos/${ID_INEXISTENTE}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'VENCIDO' });

      expect(resposta.status).toBe(404);
    });

    it('deve retornar 400 para status invalido', async () => {
      const resposta = await request(app.getHttpServer())
        .patch(`/v1/debitos/${debitoMut.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'INVALIDO' });

      expect(resposta.status).toBe(400);
    });
  });

  // ─── PATCH /v1/debitos/:id/quitar ────────────────────────────────────────

  describe('PATCH /v1/debitos/:id/quitar', () => {
    let veiculoQuit: Record<string, unknown>;
    let debitoQuit: Record<string, unknown>;

    beforeEach(async () => {
      await limparBanco(app);
      token = await loginComoAdmin(app);
      veiculoQuit = await criarVeiculoViaApi(app, token);
      debitoQuit = await criarDebitoViaApi(app, token, veiculoQuit.id as number);
    });

    it('deve quitar debito PENDENTE com sucesso (status -> PAGO)', async () => {
      const resposta = await request(app.getHttpServer())
        .patch(`/v1/debitos/${debitoQuit.id}/quitar`)
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(200);

      const verificacao = await request(app.getHttpServer())
        .get(`/v1/debitos/${debitoQuit.id}`)
        .set('Authorization', `Bearer ${token}`);

      expect(verificacao.body.status).toBe('PAGO');
    });

    it('deve quitar debito VENCIDO com sucesso', async () => {
      const debitoVencido = await criarDebitoViaApi(app, token, veiculoQuit.id as number, {
        status: 'VENCIDO',
      });

      const resposta = await request(app.getHttpServer())
        .patch(`/v1/debitos/${debitoVencido.id}/quitar`)
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(200);
    });

    it('deve retornar 409 ao tentar quitar debito ja PAGO', async () => {
      // Primeira quitacao
      const primeira = await request(app.getHttpServer())
        .patch(`/v1/debitos/${debitoQuit.id}/quitar`)
        .set('Authorization', `Bearer ${token}`);

      expect(primeira.status).toBe(200);

      // Segunda quitacao — deve falhar
      const segunda = await request(app.getHttpServer())
        .patch(`/v1/debitos/${debitoQuit.id}/quitar`)
        .set('Authorization', `Bearer ${token}`);

      expect(segunda.status).toBe(409);
    });

    it('deve retornar 404 para id inexistente', async () => {
      const resposta = await request(app.getHttpServer())
        .patch(`/v1/debitos/${ID_INEXISTENTE}/quitar`)
        .set('Authorization', `Bearer ${token}`);

      expect(resposta.status).toBe(404);
    });
  });

  // ─── Protecao por autenticacao (JwtAuthGuard) ────────────────────────────

  describe('Protecao por autenticacao (JwtAuthGuard)', () => {
    it.each(ROTAS_DEBITOS)(
      'deve retornar 401 para $metodo $caminho sem token',
      async ({ metodo, caminho }) => {
        const resposta = await request(app.getHttpServer())[metodo](caminho);

        expect(resposta.status).toBe(401);
      },
    );
  });
});

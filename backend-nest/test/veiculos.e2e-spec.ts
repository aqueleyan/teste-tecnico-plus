import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { criarAppTeste, limparBanco, loginComoAdmin } from './setup-e2e';

// ─── Constantes ──────────────────────────────────────────────────────────────

const TOTAL_VEICULOS_SEED = 8;

const VEICULO_SEED_PRIMEIRO = {
  placa: 'ABC1234',
  renavam: '12345678901',
  proprietario: 'João da Silva',
  modelo: 'Fiat Uno',
  ano: 2019,
  cor: 'Branco',
};

const VEICULO_SEED_MERCOSUL = {
  placa: 'JKL3E45',
  proprietario: 'Ana Costa',
  modelo: 'Hyundai HB20',
  ano: 2022,
  cor: 'Azul',
};

const PLACA_INEXISTENTE = 'ZZZ0000';

const VEICULO_NOVO_VALIDO = {
  placa: 'ZZZ9A99',
  renavam: '99988877766',
  proprietario: 'Teste Criação',
  modelo: 'Teste Modelo',
  ano: 2023,
  cor: 'Verde',
};

const PLACAS_INVALIDAS = [
  { valor: '123ABCD', descricao: 'números antes de letras' },
  { valor: 'AB12345', descricao: 'apenas 2 letras iniciais' },
  { valor: 'ABCD123', descricao: '4 letras iniciais' },
  { valor: 'ABC-1234', descricao: 'contém hífen' },
  { valor: '12345', descricao: 'apenas dígitos' },
  { valor: 'A1B2C3D', descricao: 'letras e dígitos alternados' },
];

const MENSAGEM_PLACA_INVALIDA = 'Placa inválida. Formatos aceitos: ABC1234 ou ABC1D23';

const CAMPOS_VEICULO = ['id', 'placa', 'renavam', 'proprietario', 'modelo', 'ano', 'cor', 'criadoEm'] as const;
const CAMPOS_LISTAGEM = ['data', 'total', 'page', 'limit'] as const;

const ANO_ATUAL = new Date().getFullYear();

const ROTAS_VEICULOS = [
  { metodo: 'get' as const, caminho: '/v1/veiculos' },
  { metodo: 'get' as const, caminho: '/v1/veiculos/ABC1234' },
  { metodo: 'post' as const, caminho: '/v1/veiculos' },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

function verificarEstruturaVeiculo(veiculo: Record<string, unknown>): void {
  for (const campo of CAMPOS_VEICULO) {
    expect(veiculo).toHaveProperty(campo);
  }

  expect(typeof veiculo.id).toBe('number');
  expect(typeof veiculo.placa).toBe('string');
  expect(typeof veiculo.renavam).toBe('string');
  expect(typeof veiculo.proprietario).toBe('string');
  expect(typeof veiculo.modelo).toBe('string');
  expect(typeof veiculo.ano).toBe('number');
  expect(typeof veiculo.cor).toBe('string');
  expect(typeof veiculo.criadoEm).toBe('string');
}

function verificarEstruturaPaginacao(corpo: Record<string, unknown>): void {
  for (const campo of CAMPOS_LISTAGEM) {
    expect(corpo).toHaveProperty(campo);
  }

  expect(Array.isArray(corpo.data)).toBe(true);
  expect(typeof corpo.total).toBe('number');
  expect(typeof corpo.page).toBe('number');
  expect(typeof corpo.limit).toBe('number');
}

// ─── Testes ──────────────────────────────────────────────────────────────────

describe('Veículos E2E', () => {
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

  // ─── GET /v1/veiculos ────────────────────────────────────────────────────

  describe('GET /v1/veiculos', () => {
    describe('listagem padrão', () => {
      it('deve retornar 200 com estrutura de listagem paginada', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        verificarEstruturaPaginacao(resposta.body);
      });

      it('deve retornar os 8 veículos do seed na página padrão', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(TOTAL_VEICULOS_SEED);
        expect(resposta.body.total).toBe(TOTAL_VEICULOS_SEED);
      });

      it('deve retornar cada veículo com todos os campos obrigatórios', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`);

        for (const veiculo of resposta.body.data) {
          verificarEstruturaVeiculo(veiculo);
        }
      });
    });

    describe('paginação', () => {
      it('deve usar page=1 e limit=10 como valores padrão', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.page).toBe(1);
        expect(resposta.body.limit).toBe(10);
      });

      it('deve respeitar o limite informado (?limit=3 → 3 itens)', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ limit: 3 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(3);
        expect(resposta.body.limit).toBe(3);
        expect(resposta.body.total).toBe(TOTAL_VEICULOS_SEED);
      });

      it('deve retornar a segunda página corretamente (?page=2&limit=3)', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ page: 2, limit: 3 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(3);
        expect(resposta.body.page).toBe(2);
        expect(resposta.body.total).toBe(TOTAL_VEICULOS_SEED);
      });

      it('deve retornar data vazio quando a página excede o total', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ page: 100 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(0);
        expect(resposta.body.total).toBe(TOTAL_VEICULOS_SEED);
      });

      it('deve manter o total correto independente da página', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ page: 3, limit: 3 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.total).toBe(TOTAL_VEICULOS_SEED);
        expect(resposta.body.data).toHaveLength(2);
      });

      it('deve funcionar com limit=1', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ limit: 1 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(1);
        expect(resposta.body.total).toBe(TOTAL_VEICULOS_SEED);
      });
    });

    describe('filtro por proprietário', () => {
      it('deve filtrar por nome completo do proprietário', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ proprietario: 'João da Silva' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(1);
        expect(resposta.body.data[0].proprietario).toBe('João da Silva');
      });

      it('deve filtrar por correspondência parcial (LIKE)', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ proprietario: 'Silva' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(1);
        expect(resposta.body.data[0].placa).toBe(VEICULO_SEED_PRIMEIRO.placa);
      });

      it('deve ser case-insensitive na busca', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ proprietario: 'joão' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(1);
        expect(resposta.body.data[0].proprietario).toBe('João da Silva');
      });

      it('deve retornar lista vazia para proprietário inexistente', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ proprietario: 'Inexistente' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(0);
        expect(resposta.body.total).toBe(0);
      });

      it('deve refletir o total filtrado corretamente', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ proprietario: 'Silva' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.total).toBe(1);
      });
    });

    describe('filtro por modelo', () => {
      it('deve filtrar por modelo exato', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ modelo: 'Fiat Uno' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(1);
        expect(resposta.body.data[0].modelo).toBe('Fiat Uno');
      });

      it('deve filtrar por correspondência parcial', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ modelo: 'Civic' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(1);
        expect(resposta.body.data[0].modelo).toBe('Honda Civic');
      });

      it('deve retornar lista vazia para modelo inexistente', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ modelo: 'Ferrari' })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(0);
        expect(resposta.body.total).toBe(0);
      });
    });

    describe('filtro por faixa de ano', () => {
      it('deve filtrar por ano mínimo (?anoMin=2021)', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ anoMin: 2021 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.total).toBe(4);
        for (const veiculo of resposta.body.data) {
          expect(veiculo.ano).toBeGreaterThanOrEqual(2021);
        }
      });

      it('deve filtrar por ano máximo (?anoMax=2019)', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ anoMax: 2019 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.total).toBe(3);
        for (const veiculo of resposta.body.data) {
          expect(veiculo.ano).toBeLessThanOrEqual(2019);
        }
      });

      it('deve filtrar por faixa combinada (?anoMin=2020&anoMax=2021)', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ anoMin: 2020, anoMax: 2021 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.total).toBe(3);
        for (const veiculo of resposta.body.data) {
          expect(veiculo.ano).toBeGreaterThanOrEqual(2020);
          expect(veiculo.ano).toBeLessThanOrEqual(2021);
        }
      });

      it('deve retornar lista vazia quando nenhum veículo atende a faixa', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ anoMin: 2030 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(0);
        expect(resposta.body.total).toBe(0);
      });
    });

    describe('filtros combinados', () => {
      it('deve combinar proprietário com faixa de ano', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ proprietario: 'Silva', anoMin: 2019, anoMax: 2019 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.total).toBe(1);
        expect(resposta.body.data[0].placa).toBe(VEICULO_SEED_PRIMEIRO.placa);
      });

      it('deve combinar modelo com paginação', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .query({ anoMin: 2019, limit: 2, page: 1 })
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.data).toHaveLength(2);
        expect(resposta.body.total).toBeGreaterThan(2);
      });
    });
  });

  // ─── GET /v1/veiculos/:placa ─────────────────────────────────────────────

  describe('GET /v1/veiculos/:placa', () => {
    describe('quando a placa existe no sistema', () => {
      it('deve retornar 200 com os dados corretos do veículo', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/veiculos/${VEICULO_SEED_PRIMEIRO.placa}`)
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body.placa).toBe(VEICULO_SEED_PRIMEIRO.placa);
        expect(resposta.body.proprietario).toBe(VEICULO_SEED_PRIMEIRO.proprietario);
        expect(resposta.body.modelo).toBe(VEICULO_SEED_PRIMEIRO.modelo);
        expect(resposta.body.ano).toBe(VEICULO_SEED_PRIMEIRO.ano);
        expect(resposta.body.cor).toBe(VEICULO_SEED_PRIMEIRO.cor);
      });

      it('deve retornar veículo com todos os campos obrigatórios', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/veiculos/${VEICULO_SEED_PRIMEIRO.placa}`)
          .set('Authorization', `Bearer ${token}`);

        verificarEstruturaVeiculo(resposta.body);
      });

      it('deve encontrar veículo com placa no formato Mercosul (JKL3E45)', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/veiculos/${VEICULO_SEED_MERCOSUL.placa}`)
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body.placa).toBe(VEICULO_SEED_MERCOSUL.placa);
        expect(resposta.body.proprietario).toBe(VEICULO_SEED_MERCOSUL.proprietario);
      });

      it('deve normalizar placa minúscula para maiúscula via pipe (abc1234 → ABC1234)', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos/abc1234')
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body.placa).toBe('ABC1234');
      });
    });

    describe('quando a placa não existe no sistema', () => {
      it('deve retornar 404 para placa válida inexistente', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/veiculos/${PLACA_INEXISTENTE}`)
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(404);
      });

      it('deve retornar resposta no formato padrão RespostaErro', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/veiculos/${PLACA_INEXISTENTE}`)
          .set('Authorization', `Bearer ${token}`);

        verificarFormatoRespostaErro(resposta.body, 404);
      });

      it('deve incluir a placa na mensagem de erro', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/veiculos/${PLACA_INEXISTENTE}`)
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.body.mensagem).toContain(PLACA_INEXISTENTE);
      });
    });

    describe('quando a placa tem formato inválido (PlacaVeicularPipe)', () => {
      it.each(PLACAS_INVALIDAS)(
        'deve retornar 400 para placa com formato: $descricao',
        async ({ valor }) => {
          const resposta = await request(app.getHttpServer())
            .get(`/v1/veiculos/${valor}`)
            .set('Authorization', `Bearer ${token}`);

          expect(resposta.status).toBe(400);
          verificarFormatoRespostaErro(resposta.body, 400);
          expect(resposta.body.mensagem).toBe(MENSAGEM_PLACA_INVALIDA);
        },
      );
    });
  });

  // ─── POST /v1/veiculos ──────────────────────────────────────────────────

  describe('POST /v1/veiculos', () => {
    afterAll(async () => {
      await limparBanco(app);
      token = await loginComoAdmin(app);
    });

    describe('quando o body é válido', () => {
      it('deve retornar 201 com os dados do veículo criado', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send(VEICULO_NOVO_VALIDO);

        expect(resposta.status).toBe(201);
        expect(resposta.body.placa).toBe(VEICULO_NOVO_VALIDO.placa);
        expect(resposta.body.renavam).toBe(VEICULO_NOVO_VALIDO.renavam);
        expect(resposta.body.proprietario).toBe(VEICULO_NOVO_VALIDO.proprietario);
        expect(resposta.body.modelo).toBe(VEICULO_NOVO_VALIDO.modelo);
        expect(resposta.body.ano).toBe(VEICULO_NOVO_VALIDO.ano);
        expect(resposta.body.cor).toBe(VEICULO_NOVO_VALIDO.cor);
        verificarEstruturaVeiculo(resposta.body);
      });

      it('deve normalizar placa minúscula para maiúscula via DTO', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...VEICULO_NOVO_VALIDO, placa: 'yyy8b88', renavam: '11122233344' });

        expect(resposta.status).toBe(201);
        expect(resposta.body.placa).toBe('YYY8B88');
      });

      it('deve persistir o veículo (verificável via GET subsequente)', async () => {
        const resposta = await request(app.getHttpServer())
          .get(`/v1/veiculos/${VEICULO_NOVO_VALIDO.placa}`)
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
        expect(resposta.body.placa).toBe(VEICULO_NOVO_VALIDO.placa);
      });
    });

    describe('quando a placa já existe', () => {
      it('deve retornar 409 para placa duplicada', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            ...VEICULO_NOVO_VALIDO,
            placa: VEICULO_SEED_PRIMEIRO.placa,
            renavam: '00011122233',
          });

        expect(resposta.status).toBe(409);
        verificarFormatoRespostaErro(resposta.body, 409);
      });
    });

    describe('quando o body falha na validação (ValidationPipe)', () => {
      it('deve retornar 400 quando o body está vazio', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({});

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando a placa está ausente', async () => {
        const { placa, ...semPlaca } = VEICULO_NOVO_VALIDO;

        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send(semPlaca);

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando a placa tem formato inválido', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...VEICULO_NOVO_VALIDO, placa: 'INVALIDA', renavam: '55566677788' });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando o ano é inferior a 1950', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...VEICULO_NOVO_VALIDO, ano: 1949, placa: 'AAA1111', renavam: '55566677799' });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando o ano excede o limite máximo', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...VEICULO_NOVO_VALIDO, ano: ANO_ATUAL + 2, placa: 'BBB2222', renavam: '55566677700' });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando o ano não é inteiro (float)', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({ ...VEICULO_NOVO_VALIDO, ano: 2021.5, placa: 'CCC3333', renavam: '55566677711' });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 com múltiplos erros para vários campos inválidos', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({ placa: '123', ano: 1900 });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
        expect(resposta.body.mensagem.length).toBeGreaterThanOrEqual(2);
      });

      it('deve ignorar campos extras no body (whitelist)', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`)
          .send({
            ...VEICULO_NOVO_VALIDO,
            placa: 'DDD4444',
            renavam: '55566677722',
            campoExtra: 'ignorado',
            admin: true,
          });

        expect(resposta.status).toBe(201);
        expect(resposta.body).not.toHaveProperty('campoExtra');
        expect(resposta.body).not.toHaveProperty('admin');
      });
    });
  });

  // ─── Proteção por autenticação (JwtAuthGuard) ────────────────────────────

  describe('Proteção por autenticação (JwtAuthGuard)', () => {
    it.each(ROTAS_VEICULOS)(
      'deve retornar 401 para $metodo $caminho sem token',
      async ({ metodo, caminho }) => {
        const resposta = await request(app.getHttpServer())[metodo](caminho);

        expect(resposta.status).toBe(401);
      },
    );
  });
});

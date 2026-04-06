import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as jwt from 'jsonwebtoken';
import { criarAppTeste, limparBanco, loginComoAdmin } from './setup-e2e';

// ─── Constantes ──────────────────────────────────────────────────────────────

const CREDENCIAIS_ADMIN = {
  email: 'admin@consultaveicular.com',
  senha: 'admin123',
};

const EMAIL_INEXISTENTE = 'inexistente@consultaveicular.com';
const SENHA_INCORRETA = 'senhaErrada999';
const SEGREDO_JWT = 'minha-chave-secreta-desenvolvimento';

const ROTAS_PROTEGIDAS = [
  { metodo: 'get' as const, caminho: '/v1/veiculos' },
  { metodo: 'get' as const, caminho: '/v1/debitos/veiculo/ABC1234' },
  { metodo: 'get' as const, caminho: '/v1/relatorios/inadimplencia' },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function gerarTokenComSegredoErrado(): string {
  return jwt.sign(
    { id: 1, email: CREDENCIAIS_ADMIN.email },
    'segredo-completamente-errado',
    { expiresIn: '1h' },
  );
}

function gerarTokenExpirado(): string {
  return jwt.sign(
    { id: 1, email: CREDENCIAIS_ADMIN.email },
    SEGREDO_JWT,
    { expiresIn: '0s' },
  );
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

describe('Autenticação E2E', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await criarAppTeste();
    await limparBanco(app);
  });

  afterAll(async () => {
    await app.close();
  });

  // ─── POST /v1/auth/login ────────────────────────────────────────────────

  describe('POST /v1/auth/login', () => {
    describe('quando as credenciais são válidas', () => {
      it('deve retornar 201 com token JWT válido de 3 segmentos', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send(CREDENCIAIS_ADMIN);

        expect(resposta.status).toBe(201);
        expect(resposta.body).toHaveProperty('token');
        expect(Object.keys(resposta.body)).toHaveLength(1);

        const segmentos = resposta.body.token.split('.');
        expect(segmentos).toHaveLength(3);
      });

      it('deve retornar token funcional que permite acesso a rota protegida', async () => {
        const token = await loginComoAdmin(app);

        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', `Bearer ${token}`);

        expect(resposta.status).toBe(200);
      });
    });

    describe('quando as credenciais são inválidas', () => {
      it('deve retornar 401 quando o email não existe no sistema', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ email: EMAIL_INEXISTENTE, senha: 'admin123' });

        expect(resposta.status).toBe(401);
        verificarFormatoRespostaErro(resposta.body, 401);
        expect(resposta.body.mensagem).toBe('Credenciais inválidas');
      });

      it('deve retornar 401 quando a senha está incorreta', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ email: CREDENCIAIS_ADMIN.email, senha: SENHA_INCORRETA });

        expect(resposta.status).toBe(401);
        verificarFormatoRespostaErro(resposta.body, 401);
        expect(resposta.body.mensagem).toBe('Credenciais inválidas');
      });

      it('deve retornar mensagem idêntica para email inexistente e senha errada (anti-enumeração)', async () => {
        const [respostaEmail, respostaSenha] = await Promise.all([
          request(app.getHttpServer())
            .post('/v1/auth/login')
            .send({ email: EMAIL_INEXISTENTE, senha: 'admin123' }),
          request(app.getHttpServer())
            .post('/v1/auth/login')
            .send({ email: CREDENCIAIS_ADMIN.email, senha: SENHA_INCORRETA }),
        ]);

        expect(respostaEmail.body.mensagem).toBe(respostaSenha.body.mensagem);
      });
    });

    describe('quando o body falha na validação (ValidationPipe)', () => {
      it('deve retornar 400 quando o body está vazio', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({});

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando o email está ausente', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ senha: 'admin123' });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando a senha está ausente', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ email: CREDENCIAIS_ADMIN.email });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
      });

      it('deve retornar 400 quando o email tem formato inválido', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ email: 'nao-eh-email', senha: 'admin123' });

        expect(resposta.status).toBe(400);
        expect(resposta.body.mensagem).toEqual(
          expect.arrayContaining([expect.stringContaining('E-mail inválido')]),
        );
      });

      it('deve retornar 400 quando a senha é string vazia', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ email: CREDENCIAIS_ADMIN.email, senha: '' });

        expect(resposta.status).toBe(400);
        expect(resposta.body.mensagem).toEqual(
          expect.arrayContaining([expect.stringContaining('Senha obrigatória')]),
        );
      });

      it('deve retornar 400 com múltiplos erros quando ambos os campos são inválidos', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ email: 'invalido', senha: '' });

        expect(resposta.status).toBe(400);
        expect(Array.isArray(resposta.body.mensagem)).toBe(true);
        expect(resposta.body.mensagem.length).toBeGreaterThanOrEqual(2);
      });

      it('deve ignorar campos extras no body (whitelist)', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ ...CREDENCIAIS_ADMIN, campoExtra: 'ignorado', admin: true });

        expect(resposta.status).toBe(201);
        expect(resposta.body).toHaveProperty('token');
      });
    });

    describe('formato da resposta de erro', () => {
      it('deve retornar resposta no formato padrão RespostaErro com todos os 6 campos', async () => {
        const resposta = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ email: EMAIL_INEXISTENTE, senha: 'qualquer' });

        expect(resposta.status).toBe(401);
        verificarFormatoRespostaErro(resposta.body, 401);
        expect(resposta.body.caminho).toBe('/v1/auth/login');
        expect(resposta.body.metodo).toBe('POST');
      });
    });
  });

  // ─── Proteção de rotas (JwtAuthGuard) ───────────────────────────────────

  describe('Proteção de rotas (JwtAuthGuard)', () => {
    describe('sem token de autenticação', () => {
      it.each(ROTAS_PROTEGIDAS)(
        'deve retornar 401 para $metodo $caminho sem token',
        async ({ metodo, caminho }) => {
          const resposta = await request(app.getHttpServer())[metodo](caminho);

          expect(resposta.status).toBe(401);
        },
      );
    });

    describe('com token malformado', () => {
      it('deve retornar 401 com string que não é JWT', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', 'Bearer nao-eh-um-jwt');

        expect(resposta.status).toBe(401);
      });

      it('deve retornar 401 com token de estrutura inválida', async () => {
        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', 'Bearer abc.def.ghi');

        expect(resposta.status).toBe(401);
      });
    });

    describe('com token assinado com segredo errado', () => {
      it('deve retornar 401 quando token foi assinado com chave diferente', async () => {
        const tokenInvalido = gerarTokenComSegredoErrado();

        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', `Bearer ${tokenInvalido}`);

        expect(resposta.status).toBe(401);
      });
    });

    describe('com token expirado', () => {
      it('deve retornar 401 quando o token está expirado', async () => {
        const tokenExpirado = gerarTokenExpirado();

        await new Promise((resolve) => setTimeout(resolve, 10));

        const resposta = await request(app.getHttpServer())
          .get('/v1/veiculos')
          .set('Authorization', `Bearer ${tokenExpirado}`);

        expect(resposta.status).toBe(401);
      });
    });
  });

  // ─── Rota pública ───────────────────────────────────────────────────────

  describe('Rota de login é pública', () => {
    it('deve permitir acesso ao endpoint de login sem token de autenticação', async () => {
      const resposta = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send(CREDENCIAIS_ADMIN);

      expect(resposta.status).toBe(201);
      expect(resposta.body).toHaveProperty('token');
    });
  });
});

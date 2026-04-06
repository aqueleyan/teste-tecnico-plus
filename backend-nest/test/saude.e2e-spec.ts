import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { criarAppTeste, loginComoAdmin, limparBanco } from './setup-e2e';

describe('Saúde E2E (smoke test)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await criarAppTeste();
    await limparBanco(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('deve autenticar o admin e retornar token JWT', async () => {
    const token = await loginComoAdmin(app);

    expect(token).toBeDefined();
    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3);
  });

  it('deve limpar e re-semear o banco com sucesso', async () => {
    await limparBanco(app);

    const token = await loginComoAdmin(app);
    expect(token).toBeDefined();
  });

  it('deve rejeitar acesso sem token de autenticação', async () => {
    const resposta = await request(app.getHttpServer()).get('/v1/veiculos');

    expect(resposta.status).toBe(401);
  });
});

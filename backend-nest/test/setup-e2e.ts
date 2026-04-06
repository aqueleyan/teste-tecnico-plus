import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AppModule } from 'src/app.module';
import { Usuario } from 'src/auth/dominio/entity/Usuario.entity';
import { Veiculo } from 'src/veiculo/dominio/entity/Veiculo.entity';
import { Debito } from 'src/debito/dominio/entity/Debito.entity';

/**
 * Cria uma instância da aplicação NestJS configurada para testes e2e.
 *
 * Usa banco sql.js puramente em memória (sem persistência em disco).
 * Replica a configuração de `main.ts` (ValidationPipe, URI versioning).
 * O seed de dados é executado automaticamente via `AppModule.onModuleInit()`.
 */
export async function criarAppTeste(): Promise<INestApplication> {
  const modulo: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideModule(
      TypeOrmModule.forRoot({
        type: 'sqljs',
        autoSave: true,
        location: process.env.DB_PATH || './database.sqlite',
        entities: [Usuario, Veiculo, Debito],
        synchronize: true,
      }),
    )
    .useModule(
      TypeOrmModule.forRoot({
        type: 'sqljs',
        autoSave: false,
        entities: [Usuario, Veiculo, Debito],
        synchronize: true,
      }),
    )
    .compile();

  const app = modulo.createNestApplication();

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableVersioning({ type: VersioningType.URI });

  await app.init();

  return app;
}

/**
 * Autentica como admin e retorna o token JWT.
 *
 * Credenciais: admin@consultaveicular.com / admin123 (definidas no seed).
 * Não cacheia o token — cada chamada faz uma requisição fresca.
 */
export async function loginComoAdmin(app: INestApplication): Promise<string> {
  const resposta = await request(app.getHttpServer())
    .post('/v1/auth/login')
    .send({ email: 'admin@consultaveicular.com', senha: 'admin123' });

  return resposta.body.token;
}

/**
 * Limpa todas as tabelas e re-executa o seed.
 *
 * Deleção em ordem segura de FK: debitos → veiculos → usuarios.
 * Após deletar, chama `onModuleInit()` para re-semear dados de teste.
 */
export async function limparBanco(app: INestApplication): Promise<void> {
  const dataSource = app.get(DataSource);

  await dataSource.getRepository(Debito).clear();
  await dataSource.getRepository(Veiculo).clear();
  await dataSource.getRepository(Usuario).clear();

  const appModule = app.get(AppModule);
  await appModule.onModuleInit();
}

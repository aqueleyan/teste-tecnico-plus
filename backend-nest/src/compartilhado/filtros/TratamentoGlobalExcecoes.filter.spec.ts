import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { QueryFailedError, EntityNotFoundError } from 'typeorm';
import { TratamentoGlobalExcecoesFilter } from './TratamentoGlobalExcecoes.filter';
import { RespostaErro } from '../dominio/query/RespostaErro.query';

// ────────────────────────────────────────────────────────────────
// Fábricas de mocks
// ────────────────────────────────────────────────────────────────

function criarMockHttpAdapterHost() {
  return {
    httpAdapter: {
      getRequestUrl: jest.fn().mockReturnValue('/v1/veiculos/ABC1234'),
      getRequestMethod: jest.fn().mockReturnValue('GET'),
      reply: jest.fn(),
    },
  } as unknown as HttpAdapterHost;
}

function criarMockArgumentsHost() {
  const mockRequest = { url: '/v1/veiculos/ABC1234', method: 'GET' };
  const mockResponse = {};

  const host = {
    switchToHttp: jest.fn().mockReturnValue({
      getRequest: jest.fn().mockReturnValue(mockRequest),
      getResponse: jest.fn().mockReturnValue(mockResponse),
    }),
  } as unknown as ArgumentsHost;

  return { host, mockRequest, mockResponse };
}

// ────────────────────────────────────────────────────────────────
// Helper de asserção
// ────────────────────────────────────────────────────────────────

function capturarResposta(adapterHost: HttpAdapterHost): RespostaErro {
  const { reply } = adapterHost.httpAdapter as unknown as {
    reply: jest.Mock;
  };
  return reply.mock.calls[0][1] as RespostaErro;
}

// ────────────────────────────────────────────────────────────────
// Subclasse auxiliar para testar branch fallback de getResponse()
// ────────────────────────────────────────────────────────────────

class ExcecaoComRespostaNula extends HttpException {
  private readonly statusCustomizado: number;

  constructor(status = HttpStatus.BAD_REQUEST) {
    super('mensagem fallback', status);
    this.statusCustomizado = status;
  }

  override getResponse() {
    return undefined as unknown as string;
  }

  override getStatus() {
    return this.statusCustomizado;
  }
}

// ────────────────────────────────────────────────────────────────
// Testes
// ────────────────────────────────────────────────────────────────

const TIMESTAMP_FIXO = '2026-04-05T12:00:00.000Z';
const TIMESTAMP_FIXO_MS = Date.parse(TIMESTAMP_FIXO);

describe('TratamentoGlobalExcecoesFilter', () => {
  let filter: TratamentoGlobalExcecoesFilter;
  let adapterHost: HttpAdapterHost;
  let host: ArgumentsHost;
  let mockResponse: Record<string, unknown>;
  let spyLoggerError: jest.SpyInstance;
  let spyLoggerWarn: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(TIMESTAMP_FIXO_MS);

    adapterHost = criarMockHttpAdapterHost();
    const mocks = criarMockArgumentsHost();
    host = mocks.host;
    mockResponse = mocks.mockResponse;

    filter = new TratamentoGlobalExcecoesFilter(adapterHost);

    spyLoggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation();
    spyLoggerWarn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation();
  });

  afterEach(() => {
    jest.useRealTimers();
    spyLoggerError.mockRestore();
    spyLoggerWarn.mockRestore();
  });

  // ──────────────────────────────────────────────────────────────
  // Estrutura RespostaErro
  // ──────────────────────────────────────────────────────────────

  describe('estrutura RespostaErro', () => {
    it('deve incluir todos os 6 campos obrigatórios', () => {
      filter.catch(new NotFoundException('recurso ausente'), host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta).toEqual(
        expect.objectContaining({
          codigoStatus: expect.any(Number),
          erro: expect.any(String),
          mensagem: expect.anything(),
          caminho: expect.any(String),
          metodo: expect.any(String),
          timestamp: expect.any(String),
        }),
      );
      expect(Object.keys(resposta)).toHaveLength(6);
    });

    it('deve preencher caminho com a URL retornada pelo httpAdapter', () => {
      filter.catch(new NotFoundException(), host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.caminho).toBe('/v1/veiculos/ABC1234');
    });

    it('deve preencher metodo com o método HTTP retornado pelo httpAdapter', () => {
      filter.catch(new NotFoundException(), host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.metodo).toBe('GET');
    });

    it('deve preencher timestamp com a data atual em formato ISO', () => {
      filter.catch(new NotFoundException(), host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.timestamp).toBe(TIMESTAMP_FIXO);
    });
  });

  // ──────────────────────────────────────────────────────────────
  // HttpException
  // ──────────────────────────────────────────────────────────────

  describe('quando recebe HttpException', () => {
    describe('com resposta string', () => {
      const excecao = new HttpException('recurso indisponível', HttpStatus.SERVICE_UNAVAILABLE);

      it('deve mapear o codigoStatus da exceção', () => {
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.codigoStatus).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      });

      it('deve usar a string como mensagem', () => {
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.mensagem).toBe('recurso indisponível');
      });

      it('deve derivar o erro a partir de HttpStatus[codigoStatus]', () => {
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.erro).toBe('SERVICE_UNAVAILABLE');
      });

      it('deve usar "Erro" como fallback quando status não existe no enum HttpStatus', () => {
        const excecaoCustom = new HttpException('falha customizada', 999 as HttpStatus);
        filter.catch(excecaoCustom, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.erro).toBe('Erro');
      });
    });

    describe('com resposta objeto', () => {
      it('deve extrair error e message do objeto de resposta', () => {
        const excecao = new NotFoundException('Veículo não encontrado');
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.erro).toBe('Not Found');
        expect(resposta.mensagem).toBe('Veículo não encontrado');
      });

      it('deve usar HttpStatus como fallback quando obj.error é ausente', () => {
        const excecao = new HttpException({ message: 'algo deu errado' }, HttpStatus.FORBIDDEN);
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.erro).toBe('FORBIDDEN');
      });

      it('deve usar "Erro" quando obj.error é ausente e status não existe no enum', () => {
        const excecao = new HttpException({ message: 'custom' }, 999 as HttpStatus);
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.erro).toBe('Erro');
      });

      it('deve usar excecao.message como fallback quando obj.message é ausente', () => {
        const excecao = new HttpException(
          { error: 'Custom Error' },
          HttpStatus.BAD_REQUEST,
        );
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.erro).toBe('Custom Error');
        expect(resposta.mensagem).toBe(excecao.message);
      });
    });

    describe('com resposta objeto contendo array de validação', () => {
      it('deve preservar o array de mensagens', () => {
        const mensagensValidacao = [
          'placa deve ser uma string',
          'proprietario não pode ser vazio',
        ];
        const excecao = new BadRequestException(mensagensValidacao);
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.mensagem).toEqual(mensagensValidacao);
      });
    });

    it.each([
      [HttpStatus.BAD_REQUEST, 'Bad Request'],
      [HttpStatus.NOT_FOUND, 'Not Found'],
      [HttpStatus.CONFLICT, 'Conflict'],
      [HttpStatus.UNPROCESSABLE_ENTITY, 'Unprocessable Entity'],
    ])(
      'deve mapear HttpException com status %i para codigoStatus correto',
      (status, erroEsperado) => {
        const excecao = new HttpException(
          { statusCode: status, message: 'teste', error: erroEsperado },
          status,
        );
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.codigoStatus).toBe(status);
        expect(resposta.erro).toBe(erroEsperado);
      },
    );

    describe('com resposta não-string e não-objeto (fallback)', () => {
      it('deve usar excecao.message e HttpStatus como fallback', () => {
        const excecao = new ExcecaoComRespostaNula();
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.codigoStatus).toBe(HttpStatus.BAD_REQUEST);
        expect(resposta.erro).toBe('BAD_REQUEST');
        expect(resposta.mensagem).toBe('mensagem fallback');
      });

      it('deve usar "Erro" quando status não existe no enum HttpStatus', () => {
        const excecao = new ExcecaoComRespostaNula(999 as HttpStatus);
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.erro).toBe('Erro');
      });
    });
  });

  // ──────────────────────────────────────────────────────────────
  // QueryFailedError
  // ──────────────────────────────────────────────────────────────

  describe('quando recebe QueryFailedError', () => {
    describe('com violação de restrição de integridade', () => {
      it.each([
        'UNIQUE constraint failed: users.email',
        'SQLITE_CONSTRAINT: UNIQUE constraint failed',
        'FOREIGN KEY constraint failed',
        'NOT NULL constraint failed: users.name',
        'duplicate key value violates unique constraint "pk_id"',
        'violates unique constraint "uq_email"',
      ])(
        'deve retornar 409 Conflict para "%s"',
        (mensagemDriver) => {
          const excecao = new QueryFailedError(
            'INSERT INTO ...',
            [],
            new Error(mensagemDriver),
          );
          filter.catch(excecao, host);
          const resposta = capturarResposta(adapterHost);

          expect(resposta.codigoStatus).toBe(HttpStatus.CONFLICT);
          expect(resposta.erro).toBe('Conflict');
        },
      );

      it('deve retornar mensagem "Violação de restrição de integridade"', () => {
        const excecao = new QueryFailedError(
          'INSERT INTO ...',
          [],
          new Error('UNIQUE constraint failed: tbl.col'),
        );
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.mensagem).toBe('Violação de restrição de integridade');
      });
    });

    describe('sem violação de restrição', () => {
      const excecao = new QueryFailedError(
        'SELECT * FROM ...',
        [],
        new Error('syntax error near unexpected token'),
      );

      it('deve retornar 500 Internal Server Error para erro de query genérico', () => {
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.codigoStatus).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(resposta.erro).toBe('Internal Server Error');
      });

      it('deve retornar mensagem "Erro interno do servidor"', () => {
        filter.catch(excecao, host);
        const resposta = capturarResposta(adapterHost);

        expect(resposta.mensagem).toBe('Erro interno do servidor');
      });
    });
  });

  // ──────────────────────────────────────────────────────────────
  // EntityNotFoundError
  // ──────────────────────────────────────────────────────────────

  describe('quando recebe EntityNotFoundError', () => {
    const excecao = new EntityNotFoundError('Veiculo', { placa: 'XYZ9999' });

    it('deve retornar 404 Not Found', () => {
      filter.catch(excecao, host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.codigoStatus).toBe(HttpStatus.NOT_FOUND);
      expect(resposta.erro).toBe('Not Found');
    });

    it('deve usar a mensagem original da exceção', () => {
      filter.catch(excecao, host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.mensagem).toBe(excecao.message);
    });
  });

  // ──────────────────────────────────────────────────────────────
  // Error genérico
  // ──────────────────────────────────────────────────────────────

  describe('quando recebe Error genérico', () => {
    const excecao = new Error('algo inesperado aconteceu');

    it('deve retornar 500 Internal Server Error', () => {
      filter.catch(excecao, host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.codigoStatus).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(resposta.erro).toBe('Internal Server Error');
    });

    it('deve retornar mensagem "Erro interno do servidor"', () => {
      filter.catch(excecao, host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.mensagem).toBe('Erro interno do servidor');
    });
  });

  // ──────────────────────────────────────────────────────────────
  // Exceções não-Error (primitivos)
  // ──────────────────────────────────────────────────────────────

  describe('quando recebe exceção não-Error', () => {
    it('deve retornar 500 para string lançada como exceção', () => {
      filter.catch('erro inesperado', host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.codigoStatus).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(resposta.erro).toBe('Internal Server Error');
      expect(resposta.mensagem).toBe('Erro interno do servidor');
    });

    it('deve retornar 500 para número lançado como exceção', () => {
      filter.catch(42, host);
      const resposta = capturarResposta(adapterHost);

      expect(resposta.codigoStatus).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(resposta.erro).toBe('Internal Server Error');
      expect(resposta.mensagem).toBe('Erro interno do servidor');
    });
  });

  // ──────────────────────────────────────────────────────────────
  // httpAdapter.reply
  // ──────────────────────────────────────────────────────────────

  describe('chamada ao httpAdapter.reply', () => {
    it('deve chamar reply com response, corpo e status corretos', () => {
      const excecao = new ConflictException('recurso duplicado');
      filter.catch(excecao, host);

      const reply = (adapterHost.httpAdapter as unknown as { reply: jest.Mock }).reply;
      const [response, corpo, status] = reply.mock.calls[0];

      expect(response).toBe(mockResponse);
      expect(corpo.codigoStatus).toBe(HttpStatus.CONFLICT);
      expect(status).toBe(HttpStatus.CONFLICT);
    });

    it('deve chamar reply exatamente uma vez', () => {
      filter.catch(new Error('qualquer erro'), host);

      const reply = (adapterHost.httpAdapter as unknown as { reply: jest.Mock }).reply;
      expect(reply).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────
  // Logger
  // ──────────────────────────────────────────────────────────────

  describe('registrarErro — comportamento do Logger', () => {
    describe('quando codigoStatus >= 500', () => {
      it('deve chamar logger.error com código e contexto', () => {
        filter.catch(new Error('falha crítica'), host);

        expect(spyLoggerError).toHaveBeenCalledWith(
          '[500] GET /v1/veiculos/ABC1234',
          expect.any(String),
        );
      });

      it('deve incluir stack trace para instâncias de Error', () => {
        const erro = new Error('falha com stack');
        filter.catch(erro, host);

        const stackPassado = spyLoggerError.mock.calls[0][1];
        expect(stackPassado).toContain('Error: falha com stack');
      });

      it('deve usar String(excecao) quando não é instância de Error', () => {
        filter.catch('erro primitivo', host);

        expect(spyLoggerError).toHaveBeenCalledWith(
          '[500] GET /v1/veiculos/ABC1234',
          'erro primitivo',
        );
      });

      it('não deve chamar logger.warn', () => {
        filter.catch(new Error('erro 500'), host);

        expect(spyLoggerWarn).not.toHaveBeenCalled();
      });
    });

    describe('quando codigoStatus < 500', () => {
      it('deve chamar logger.warn com código, contexto e mensagem', () => {
        filter.catch(new NotFoundException('não achei'), host);

        expect(spyLoggerWarn).toHaveBeenCalledWith(
          '[404] GET /v1/veiculos/ABC1234 — não achei',
        );
      });

      it('deve usar excecao.message para instâncias de Error', () => {
        filter.catch(new BadRequestException('campo inválido'), host);

        expect(spyLoggerWarn).toHaveBeenCalledWith(
          expect.stringContaining('campo inválido'),
        );
      });

      it('deve usar String(excecao) quando não é instância de Error', () => {
        // EntityNotFoundError gera 404 (< 500), testamos com ele
        const excecao = new EntityNotFoundError('Veiculo', 'ABC1234');
        filter.catch(excecao, host);

        expect(spyLoggerWarn).toHaveBeenCalledWith(
          expect.stringContaining('[404]'),
        );
      });

      it('não deve chamar logger.error', () => {
        filter.catch(new NotFoundException('não encontrado'), host);

        expect(spyLoggerError).not.toHaveBeenCalled();
      });
    });
  });
});

import { ConflictException, NotFoundException } from '@nestjs/common';
import { DebitoService } from './Debito.service';
import { Debito } from 'src/debito/dominio/entity/Debito.entity';
import { Veiculo } from 'src/veiculo/dominio/entity/Veiculo.entity';
import { CriarDebitoDto } from 'src/debito/dominio/dto/CriarDebito.dto';
import { TipoDebito } from 'src/debito/dominio/enuns/TipoDebito.enum';
import { StatusDebito } from 'src/debito/dominio/enuns/StatusDebito.enum';
import { IDebitoRepository } from 'src/debito/dominio/interfaces/IDebitoRepository.interface';
import { IVeiculoRepository } from 'src/veiculo/dominio/interfaces/IVeiculoRepository.interface';
import { FiltrarDebitosCommand } from 'src/debito/dominio/command/FiltrarDebitos.command';

// ---------------------------------------------------------------------------
// Fábricas de dados
// ---------------------------------------------------------------------------

function criarDebito(parcial: Partial<Debito> = {}): Debito {
  return {
    id: 1,
    tipo: TipoDebito.IPVA,
    descricao: 'Débito de teste',
    valor: 1000,
    percentualMulta: 0,
    percentualJuros: 0,
    vencimento: '2026-12-31',
    status: StatusDebito.PENDENTE,
    veiculoId: 1,
    ...parcial,
  } as Debito;
}

function criarVeiculo(parcial: Partial<Veiculo> = {}): Veiculo {
  return {
    id: 1,
    placa: 'ABC1D23',
    renavam: '12345678901',
    proprietario: 'João da Silva',
    modelo: 'Fiat Uno',
    ano: 2021,
    cor: 'Branco',
    criadoEm: new Date('2025-01-01'),
    ...parcial,
  } as Veiculo;
}

function criarCriarDebitoDto(parcial: Partial<CriarDebitoDto> = {}): CriarDebitoDto {
  return {
    veiculoId: 1,
    tipo: TipoDebito.IPVA,
    descricao: 'IPVA 2026',
    valor: 1500,
    vencimento: '2026-03-31',
    ...parcial,
  } as CriarDebitoDto;
}

// ---------------------------------------------------------------------------
// Fábricas de mock
// ---------------------------------------------------------------------------

type MockDebitoRepository = jest.Mocked<
  IDebitoRepository & { buscarPorVeiculoId: (veiculoId: number) => Promise<Debito[]> }
>;

function criarMockDebitoRepository(): MockDebitoRepository {
  return {
    listar: jest.fn(),
    buscarPorId: jest.fn(),
    inserir: jest.fn(),
    atualizar: jest.fn(),
    buscarPorVeiculoId: jest.fn(),
  };
}

function criarMockVeiculoRepository(): jest.Mocked<Pick<IVeiculoRepository, 'buscarPorPlaca' | 'buscarPorId'>> {
  return {
    buscarPorPlaca: jest.fn(),
    buscarPorId: jest.fn(),
  };
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

describe('DebitoService', () => {
  let service: DebitoService;
  let debitoRepository: MockDebitoRepository;
  let veiculoRepository: ReturnType<typeof criarMockVeiculoRepository>;

  beforeEach(() => {
    debitoRepository = criarMockDebitoRepository();
    veiculoRepository = criarMockVeiculoRepository();
    service = new DebitoService(debitoRepository as any, veiculoRepository as any);
  });

  // =========================================================================
  // calcularTotais (testes existentes — Fase 1)
  // =========================================================================

  describe('calcularTotais', () => {
    describe('quando não há acréscimos', () => {
      it('deve retornar valorMulta e valorJuros zerados quando ambos percentuais são zero', () => {
        const debito = criarDebito({ valor: 1000 });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toEqual(0);
        expect(resultado.valorJuros).toEqual(0);
        expect(resultado.valorTotal).toEqual(1000);
      });
    });

    describe('quando há apenas multa', () => {
      it('deve calcular somente a multa quando percentualJuros é zero', () => {
        const debito = criarDebito({ percentualMulta: 10 });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toEqual(100);
        expect(resultado.valorJuros).toEqual(0);
        expect(resultado.valorTotal).toEqual(1100);
      });
    });

    describe('quando há apenas juros', () => {
      it('deve calcular somente os juros quando percentualMulta é zero', () => {
        const debito = criarDebito({ percentualJuros: 5 });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toEqual(0);
        expect(resultado.valorJuros).toEqual(50);
        expect(resultado.valorTotal).toEqual(1050);
      });
    });

    describe('quando há multa e juros', () => {
      it('deve calcular multa e juros quando ambos percentuais são positivos', () => {
        const debito = criarDebito({ percentualMulta: 10, percentualJuros: 5 });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toEqual(100);
        expect(resultado.valorJuros).toEqual(50);
        expect(resultado.valorTotal).toEqual(1150);
      });
    });

    describe('casos limítrofes', () => {
      it('deve retornar todos os valores zerados quando o valor base é zero', () => {
        const debito = criarDebito({ valor: 0, percentualMulta: 10, percentualJuros: 5 });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toEqual(0);
        expect(resultado.valorJuros).toEqual(0);
        expect(resultado.valorTotal).toEqual(0);
      });

      it('deve calcular corretamente com percentuais fracionários', () => {
        const debito = criarDebito({ percentualMulta: 2.5, percentualJuros: 1.75 });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toEqual(25);
        expect(resultado.valorJuros).toEqual(17.5);
        expect(resultado.valorTotal).toEqual(1042.5);
      });

      it('deve calcular corretamente com valores elevados', () => {
        const debito = criarDebito({
          valor: 999999.99,
          percentualMulta: 25,
          percentualJuros: 15,
        });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toBeCloseTo(249999.9975, 2);
        expect(resultado.valorJuros).toBeCloseTo(149999.9985, 2);
        expect(resultado.valorTotal).toBeCloseTo(1399999.986, 2);
      });

      it('deve calcular corretamente com valor em centavos', () => {
        const debito = criarDebito({
          valor: 0.01,
          percentualMulta: 10,
          percentualJuros: 5,
        });

        const resultado = service.calcularTotais(debito);

        expect(resultado.valorMulta).toBeCloseTo(0.001, 4);
        expect(resultado.valorJuros).toBeCloseTo(0.0005, 4);
        expect(resultado.valorTotal).toBeCloseTo(0.0115, 4);
      });
    });

    describe('integridade estrutural', () => {
      it('deve preservar todos os campos originais do débito no resultado', () => {
        const debito = criarDebito({
          id: 42,
          tipo: TipoDebito.MULTA,
          descricao: 'Excesso de velocidade',
          valor: 500,
          percentualMulta: 20,
          percentualJuros: 10,
          vencimento: '2025-06-15',
          status: StatusDebito.VENCIDO,
          veiculoId: 7,
        });

        const resultado = service.calcularTotais(debito);

        expect(resultado).toMatchObject({
          id: 42,
          tipo: TipoDebito.MULTA,
          descricao: 'Excesso de velocidade',
          valor: 500,
          percentualMulta: 20,
          percentualJuros: 10,
          vencimento: '2025-06-15',
          status: StatusDebito.VENCIDO,
          veiculoId: 7,
        });
      });

      it.each(Object.values(TipoDebito))(
        'deve calcular corretamente para o tipo %s',
        (tipo) => {
          const debito = criarDebito({ tipo, percentualMulta: 10, percentualJuros: 5 });

          const resultado = service.calcularTotais(debito);

          expect(resultado.valorMulta).toEqual(100);
          expect(resultado.valorJuros).toEqual(50);
          expect(resultado.valorTotal).toEqual(1150);
          expect(resultado.tipo).toEqual(tipo);
        },
      );
    });
  });

  // =========================================================================
  // listarPorPlaca
  // =========================================================================

  describe('listarPorPlaca', () => {
    describe('quando o veículo existe', () => {
      it('deve injetar o veiculoId no command antes de listar', async () => {
        const veiculo = criarVeiculo({ id: 5 });
        const command: FiltrarDebitosCommand = {};
        veiculoRepository.buscarPorPlaca.mockResolvedValue(veiculo);
        debitoRepository.listar.mockResolvedValue([criarDebito(), criarDebito({ id: 2 })]);

        const resultado = await service.listarPorPlaca('ABC1D23', command);

        expect(debitoRepository.listar).toHaveBeenCalledWith(
          expect.objectContaining({ veiculoId: 5 }),
        );
        expect(resultado).toHaveLength(2);
      });

      it('deve retornar débitos com totais calculados', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(criarVeiculo());
        debitoRepository.listar.mockResolvedValue([
          criarDebito({ valor: 1000, percentualMulta: 10, percentualJuros: 5 }),
        ]);

        const resultado = await service.listarPorPlaca('ABC1D23', {});

        expect(resultado[0].valorMulta).toEqual(100);
        expect(resultado[0].valorJuros).toEqual(50);
        expect(resultado[0].valorTotal).toEqual(1150);
      });

      it('deve retornar lista vazia quando veículo não tem débitos', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(criarVeiculo());
        debitoRepository.listar.mockResolvedValue([]);

        const resultado = await service.listarPorPlaca('ABC1D23', {});

        expect(resultado).toEqual([]);
      });

      it('deve repassar filtros de status e tipo ao repository', async () => {
        const veiculo = criarVeiculo({ id: 3 });
        const command: FiltrarDebitosCommand = {
          status: StatusDebito.PENDENTE,
          tipo: TipoDebito.IPVA,
        };
        veiculoRepository.buscarPorPlaca.mockResolvedValue(veiculo);
        debitoRepository.listar.mockResolvedValue([]);

        await service.listarPorPlaca('ABC1D23', command);

        expect(debitoRepository.listar).toHaveBeenCalledWith({
          status: StatusDebito.PENDENTE,
          tipo: TipoDebito.IPVA,
          veiculoId: 3,
        });
      });
    });

    describe('quando o veículo não existe', () => {
      it('deve lançar NotFoundException com a placa na mensagem', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(null);

        try {
          await service.listarPorPlaca('ZZZ0000', {});
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(error).toBeInstanceOf(NotFoundException);
          expect((error as NotFoundException).message).toContain('ZZZ0000');
        }
      });

      it('não deve consultar débitos se o veículo não existe', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(null);

        try {
          await service.listarPorPlaca('ZZZ0000', {});
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(debitoRepository.listar).not.toHaveBeenCalled();
        }
      });
    });
  });

  // =========================================================================
  // buscarPorId
  // =========================================================================

  describe('buscarPorId', () => {
    describe('quando o débito existe', () => {
      it('deve retornar o débito com totais calculados', async () => {
        const debito = criarDebito({ valor: 800, percentualMulta: 10, percentualJuros: 5 });
        debitoRepository.buscarPorId.mockResolvedValue(debito);

        const resultado = await service.buscarPorId(1);

        expect(resultado.valorMulta).toEqual(80);
        expect(resultado.valorJuros).toEqual(40);
        expect(resultado.valorTotal).toEqual(920);
      });

      it('deve consultar o repository com o id informado', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(criarDebito({ id: 42 }));

        await service.buscarPorId(42);

        expect(debitoRepository.buscarPorId).toHaveBeenCalledWith(42);
        expect(debitoRepository.buscarPorId).toHaveBeenCalledTimes(1);
      });
    });

    describe('quando o débito não existe', () => {
      it('deve lançar NotFoundException com o id na mensagem', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(null);

        try {
          await service.buscarPorId(99);
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(error).toBeInstanceOf(NotFoundException);
          expect((error as NotFoundException).message).toContain('99');
        }
      });
    });
  });

  // =========================================================================
  // criar
  // =========================================================================

  describe('criar', () => {
    describe('quando o veículo existe', () => {
      it('deve validar existência do veículo antes de inserir', async () => {
        const dto = criarCriarDebitoDto();
        const debitoCriado = criarDebito({ ...dto });
        veiculoRepository.buscarPorId.mockResolvedValue(criarVeiculo());
        debitoRepository.inserir.mockResolvedValue(debitoCriado);

        await service.criar(dto);

        expect(veiculoRepository.buscarPorId.mock.invocationCallOrder[0]).toBeLessThan(
          debitoRepository.inserir.mock.invocationCallOrder[0],
        );
      });

      it('deve aplicar defaults para status, percentualMulta e percentualJuros', async () => {
        const dto = criarCriarDebitoDto();
        veiculoRepository.buscarPorId.mockResolvedValue(criarVeiculo());
        debitoRepository.inserir.mockResolvedValue(criarDebito());

        await service.criar(dto);

        expect(debitoRepository.inserir).toHaveBeenCalledWith(
          expect.objectContaining({
            status: StatusDebito.PENDENTE,
            percentualMulta: 0,
            percentualJuros: 0,
          }),
        );
      });

      it('deve respeitar valores explícitos quando fornecidos', async () => {
        const dto = criarCriarDebitoDto({
          status: StatusDebito.VENCIDO,
          percentualMulta: 10,
          percentualJuros: 5,
        });
        veiculoRepository.buscarPorId.mockResolvedValue(criarVeiculo());
        debitoRepository.inserir.mockResolvedValue(
          criarDebito({ status: StatusDebito.VENCIDO, percentualMulta: 10, percentualJuros: 5 }),
        );

        await service.criar(dto);

        expect(debitoRepository.inserir).toHaveBeenCalledWith(
          expect.objectContaining({
            status: StatusDebito.VENCIDO,
            percentualMulta: 10,
            percentualJuros: 5,
          }),
        );
      });

      it('deve retornar o débito criado com totais calculados', async () => {
        const dto = criarCriarDebitoDto();
        const debitoPersistido = criarDebito({
          valor: 1500,
          percentualMulta: 10,
          percentualJuros: 5,
        });
        veiculoRepository.buscarPorId.mockResolvedValue(criarVeiculo());
        debitoRepository.inserir.mockResolvedValue(debitoPersistido);

        const resultado = await service.criar(dto);

        expect(resultado.valorMulta).toEqual(150);
        expect(resultado.valorJuros).toEqual(75);
        expect(resultado.valorTotal).toEqual(1725);
      });
    });

    describe('quando o veículo não existe', () => {
      it('deve lançar NotFoundException com o veiculoId na mensagem', async () => {
        const dto = criarCriarDebitoDto({ veiculoId: 999 });
        veiculoRepository.buscarPorId.mockResolvedValue(null);

        try {
          await service.criar(dto);
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(error).toBeInstanceOf(NotFoundException);
          expect((error as NotFoundException).message).toContain('999');
        }
      });

      it('não deve inserir débito se o veículo não existe', async () => {
        veiculoRepository.buscarPorId.mockResolvedValue(null);

        try {
          await service.criar(criarCriarDebitoDto({ veiculoId: 999 }));
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(debitoRepository.inserir).not.toHaveBeenCalled();
        }
      });
    });
  });

  // =========================================================================
  // atualizarStatus
  // =========================================================================

  describe('atualizarStatus', () => {
    describe('quando o débito existe', () => {
      it('deve atualizar o status via repository', async () => {
        debitoRepository.atualizar.mockResolvedValue(true);

        await service.atualizarStatus(1, StatusDebito.PAGO);

        expect(debitoRepository.atualizar).toHaveBeenCalledWith(1, { status: StatusDebito.PAGO });
      });

      it.each([StatusDebito.PENDENTE, StatusDebito.PAGO, StatusDebito.VENCIDO])(
        'deve aceitar o status %s',
        async (status) => {
          debitoRepository.atualizar.mockResolvedValue(true);

          await service.atualizarStatus(1, status);

          expect(debitoRepository.atualizar).toHaveBeenCalledWith(1, { status });
        },
      );
    });

    describe('quando o débito não existe', () => {
      it('deve lançar NotFoundException com o id na mensagem', async () => {
        debitoRepository.atualizar.mockResolvedValue(false);

        try {
          await service.atualizarStatus(77, StatusDebito.PAGO);
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(error).toBeInstanceOf(NotFoundException);
          expect((error as NotFoundException).message).toContain('77');
        }
      });
    });
  });

  // =========================================================================
  // quitar
  // =========================================================================

  describe('quitar', () => {
    describe('quando o débito está PENDENTE', () => {
      it('deve atualizar o status para PAGO', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(
          criarDebito({ id: 10, status: StatusDebito.PENDENTE }),
        );
        debitoRepository.atualizar.mockResolvedValue(true);

        await service.quitar(10);

        expect(debitoRepository.atualizar).toHaveBeenCalledWith(10, {
          status: StatusDebito.PAGO,
        });
      });

      it('deve buscar o débito antes de atualizar', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(
          criarDebito({ status: StatusDebito.PENDENTE }),
        );
        debitoRepository.atualizar.mockResolvedValue(true);

        await service.quitar(1);

        expect(debitoRepository.buscarPorId.mock.invocationCallOrder[0]).toBeLessThan(
          debitoRepository.atualizar.mock.invocationCallOrder[0],
        );
      });
    });

    describe('quando o débito está VENCIDO', () => {
      it('deve permitir quitar débito vencido', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(
          criarDebito({ id: 5, status: StatusDebito.VENCIDO }),
        );
        debitoRepository.atualizar.mockResolvedValue(true);

        await service.quitar(5);

        expect(debitoRepository.atualizar).toHaveBeenCalledWith(5, {
          status: StatusDebito.PAGO,
        });
      });
    });

    describe('quando o débito já está PAGO', () => {
      it('deve lançar ConflictException', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(
          criarDebito({ status: StatusDebito.PAGO }),
        );

        try {
          await service.quitar(1);
          fail('deveria ter lançado ConflictException');
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictException);
        }
      });

      it('não deve chamar atualizar quando já está pago', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(
          criarDebito({ status: StatusDebito.PAGO }),
        );

        try {
          await service.quitar(1);
          fail('deveria ter lançado ConflictException');
        } catch (error) {
          expect(debitoRepository.atualizar).not.toHaveBeenCalled();
        }
      });
    });

    describe('quando o débito não existe', () => {
      it('deve lançar NotFoundException', async () => {
        debitoRepository.buscarPorId.mockResolvedValue(null);

        try {
          await service.quitar(99);
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(error).toBeInstanceOf(NotFoundException);
        }
      });
    });
  });

  // =========================================================================
  // resumo
  // =========================================================================

  describe('resumo', () => {
    describe('quando o veículo existe e tem débitos', () => {
      it('deve retornar resumo com placa, proprietário e contagem', async () => {
        const veiculo = criarVeiculo({ id: 1, placa: 'ABC1D23', proprietario: 'João da Silva' });
        veiculoRepository.buscarPorPlaca.mockResolvedValue(veiculo);
        debitoRepository.buscarPorVeiculoId.mockResolvedValue([
          criarDebito({ tipo: TipoDebito.IPVA, valor: 1000 }),
          criarDebito({ id: 2, tipo: TipoDebito.MULTA, valor: 500 }),
        ]);

        const resultado = await service.resumo('ABC1D23');

        expect(resultado.placa).toBe('ABC1D23');
        expect(resultado.proprietario).toBe('João da Silva');
        expect(resultado.totalDebitos).toBe(2);
      });

      it('deve agregar valorTotal corretamente por tipo', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(criarVeiculo());
        debitoRepository.buscarPorVeiculoId.mockResolvedValue([
          criarDebito({ tipo: TipoDebito.IPVA, valor: 1000, percentualMulta: 10 }),
          criarDebito({ id: 2, tipo: TipoDebito.MULTA, valor: 200, percentualJuros: 5 }),
        ]);

        const resultado = await service.resumo('ABC1D23');

        expect(resultado.porTipo[TipoDebito.IPVA]).toEqual(1100);
        expect(resultado.porTipo[TipoDebito.MULTA]).toEqual(210);
      });

      it('deve somar valorTotal de todos os débitos', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(criarVeiculo());
        debitoRepository.buscarPorVeiculoId.mockResolvedValue([
          criarDebito({ tipo: TipoDebito.IPVA, valor: 1000, percentualMulta: 10 }),
          criarDebito({ id: 2, tipo: TipoDebito.MULTA, valor: 200, percentualJuros: 5 }),
        ]);

        const resultado = await service.resumo('ABC1D23');

        expect(resultado.valorTotal).toEqual(1310);
      });

      it('deve agrupar múltiplos débitos do mesmo tipo', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(criarVeiculo());
        debitoRepository.buscarPorVeiculoId.mockResolvedValue([
          criarDebito({ tipo: TipoDebito.IPVA, valor: 1000 }),
          criarDebito({ id: 2, tipo: TipoDebito.IPVA, valor: 500 }),
          criarDebito({ id: 3, tipo: TipoDebito.LICENCIAMENTO, valor: 200 }),
        ]);

        const resultado = await service.resumo('ABC1D23');

        expect(Object.keys(resultado.porTipo)).toHaveLength(2);
        expect(resultado.porTipo[TipoDebito.IPVA]).toEqual(1500);
        expect(resultado.porTipo[TipoDebito.LICENCIAMENTO]).toEqual(200);
      });
    });

    describe('quando o veículo existe sem débitos', () => {
      it('deve retornar totalDebitos zero e valorTotal zero', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(criarVeiculo());
        debitoRepository.buscarPorVeiculoId.mockResolvedValue([]);

        const resultado = await service.resumo('ABC1D23');

        expect(resultado.totalDebitos).toBe(0);
        expect(resultado.valorTotal).toBe(0);
        expect(resultado.porTipo).toEqual({});
      });
    });

    describe('quando o veículo não existe', () => {
      it('deve lançar NotFoundException com a placa na mensagem', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(null);

        try {
          await service.resumo('ZZZ0000');
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(error).toBeInstanceOf(NotFoundException);
          expect((error as NotFoundException).message).toContain('ZZZ0000');
        }
      });

      it('não deve consultar débitos se o veículo não existe', async () => {
        veiculoRepository.buscarPorPlaca.mockResolvedValue(null);

        try {
          await service.resumo('ZZZ0000');
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(debitoRepository.buscarPorVeiculoId).not.toHaveBeenCalled();
        }
      });
    });
  });
});

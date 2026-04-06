import { ConflictException, NotFoundException } from '@nestjs/common';
import { VeiculoService } from './Veiculo.service';
import { Veiculo } from 'src/veiculo/dominio/entity/Veiculo.entity';
import { CriarVeiculoDto } from 'src/veiculo/dominio/dto/CriarVeiculo.dto';
import { IVeiculoRepository } from 'src/veiculo/dominio/interfaces/IVeiculoRepository.interface';
import { FiltrarVeiculosCommand } from 'src/veiculo/dominio/command/FiltrarVeiculos.command';
import { ListarVeiculosQuery } from 'src/veiculo/dominio/query/ListarVeiculos.query';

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

function criarVeiculoDto(parcial: Partial<CriarVeiculoDto> = {}): CriarVeiculoDto {
  return {
    placa: 'XYZ9A87',
    renavam: '98765432100',
    proprietario: 'Maria Souza',
    modelo: 'Honda Civic',
    ano: 2023,
    cor: 'Prata',
    ...parcial,
  } as CriarVeiculoDto;
}

function criarMockRepository(): jest.Mocked<IVeiculoRepository> {
  return {
    listar: jest.fn(),
    buscarPorPlaca: jest.fn(),
    buscarPorId: jest.fn(),
    inserir: jest.fn(),
  };
}

describe('VeiculoService', () => {
  let service: VeiculoService;
  let repository: jest.Mocked<IVeiculoRepository>;

  beforeEach(() => {
    repository = criarMockRepository();
    service = new VeiculoService(repository as any);
  });

  describe('listar', () => {
    it('deve delegar ao repository repassando o command integralmente', async () => {
      const command: FiltrarVeiculosCommand = {
        proprietario: 'João',
        modelo: 'Uno',
        anoMin: 2020,
        anoMax: 2024,
        page: 2,
        limit: 5,
      };
      const respostaEsperada: ListarVeiculosQuery = {
        data: [criarVeiculo()],
        total: 1,
        page: 2,
        limit: 5,
      };
      repository.listar.mockResolvedValue(respostaEsperada);

      await service.listar(command);

      expect(repository.listar).toHaveBeenCalledTimes(1);
      expect(repository.listar).toHaveBeenCalledWith(command);
    });

    it('deve retornar a resposta paginada do repository sem transformação', async () => {
      const respostaEsperada: ListarVeiculosQuery = {
        data: [criarVeiculo(), criarVeiculo({ id: 2, placa: 'DEF5678' })],
        total: 15,
        page: 2,
        limit: 5,
      };
      repository.listar.mockResolvedValue(respostaEsperada);

      const resultado = await service.listar({ page: 2, limit: 5 });

      expect(resultado).toBe(respostaEsperada);
    });

    it('deve retornar lista vazia quando não há veículos correspondentes', async () => {
      const respostaVazia: ListarVeiculosQuery = {
        data: [],
        total: 0,
        page: 1,
        limit: 10,
      };
      repository.listar.mockResolvedValue(respostaVazia);

      const resultado = await service.listar({ page: 1, limit: 10 });

      expect(resultado.data).toEqual([]);
      expect(resultado.total).toBe(0);
    });
  });

  describe('buscarPorPlaca', () => {
    describe('quando o veículo existe', () => {
      it('deve retornar o veículo encontrado', async () => {
        const veiculo = criarVeiculo({ placa: 'ABC1D23' });
        repository.buscarPorPlaca.mockResolvedValue(veiculo);

        const resultado = await service.buscarPorPlaca('ABC1D23');

        expect(resultado).toBe(veiculo);
        expect(repository.buscarPorPlaca).toHaveBeenCalledWith('ABC1D23');
      });

      it('deve consultar o repository exatamente uma vez com a placa informada', async () => {
        repository.buscarPorPlaca.mockResolvedValue(criarVeiculo());

        await service.buscarPorPlaca('ABC1D23');

        expect(repository.buscarPorPlaca).toHaveBeenCalledTimes(1);
      });
    });

    describe('quando o veículo não existe', () => {
      it('deve lançar NotFoundException com mensagem descritiva', async () => {
        repository.buscarPorPlaca.mockResolvedValue(null);

        try {
          await service.buscarPorPlaca('ZZZ0000');
          fail('deveria ter lançado NotFoundException');
        } catch (error) {
          expect(error).toBeInstanceOf(NotFoundException);
          expect((error as NotFoundException).message).toContain('ZZZ0000');
        }
      });

      it.each(['ABC1234', 'DEF5H78', 'QWE3R45'])(
        'deve incluir a placa %s na mensagem de erro',
        async (placa) => {
          repository.buscarPorPlaca.mockResolvedValue(null);

          try {
            await service.buscarPorPlaca(placa);
            fail('deveria ter lançado NotFoundException');
          } catch (error) {
            expect(error).toBeInstanceOf(NotFoundException);
            expect((error as NotFoundException).message).toContain(placa);
          }
        },
      );
    });
  });

  describe('criar', () => {
    describe('quando a placa é nova', () => {
      it('deve verificar duplicidade antes de inserir', async () => {
        const dto = criarVeiculoDto();
        const veiculoCriado = criarVeiculo({ placa: dto.placa });
        repository.buscarPorPlaca.mockResolvedValue(null);
        repository.inserir.mockResolvedValue(veiculoCriado);

        await service.criar(dto);

        expect(repository.buscarPorPlaca.mock.invocationCallOrder[0]).toBeLessThan(
          repository.inserir.mock.invocationCallOrder[0],
        );
      });

      it('deve salvar via repository e retornar o veículo criado', async () => {
        const dto = criarVeiculoDto();
        const veiculoCriado = criarVeiculo({ placa: dto.placa });
        repository.buscarPorPlaca.mockResolvedValue(null);
        repository.inserir.mockResolvedValue(veiculoCriado);

        const resultado = await service.criar(dto);

        expect(resultado).toBe(veiculoCriado);
        expect(repository.buscarPorPlaca).toHaveBeenCalledWith(dto.placa);
        expect(repository.inserir).toHaveBeenCalledTimes(1);
      });

      it('deve repassar o DTO integralmente ao repository.inserir', async () => {
        const dto = criarVeiculoDto();
        repository.buscarPorPlaca.mockResolvedValue(null);
        repository.inserir.mockResolvedValue(criarVeiculo({ placa: dto.placa }));

        await service.criar(dto);

        expect(repository.inserir).toHaveBeenCalledWith(dto);
      });
    });

    describe('quando a placa já está cadastrada', () => {
      it('deve lançar ConflictException sem chamar inserir', async () => {
        const dto = criarVeiculoDto({ placa: 'ABC1D23' });
        repository.buscarPorPlaca.mockResolvedValue(criarVeiculo({ placa: 'ABC1D23' }));

        try {
          await service.criar(dto);
          fail('deveria ter lançado ConflictException');
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictException);
          expect((error as ConflictException).message).toContain('ABC1D23');
        }

        expect(repository.inserir).not.toHaveBeenCalled();
      });

      it.each(['ABC1234', 'DEF5H78', 'QWE3R45'])(
        'deve incluir a placa %s na mensagem de ConflictException',
        async (placa) => {
          const dto = criarVeiculoDto({ placa });
          repository.buscarPorPlaca.mockResolvedValue(criarVeiculo({ placa }));

          try {
            await service.criar(dto);
            fail('deveria ter lançado ConflictException');
          } catch (error) {
            expect(error).toBeInstanceOf(ConflictException);
            expect((error as ConflictException).message).toContain(placa);
          }

          expect(repository.inserir).not.toHaveBeenCalled();
        },
      );
    });
  });
});

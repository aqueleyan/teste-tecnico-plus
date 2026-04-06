import { Repository } from 'typeorm';
import { RelatorioService } from './Relatorio.service';
import { Debito } from 'src/debito/dominio/entity/Debito.entity';
import { Veiculo } from 'src/veiculo/dominio/entity/Veiculo.entity';
import { TipoDebito } from 'src/debito/dominio/enuns/TipoDebito.enum';
import { StatusDebito } from 'src/debito/dominio/enuns/StatusDebito.enum';

// ---------------------------------------------------------------------------
// Fábricas de dados
// ---------------------------------------------------------------------------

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

function criarDebitoVencido(parcial: Partial<Debito> = {}): Debito {
  return {
    id: 1,
    tipo: TipoDebito.IPVA,
    descricao: 'Débito vencido de teste',
    valor: 1000,
    percentualMulta: 0,
    percentualJuros: 0,
    vencimento: '2025-01-01',
    status: StatusDebito.VENCIDO,
    veiculoId: 1,
    veiculo: criarVeiculo(),
    criadoEm: new Date('2025-01-01'),
    ...parcial,
  } as Debito;
}

// ---------------------------------------------------------------------------
// Fábricas de mock
// ---------------------------------------------------------------------------

type MockDebitoRepository = jest.Mocked<Pick<Repository<Debito>, 'find'>>;

function criarMockDebitoRepository(): MockDebitoRepository {
  return {
    find: jest.fn(),
  };
}

// ---------------------------------------------------------------------------
// Suíte de testes
// ---------------------------------------------------------------------------

describe('RelatorioService', () => {
  let service: RelatorioService;
  let debitoRepository: MockDebitoRepository;

  beforeEach(() => {
    debitoRepository = criarMockDebitoRepository();
    service = new RelatorioService(debitoRepository as any);
  });

  describe('inadimplencia', () => {
    // -----------------------------------------------------------------
    // Grupo 1: sem débitos vencidos
    // -----------------------------------------------------------------

    describe('quando não há débitos vencidos', () => {
      beforeEach(() => {
        debitoRepository.find.mockResolvedValue([]);
      });

      it('deve retornar lista de veículos vazia', async () => {
        const resultado = await service.inadimplencia();

        expect(resultado.veiculos).toEqual([]);
      });

      it('deve retornar totalVeiculos igual a zero', async () => {
        const resultado = await service.inadimplencia();

        expect(resultado.totalVeiculos).toBe(0);
      });

      it('deve retornar valorTotalGeral igual a zero', async () => {
        const resultado = await service.inadimplencia();

        expect(resultado.valorTotalGeral).toBe(0);
      });

      it('deve consultar o repositório filtrando por status VENCIDO com relação veículo', async () => {
        await service.inadimplencia();

        expect(debitoRepository.find).toHaveBeenCalledTimes(1);
        expect(debitoRepository.find).toHaveBeenCalledWith({
          where: { status: StatusDebito.VENCIDO },
          relations: ['veiculo'],
        });
      });
    });

    // -----------------------------------------------------------------
    // Grupo 2: débitos vencidos de um único veículo
    // -----------------------------------------------------------------

    describe('quando há débitos vencidos de um único veículo', () => {
      const veiculo = criarVeiculo({ id: 1 });

      it('deve retornar exatamente um veículo na lista', async () => {
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 500, veiculoId: 1, veiculo }),
          criarDebitoVencido({ id: 2, valor: 300, veiculoId: 1, veiculo }),
        ]);

        const resultado = await service.inadimplencia();

        expect(resultado.veiculos).toHaveLength(1);
        expect(resultado.totalVeiculos).toBe(1);
      });

      it('deve somar totalDebitosVencidos corretamente', async () => {
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 500, veiculoId: 1, veiculo }),
          criarDebitoVencido({ id: 2, valor: 300, veiculoId: 1, veiculo }),
        ]);

        const resultado = await service.inadimplencia();

        expect(resultado.veiculos[0].totalDebitosVencidos).toBe(2);
      });

      it('deve calcular valorTotalVencido aplicando multa e juros', async () => {
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 1000, percentualMulta: 10, percentualJuros: 5, veiculoId: 1, veiculo }),
          criarDebitoVencido({ id: 2, valor: 500, percentualMulta: 20, percentualJuros: 2, veiculoId: 1, veiculo }),
        ]);

        const resultado = await service.inadimplencia();

        // débito 1: 1000 + (1000 * 10/100) + (1000 * 5/100) = 1150
        // débito 2:  500 + (500  * 20/100) + (500  * 2/100) =  610
        // total: 1760
        expect(resultado.veiculos[0].valorTotalVencido).toBeCloseTo(1760, 2);
      });
    });

    // -----------------------------------------------------------------
    // Grupo 3: débitos vencidos de múltiplos veículos
    // -----------------------------------------------------------------

    describe('quando há débitos vencidos de múltiplos veículos', () => {
      const veiculoA = criarVeiculo({ id: 1, placa: 'AAA1A11', proprietario: 'Carlos', modelo: 'Gol' });
      const veiculoB = criarVeiculo({ id: 2, placa: 'BBB2B22', proprietario: 'Maria', modelo: 'Civic' });

      beforeEach(() => {
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 100, veiculoId: 1, veiculo: veiculoA }),
          criarDebitoVencido({ id: 2, valor: 200, veiculoId: 2, veiculo: veiculoB }),
          criarDebitoVencido({ id: 3, valor: 300, veiculoId: 1, veiculo: veiculoA }),
        ]);
      });

      it('deve agrupar débitos por veículo', async () => {
        const resultado = await service.inadimplencia();

        expect(resultado.veiculos).toHaveLength(2);
        expect(resultado.veiculos).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ placa: 'AAA1A11', totalDebitosVencidos: 2 }),
            expect.objectContaining({ placa: 'BBB2B22', totalDebitosVencidos: 1 }),
          ]),
        );
      });

      it('deve ordenar veículos por valorTotalVencido em ordem decrescente', async () => {
        const resultado = await service.inadimplencia();

        // veículo A: 100 + 300 = 400 (primeiro)
        // veículo B: 200           (segundo)
        expect(resultado.veiculos[0].placa).toBe('AAA1A11');
        expect(resultado.veiculos[1].placa).toBe('BBB2B22');
      });

      it('deve calcular totalVeiculos como a quantidade de veículos distintos', async () => {
        const resultado = await service.inadimplencia();

        expect(resultado.totalVeiculos).toBe(2);
      });

      it('deve calcular valorTotalGeral como a soma de todos os valorTotalVencido', async () => {
        const resultado = await service.inadimplencia();

        expect(resultado.valorTotalGeral).toBeCloseTo(600, 2);
      });
    });

    // -----------------------------------------------------------------
    // Grupo 4: cálculo da fórmula valor + multa + juros
    // -----------------------------------------------------------------

    describe('cálculo da fórmula valor + multa + juros', () => {
      it('deve calcular corretamente com percentuais fracionários', async () => {
        const veiculo = criarVeiculo({ id: 1 });
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 1234.56, percentualMulta: 2.5, percentualJuros: 1.75, veiculoId: 1, veiculo }),
        ]);

        const resultado = await service.inadimplencia();

        // 1234.56 + (1234.56 * 2.5/100) + (1234.56 * 1.75/100)
        // 1234.56 + 30.864 + 21.6048 = 1287.0288
        expect(resultado.veiculos[0].valorTotalVencido).toBeCloseTo(1287.0288, 2);
      });

      it('deve retornar o valor base quando multa e juros são zero', async () => {
        const veiculo = criarVeiculo({ id: 1 });
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 500, percentualMulta: 0, percentualJuros: 0, veiculoId: 1, veiculo }),
        ]);

        const resultado = await service.inadimplencia();

        expect(resultado.veiculos[0].valorTotalVencido).toBe(500);
      });

      it('deve acumular cálculos de múltiplos débitos do mesmo veículo', async () => {
        const veiculo = criarVeiculo({ id: 1 });
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 100, percentualMulta: 10, percentualJuros: 5, veiculoId: 1, veiculo }),
          criarDebitoVencido({ id: 2, valor: 200, percentualMulta: 0, percentualJuros: 0, veiculoId: 1, veiculo }),
          criarDebitoVencido({ id: 3, valor: 50, percentualMulta: 20, percentualJuros: 10, veiculoId: 1, veiculo }),
        ]);

        const resultado = await service.inadimplencia();

        // débito 1: 100 + (100 * 10/100) + (100 * 5/100) = 115
        // débito 2: 200 + 0 + 0                          = 200
        // débito 3:  50 + (50  * 20/100) + (50  * 10/100) =  65
        // total: 380
        expect(resultado.veiculos[0].valorTotalVencido).toBeCloseTo(380, 2);
        expect(resultado.veiculos[0].totalDebitosVencidos).toBe(3);
      });
    });

    // -----------------------------------------------------------------
    // Grupo 5: estrutura de retorno
    // -----------------------------------------------------------------

    describe('estrutura de retorno', () => {
      it('deve incluir placa, proprietário e modelo do veículo em cada item', async () => {
        const veiculo = criarVeiculo({ id: 1, placa: 'XYZ9K88', proprietario: 'Ana Costa', modelo: 'Toyota Corolla' });
        debitoRepository.find.mockResolvedValue([
          criarDebitoVencido({ id: 1, valor: 100, veiculoId: 1, veiculo }),
        ]);

        const resultado = await service.inadimplencia();

        expect(resultado.veiculos[0]).toMatchObject({
          placa: 'XYZ9K88',
          proprietario: 'Ana Costa',
          modelo: 'Toyota Corolla',
        });
      });

      it('deve retornar um objeto com as propriedades veiculos, totalVeiculos e valorTotalGeral', async () => {
        debitoRepository.find.mockResolvedValue([]);

        const resultado = await service.inadimplencia();

        expect(resultado).toEqual({
          veiculos: expect.any(Array),
          totalVeiculos: expect.any(Number),
          valorTotalGeral: expect.any(Number),
        });
      });
    });
  });
});

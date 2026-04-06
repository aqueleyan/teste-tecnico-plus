import { validate } from 'class-validator';
import { EhPlacaVeicular } from './EhPlacaVeicular.decorador';
import { PLACA_VEICULAR_MENSAGEM_ERRO } from '../constantes/PlacaVeicular.constante';

class PlacaTesteDto {
  @EhPlacaVeicular()
  placa: string;
}

class PlacaComMensagemCustomizadaDto {
  @EhPlacaVeicular({ message: 'Mensagem customizada de teste' })
  placa: string;
}

function criarDto(placa: unknown): PlacaTesteDto {
  const dto = new PlacaTesteDto();
  (dto as any).placa = placa;
  return dto;
}

describe('EhPlacaVeicular', () => {
  describe('placas validas — deve passar na validacao', () => {
    it.each([
      ['ABC1234', 'formato antigo maiuscula'],
      ['abc1234', 'formato antigo minuscula'],
      ['AbC1234', 'formato antigo mixed case'],
      ['ABC1D23', 'formato Mercosul maiuscula'],
      ['abc1d23', 'formato Mercosul minuscula'],
      ['QWE3R45', 'formato Mercosul variante'],
      ['XYZ9876', 'formato antigo numeros altos'],
    ])(
      'deve aceitar "%s" (%s)',
      async (placa) => {
        const dto = criarDto(placa);

        const erros = await validate(dto);

        expect(erros).toHaveLength(0);
      },
    );
  });

  describe('placas invalidas — deve falhar na validacao', () => {
    it.each([
      ['ABC-123', 'placa com hifen'],
      ['12345', 'somente numeros curto'],
      ['1234567', 'somente numeros longo'],
      ['ABCDEFG', 'somente letras'],
      ['AB1234', 'duas letras iniciais'],
      ['ABCD123', 'quatro letras iniciais'],
      ['ABC123', 'seis caracteres'],
      ['ABC12345', 'oito caracteres'],
      ['ABC 123', 'espaco no meio'],
      [' ABC1234', 'espaco no inicio'],
      ['ABC1234 ', 'espaco no fim'],
      ['ABC1@34', 'caractere especial'],
      ['', 'string vazia'],
      ['   ', 'somente espacos'],
    ])(
      'deve rejeitar "%s" (%s)',
      async (placa) => {
        const dto = criarDto(placa);

        const erros = await validate(dto);

        expect(erros).toHaveLength(1);
        expect(erros[0].property).toBe('placa');
        expect(erros[0].constraints).toBeDefined();
        expect(Object.values(erros[0].constraints!)).toContain(
          PLACA_VEICULAR_MENSAGEM_ERRO,
        );
      },
    );
  });

  describe('valores nao-string — deve falhar na validacao', () => {
    it.each([
      [null, 'null'],
      [undefined, 'undefined'],
      [12345, 'numero'],
      [true, 'boolean'],
      [{}, 'objeto'],
      [[], 'array'],
    ])(
      'deve rejeitar %s (%s)',
      async (valor, _descricao) => {
        const dto = criarDto(valor);

        const erros = await validate(dto);

        expect(erros).toHaveLength(1);
        expect(erros[0].property).toBe('placa');
      },
    );
  });

  describe('mensagem de erro', () => {
    it('deve usar a mensagem padrao da constante', async () => {
      const dto = criarDto('INVALIDA');

      const erros = await validate(dto);

      expect(erros).toHaveLength(1);
      expect(Object.values(erros[0].constraints!)).toContain(
        PLACA_VEICULAR_MENSAGEM_ERRO,
      );
    });

    it('deve permitir sobrescrever a mensagem via opcoes', async () => {
      const dto = new PlacaComMensagemCustomizadaDto();
      (dto as any).placa = 'INVALIDA';

      const erros = await validate(dto);

      expect(erros).toHaveLength(1);
      expect(Object.values(erros[0].constraints!)).toContain(
        'Mensagem customizada de teste',
      );
    });
  });

  describe('registro do validador', () => {
    it('deve registrar com o nome ehPlacaVeicular', async () => {
      const dto = criarDto('INVALIDA');

      const erros = await validate(dto);

      expect(erros[0].constraints).toHaveProperty('ehPlacaVeicular');
    });
  });
});

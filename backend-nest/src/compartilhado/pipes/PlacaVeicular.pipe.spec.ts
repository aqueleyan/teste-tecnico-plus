import { BadRequestException } from '@nestjs/common';
import { PlacaVeicularPipe } from './PlacaVeicular.pipe';
import { PLACA_VEICULAR_MENSAGEM_ERRO } from '../dominio/constantes/PlacaVeicular.constante';

describe('PlacaVeicularPipe', () => {
  let pipe: PlacaVeicularPipe;

  beforeEach(() => {
    pipe = new PlacaVeicularPipe();
  });

  describe('transform', () => {
    describe('placas validas — formato antigo (ABC1234)', () => {
      it.each([
        ['ABC1234', 'ABC1234'],
        ['abc1234', 'ABC1234'],
        ['AbC1234', 'ABC1234'],
        ['XYZ9876', 'XYZ9876'],
      ])(
        'deve aceitar "%s" e retornar "%s"',
        (entrada, esperado) => {
          expect(pipe.transform(entrada)).toBe(esperado);
        },
      );
    });

    describe('placas validas — formato Mercosul (ABC1D23)', () => {
      it.each([
        ['ABC1D23', 'ABC1D23'],
        ['abc1d23', 'ABC1D23'],
        ['AbC1d23', 'ABC1D23'],
        ['QWE3R45', 'QWE3R45'],
        ['def5h78', 'DEF5H78'],
      ])(
        'deve aceitar "%s" e retornar "%s"',
        (entrada, esperado) => {
          expect(pipe.transform(entrada)).toBe(esperado);
        },
      );
    });

    describe('placas invalidas — deve lancar BadRequestException', () => {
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
        (entrada) => {
          try {
            pipe.transform(entrada);
            fail('deveria ter lancado BadRequestException');
          } catch (error) {
            expect(error).toBeInstanceOf(BadRequestException);
            expect((error as BadRequestException).message).toBe(
              PLACA_VEICULAR_MENSAGEM_ERRO,
            );
          }
        },
      );
    });

    describe('valores nulos e indefinidos — TypeError', () => {
      it('deve lancar TypeError para null (toUpperCase executa antes da validacao)', () => {
        expect(() => pipe.transform(null as unknown as string)).toThrow(
          TypeError,
        );
      });

      it('deve lancar TypeError para undefined (toUpperCase executa antes da validacao)', () => {
        expect(() => pipe.transform(undefined as unknown as string)).toThrow(
          TypeError,
        );
      });
    });
  });
});

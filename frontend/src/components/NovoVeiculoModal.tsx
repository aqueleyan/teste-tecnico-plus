'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { InputNumber } from 'primereact/inputnumber';
import { AxiosError } from 'axios';
import api, { API_PREFIX, CriarVeiculoPayload } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const PLACA_REGEX = /^[A-Za-z]{3}\d[A-Za-z0-9]\d{2}$/;
const ANO_ATUAL = new Date().getFullYear();

interface NovoVeiculoModalProps {
  aberto: boolean;
  onFechar: () => void;
  onSucesso: (placa: string) => void;
}

const INPUT_CLASSES = 'w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

export default function NovoVeiculoModal({ aberto, onFechar, onSucesso }: NovoVeiculoModalProps) {
  const { mostrarToast } = useToast();
  const modalRef = useRef<HTMLDivElement>(null);
  const elementoAnteriorRef = useRef<HTMLElement | null>(null);

  const [placa, setPlaca] = useState('');
  const [renavam, setRenavam] = useState('');
  const [proprietario, setProprietario] = useState('');
  const [modelo, setModelo] = useState('');
  const [ano, setAno] = useState<number | null>(null);
  const [cor, setCor] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [redirecionando, setRedirecionando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});

  function resetarFormulario() {
    setPlaca('');
    setRenavam('');
    setProprietario('');
    setModelo('');
    setAno(null);
    setCor('');
    setErros({});
    setRedirecionando(false);
  }

  const fechar = useCallback(() => {
    if (enviando || redirecionando) return;
    resetarFormulario();
    onFechar();
  }, [enviando, redirecionando, onFechar]);

  useEffect(() => {
    if (!aberto) return;

    elementoAnteriorRef.current = document.activeElement as HTMLElement;

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    document.body.style.paddingRight = `${scrollbarWidth}px`;

    requestAnimationFrame(() => {
      const primeiro = modalRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      primeiro?.focus();
    });

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        fechar();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusaveis = Array.from(modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        if (focusaveis.length === 0) return;
        const primeiro = focusaveis[0];
        const ultimo = focusaveis[focusaveis.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
      elementoAnteriorRef.current?.focus();
    };
  }, [aberto, fechar]);

  function validar(): boolean {
    const novosErros: Record<string, string> = {};
    if (!placa.trim()) {
      novosErros.placa = 'Placa e obrigatoria';
    } else if (!PLACA_REGEX.test(placa)) {
      novosErros.placa = 'Formato invalido. Use ABC1234 ou ABC1D23';
    }
    if (!renavam.trim()) novosErros.renavam = 'RENAVAM e obrigatorio';
    if (!proprietario.trim()) novosErros.proprietario = 'Proprietario e obrigatorio';
    if (!modelo.trim()) novosErros.modelo = 'Modelo e obrigatorio';
    if (ano === null) {
      novosErros.ano = 'Ano e obrigatorio';
    } else if (ano < 1950 || ano > ANO_ATUAL + 1) {
      novosErros.ano = `Ano deve ser entre 1950 e ${ANO_ATUAL + 1}`;
    }
    if (!cor.trim()) novosErros.cor = 'Cor e obrigatoria';
    setErros(novosErros);
    return Object.keys(novosErros).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validar()) return;

    setEnviando(true);
    try {
      const payload: CriarVeiculoPayload = {
        placa: placa.toUpperCase(),
        renavam: renavam.trim(),
        proprietario: proprietario.trim(),
        modelo: modelo.trim(),
        ano: ano!,
        cor: cor.trim(),
      };

      await api.post(`${API_PREFIX}/veiculos`, payload);
      mostrarToast('sucesso', 'Veiculo cadastrado com sucesso!');
      setEnviando(false);
      setRedirecionando(true);
      onSucesso(payload.placa);
      return;
    } catch (err: unknown) {
      if (err instanceof AxiosError) {
        if (err.response?.status === 409) {
          mostrarToast('erro', 'Placa ja cadastrada.');
        } else if (err.response?.status === 400) {
          mostrarToast('erro', err.response.data?.mensagem || 'Dados invalidos. Verifique os campos.');
        } else {
          mostrarToast('erro', 'Erro ao cadastrar veiculo. Tente novamente.');
        }
      } else {
        mostrarToast('erro', 'Erro ao cadastrar veiculo. Tente novamente.');
      }
    } finally {
      setEnviando(false);
    }
  }

  if (!aberto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="novo-veiculo-titulo"
        className="bg-white rounded-lg shadow-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto"
      >
        {redirecionando ? (
          <div className="flex flex-col items-center justify-center py-16 px-6">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-gray-200 border-t-blue-600 mb-4" />
            <p className="text-sm text-gray-600">Redirecionando para o veiculo...</p>
          </div>
        ) : (<>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 id="novo-veiculo-titulo" className="text-lg font-semibold text-gray-800">Novo Veiculo</h2>
          <button
            onClick={fechar}
            className="text-gray-400 hover:text-gray-600 transition-colors text-2xl leading-none"
            aria-label="Fechar"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
          {/* Placa */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Placa <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={placa}
              onChange={(e) => setPlaca(e.target.value.toUpperCase())}
              maxLength={7}
              placeholder="ABC1234"
              aria-invalid={!!erros.placa}
              aria-describedby={erros.placa ? 'erro-placa' : undefined}
              className={`${INPUT_CLASSES} font-mono tracking-widest ${erros.placa ? 'border-red-500' : 'border-gray-300'}`}
            />
            {erros.placa && <p id="erro-placa" className="text-xs text-red-500 mt-1">{erros.placa}</p>}
          </div>

          {/* RENAVAM */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">RENAVAM <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={renavam}
              onChange={(e) => setRenavam(e.target.value)}
              placeholder="00000000000"
              aria-invalid={!!erros.renavam}
              aria-describedby={erros.renavam ? 'erro-renavam' : undefined}
              className={`${INPUT_CLASSES} ${erros.renavam ? 'border-red-500' : 'border-gray-300'}`}
            />
            {erros.renavam && <p id="erro-renavam" className="text-xs text-red-500 mt-1">{erros.renavam}</p>}
          </div>

          {/* Proprietario */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Proprietario <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={proprietario}
              onChange={(e) => setProprietario(e.target.value)}
              placeholder="Nome completo"
              aria-invalid={!!erros.proprietario}
              aria-describedby={erros.proprietario ? 'erro-proprietario' : undefined}
              className={`${INPUT_CLASSES} ${erros.proprietario ? 'border-red-500' : 'border-gray-300'}`}
            />
            {erros.proprietario && <p id="erro-proprietario" className="text-xs text-red-500 mt-1">{erros.proprietario}</p>}
          </div>

          {/* Modelo */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Modelo <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={modelo}
              onChange={(e) => setModelo(e.target.value)}
              placeholder="Ex: Civic, Corolla"
              aria-invalid={!!erros.modelo}
              aria-describedby={erros.modelo ? 'erro-modelo' : undefined}
              className={`${INPUT_CLASSES} ${erros.modelo ? 'border-red-500' : 'border-gray-300'}`}
            />
            {erros.modelo && <p id="erro-modelo" className="text-xs text-red-500 mt-1">{erros.modelo}</p>}
          </div>

          {/* Ano e Cor - lado a lado */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Ano <span className="text-red-500">*</span></label>
              <InputNumber
                value={ano}
                onValueChange={(e) => setAno(e.value ?? null)}
                useGrouping={false}
                min={1950}
                max={ANO_ATUAL + 1}
                placeholder={String(ANO_ATUAL)}
                className="w-full"
                inputClassName={`${INPUT_CLASSES} ${erros.ano ? 'border-red-500' : 'border-gray-300'}`}
                pt={{ input: { root: { 'aria-invalid': !!erros.ano || undefined, 'aria-describedby': erros.ano ? 'erro-ano' : undefined } } }}
              />
              {erros.ano && <p id="erro-ano" className="text-xs text-red-500 mt-1">{erros.ano}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Cor <span className="text-red-500">*</span></label>
              <input
                type="text"
                value={cor}
                onChange={(e) => setCor(e.target.value)}
                placeholder="Ex: Prata, Preto"
                aria-invalid={!!erros.cor}
                aria-describedby={erros.cor ? 'erro-cor' : undefined}
                className={`${INPUT_CLASSES} ${erros.cor ? 'border-red-500' : 'border-gray-300'}`}
              />
              {erros.cor && <p id="erro-cor" className="text-xs text-red-500 mt-1">{erros.cor}</p>}
            </div>
          </div>

          {/* Botoes */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-gray-200">
            <button
              type="button"
              onClick={fechar}
              disabled={enviando}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {enviando ? 'Cadastrando...' : 'Cadastrar'}
            </button>
          </div>
        </form>
        </>)}
      </div>
    </div>
  );
}

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { InputNumber } from 'primereact/inputnumber';
import { Calendar } from 'primereact/calendar';
import { addLocale } from 'primereact/api';
import { AxiosError } from 'axios';
import api, { API_PREFIX, CriarDebitoPayload } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

addLocale('pt-BR', {
  firstDayOfWeek: 0,
  dayNames: ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'],
  dayNamesShort: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
  dayNamesMin: ['Do', 'Se', 'Te', 'Qu', 'Qu', 'Se', 'Sá'],
  monthNames: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
  monthNamesShort: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
  today: 'Hoje',
  clear: 'Limpar',
});

interface NovoDebitoModalProps {
  aberto: boolean;
  veiculoId: number;
  onFechar: () => void;
  onSucesso: () => void;
}

const TIPOS_DEBITO = [
  { valor: 'IPVA', label: 'IPVA' },
  { valor: 'MULTA', label: 'Multa' },
  { valor: 'LICENCIAMENTO', label: 'Licenciamento' },
  { valor: 'DPVAT', label: 'DPVAT' },
] as const;

function formatarDataParaAPI(data: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}`;
}

function InputMoeda({ value, onChange, placeholder, className, ariaInvalid, ariaDescribedBy }: {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  className?: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
}) {
  const [digitos, setDigitos] = useState('');

  useEffect(() => {
    if (value === null) {
      setDigitos('');
    } else {
      const novosDigitos = Math.round(value * 100).toString();
      if (novosDigitos !== digitos) setDigitos(novosDigitos);
    }
  }, [value]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/\D/g, '');
    if (raw === '') {
      setDigitos('');
      onChange(null);
      return;
    }
    const limitado = raw.slice(0, 10);
    setDigitos(limitado);
    onChange(parseInt(limitado, 10) / 100);
  }

  const textoExibido = digitos
    ? 'R$ ' + (parseInt(digitos, 10) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '';

  return (
    <input
      type="text"
      inputMode="numeric"
      value={textoExibido}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
    />
  );
}

function CalendarPopup({ value, anchorRef, onSelect }: {
  value: Date | null;
  anchorRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (d: Date) => void;
}) {
  const pos = useRef({ top: -9999, left: -9999 });

  if (anchorRef.current) {
    const rect = anchorRef.current.getBoundingClientRect();
    pos.current = { top: rect.bottom + 4, left: rect.left };
  }

  return createPortal(
    <div className="fixed z-[100] shadow-lg" onMouseDown={(e) => e.stopPropagation()} style={{ top: pos.current.top, left: pos.current.left }}>
      <Calendar
        value={value}
        onSelect={(e) => onSelect(e.value as Date)}
        dateFormat="dd/mm/yy"
        locale="pt-BR"
        inline
        panelClassName="text-sm"
      />
    </div>,
    document.body
  );
}

function InputData({ value, onChange, placeholder, erro, ariaDescribedBy }: {
  value: Date | null;
  onChange: (v: Date | null) => void;
  placeholder?: string;
  erro?: boolean;
  ariaDescribedBy?: string;
}) {
  const [texto, setTexto] = useState('');
  const [calendarAberto, setCalendarAberto] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const prevValue = useRef(value);
  if (value !== prevValue.current) {
    prevValue.current = value;
    if (value === null) {
      if (texto !== '') setTexto('');
    }
  }

  function aplicarMascara(raw: string): string {
    const digitos = raw.replace(/\D/g, '').slice(0, 8);
    let resultado = '';
    for (let i = 0; i < digitos.length; i++) {
      if (i === 2 || i === 4) resultado += '/';
      resultado += digitos[i];
    }
    return resultado;
  }

  function tentarParsear(str: string): Date | null {
    if (str.length !== 10) return null;
    const partes = str.split('/');
    if (partes.length !== 3) return null;
    const dia = parseInt(partes[0], 10);
    const mes = parseInt(partes[1], 10);
    const ano = parseInt(partes[2], 10);
    if (dia < 1 || dia > 31 || mes < 1 || mes > 12 || ano < 1900) return null;
    const data = new Date(ano, mes - 1, dia);
    if (data.getDate() !== dia || data.getMonth() !== mes - 1 || data.getFullYear() !== ano) return null;
    return data;
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const mascarado = aplicarMascara(e.target.value);
    setTexto(mascarado);
    const data = tentarParsear(mascarado);
    onChange(data);
  }

  function handleBlur() {
    if (texto && texto.length < 10) {
      setTexto('');
      onChange(null);
    }
  }

  function handleCalendarSelect(data: Date) {
    const pad = (n: number) => String(n).padStart(2, '0');
    setTexto(`${pad(data.getDate())}/${pad(data.getMonth() + 1)}/${data.getFullYear()}`);
    onChange(new Date(data.getTime()));
    setCalendarAberto(false);
  }

  useEffect(() => {
    if (!calendarAberto) return;
    function handleClickFora(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setCalendarAberto(false);
      }
    }
    document.addEventListener('mousedown', handleClickFora);
    return () => document.removeEventListener('mousedown', handleClickFora);
  }, [calendarAberto]);

  const inputClasses = `w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
    erro ? 'border-red-500' : 'border-gray-300'
  }`;

  return (
    <div className="relative" ref={containerRef}>
      <div className="flex">
        <input
          type="text"
          inputMode="numeric"
          value={texto}
          onChange={handleChange}
          onBlur={handleBlur}
          onFocus={() => setCalendarAberto(false)}
          placeholder={placeholder}
          className={`${inputClasses} rounded-r-none`}
          aria-invalid={erro}
          aria-describedby={ariaDescribedBy}
        />
        <button
          type="button"
          onClick={() => setCalendarAberto(!calendarAberto)}
          className={`px-3 border border-l-0 rounded-r-md text-gray-500 hover:bg-gray-50 transition-colors ${
            erro ? 'border-red-500' : 'border-gray-300'
          }`}
        >
          <i className="pi pi-calendar text-sm" />
        </button>
      </div>
      {calendarAberto && (
        <CalendarPopup
          value={value}
          anchorRef={containerRef}
          onSelect={handleCalendarSelect}
        />
      )}
    </div>
  );
}

export default function NovoDebitoModal({ aberto, veiculoId, onFechar, onSucesso }: NovoDebitoModalProps) {
  const { mostrarToast } = useToast();
  const modalRef = useRef<HTMLDivElement>(null);
  const elementoAnteriorRef = useRef<HTMLElement | null>(null);

  const [tipo, setTipo] = useState<CriarDebitoPayload['tipo']>('IPVA');
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState<number | null>(null);
  const [vencimento, setVencimento] = useState<Date | null>(null);
  const [percentualMulta, setPercentualMulta] = useState<number | null>(null);
  const [percentualJuros, setPercentualJuros] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});

  function resetarFormulario() {
    setTipo('IPVA');
    setDescricao('');
    setValor(null);
    setVencimento(null);
    setPercentualMulta(null);
    setPercentualJuros(null);
    setErros({});
  }

  const fechar = useCallback(() => {
    if (enviando) return;
    resetarFormulario();
    onFechar();
  }, [enviando, onFechar]);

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
    if (!descricao.trim()) novosErros.descricao = 'Descricao e obrigatoria';
    if (!valor || valor <= 0) novosErros.valor = 'Valor deve ser maior que zero';
    if (!vencimento) novosErros.vencimento = 'Data de vencimento e obrigatoria';
    if (percentualMulta !== null && percentualMulta < 0) novosErros.percentualMulta = 'Percentual nao pode ser negativo';
    if (percentualJuros !== null && percentualJuros < 0) novosErros.percentualJuros = 'Percentual nao pode ser negativo';
    setErros(novosErros);
    return Object.keys(novosErros).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validar()) return;

    setEnviando(true);
    try {
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      const vencimentoLimpo = new Date(vencimento!);
      vencimentoLimpo.setHours(0, 0, 0, 0);

      const payload: CriarDebitoPayload = {
        veiculoId,
        tipo,
        descricao: descricao.trim(),
        valor: valor!,
        vencimento: formatarDataParaAPI(vencimento!),
        percentualMulta: percentualMulta ?? 0,
        percentualJuros: percentualJuros ?? 0,
        ...(vencimentoLimpo < hoje && { status: 'VENCIDO' }),
      };

      await api.post(`${API_PREFIX}/debitos`, payload);
      mostrarToast('sucesso', 'Debito cadastrado com sucesso!');
      resetarFormulario();
      onSucesso();
    } catch (err: unknown) {
      if (err instanceof AxiosError && err.response?.status === 400) {
        mostrarToast('erro', err.response.data?.mensagem || 'Dados invalidos. Verifique os campos.');
      } else {
        mostrarToast('erro', 'Erro ao cadastrar debito. Tente novamente.');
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
        aria-labelledby="novo-debito-titulo"
        className="bg-white rounded-lg shadow-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 id="novo-debito-titulo" className="text-lg font-semibold text-gray-800">Novo Debito</h2>
          <button
            onClick={fechar}
            className="text-gray-400 hover:text-gray-600 transition-colors text-2xl leading-none"
            aria-label="Fechar"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
          {/* Tipo */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tipo <span className="text-red-500">*</span></label>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as CriarDebitoPayload['tipo'])}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {TIPOS_DEBITO.map((t) => (
                <option key={t.valor} value={t.valor}>{t.label}</option>
              ))}
            </select>
          </div>

          {/* Descricao */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Descricao <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex: IPVA 2024 - parcela 1"
              aria-invalid={!!erros.descricao}
              aria-describedby={erros.descricao ? 'erro-descricao' : undefined}
              className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                erros.descricao ? 'border-red-500' : 'border-gray-300'
              }`}
            />
            {erros.descricao && <p id="erro-descricao" className="text-xs text-red-500 mt-1">{erros.descricao}</p>}
          </div>

          {/* Valor */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Valor <span className="text-red-500">*</span></label>
            <InputMoeda
              value={valor}
              onChange={setValor}
              placeholder="R$ 0,00"
              ariaInvalid={!!erros.valor}
              ariaDescribedBy={erros.valor ? 'erro-valor' : undefined}
              className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                erros.valor ? 'border-red-500' : 'border-gray-300'
              }`}
            />
            {erros.valor && <p id="erro-valor" className="text-xs text-red-500 mt-1">{erros.valor}</p>}
          </div>

          {/* Vencimento */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Vencimento <span className="text-red-500">*</span></label>
            <InputData
              value={vencimento}
              onChange={setVencimento}
              placeholder="dd/mm/aaaa"
              erro={!!erros.vencimento}
              ariaDescribedBy={erros.vencimento ? 'erro-vencimento' : undefined}
            />
            {erros.vencimento && <p id="erro-vencimento" className="text-xs text-red-500 mt-1">{erros.vencimento}</p>}
          </div>

          {/* Percentuais - lado a lado */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Multa (%)</label>
              <InputNumber
                value={percentualMulta}
                onValueChange={(e) => setPercentualMulta(e.value ?? null)}
                mode="decimal"
                suffix="%"
                locale="pt-BR"
                minFractionDigits={2}
                maxFractionDigits={2}
                min={0}
                max={100}
                placeholder="0,00%"
                className="w-full"
                inputClassName={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                  erros.percentualMulta ? 'border-red-500' : 'border-gray-300'
                }`}
                pt={{ input: { root: { 'aria-invalid': !!erros.percentualMulta || undefined, 'aria-describedby': erros.percentualMulta ? 'erro-percentual-multa' : undefined } } }}
              />
              {erros.percentualMulta && <p id="erro-percentual-multa" className="text-xs text-red-500 mt-1">{erros.percentualMulta}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Juros (%)</label>
              <InputNumber
                value={percentualJuros}
                onValueChange={(e) => setPercentualJuros(e.value ?? null)}
                mode="decimal"
                suffix="%"
                locale="pt-BR"
                minFractionDigits={2}
                maxFractionDigits={2}
                min={0}
                max={100}
                placeholder="0,00%"
                className="w-full"
                inputClassName={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                  erros.percentualJuros ? 'border-red-500' : 'border-gray-300'
                }`}
                pt={{ input: { root: { 'aria-invalid': !!erros.percentualJuros || undefined, 'aria-describedby': erros.percentualJuros ? 'erro-percentual-juros' : undefined } } }}
              />
              {erros.percentualJuros && <p id="erro-percentual-juros" className="text-xs text-red-500 mt-1">{erros.percentualJuros}</p>}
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
      </div>
    </div>
  );
}

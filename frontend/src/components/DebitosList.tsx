'use client';

import { useState } from 'react';
import { DebitoCalculado } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

interface Props {
  debitos: DebitoCalculado[];
  onQuitar?: (id: number) => Promise<void>;
}

const LABELS_TIPO: Record<string, string> = {
  IPVA: 'IPVA',
  MULTA: 'Multa',
  LICENCIAMENTO: 'Licenciamento',
  DPVAT: 'DPVAT',
};

const CORES_STATUS: Record<string, string> = {
  PENDENTE: 'bg-yellow-100 text-yellow-800',
  PAGO: 'bg-green-100 text-green-800',
  VENCIDO: 'bg-red-100 text-red-800',
};

function formatarMoeda(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(dataStr: string): string {
  const data = new Date(dataStr);
  return data.toLocaleDateString('pt-BR');
}

export default function DebitosList({ debitos, onQuitar }: Props) {
  const [quitando, setQuitando] = useState<number | null>(null);
  const [confirmandoId, setConfirmandoId] = useState<number | null>(null);
  const [mensagem, setMensagem] = useState<{ id: number; tipo: 'sucesso' | 'erro'; texto: string } | null>(null);
  const { mostrarToast } = useToast();

  async function handleQuitar(id: number) {
    if (!onQuitar) return;
    setConfirmandoId(null);
    setQuitando(id);
    setMensagem(null);
    try {
      await onQuitar(id);
      setMensagem({ id, tipo: 'sucesso', texto: 'Débito quitado com sucesso' });
      mostrarToast('sucesso', 'Débito quitado com sucesso!');
    } catch {
      setMensagem({ id, tipo: 'erro', texto: 'Erro ao quitar débito' });
      mostrarToast('erro', 'Erro ao quitar débito. Tente novamente.');
    } finally {
      setQuitando(null);
    }
  }

  if (debitos.length === 0) {
    return (
      <div className="text-center py-10 text-gray-500">
        Nenhum débito encontrado para este veículo.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {debitos.map((debito) => (
        <div
          key={debito.id}
          className="bg-white border border-gray-200 rounded-lg p-4"
        >
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-sm font-semibold text-gray-700">
                  {LABELS_TIPO[debito.tipo] || debito.tipo}
                </span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-medium ${CORES_STATUS[debito.status]}`}
                >
                  {debito.status}
                </span>
              </div>
              <p className="text-sm text-gray-600">{debito.descricao}</p>
              <p className="text-xs text-gray-400 mt-1">
                Vencimento: {formatarData(debito.vencimento)}
              </p>

            </div>
            <div className="ml-4 flex flex-col items-end">
              <p className="text-base font-bold text-gray-900">
                {formatarMoeda(debito.valorTotal)}
              </p>
              <p className="text-xs text-gray-500">
                {formatarMoeda(debito.valor)} Valor
              </p>
              {debito.valorMulta > 0 && (
                <p className="text-xs text-red-500">
                  + {formatarMoeda(debito.valorMulta)} Multa
                </p>
              )}
              {debito.valorJuros > 0 && (
                <p className="text-xs text-orange-500">
                  + {formatarMoeda(debito.valorJuros)} Juros
                </p>
              )}

              {debito.status !== 'PAGO' && onQuitar && (
                quitando === debito.id ? (
                  <button
                    disabled
                    className="mt-5 rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white opacity-50 cursor-not-allowed"
                  >
                    Quitando...
                  </button>
                ) : confirmandoId === debito.id ? (
                  <div className="mt-5 flex gap-2">
                    <button
                      onClick={() => handleQuitar(debito.id)}
                      className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-green-700"
                    >
                      Confirmar
                    </button>
                    <button
                      onClick={() => setConfirmandoId(null)}
                      className="rounded-md bg-white px-3 py-1.5 text-sm font-medium text-gray-700 border border-gray-300 transition-colors hover:bg-gray-50"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmandoId(debito.id)}
                    className="mt-5 rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-green-700"
                  >
                    Quitar
                  </button>
                )
              )}

              {mensagem?.id === debito.id && (
                <p className={`mt-1 text-xs font-medium ${
                  mensagem.tipo === 'sucesso' ? 'text-green-600' : 'text-red-600'
                }`}>
                  {mensagem.texto}
                </p>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

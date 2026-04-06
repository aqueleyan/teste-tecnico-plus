'use client';

import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { AxiosError } from 'axios';
import api, { API_PREFIX, Veiculo, DebitoCalculado } from '@/lib/api';
import { estaAutenticado } from '@/lib/auth';
import { useToast } from '@/contexts/ToastContext';
import Header from '@/components/Header';
import DebitosList from '@/components/DebitosList';
import NovoDebitoModal from '@/components/NovoDebitoModal';
import Link from 'next/link';

export default function VeiculoPage() {
  const router = useRouter();
  const params = useParams();
  const placa = params.placa as string;

  const [veiculo, setVeiculo] = useState<Veiculo | null>(null);
  const [debitos, setDebitos] = useState<DebitoCalculado[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [modalAberto, setModalAberto] = useState(false);
  const { mostrarToast } = useToast();

  useEffect(() => {
    if (!estaAutenticado()) {
      router.push('/login');
      return;
    }

    async function carregar() {
      try {
        const [resVeiculo, resDebitos] = await Promise.all([
          api.get<Veiculo>(`${API_PREFIX}/veiculos/${placa}`),
          api.get<DebitoCalculado[]>(`${API_PREFIX}/debitos/veiculo/${placa}`),
        ]);
        setVeiculo(resVeiculo.data);
        setDebitos(resDebitos.data);
      } catch (err: unknown) {
        const status = err instanceof AxiosError ? err.response?.status : undefined;
        setErro(status === 404 ? 'Veículo não encontrado' : 'Erro ao carregar dados');
      } finally {
        setCarregando(false);
      }
    }

    carregar();
  }, [placa, router]);

  const debitosPendentes = debitos.filter((d) => d.status !== 'PAGO');
  const valorTotal = debitosPendentes.reduce((acc, d) => acc + d.valorTotal, 0);

  async function recarregarDebitos() {
    const { data } = await api.get<DebitoCalculado[]>(
      `${API_PREFIX}/debitos/veiculo/${placa}`
    );
    setDebitos(data);
  }

  async function quitarDebito(id: number) {
    try {
      await api.patch(`${API_PREFIX}/debitos/${id}/quitar`);
    } catch (err: unknown) {
      const mensagem = err instanceof AxiosError
        ? err.response?.data?.mensagem || 'Erro ao quitar débito.'
        : 'Erro ao quitar débito.';
      mostrarToast('erro', mensagem);
      throw err;
    }
    try {
      await recarregarDebitos();
    } catch {
      mostrarToast('aviso', 'Débito quitado, mas houve erro ao atualizar a lista.');
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="max-w-3xl mx-auto px-4 py-8">
        <Link href="/" className="text-sm text-blue-600 hover:underline mb-4 inline-block">
          ← Voltar para lista
        </Link>

        {carregando ? (
          <div className="animate-pulse space-y-4">
            <div className="h-32 bg-white rounded-lg border border-gray-200" />
            <div className="h-48 bg-white rounded-lg border border-gray-200" />
          </div>
        ) : erro ? (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
            {erro}
          </div>
        ) : veiculo ? (
          <>
            {/* Dados do veículo */}
            <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-3xl font-bold font-mono tracking-widest text-blue-700">
                    {veiculo.placa}
                  </h2>
                  <p className="text-lg font-semibold text-gray-800 mt-1">
                    {veiculo.modelo} — {veiculo.ano}
                  </p>
                  <p className="text-gray-600">{veiculo.proprietario}</p>
                  <p className="text-sm text-gray-400 mt-1">
                    RENAVAM: {veiculo.renavam} · {veiculo.cor}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-gray-500">Total em aberto</p>
                  <p className="text-2xl font-bold text-red-600">
                    {valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </p>
                  <p className="text-xs text-gray-400">{debitosPendentes.length} débito(s) em aberto</p>
                </div>
              </div>
            </div>

            {/* Lista de débitos */}
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold text-gray-700">Débitos</h3>
              <button
                onClick={() => setModalAberto(true)}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
              >
                + Novo Débito
              </button>
            </div>
            <DebitosList debitos={debitos} onQuitar={quitarDebito} />

            <NovoDebitoModal
              aberto={modalAberto}
              veiculoId={veiculo.id}
              onFechar={() => setModalAberto(false)}
              onSucesso={() => {
                setModalAberto(false);
                recarregarDebitos();
              }}
            />
          </>
        ) : null}
      </main>
    </div>
  );
}

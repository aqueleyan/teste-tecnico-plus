import axios from 'axios';
import Cookies from 'js-cookie';
import { mostrarToastGlobal } from './toast-global';

export const API_PREFIX = process.env.NEXT_PUBLIC_API_PREFIX || '/api';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001',
});

api.interceptors.request.use((config) => {
  const token = Cookies.get('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;

    if (status === 401) {
      Cookies.remove('token');
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
      return Promise.reject(error);
    }

    if (status === 500) {
      mostrarToastGlobal('erro', 'Erro interno do servidor. Tente novamente mais tarde.');
    } else if (status === 403) {
      mostrarToastGlobal('erro', 'Você não tem permissão para esta ação.');
    } else if (!error.response) {
      mostrarToastGlobal('erro', 'Sem conexão com o servidor. Verifique sua internet.');
    }

    return Promise.reject(error);
  }
);

export default api;

// Tipos espelhando o backend
export interface Veiculo {
  id: number;
  placa: string;
  renavam: string;
  proprietario: string;
  modelo: string;
  ano: number;
  cor: string;
  criadoEm: string;
}

export interface DebitoCalculado {
  id: number;
  veiculoId: number;
  tipo: 'IPVA' | 'MULTA' | 'LICENCIAMENTO' | 'DPVAT';
  descricao: string;
  valor: number;
  percentualMulta: number;
  percentualJuros: number;
  valorMulta: number;
  valorJuros: number;
  valorTotal: number;
  vencimento: string;
  status: 'PENDENTE' | 'PAGO' | 'VENCIDO';
  criadoEm: string;
}

export interface RespostaPaginada<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export interface CriarDebitoPayload {
  veiculoId: number;
  tipo: 'IPVA' | 'MULTA' | 'LICENCIAMENTO' | 'DPVAT';
  descricao: string;
  valor: number;
  vencimento: string;
  percentualMulta?: number;
  percentualJuros?: number;
  status?: 'PENDENTE' | 'VENCIDO';
}

export interface CriarVeiculoPayload {
  placa: string;
  renavam: string;
  proprietario: string;
  modelo: string;
  ano: number;
  cor: string;
}

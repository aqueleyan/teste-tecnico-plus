# BUGS.md — Bugs encontrados e corrigidos

---

## B1 — Configuração / Segurança: ValidationPipe ausente

**Localização:** `backend-nest/src/main.ts`, linha 11

**Descrição:**
O `ValidationPipe` do NestJS não estava registrado como pipe global. Sem ele, os decorators de validação do `class-validator` nos DTOs (como `@IsNotEmpty`, `@IsString`, `@IsEmail`, etc.) eram completamente ignorados, permitindo que qualquer payload — inclusive vazio ou com campos inválidos — fosse aceito sem erro. Isso comprometia tanto a integridade dos dados quanto a segurança da API.

**Como reproduzir:**
Enviar um POST para qualquer rota protegida por DTO (ex.: `POST /v1/auth/login` com body vazio `{}`) — a requisição era processada normalmente sem retornar erros de validação.

**Solução:**
Adicionado `app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }))` na função `bootstrap()`. A opção `whitelist: true` remove automaticamente propriedades não declaradas no DTO, e `transform: true` converte os tipos dos campos recebidos para os tipos esperados pelo DTO.

---

## B2 — Autenticação: Rota de login protegida por JWT

**Localização:** `backend-nest/src/auth/aplicacao/controller/Auth.controller.ts`, linha 16

**Descrição:**
O decorator `@UseGuards(JwtAuthGuard)` estava aplicado na rota `POST /v1/auth/login`. Isso exigia um token JWT válido para acessar o endpoint de login — criando um paradoxo onde o usuário precisava de um token para obter um token. A requisição era rejeitada pelo guard antes mesmo de chegar à lógica de autenticação, independentemente das credenciais enviadas.

**Como reproduzir:**
Enviar `POST /v1/auth/login` com as credenciais corretas (`admin@consultaveicular.com` / `admin123`) — a API retornava `401 Unauthorized` sem sequer avaliar o email e senha.

**Solução:**
Remover o `@UseGuards(JwtAuthGuard)` da rota de login. Esse endpoint é o ponto de entrada para usuários não autenticados e deve ser público. As demais rotas protegidas continuam usando o guard normalmente.

---

## B3 — Geral: Endpoint de débitos por placa retorna todos os débitos sem filtrar

**Localização:** `backend-nest/src/debito/aplicacao/service/Debito.service.ts`, linha 33

**Descrição:**
A chamada `this.veiculoRepository.buscarPorPlaca(placa.toUpperCase())` não possuía `await`. Como `buscarPorPlaca` é um método assíncrono, o retorno era um objeto `Promise` — que é sempre truthy. Isso fazia com que a checagem `if (!veiculo)` nunca lançasse 404, e `(veiculo as any).id` resultasse em `undefined`. No repositório, `command.veiculoId` chegava como `undefined`, a cláusula `WHERE` não era adicionada à query e **todos os débitos do banco eram retornados**, independente da placa informada.

**Como reproduzir:**
Enviar `GET /v1/debitos/veiculo/ABC1D234` (ou qualquer placa válida) — a API retornava a lista completa de débitos de todos os veículos ao invés de filtrar apenas os débitos daquela placa.

**Solução:**
Adicionar `await` antes da chamada a `buscarPorPlaca()`, garantindo que a Promise seja resolvida e o objeto `Veiculo` (ou `null`) seja corretamente atribuído à variável. Com isso, o `veiculoId` é passado corretamente ao repositório e a query filtra os débitos pela placa.

---

## B4 — Regra de negócio: Cálculo de juros sobre valor com multa

**Localização:** `backend-nest/src/debito/aplicacao/service/Debito.service.ts`, linha 22

**Descrição:**
No método `calcularTotais`, os juros eram calculados sobre `valorComMulta` (valor original + multa) ao invés do valor original do débito. Isso fazia com que os juros incidissem também sobre a multa, gerando uma cobrança a mais. A documentação do controller indica claramente "valor + multa + juros" — ou seja, multa e juros são parcelas independentes, ambas sobre o valor base.

**Como reproduzir:**
Consultar qualquer débito que possua `percentualMulta` e `percentualJuros` > 0. Exemplo: para um débito de R$1000 com 10% de multa e 5% de juros, a API retornava R$1155 (juros de R$55 sobre R$1100) quando o correto seria R$1150 (juros de R$50 sobre R$1000).

**Solução:**
Alterar o cálculo de `valorJuros` para usar `debito.valor` em vez de `valorComMulta`, e recalcular `valorTotal` como `debito.valor + valorMulta + valorJuros`. Assim ambas as parcelas são calculadas independentemente sobre o valor original.

---

## B5 — HTTP: Status code de criação de veículo incorreto

**Localização:** `backend-nest/src/veiculo/aplicacao/controller/Veiculo.controller.ts`, linha 43

**Descrição:**
O endpoint `POST /v1/veiculos` possuía o decorator `@HttpCode(200)`, forçando o retorno com status **200 OK** ao criar um veículo. O padrão HTTP para criação de recursos é **201 Created**, que inclusive é o comportamento padrão do NestJS para rotas `@Post()`. O próprio decorator `@ApiCreatedResponse` na linha anterior já documentava a resposta como 201, gerando inconsistência entre a documentação Swagger e o comportamento real da API.

**Como reproduzir:**
Enviar `POST /v1/veiculos` com um body válido — a resposta retornava status 200 ao invés de 201.

**Solução:**
Remover o `@HttpCode(200)`, permitindo que o NestJS use o status 201 padrão para `@Post()`. Também removido o import não utilizado de `HttpCode`.

---

## B6 — Filtro: Filtrar débitos por `status` ou `tipo` não tem efeito

**Localização:** `backend-nest/src/debito/infra/repository/Debito.repository.ts`, linhas 19-22

**Descrição:**
No método `listar` do repositório de débitos, o filtro por `tipo` existia mas estava **comentado** — o bloco `if (command.tipo)` estava presente, porém a linha `query.andWhere(...)` dentro dele estava comentada, tornando o filtro inoperante. Já o filtro por `status` simplesmente não existia no código, apesar de o `FiltrarDebitosCommand` aceitar ambos os parâmetros (`tipo` e `status`) via query string.

**Como reproduzir:**
Enviar `GET /v1/debitos/veiculo/ABC1D234?tipo=MULTA` ou `?status=VENCIDO` — a API retornava todos os débitos do veículo sem aplicar nenhum filtro, ignorando completamente os parâmetros.

**Solução:**
Descomentada a linha do `andWhere` para o filtro de `tipo` (a estrutura já estava parcialmente pronta, apenas comentada) e adicionado um novo bloco `if (command.status)` com `query.andWhere('d.status = :status', { status: command.status })` para implementar o filtro por status que estava ausente.

---

## F1 — Frontend: Login com credenciais inválidas recarrega a página sem exibir erro

**Localização:** `frontend/src/lib/api.ts`, linhas 21-25

**Descrição:**
O interceptor de resposta do Axios capturava qualquer erro 401 e executava `window.location.href = '/login'`, recarregando a página. Quando o usuário errava email ou senha na tela de login, o backend retornava 401, o interceptor removia o cookie e redirecionava para `/login` — recarregando a página com os campos zerados. Isso impedia que a exceção chegasse ao `catch` do `handleSubmit` em `login/page.tsx`, onde a mensagem "E-mail ou senha inválidos" seria exibida.

**Como reproduzir:**
Acessar `/login` e submeter credenciais incorretas — a página recarregava com os campos vazios e nenhuma mensagem de erro era mostrada ao usuário.

**Solução:**
Adicionada a condição `window.location.pathname !== '/login'` no interceptor, para que o redirecionamento só ocorra fora da página de login. Na própria página de login, o erro 401 agora propaga normalmente até o `catch`, exibindo a mensagem de feedback ao usuário.

---

## F2 — Frontend: Interfaces com snake_case incompatíveis com o backend NestJS

**Localização:** `frontend/src/lib/api.ts`, interfaces `Veiculo` (linha 34) e `DebitoCalculado` (linha 45)

**Descrição:**
As interfaces TypeScript do frontend usavam convenção snake_case (`valor_total`, `valor_multa`, `valor_juros`, `criado_em`, etc.) enquanto o backend NestJS retorna os campos em camelCase (`valorTotal`, `valorMulta`, `valorJuros`, `criadoEm`, etc.). Isso fazia com que propriedades como `debito.valor_total` fossem `undefined` em tempo de execução, causando um `TypeError: Cannot read properties of undefined (reading 'toLocaleString')` ao acessar a tela de detalhes do veículo.

**Como reproduzir:**
Fazer login e clicar em "Ver detalhes" de qualquer veículo — a página quebrava com erro de `toLocaleString` em `DebitosList.tsx`, pois `debito.valor_total` era `undefined`.

**Solução:**
Corrigidas as interfaces `Veiculo` e `DebitoCalculado` em `api.ts` para usar camelCase, alinhando com o retorno real do backend NestJS. Atualizadas também as referências em `DebitosList.tsx` e `veiculo/[placa]/page.tsx`.

---

## F3 — Frontend: Composição do valor do débito sem contexto claro

**Localização:** `frontend/src/components/DebitosList.tsx`, linhas 64-81

**Descrição:**
Na tela de detalhes do veículo, cada débito exibia o valor total em destaque e, abaixo, os valores de multa e juros com um símbolo "+" na frente — sem exibir o valor base. Isso dava a entender que o valor em destaque era o valor base e que multa e juros seriam somados a ele, quando na verdade o valor em destaque já era o total (valor + multa + juros). A ausência do valor base tornava impossível entender a composição real.

**Como reproduzir:**
Acessar a tela de detalhes de qualquer veículo com débitos que possuam multa ou juros — os valores exibidos eram confusos por não mostrarem o valor base.

**Solução:**
Adicionada a exibição do valor base do débito abaixo do total, deixando explícita a composição: valor base, multa e juros. Os labels foram ajustados para identificar cada parcela.

---

# Funcionalidades implementadas

---

## 2.1 — Filtro avançado de veículos

**Localização:** `backend-nest/src/veiculo/infra/repository/Veiculo.repository.ts`, método `listar()`

**Descrição:**
O endpoint `GET /v1/veiculos` aceitava os query params `proprietario`, `modelo`, `anoMin` e `anoMax` via `FiltrarVeiculosCommand`, mas o repositório desestruturava esses valores e os ignorava completamente — a listagem sempre retornava todos os veículos paginados, sem aplicar nenhum filtro.

**O que foi implementado:**
- Filtro por `proprietario`: busca parcial case-insensitive com `LOWER()` + `LIKE` (ex: `?proprietario=silva` encontra "João da Silva")
- Filtro por `modelo`: busca parcial case-insensitive com `LOWER()` + `LIKE` (ex: `?modelo=civic` encontra "Honda Civic")
- Filtro por `anoMin`: cláusula `ano >= :anoMin` para limite inferior do intervalo
- Filtro por `anoMax`: cláusula `ano <= :anoMax` para limite superior do intervalo
- Todos os filtros são combináveis e opcionais — encadeados via `andWhere` condicional
- Substituído `Promise.all` (que compartilhava um QueryBuilder mutável entre data e count) por `getManyAndCount()`, corrigindo a contagem total para refletir os filtros aplicados
- Adicionado `@Type(() => Number)` nos campos `anoMin` e `anoMax` do DTO `FiltrarVeiculosCommand`, pois query params chegam como string e sem o transformer o `class-validator` rejeitava valores numéricos válidos

**Arquivos modificados:**
- `backend-nest/src/veiculo/infra/repository/Veiculo.repository.ts`
- `backend-nest/src/veiculo/dominio/command/FiltrarVeiculos.command.ts`

---

## 2.2 — Quitar débito

**Localização:** `backend-nest/src/debito/aplicacao/service/Debito.service.ts`, método `quitar()`

**Descrição:**
O endpoint `PATCH /v1/debitos/:id/quitar` já existia no controller mas o método do service apenas lançava `NotImplementedException`.

**O que foi implementado:**
1. Busca o débito pelo `id` via `debitoRepository.buscarPorId()` — retorna **404 Not Found** se inexistente
2. Verifica se o status já é `PAGO` — retorna **409 Conflict** com mensagem `"O Débito já está quitado"` se sim
3. Atualiza o status para `PAGO` via `debitoRepository.atualizar()`

Débitos com status `PENDENTE` ou `VENCIDO` são aceitos para quitação. Reutiliza métodos já existentes no repositório sem criar lógica duplicada.

**Arquivo modificado:**
- `backend-nest/src/debito/aplicacao/service/Debito.service.ts`

---

## 2.3 — Resumo de débitos por placa

**Localização:** `backend-nest/src/debito/aplicacao/service/Debito.service.ts`, método `resumo()`

**Descrição:**
O endpoint `GET /v1/debitos/resumo?placa=XXX` já existia no controller mas o método do service apenas lançava `NotImplementedException`.

**O que foi implementado:**
1. Busca o veículo por placa (normalizada para maiúsculas) — retorna **404 Not Found** se inexistente
2. Busca todos os débitos do veículo via `debitoRepository.buscarPorVeiculoId()`
3. Calcula valores com multa e juros reutilizando o método `calcularTotais()` já existente no service
4. Agrupa o `valorTotal` calculado por tipo de débito no campo `porTipo`
5. Retorna o `ResumoDebitosQuery` completo: `placa`, `proprietario`, `totalDebitos`, `valorTotal` e `porTipo`

Os valores retornados em `valorTotal` e `porTipo` usam os valores calculados (com multa e juros), não o valor bruto — conforme especificado nos requisitos. Para veículos sem débitos, retorna `totalDebitos: 0`, `valorTotal: 0` e `porTipo: {}`.

**Arquivo modificado:**
- `backend-nest/src/debito/aplicacao/service/Debito.service.ts`

---

## 2.4 — Relatório de inadimplência

**Localização:** `backend-nest/src/relatorio/aplicacao/service/Relatorio.service.ts`, método `inadimplencia()`

**Descrição:**
O endpoint `GET /v1/relatorios/inadimplencia` já existia no controller mas o método do service apenas lançava `NotImplementedException`.

**O que foi implementado:**
1. Busca todos os débitos com status `VENCIDO` carregando a relation `veiculo` (evita N+1 queries)
2. Calcula o valor total de cada débito com multa e juros: `valor + (valor × percentualMulta/100) + (valor × percentualJuros/100)`
3. Agrupa os débitos por veículo usando `Map<veiculoId, Item>` — complexidade O(n)
4. Para cada veículo: acumula `totalDebitosVencidos` (contagem) e `valorTotalVencido` (soma dos valores calculados)
5. Ordena a lista por `valorTotalVencido` decrescente
6. Retorna `RelatorioInadimplenciaQuery` com `veiculos[]`, `totalVeiculos` e `valorTotalGeral`

Apenas débitos com status `VENCIDO` são contabilizados. Veículos com débitos mistos (PENDENTE + VENCIDO) aparecem no relatório apenas com a parcela vencida. Se não houver débitos vencidos, retorna lista vazia com totalizadores zerados.

**Arquivo modificado:**
- `backend-nest/src/relatorio/aplicacao/service/Relatorio.service.ts`

---

## 2.5 — Paginação na listagem de veículos (frontend)

**Localização:** `frontend/src/components/Paginacao.tsx` (novo) e `frontend/src/app/page.tsx`

**Descrição:**
A API já retornava `{ data, total, page, limit }` e o componente `page.tsx` possuía os estados `paginaAtual` e `totalRegistros`, mas `paginaAtual` não tinha setter — estava hardcoded em 1 — e não havia componente de paginação. A navegação entre páginas era impossível.

**O que foi implementado:**
1. Criado componente `Paginacao.tsx` com props `paginaAtual`, `totalPaginas` e `onMudar` (callback)
2. Exibe botões **Anterior / Próximo** e números de páginas com tamanho fixo
3. "Anterior" desabilitado na primeira página, "Próximo" desabilitado na última
4. Página ativa destacada em azul (`bg-blue-700`), demais com borda cinza
5. Retorna `null` quando `totalPaginas <= 1` (sem paginação desnecessária)
6. Componente posicionado num `<footer>` sticky no rodapé com `backdrop-blur`, sempre visível
7. Em `page.tsx`: adicionado `setPaginaAtual` ao estado e integrado o componente. O `useEffect` já dependia de `paginaAtual`, então a troca de página re-busca os dados automaticamente

**Arquivos modificados:**
- `frontend/src/components/Paginacao.tsx` (novo)
- `frontend/src/app/page.tsx`

---

## 2.6 — Botão "Quitar" débito (frontend)

**Localização:** `frontend/src/components/DebitosList.tsx` e `frontend/src/app/veiculo/[placa]/page.tsx`

**Descrição:**
Na tela de detalhes do veículo, a lista de débitos não oferecia nenhuma ação. Débitos pendentes ou vencidos não podiam ser quitados pelo frontend.

**O que foi implementado:**
1. Adicionado prop opcional `onQuitar` ao componente `DebitosList` — mantém retrocompatibilidade
2. Botão "Quitar" compacto exibido na coluna de valores de cada débito com status `PENDENTE` ou `VENCIDO`
3. Estado de loading individual por débito (`quitando: number | null`) — apenas o botão clicado mostra "Quitando..."
4. Ao clicar, chama `PATCH /v1/debitos/:id/quitar` e re-busca a lista completa de débitos sem recarregar a página
5. Mensagem de feedback inline (verde para sucesso, vermelho para erro) abaixo do botão
6. Débitos com status `PAGO` não exibem botão
7. Após quitação, os valores totais em aberto recalculam automaticamente (derivados do array de débitos)

**Arquivos modificados:**
- `frontend/src/components/DebitosList.tsx`
- `frontend/src/app/veiculo/[placa]/page.tsx`

## 2.7 — Cadastro de novo débito via modal (frontend)

**Localização:** `frontend/src/components/NovoDebitoModal.tsx` (novo) e `frontend/src/app/veiculo/[placa]/page.tsx`

**Descrição:**
Na tela de detalhes do veículo, não existia forma de cadastrar um novo débito pelo frontend — somente via API direta. O usuário precisava sair da interface para registrar débitos.

**O que foi implementado:**
1. Botão "+ Novo Débito" na seção de débitos da tela de detalhes do veículo
2. Modal com formulário completo: tipo (select), descrição, valor (InputNumber com máscara monetária BRL via PrimeReact), vencimento (input com máscara dd/mm/aaaa + calendário popup via PrimeReact Calendar), percentual de multa e juros (inputs com máscara percentual)
3. Validação client-side com feedback visual por campo (borda vermelha + mensagem de erro)
4. Indicação de campos obrigatórios com asterisco vermelho (Tipo, Descrição, Valor, Vencimento) — campos opcionais (Multa %, Juros %) sem asterisco
5. Estado de envio (`enviando`) desabilita botões e impede duplo submit
6. Tratamento de erro diferenciado: 400 mostra mensagem do backend, outros erros mostram mensagem genérica via toast
7. Ao cadastrar com sucesso: toast de confirmação, reset do formulário e recarregamento da lista de débitos
8. UX do modal: fecha com Esc, click no backdrop, lock de scroll com compensação de scrollbar
9. Componentes auxiliares: `InputPercentual` (máscara de percentual), `InputData` (máscara de data + calendar popup via portal), `CalendarPopup` (posicionamento absoluto via portal)
10. Dependências adicionadas: `primereact` e `primeicons` para InputNumber e Calendar
11. Interface `CriarDebitoPayload` adicionada em `api.ts` com tipagem alinhada ao DTO do backend

**Arquivos criados:**
- `frontend/src/components/NovoDebitoModal.tsx`

**Arquivos modificados:**
- `frontend/src/app/veiculo/[placa]/page.tsx` (botão, modal, `recarregarDebitos`)
- `frontend/src/lib/api.ts` (interface `CriarDebitoPayload`)
- `frontend/src/app/globals.css` (imports PrimeReact + estilos do calendário)
- `frontend/package.json` (dependências `primereact`, `primeicons`)

## 2.8 — Cadastro de novo veículo via modal (frontend)

**Localização:** `frontend/src/components/NovoVeiculoModal.tsx` (novo) e `frontend/src/app/page.tsx`

**Descrição:**
Na tela de listagem de veículos (rota `/`), não existia forma de cadastrar um novo veículo pelo frontend — somente via API direta.

**O que foi implementado:**
1. Botão "+ Novo Veículo" ao lado do título "Veículos" na tela de listagem
2. Modal com formulário completo: placa (input com `maxLength={7}`, uppercase automático, `font-mono`), RENAVAM, proprietário, modelo, ano (`InputNumber` PrimeReact sem agrupamento, min 1950, max ano atual + 1) e cor
3. Validação client-side: todos os campos obrigatórios (com asterisco `*`), regex de placa (`ABC1234` ou `ABC1D23`), range de ano
4. Acessibilidade completa: `role="dialog"`, `aria-modal`, `aria-labelledby`, focus trap (Tab/Shift+Tab), auto-focus no primeiro input, restauração de foco ao fechar, `aria-invalid`/`aria-describedby` em todos os inputs com erro
5. Tratamento de erro diferenciado: 409 → "Placa já cadastrada", 400 → mensagem do backend, outros → genérico via toast
6. UX do modal: fecha com Esc, click no backdrop, lock de scroll com compensação de scrollbar
7. Após cadastro com sucesso: estado "Redirecionando..." com spinner (formulário substituído por loading), navegação automática para `/veiculo/[placa]` — modal permanece montado durante a navegação para evitar flash da listagem
8. Bloqueio de interação durante envio e redirecionamento (Esc e backdrop desabilitados)
9. Interface `CriarVeiculoPayload` adicionada em `api.ts` com tipagem alinhada ao DTO do backend

**Arquivos criados:**
- `frontend/src/components/NovoVeiculoModal.tsx`

**Arquivos modificados:**
- `frontend/src/app/page.tsx` (botão, modal, redirecionamento no `onSucesso`)
- `frontend/src/lib/api.ts` (interface `CriarVeiculoPayload`)

---

# Melhorias

---

## M1 — Testes unitários para `calcularTotais` em `DebitoService`

**Localização:** `backend-nest/src/debito/aplicacao/service/Debito.service.spec.ts` (novo)

**Descrição:**
O projeto não possuía nenhuma infraestrutura de testes — sem Jest, sem configuração, sem arquivos `.spec.ts`. O método `calcularTotais` é uma função pura central ao domínio financeiro: calcula `valorMulta`, `valorJuros` e `valorTotal` a partir do valor base e dos percentuais do débito. Por ser usado em praticamente todos os endpoints de débitos (`listarPorPlaca`, `buscarPorId`, `criar`, `resumo`), qualquer regressão nele compromete todo o módulo.

**O que foi implementado:**

1. **Infraestrutura de testes:**
   - Instalados `jest`, `ts-jest` e `@types/jest` como devDependencies
   - Criado `jest.config.ts` com preset `ts-jest` e `moduleNameMapper` espelhando os path aliases do `tsconfig.json`
   - Adicionados scripts `test`, `test:watch` e `test:cov` ao `package.json`
   - Adicionado `"jest"` ao campo `types` do `tsconfig.json` para resolver diagnósticos do editor

2. **13 casos de teste organizados em 6 grupos semânticos:**
   - **Sem acréscimos:** percentuais zerados retornam valorTotal igual ao valor base
   - **Apenas multa:** juros zero, somente multa calculada
   - **Apenas juros:** multa zero, somente juros calculados
   - **Multa e juros:** ambos percentuais positivos, cálculos independentes sobre o valor base
   - **Casos limítrofes:** valor base zero, percentuais fracionários (2.5%, 1.75%), valores elevados (~R$1M) e valor em centavos (R$0,01) — com `toBeCloseTo` para precisão de ponto flutuante
   - **Integridade estrutural:** preservação de todos os campos originais do débito no retorno (`toMatchObject`) e cálculo correto para todos os tipos de débito via `it.each(TipoDebito)`

3. **Abordagem:**
   - Factory `criarDebito()` com `Partial<Debito>` — defaults com `valor: 1000` (aritmética mental trivial) e percentuais em zero (cada teste opta explicitamente no que testa)
   - Service instanciado diretamente (`new DebitoService(null, null)`) sem `TestingModule` — comunica que `calcularTotais` é pura e não depende de infraestrutura

**Arquivos criados/modificados:**
- `backend-nest/jest.config.ts` (novo)
- `backend-nest/src/debito/aplicacao/service/Debito.service.spec.ts` (novo)
- `backend-nest/package.json` (scripts de teste)
- `backend-nest/tsconfig.json` (`types: ["node", "jest"]`)

---

## M2 — Tratamento de erro global no NestJS (exception filter)

**Localização:** `backend-nest/src/compartilhado/` (novo módulo)

**Descrição:**
O projeto não possuía tratamento centralizado de exceções. Cada erro não capturado era tratado pelo handler padrão do NestJS, que retorna respostas com formato inconsistente e sem informações úteis como caminho, método HTTP ou timestamp. Erros de banco de dados (TypeORM) vazavam detalhes internos diretamente na resposta, comprometendo segurança e experiência do consumidor da API.

**O que foi implementado:**

1. **Exception filter global (`TratamentoGlobalExcecoesFilter`):**
   - Decorado com `@Catch()` para interceptar **todas** as exceções da aplicação
   - Trata 4 categorias de exceção com respostas apropriadas:
     - `HttpException` (NestJS): preserva status code e mensagem original, incluindo arrays de validação do `ValidationPipe`
     - `QueryFailedError` (TypeORM): detecta violações de restrição (UNIQUE, FOREIGN KEY, NOT NULL) via regex e retorna **409 Conflict** com mensagem genérica — demais erros de query retornam 500 sem vazar detalhes
     - `EntityNotFoundError` (TypeORM): retorna **404 Not Found**
     - Fallback genérico: retorna **500 Internal Server Error** com mensagem fixa `"Erro interno do servidor"`
   - Logging estruturado: erros 5xx logados com stack trace (`logger.error`), erros 4xx logados como warning (`logger.warn`)
   - Usa `HttpAdapterHost` (não `HttpAdapter` direto) para compatibilidade com qualquer adaptador HTTP

2. **DTO de resposta padronizada (`RespostaErro`):**
   - Campos: `codigoStatus`, `erro`, `mensagem` (string ou array), `caminho`, `metodo`, `timestamp`
   - Decorado com `@ApiProperty` para documentação automática no Swagger

3. **Módulo compartilhado (`CompartilhadoModule`):**
   - Registra o filter globalmente via token `APP_FILTER` — sem necessidade de `app.useGlobalFilters()` no `main.ts`
   - Importado no `AppModule` para ativação automática

**Arquivos criados/modificados:**
- `backend-nest/src/compartilhado/filtros/TratamentoGlobalExcecoes.filter.ts` (novo)
- `backend-nest/src/compartilhado/dominio/query/RespostaErro.query.ts` (novo)
- `backend-nest/src/compartilhado/Compartilhado.module.ts` (novo)
- `backend-nest/src/app.module.ts` (import do `CompartilhadoModule`)

---

## M3 — Validação de placa centralizada no backend-nest

**Localização:** `backend-nest/src/compartilhado/` (novos artefatos)

**Descrição:**
A validação de formato de placa veicular (regex) existia apenas no DTO `CriarVeiculoDto` via `@Matches`, enquanto a normalização para uppercase (`.toUpperCase()`) estava duplicada em 4 pontos distintos: `Debito.service.ts` (linhas 31 e 95) e `Veiculo.repository.ts` (linhas 45 e 55). Route params (`GET /veiculos/:placa`, `GET /debitos/veiculo/:placa`) e query params (`GET /debitos/resumo?placa=`) não possuíam nenhuma validação de formato — qualquer string era aceita e só falhava silenciosamente ao não encontrar o veículo no banco.

**O que foi implementado:**

1. **Constante centralizada (`PlacaVeicular.constante.ts`):**
   - Single source of truth para o regex `/^[A-Za-z]{3}[\d][A-Za-z0-9][\d]{2}$/` e a mensagem de erro
   - Suporta formato antigo (ABC1234) e Mercosul (ABC1D23)

2. **Pipe de validação (`PlacaVeicularPipe`):**
   - `PipeTransform<string, string>` que normaliza para uppercase e valida contra o regex
   - Lança `BadRequestException` com mensagem descritiva se o formato for inválido
   - Aplicado inline nos controllers via `@Param('placa', PlacaVeicularPipe)` e `@Query('placa', PlacaVeicularPipe)` — mesmo padrão de `ParseIntPipe` já usado no projeto

3. **Decorador class-validator (`@EhPlacaVeicular()`):**
   - Registrado via `registerDecorator` para uso em DTOs
   - Substitui o `@Matches(regex)` inline no `CriarVeiculoDto`, acoplado ao `@Transform` para normalização no body

4. **Remoção de duplicação:**
   - Eliminados `.toUpperCase()` de `Debito.service.ts` e `Veiculo.repository.ts` — a normalização agora ocorre uma única vez na camada de entrada (pipe ou transform)

**Arquivos criados:**
- `backend-nest/src/compartilhado/dominio/constantes/PlacaVeicular.constante.ts`
- `backend-nest/src/compartilhado/pipes/PlacaVeicular.pipe.ts`
- `backend-nest/src/compartilhado/dominio/decoradores/EhPlacaVeicular.decorador.ts`

**Arquivos modificados:**
- `backend-nest/src/veiculo/dominio/dto/CriarVeiculo.dto.ts` (`@Matches` → `@Transform` + `@EhPlacaVeicular`)
- `backend-nest/src/veiculo/aplicacao/controller/Veiculo.controller.ts` (pipe no `@Param`)
- `backend-nest/src/debito/aplicacao/controller/Debito.controller.ts` (pipe no `@Param` e `@Query`)
- `backend-nest/src/debito/aplicacao/service/Debito.service.ts` (removido `.toUpperCase()`)
- `backend-nest/src/veiculo/infra/repository/Veiculo.repository.ts` (removido `.toUpperCase()`)

---

## M4 — Feedback visual no frontend quando a API retorna erro

**Localização:** `frontend/src/` (múltiplos arquivos novos e modificados)

**Descrição:**
O frontend tratava erros de forma inconsistente: mensagens genéricas inline em algumas páginas, falhas silenciosas em componentes (`VeiculoCard` engolia erros e exibia "Sem débitos" ao invés de sinalizar falha), e nenhum feedback de sucesso para ações como "Quitar". Erros de infraestrutura (500, rede offline) não tinham nenhum tratamento visual — o usuário simplesmente não era informado.

**O que foi implementado:**

1. **Sistema de toast notifications sem dependências externas:**
   - `ToastContext.tsx`: React Context com Provider, estado de toasts, deduplicação (mesmo tipo + mensagem não gera toast repetido), limite de 5 toasts simultâneos
   - `useToast()`: hook que expõe `mostrarToast(tipo, mensagem)` e `removerToast(id)`
   - 4 variantes visuais: `sucesso` (verde), `erro` (vermelho), `aviso` (amarelo), `info` (azul)

2. **Componente `ToastItem` com UX refinada:**
   - Animação de entrada (slide-in da direita) e saída (slide-out para direita com fade) via CSS transitions
   - Auto-dismiss configurável por tipo (5s sucesso/info, 8s erro/aviso)
   - Hover pausa o timer — permite ler mensagens longas sem que desapareçam
   - Barra de progresso animada no rodapé indicando tempo restante
   - Botão de fechar manual com `aria-label`
   - Ícones SVG inline por variante (check, X, warning, info)

3. **Acessibilidade (ARIA):**
   - Toasts de erro/aviso: `role="alert" aria-live="assertive"` (anúncio imediato)
   - Toasts de sucesso/info: `role="status" aria-live="polite"` (anúncio não intrusivo)
   - `@media (prefers-reduced-motion: reduce)` desativa animações
   - Contraste WCAG AA em todas as variantes

4. **Integração com interceptor Axios (`api.ts`):**
   - Bridge singleton (`toast-global.ts`) conecta Axios (fora do React) ao Context
   - Erros **500**: toast "Erro interno do servidor"
   - Erros **403**: toast "Você não tem permissão para esta ação"
   - **Sem conexão** (network error): toast "Sem conexão com o servidor"
   - Erros 400/404/409/422: NÃO toastados (tratados localmente pelas páginas)
   - 401: mantém comportamento existente (logout + redirect)

5. **Integração nos componentes:**
   - `VeiculoCard.tsx`: substitui falha silenciosa por toast de erro + indicador visual "Erro ao carregar" no card
   - `DebitosList.tsx`: toast de sucesso/erro ao quitar débito (complementa mensagem inline existente)
   - `veiculo/[placa]/page.tsx`: toast de aviso se o refetch falha após quitação bem-sucedida

6. **Arquitetura:**
   - `Providers.tsx` como client boundary no `layout.tsx` (layout permanece server component)
   - `ToastContainer` via `createPortal` em `document.body` (posição `fixed top-4 right-4 z-50`)
   - Guarda `montado` pós-mount evita hydration mismatch com o portal

**Arquivos criados:**
- `frontend/src/lib/toast-global.ts`
- `frontend/src/contexts/ToastContext.tsx`
- `frontend/src/components/Toast/ToastItem.tsx`
- `frontend/src/components/Toast/ToastContainer.tsx`
- `frontend/src/components/Providers.tsx`

**Arquivos modificados:**
- `frontend/src/app/layout.tsx` (wraps children em `<Providers>`)
- `frontend/src/app/globals.css` (keyframes `encolher`, `prefers-reduced-motion`)
- `frontend/src/lib/api.ts` (interceptor com toast global para 500/403/rede)
- `frontend/src/components/VeiculoCard.tsx` (toast + indicador visual de erro)
- `frontend/src/components/DebitosList.tsx` (toast sucesso/erro ao quitar)
- `frontend/src/app/veiculo/[placa]/page.tsx` (toast aviso no refetch pós-quitar)

---

## M5 — Elevação de qualidade do modal e página de detalhes (nível sênior)

**Localização:** `frontend/src/components/NovoDebitoModal.tsx`, `frontend/src/components/DebitosList.tsx`, `frontend/src/app/veiculo/[placa]/page.tsx`

**Descrição:**
Após implementação da funcionalidade 2.7, uma revisão de código identificou gaps de acessibilidade, tipagem fraca de erros, ausência de confirmação antes de ações destrutivas e um bug de sincronização de estado interno.

**O que foi implementado:**

1. **Acessibilidade (a11y) no modal:**
   - `role="dialog"`, `aria-modal="true"`, `aria-labelledby` apontando para o título
   - Focus trap: Tab/Shift+Tab circula entre os elementos focáveis dentro do modal
   - Auto-focus no primeiro input ao abrir o modal
   - Restauração de foco ao elemento anterior ao fechar
   - `aria-invalid` e `aria-describedby` em todos os inputs com erro de validação, com IDs correspondentes nos `<p>` de erro
   - Props `ariaInvalid`/`ariaDescribedBy` adicionadas aos componentes `InputMoeda` e `InputData`
   - PrimeReact `InputNumber`: ARIA via prop `pt` (passthrough)

2. **Confirmação inline antes de quitar débito:**
   - Botão "Quitar" agora exige dois cliques: primeiro mostra "Confirmar" + "Cancelar", segundo executa a ação
   - Trocar de débito reseta a confirmação anterior

3. **Tipagem com AxiosError:**
   - Substituído cast manual `(err as { response?: ... })` por `err instanceof AxiosError` no modal e na page
   - Import explícito de `AxiosError` do pacote `axios`

4. **Error handling centralizado do `quitarDebito`:**
   - `api.patch` agora tem try/catch próprio com toast de erro e re-throw (para que `DebitosList` também detecte a falha)

5. **Fix de sincronização do `InputMoeda`:**
   - `useEffect` agora sincroniza o estado interno `digitos` para qualquer mudança de `value`, não apenas `null`

6. **Troca de componentes de input (Valor ↔ Percentuais):**
   - Campo Valor: trocado `InputNumber` (PrimeReact) pelo componente customizado `InputMoeda` (edição "centavos primeiro")
   - Campos Multa (%) e Juros (%): trocados `InputPercentual` pelo `InputNumber` (PrimeReact) com `suffix="%"`, `min=0`, `max=100`
   - Status `VENCIDO` enviado automaticamente quando a data de vencimento é anterior à data atual

**Arquivos modificados:**
- `frontend/src/components/NovoDebitoModal.tsx`
- `frontend/src/components/DebitosList.tsx`
- `frontend/src/app/veiculo/[placa]/page.tsx`
- `frontend/src/lib/api.ts`

---

# Testes adicionais

---

## Infraestrutura de testes

### Configuração do Jest

O projeto não possuía nenhuma infraestrutura de testes antes da melhoria M1. Foram instalados `jest`, `ts-jest` e `@types/jest` como devDependencies, e criado um `jest.config.ts` com **dois projetos separados**:

| Projeto | displayName | testMatch | Timeout |
|---|---|---|---|
| Unitários | `unit` | `**/*.spec.ts` (exclui `test/`) | padrão (5s) |
| E2E | `e2e` | `**/test/**/*.e2e-spec.ts` | 15000ms |

Ambos os projetos usam `ts-jest` com `moduleNameMapper` mapeando `src/` para os path aliases do `tsconfig.json`. Isso permite que os testes importem diretamente como `import { DebitoService } from 'src/debito/aplicacao/service/Debito.service'` sem precisar de caminhos relativos.

O comando `npm test` executa **ambos os projetos** (unitários + e2e) em sequência. `npm run test:cov` gera relatório de cobertura.

### Supertest e a infraestrutura E2E

Os testes end-to-end utilizam **Supertest** — uma biblioteca que permite fazer requisições HTTP contra uma instância da aplicação NestJS **sem subir um servidor real em uma porta**. O fluxo funciona assim:

1. **`setup-e2e.ts`** cria a aplicação NestJS com `Test.createTestingModule()`, substituindo o banco SQLite em disco por um **sql.js puramente em memória** (sem `autoSave`, sem arquivo em disco). Isso garante isolamento total: cada suíte e2e opera em um banco independente, sem interferir no banco de desenvolvimento.

2. **`criarAppTeste()`** replica a configuração do `main.ts` (ValidationPipe com `whitelist: true` e `transform: true`, URI versioning) para que os testes se comportem exatamente como a API em produção.

3. **`loginComoAdmin()`** faz um POST para `/v1/auth/login` com as credenciais de seed e retorna o token JWT. Cada suíte chama essa função no `beforeAll` para obter um token fresco.

4. **`limparBanco()`** limpa todas as tabelas na ordem correta de FK (debitos → veiculos → usuarios), depois re-executa `onModuleInit()` para re-semear os dados base. Isso permite que cada `describe` principal resete o estado quando necessário.

5. **Supertest** recebe `app.getHttpServer()` e faz requisições encadeadas com `.get()`, `.post()`, `.patch()`, `.set('Authorization', ...)`, `.send()`, `.query()`. O resultado é uma resposta com `.status` e `.body` que podem ser validados com matchers do Jest.

Essa arquitetura permite executar **dezenas de testes e2e** em poucos segundos, sem overhead de rede real, e com total controle sobre o estado do banco entre os testes.

### Helpers compartilhados (Fase 1 do plano de elevação)

Para eliminar duplicação entre os 4 arquivos e2e, foram extraídos helpers para `test/helpers/`:

| Arquivo | Conteúdo | Motivação |
|---|---|---|
| `test/helpers/fabricas.ts` | `criarVeiculoViaApi()`, `criarDebitoViaApi()`, `gerarPlacaUnica()` | Funções fábrica que criam entidades via API com defaults sensatos e overrides opcionais. O **contador atômico global** (`contadorGlobal`) garante placas únicas entre todos os arquivos de teste, evitando conflitos de UNIQUE. |
| `test/helpers/schemas.ts` | `SCHEMA_VEICULO`, `SCHEMA_DEBITO_CALCULADO`, `SCHEMA_LISTAGEM`, `SCHEMA_RESPOSTA_ERRO`, `SCHEMA_RESUMO`, `SCHEMA_RELATORIO_INADIMPLENCIA`, `SCHEMA_ITEM_INADIMPLENCIA`, `SCHEMA_LOGIN`, `SCHEMA_DEBITO_CALCULADO_COM_VEICULO` | Definições de schema estrito para contract testing. Cada schema mapeia campos a validadores tipados (`typeof` string ou predicado). Predicados reutilizáveis (`ehArray`, `ehStringOuArrayDeStrings`, `ehRecordStringNumero`, `ehIsoTimestamp`) tratam tipos complexos. |
| `test/helpers/verificadores.ts` | `verificarSchemaEstrito()`, `verificarFormatoRespostaErro()`, `verificarEstruturaVeiculo()`, `verificarEstruturaPaginacao()`, `verificarEstruturaDebitoCalculado()` | `verificarSchemaEstrito()` é o motor central de contract testing: verifica presença de todos os campos, **rejeita campos extras** não definidos no schema, e valida tipos. As 4 funções legadas são facades que delegam para `verificarSchemaEstrito()`, mantendo retrocompatibilidade. |
| `test/helpers/constantes.ts` | `PLACA_INEXISTENTE`, `ID_INEXISTENTE`, `PLACAS_INVALIDAS`, `MENSAGEM_PLACA_INVALIDA`, `CAMPOS_*`, `TIPOS_DEBITO`, `STATUS_DEBITO` | Centraliza valores de teste e listas de campos obrigatórios. Inclui `CAMPOS_RESUMO`, `CAMPOS_LOGIN` e `CAMPOS_RESPOSTA_ERRO` adicionados na Fase 2. |

---

## T1 — Testes unitários: DebitoService

**Localização:** `backend-nest/src/debito/aplicacao/service/Debito.service.spec.ts`

**Quantidade:** ~40 casos de teste em 7 grupos (`calcularTotais`, `listarPorPlaca`, `buscarPorId`, `criar`, `atualizarStatus`, `quitar`, `resumo`)

**Abordagem de mock:** O service é instanciado com mocks manuais dos repositórios (`jest.Mocked<IDebitoRepository>` e `jest.Mocked<IVeiculoRepository>`) — sem `TestingModule`. Isso comunica explicitamente que os testes verificam **lógica de negócio pura**, sem dependência de banco de dados ou framework.

**Fábricas de dados:** Funções `criarDebito()`, `criarVeiculo()` e `criarCriarDebitoDto()` com `Partial` overrides. Todos os defaults são intencionais: `valor: 1000` (aritmética mental trivial), percentuais zerados (cada teste opta explicitamente no que testa).

**O que cada grupo testa:**

- **`calcularTotais` (13 testes):** Função pura central ao domínio financeiro. Cobre: sem acréscimos, apenas multa, apenas juros, ambos, valor zero, percentuais fracionários (2.5%, 1.75%), valores elevados (~R$1M com `toBeCloseTo`), valor em centavos (R$0.01), preservação de campos originais (`toMatchObject`), e cálculo parametrizado para todos os `TipoDebito` via `it.each`.

- **`listarPorPlaca` (5 testes):** Verifica que o `veiculoId` é injetado no command antes de listar, que os totais são calculados nos débitos retornados, lista vazia, repasse de filtros (status/tipo), e que `NotFoundException` é lançada com a placa na mensagem quando o veículo não existe. Também verifica que o repositório de débitos **não é consultado** se o veículo não existe (guarda contra queries desnecessárias).

- **`buscarPorId` (3 testes):** Verifica retorno com totais calculados, chamada correta ao repository, e `NotFoundException` com o id na mensagem.

- **`criar` (5 testes):** Verifica a **ordem de execução** (busca veículo antes de inserir, usando `invocationCallOrder`), aplicação de defaults (`status: PENDENTE`, percentuais zerados), respeito a valores explícitos, retorno com totais calculados, e `NotFoundException` sem chamar `inserir` quando o veículo não existe.

- **`atualizarStatus` (4 testes):** Verifica chamada ao repository com parâmetros corretos, aceitação de todos os 3 status via `it.each`, e `NotFoundException` quando o repository retorna `false`.

- **`quitar` (5 testes):** Cobre os 3 caminhos: PENDENTE → PAGO, VENCIDO → PAGO (permitido), e PAGO → `ConflictException`. Verifica ordem de operações (busca antes de atualizar) e que `atualizar` **não é chamado** quando já está pago.

- **`resumo` (7 testes):** Verifica retorno com placa/proprietário/contagem, agregação por tipo com cálculos corretos de multa e juros, soma de valorTotal, agrupamento de múltiplos débitos do mesmo tipo, retorno zerado para veículo sem débitos, e `NotFoundException` sem consultar débitos quando o veículo não existe.

---

## T2 — Testes unitários: TratamentoGlobalExcecoesFilter

**Localização:** `backend-nest/src/compartilhado/filtros/TratamentoGlobalExcecoes.filter.spec.ts`

**Quantidade:** ~25 casos de teste em 7 grupos

**Abordagem:** Usa mocks do `HttpAdapterHost` e `ArgumentsHost` do NestJS. O `jest.useFakeTimers()` com `jest.setSystemTime()` fixa o timestamp para asserções determinísticas. Spies no `Logger.prototype` capturam chamadas a `error` e `warn`.

**O que cada grupo testa:**

- **Estrutura RespostaErro (4 testes):** Verifica que a resposta contém exatamente 6 campos obrigatórios (`codigoStatus`, `erro`, `mensagem`, `caminho`, `metodo`, `timestamp`), que `caminho` e `metodo` vêm do `httpAdapter`, e que o timestamp é ISO 8601.

- **HttpException com resposta string (4 testes):** Mapeia `codigoStatus` da exceção, usa a string como `mensagem`, deriva `erro` do enum `HttpStatus`, e usa "Erro" como fallback quando o status não existe no enum (ex: status 999).

- **HttpException com resposta objeto (4 testes):** Extrai `error` e `message` do objeto, usa `HttpStatus` como fallback quando `obj.error` é ausente, usa `excecao.message` como fallback quando `obj.message` é ausente.

- **HttpException com array de validação (1 teste):** Preserva arrays de mensagens do `ValidationPipe` (ex: `["placa deve ser uma string", "proprietario não pode ser vazio"]`).

- **QueryFailedError (4 testes):** Detecta violações de restrição (UNIQUE, FK, NOT NULL) via regex em 6 variantes de mensagens de driver (SQLite e PostgreSQL) e retorna 409. Erros de query genéricos retornam 500 com mensagem "Erro interno do servidor" (sem vazar detalhes do SQL).

- **EntityNotFoundError (2 testes):** Retorna 404 com a mensagem original da exceção.

- **Logger (6 testes):** Erros 5xx chamam `logger.error` com stack trace; erros 4xx chamam `logger.warn` com mensagem. Primitivos lançados como exceção (`throw 'string'`, `throw 42`) são tratados como 500 com `String(excecao)`.

---

## T3 — Testes unitários: PlacaVeicularPipe

**Localização:** `backend-nest/src/compartilhado/pipes/PlacaVeicular.pipe.spec.ts`

**Quantidade:** ~18 casos de teste em 4 grupos

**O que testa:**

- **Placas válidas formato antigo (4 cenários):** Verifica que `transform()` aceita e normaliza para uppercase: `abc1234 → ABC1234`, `AbC1234 → ABC1234`, etc.

- **Placas válidas formato Mercosul (5 cenários):** Idem para placas com letra na 5ª posição: `abc1d23 → ABC1D23`, `def5h78 → DEF5H78`.

- **Placas inválidas (14 cenários via `it.each`):** Hífen, apenas números, apenas letras, 2 ou 4 letras iniciais, 6 ou 8 caracteres, espaço no início/meio/fim, caractere especial, string vazia, somente espaços. Todos devem lançar `BadRequestException` com a mensagem da constante centralizada.

- **Valores nulos/indefinidos (2 testes):** `null` e `undefined` lançam `TypeError` (porque `.toUpperCase()` executa antes da validação regex). Esses testes **documentam o comportamento real** — na prática, pipes do NestJS nunca recebem `null`/`undefined` em runtime, mas os testes garantem que não há crash silencioso.

---

## T4 — Testes unitários: EhPlacaVeicular (decorador class-validator)

**Localização:** `backend-nest/src/compartilhado/dominio/decoradores/EhPlacaVeicular.decorador.spec.ts`

**Quantidade:** ~25 casos de teste em 5 grupos

**Abordagem:** Usa DTOs de teste (`PlacaTesteDto`, `PlacaComMensagemCustomizadaDto`) com o decorador aplicado, e invoca `validate()` do `class-validator` diretamente.

**O que testa:**

- **Placas válidas (7 cenários via `it.each`):** Ambos os formatos (antigo e Mercosul), maiúscula, minúscula, mixed case.

- **Placas inválidas (14 cenários via `it.each`):** Mesma matriz do pipe, verificando que `validate()` retorna exatamente 1 erro na propriedade `placa` com a mensagem da constante.

- **Valores não-string (6 cenários):** `null`, `undefined`, número, boolean, objeto, array. Todos rejeitados.

- **Mensagem de erro (2 testes):** Usa a mensagem padrão da constante por default e permite sobrescrita via opções (`{ message: 'Mensagem customizada de teste' }`).

- **Registro do validador (1 teste):** Confirma que o constraint é registrado com o nome `ehPlacaVeicular`.

---

## T5 — Testes unitários: VeiculoService

**Localização:** `backend-nest/src/veiculo/aplicacao/service/Veiculo.service.spec.ts`

**Quantidade:** ~13 casos de teste em 3 grupos

**Abordagem:** Mock manual do `IVeiculoRepository`. Fábricas `criarVeiculo()` e `criarVeiculoDto()` com defaults.

**O que testa:**

- **`listar` (3 testes):** Verifica delegação direta ao repository (repassa command integralmente), retorna resposta paginada sem transformação (`toBe` — referência idêntica), e lista vazia.

- **`buscarPorPlaca` (4 testes):** Retorno do veículo encontrado, chamada única ao repository, `NotFoundException` com placa na mensagem, e parametrização via `it.each` com 3 placas diferentes para garantir que a placa sempre aparece no erro.

- **`criar` (5 testes):** Verifica ordem de execução (busca duplicidade antes de inserir via `invocationCallOrder`), retorno do veículo criado, repasse integral do DTO ao `inserir`, `ConflictException` sem chamar `inserir` quando a placa já existe, e parametrização com 3 placas para a mensagem de conflito.

---

## T6 — Testes unitários: RelatorioService

**Localização:** `backend-nest/src/relatorio/aplicacao/service/Relatorio.service.spec.ts`

**Quantidade:** ~14 casos de teste em 5 grupos

**Abordagem:** Mock do `Repository<Debito>` do TypeORM (apenas o método `find`). Fábricas `criarVeiculo()` e `criarDebitoVencido()` — esta última já vem com `status: VENCIDO` e relação `veiculo` preenchida, refletindo o que o `find({ relations: ['veiculo'] })` retorna na implementação real.

**O que testa:**

- **Sem débitos vencidos (4 testes):** Lista vazia, totalVeiculos zero, valorTotalGeral zero, e verificação de que o `find` é chamado com `{ where: { status: VENCIDO }, relations: ['veiculo'] }`.

- **Único veículo com débitos (3 testes):** Contagem correta, cálculo de `valorTotalVencido` aplicando multa e juros (1000 com 10%+5% = 1150 + 500 com 20%+2% = 610, total 1760).

- **Múltiplos veículos (4 testes):** Agrupamento por veículo, **ordenação por `valorTotalVencido` decrescente**, contagem de veículos distintos, e soma de `valorTotalGeral`.

- **Fórmula de cálculo (3 testes):** Percentuais fracionários (2.5%+1.75% sobre R$1234.56), valor base sem acréscimos, e acumulação de 3 débitos do mesmo veículo com cálculos independentes.

- **Estrutura de retorno (2 testes):** Verifica presença de placa/proprietário/modelo em cada item, e que o retorno contém exatamente `veiculos`, `totalVeiculos` e `valorTotalGeral`.

---

## T7 — Testes E2E: Autenticação

**Localização:** `backend-nest/test/auth.e2e-spec.ts`

**Quantidade:** ~16 casos de teste em 5 grupos

**O que testa:**

- **Login com credenciais válidas (2 testes):** Retorna 201 com token JWT de 3 segmentos, e o token é funcional (acesso a rota protegida retorna 200).

- **Login com credenciais inválidas (3 testes):** 401 para email inexistente, 401 para senha incorreta, e **mesma mensagem para ambos** (anti-enumeração de usuários — impede que um atacante descubra quais emails estão cadastrados).

- **Validação do body (7 testes):** Body vazio, email ausente, senha ausente, email com formato inválido, senha vazia, múltiplos erros simultâneos, e campos extras ignorados pelo `whitelist`.

- **Proteção de rotas (4 testes):** Sem token (401 para 3 rotas protegidas via `it.each`), token malformado ("nao-eh-um-jwt", "abc.def.ghi"), token com segredo errado (assinado com chave diferente), e token expirado (gerado com `expiresIn: '0s'`).

- **Rota pública (1 teste):** Login é acessível sem token.

---

## T8 — Testes E2E: Veículos

**Localização:** `backend-nest/test/veiculos.e2e-spec.ts`

**Quantidade:** ~30 casos de teste em 5 grupos

**O que testa:**

- **Listagem padrão (3 testes):** Retorna 200 com estrutura paginada, 8 veículos do seed, e todos os campos obrigatórios via `verificarEstruturaVeiculo`.

- **Paginação (6 testes):** Defaults `page=1, limit=10`, respeito ao limit informado, segunda página, data vazio quando página excede total, total correto independente da página, `limit=1`.

- **Filtros (11 testes):** Proprietário (nome completo, parcial LIKE, case-insensitive, inexistente, total filtrado). Modelo (exato, parcial, inexistente). Faixa de ano (`anoMin`, `anoMax`, combinados, nenhum resultado). Combinação de filtros (proprietário + ano, modelo + paginação).

- **Busca por placa (7 testes):** Dados corretos, campos obrigatórios, formato Mercosul, normalização minúscula → maiúscula via pipe, 404 com `RespostaErro`, placa na mensagem de erro, e **6 formatos inválidos** via `it.each` (números antes de letras, 2/4 letras iniciais, hífen, apenas dígitos, alternados).

- **Criação POST (10 testes):** 201 com dados corretos e estrutura validada, normalização da placa via DTO, persistência verificável por GET, 409 para duplicata, body vazio, placa ausente, placa inválida, ano < 1950, ano > atual+1, ano float, múltiplos erros, e whitelist de campos extras.

---

## T9 — Testes E2E: Débitos

**Localização:** `backend-nest/test/debitos.e2e-spec.ts`

**Quantidade:** ~27 casos de teste em 7 grupos

**Estratégia de isolamento:** Cada `describe` principal executa `limparBanco()` no `beforeAll` ou `beforeEach`, criando seus próprios veículos e débitos via API. Isso garante que os testes não dependem de IDs ou dados específicos do seed.

**O que testa:**

- **Criação POST (10 testes):** 201 com cálculos corretos (valorMulta/valorJuros/valorTotal), defaults quando omitidos, todos os 4 `TipoDebito` via `it.each`, todos os 3 `StatusDebito` via `it.each`, veiculoId inexistente (404), e validação do body (vazio, sem veiculoId, tipo inválido, valor negativo, data inválida).

- **Busca por ID (2 testes):** 200 com cálculos corretos e estrutura validada, 404 para ID inexistente.

- **Listagem por placa (8 testes):** Todos os débitos do veículo, cálculos corretos por descrição, filtro por status (PENDENTE, VENCIDO), filtro por tipo (IPVA, MULTA), filtros combinados (tipo + status), array vazio, 404 para placa inexistente, 400 para 3 formatos inválidos via `it.each`.

- **Resumo (3 testes):** Estrutura completa com placa/proprietário/totalDebitos/valorTotal/porTipo, resumo vazio para veículo sem débitos, 404 para placa inexistente.

- **Atualização de status PATCH (4 testes com `beforeEach`):** PENDENTE → VENCIDO verificado por GET subsequente, PENDENTE → PAGO verificado por GET, 404 para ID inexistente, 400 para status inválido. O `beforeEach` reseta o banco antes de **cada teste**, garantindo que mutações não afetam testes vizinhos.

- **Quitação PATCH (4 testes com `beforeEach`):** PENDENTE → PAGO verificado por GET, VENCIDO → PAGO, dupla quitação (segundo retorna 409), 404 para ID inexistente.

- **Proteção JWT (6 testes):** Todas as 6 rotas de débitos via `it.each` retornam 401 sem token.

---

## T10 — Testes E2E: Relatórios

**Localização:** `backend-nest/test/relatorios.e2e-spec.ts`

**Quantidade:** ~10 casos de teste em 3 grupos

**Estratégia de isolamento:** Usa `filtrarVeiculosCriados()` para filtrar veículos do relatório pelo prefixo de placa `REL`, isolando os dados controlados pelos testes dos dados do seed. Isso permite validar contagens e valores exatos sem depender da composição do seed.

**O que testa:**

- **Com dados controlados (7 testes):** Cria 3 veículos com 5 débitos (2 VENCIDOS do veículo A, 1 VENCIDO do veículo B, 1 PAGO do veículo C, 1 PENDENTE do veículo A). Verifica: estrutura do relatório, apenas veículos com VENCIDOS incluídos (A e B sim, C não), ordenação por valorTotalVencido decrescente (B=2100 antes de A=1650), contagem por veículo (A=2, B=1), cálculos com multa e juros, soma do valorTotalGeral (3750), e presença de placa/proprietário/modelo. Também verifica que débitos PENDENTE e PAGO **não inflam** a contagem.

- **Sem débitos vencidos (1 teste):** Veículo com apenas débito PAGO não aparece no relatório. Verifica que a estrutura de retorno permanece consistente e que `totalVeiculos === veiculos.length`.

- **Proteção JWT (1 teste):** 401 sem token.

---

## T11 — Testes E2E: Saúde (smoke test)

**Localização:** `backend-nest/test/saude.e2e-spec.ts`

**Quantidade:** 3 casos de teste

**Por que existe:** É um smoke test que valida que a infraestrutura E2E (`criarAppTeste`, `loginComoAdmin`, `limparBanco`) funciona corretamente antes dos testes de domínio. Se esse teste falha, todos os demais e2e também falharão — serve como primeiro ponto de diagnóstico.

**O que testa:**

- Autenticação do admin retorna token JWT válido de 3 segmentos
- `limparBanco()` consegue limpar e re-semear com sucesso (login funciona após)
- Rota protegida retorna 401 sem token

---

## Resumo quantitativo

| Categoria | Arquivo | Testes |
|---|---|---|
| Unitário | `Debito.service.spec.ts` | ~40 |
| Unitário | `TratamentoGlobalExcecoes.filter.spec.ts` | ~25 |
| Unitário | `PlacaVeicular.pipe.spec.ts` | ~18 |
| Unitário | `EhPlacaVeicular.decorador.spec.ts` | ~25 |
| Unitário | `Veiculo.service.spec.ts` | ~13 |
| Unitário | `Relatorio.service.spec.ts` | ~14 |
| E2E | `saude.e2e-spec.ts` | 3 |
| E2E | `auth.e2e-spec.ts` | ~16 |
| E2E | `veiculos.e2e-spec.ts` | ~30 |
| E2E | `debitos.e2e-spec.ts` | ~27 |
| E2E | `relatorios.e2e-spec.ts` | ~10 |
| **Total** | | **~221** |

### Padrões adotados em todos os testes

- **Nomenclatura em português:** Nomes de `describe` e `it` em português, alinhados com o restante do projeto
- **Arrange-Act-Assert implícito:** Cada teste segue a sequência: preparar dados → executar operação → verificar resultado, sem comentários explícitos separando as fases
- **`it.each` para parametrização:** Evita duplicação de testes que variam apenas nos dados de entrada (formatos de placa, tipos de débito, status, HTTP status codes)
- **`toBeCloseTo` para ponto flutuante:** Usado em cálculos financeiros para evitar falsos negativos de precisão IEEE 754
- **`invocationCallOrder` para ordem de execução:** Garante que operações de validação ocorrem antes de operações de persistência (ex: buscar veículo antes de inserir débito)
- **Verificação negativa:** Testes verificam que operações subsequentes **não são chamadas** quando uma condição de guarda falha (ex: `expect(repository.inserir).not.toHaveBeenCalled()`)
- **Isolamento via `beforeEach`/`beforeAll`:** Testes mutativos (quitação, atualização de status) usam `beforeEach` com `limparBanco()` para garantir estado limpo; testes de leitura compartilham setup via `beforeAll`

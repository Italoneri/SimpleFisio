/** Minúsculas, sem acento e com espaços simples: a forma em que nomes e termos são comparados. */
export function normalizarParaBusca(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Filtra por qualquer parte do nome, ignorando acento e maiúscula, e mantém a ordem recebida. */
export function sugestoesPorNome<T extends { name: string }>(
  itens: readonly T[],
  termo: string,
  limite: number,
): { itens: T[]; temMais: boolean } {
  const procurado = normalizarParaBusca(termo);
  const achados = itens.filter((item) => normalizarParaBusca(item.name).includes(procurado));
  return { itens: achados.slice(0, limite), temMais: achados.length > limite };
}

/** Neutraliza os curingas do LIKE para que o termo digitado valha só como texto. */
export function escaparParaLike(texto: string): string {
  return texto.replace(/[\\%_]/g, "\\$&");
}

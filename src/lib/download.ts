export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // O navegador pode consumir o blob depois que click() retorna, especialmente
  // em aparelhos móveis. Não invalidar o endereço antes de iniciar a transferência.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

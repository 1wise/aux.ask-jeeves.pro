// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
// Check only local labels used by "choose ... selected" and "goto" menus.
// Always treat iPXE input as plain text. Do not evaluate macros or fetch URLs.
export function revisarMenu(txt: string) {
  const etiquetas = new Set<string>();
  const opciones: {grupo:string, id:string}[] = [];
  const vistos = new Set<string>();
  let grupo = '';
  let repetidas = 0;
  for (const linea of txt.split(/\r?\n/)) {
    const [op, id, otro] = linea.trim().split(/\s+/,3);
    if (op.startsWith(':')) {
      grupo = op.slice(1);
      etiquetas.add(grupo);
    }
    if (op !== 'item' || !id || id === '--gap') continue;
    const valor = id === '--key' ? linea.trim().split(/\s+/,4)[3] : id;
    if (!valor || valor.startsWith('-') || !otro) continue;
    const clave = grupo + '/' + valor;
    if (vistos.has(clave)) repetidas++;
    vistos.add(clave);
    opciones.push({grupo,id:valor});
  }
  const faltan = opciones.filter(o => !etiquetas.has(o.id));
  return {opciones:opciones.length, repetidas, sinDestino:faltan.length,
    destinos:[...new Set(faltan.map(o=>o.id))]};
}

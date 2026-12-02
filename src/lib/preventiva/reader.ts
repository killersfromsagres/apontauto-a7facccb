import { maintenanceDate, maintenanceIsoDate } from "./maintenance-date";
import { normalizeOsKey } from "./sla-partition";

// Categoria explícita primeiro; sem ela, a atividade prevalece sobre o nome do arquivo.

export type Categoria =
  | "CIVIL"
  | "CLIMATIZAÇÃO E REFRIGERAÇÃO"
  | "ELÉTRICA"
  | "ABASTECIMENTO"
  | "LIMPEZA"
  | "JARDINAGEM E PAISAGISMO"
  | "OUTROS";

export interface RawRow {
  arquivo: string;
  os: string;
  chamado: string;
  tipo: string;
  nomeOS: string;
  descricao: string;
  categoria: Categoria;
  criticidade: string;
  unidadeNegocio: string;
  ativo: string;
  solicitante: string;
  inicioSLA: string;
  dataLimite: string;
  dataPrevistaMaxima: string;
  status: string;
  dataStatus: string;
  site: string;
  predio: string;
  andar: string;
  local: string;
  equipamento: string;
  terminoSLA: string;
  terminoSLATs: number;
  dataConclusao: string;
  raw: Record<string, unknown>;
}

export interface FileAlert {
  arquivo: string;
  esperado: Categoria | null;
  real: Categoria;
  percentual: number;
}

export interface AtivoIndexEntry {
  ativo: string;
  equipamento: string;
}

export interface ReadResult {
  rows: RawRow[];
  discartadasSite: number;
  discartadasVazias: number;
  alerts: FileAlert[];
  warnings: string[];
  ativoIndex: Map<string, AtivoIndexEntry>;
  porCategoria: Record<Categoria, number>;
  rejectedRows: Array<{ arquivo: string; raw: Record<string, unknown> }>;
}

const norm = (v: unknown) =>
  String(v ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");

const headerKey = (value: unknown) => norm(value).replace(/[^A-Z0-9]/g, "");

function pick(row: Record<string, unknown>, ...keys: string[]): string {
  const map = new Map<string, unknown>();
  for (const k of Object.keys(row)) map.set(headerKey(k), row[k]);
  for (const k of keys) {
    const v = map.get(headerKey(k));
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}

function detectCategoria(raw: string): Categoria {
  const n = norm(raw);
  if (!n) return "OUTROS";
  if (n.includes("ABASTEC")) return "ABASTECIMENTO";
  if (
    n.includes("CLIMAT") ||
    n.includes("REFRIG") ||
    n.includes("AR CONDIC") ||
    n.includes("AC ") ||
    n.includes("FANCOIL") ||
    n.includes("SPLIT") ||
    n.includes("CHILLER")
  )
    return "CLIMATIZAÇÃO E REFRIGERAÇÃO";
  if (
    n.includes("ELETR") ||
    n.includes("SUBEST") ||
    n.includes("GERADOR") ||
    n.includes("PAINEL") ||
    n.includes("ILUMINACAO") ||
    n.includes("LUMINARIA")
  )
    return "ELÉTRICA";
  if (n.includes("JARDIN") || n.includes("PAISAG")) return "JARDINAGEM E PAISAGISMO";
  if (n.includes("LIMPEZ")) return "LIMPEZA";
  if (
    n.includes("CIVIL") ||
    n.includes("HIDR") ||
    n.includes("CHAVE") ||
    n.includes("PINTURA") ||
    n.includes("ALVENARIA") ||
    n.includes("TELHADO") ||
    n.includes("PORTA") ||
    n.includes("FECHADURA") ||
    n.includes("PISO") ||
    n.includes("PAREDE")
  )
    return "CIVIL";
  if (n.includes("HIDR")) return "CIVIL"; // Mapeia Hidráulica para Civil para que o triage faça a separação específica para a equipe de HIDRÁULICA
  if (n.includes("OUTRO") || n.includes("DIVERSOS")) return "OUTROS";
  return "OUTROS";
}

function guessCategoriaFromFilename(name: string): Categoria | null {
  const n = norm(name);
  if (n.includes("ABASTEC")) return "ABASTECIMENTO";
  if (n.includes("CLIMAT") || n.includes("REFRIG")) return "CLIMATIZAÇÃO E REFRIGERAÇÃO";
  if (n.includes("ELETR")) return "ELÉTRICA";
  if (n.includes("JARDIN") || n.includes("PAISAG")) return "JARDINAGEM E PAISAGISMO";
  if (n.includes("LIMPEZ")) return "LIMPEZA";
  if (n.includes("CIVIL") || n.includes("CHAVE") || n.includes("HIDR")) return "CIVIL";
  return null;
}

function activityCategory(name: string, description: string, equipment: string): Categoria {
  const service = norm(`${name} ${description}`);
  if (
    /\b(CIVIL|HIDRAULICA|CALHAS?|TORNEIRAS?|DESCARGAS?|MICTORIOS?|LAVATORIOS?|SIFOES|SIFAO)\b/.test(
      service,
    )
  )
    return "CIVIL";
  const text = norm(`${name} ${description} ${equipment}`);
  if (
    /CLIMAT|REFRIG|AR[ -]*CONDIC|FAN[ -]*COIL|FANCOLETE|SPLIT|CHILLER|EVAPORADOR|CONDENSADOR|CAMARAS? FRIAS?|ROOF[ -]*TOP|\b(VRF|VRV|UTAS?)\b/.test(
      text,
    )
  )
    return "CLIMATIZAÇÃO E REFRIGERAÇÃO";
  if (/ELETR|SUBEST|LUMINARI|ILUMIN|INTERFON|BOTOEIR|VENTILADOR/.test(text)) return "ELÉTRICA";
  if (
    /\b(CIVIL|HIDRAULICA|CALHAS?|CHAVES?|FECHADURAS?|PORTAS?|CANALETAS?|TUBULACOES|TUBULACAO|GUARDA CORPO|CALCADAS?|LAJES?|ALAMBRADOS?|MUROS?|PERIMETRAIS|VIAS|FAIXAS|RUAS|PINTURA|PLUVIAIS|ELFUENTES|EFLUENTES|RALOS?|GRELHAS?)\b/.test(
      service,
    ) ||
    /CAIXAS? (?:D['’ ]?AGUA|DE AGUA|DE GORDURA)/.test(service)
  )
    return "CIVIL";
  return "OUTROS";
}

function parseDate(
  v: unknown,
  date1904 = false,
  dateOrder: "DMY" | "MDY" = "DMY",
): { iso: string; ts: number } {
  const date = maintenanceDate(v, date1904, dateOrder);
  return date
    ? { iso: maintenanceIsoDate(date), ts: date.getTime() }
    : { iso: String(v ?? "").trim(), ts: Number.MAX_SAFE_INTEGER };
}

const OS_HEADERS = [
  "OS",
  "ORDEM DE SERVIÇO",
  "ID OS",
  "NÚMERO OS",
  "NÚMERO DA OS",
  "Nº OS",
  "N° OS",
  "OS #",
  "WO",
];
const NAME_HEADERS = ["NOME OS", "NOME DA OS", "DENOMINAÇÃO", "DESCRIÇÃO OS", "DESCRIÇÃO"];
function findDataHeader(matrix: unknown[][]): number {
  return matrix.slice(0, 50).findIndex((row) => {
    const keys = new Set(row.map(headerKey));
    return (
      OS_HEADERS.some((h) => keys.has(headerKey(h))) &&
      [...NAME_HEADERS, "CATEGORIA", "TIPO DE SERVIÇO"].some((h) => keys.has(headerKey(h)))
    );
  });
}

function ativoKey(predio: string, andar: string, local: string): string {
  return `${norm(predio)}|${norm(andar)}|${norm(local)}`;
}

export async function readPreventivaFiles(
  files: File[],
  options: { allowFilenameFallback?: boolean } = {},
): Promise<ReadResult> {
  const XLSX = await import("xlsx");
  const rows: RawRow[] = [];
  const alerts: FileAlert[] = [];
  const warnings: string[] = [];
  const ativoIndex = new Map<string, AtivoIndexEntry>();
  const rejectedRows: ReadResult["rejectedRows"] = [];
  const discartadasSite = 0;
  let discartadasVazias = 0;

  for (const file of files) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });

    const raw: Record<string, unknown>[] = [];
    for (const sheetName of wb.SheetNames) {
      if (
        /^(RESUMO|IMP |SLA APONTAMENTO)/.test(norm(sheetName)) ||
        (norm(sheetName).includes("ATIVOS") && norm(sheetName).includes("EQUIP"))
      )
        continue;
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
        header: 1,
        defval: "",
        raw: true,
      });
      const headerIndex = findDataHeader(matrix);
      if (headerIndex < 0) continue;
      const headers = matrix[headerIndex].map((h, i) => String(h || `__col${i}`));
      const equipmentHeader = headers.some((h) =>
        ["EQUIPAMENTO", "EQUIP", "DESCRIÇÃO DO EQUIPAMENTO"].some(
          (name) => headerKey(name) === headerKey(h),
        ),
      );
      for (let index = headerIndex + 1; index < matrix.length; index++) {
        const values = matrix[index];
        if (!values.some((value) => String(value ?? "").trim())) continue;
        const row = Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
        if (OS_HEADERS.some((h) => headerKey(pick(row, ...OS_HEADERS)) === headerKey(h))) continue;
        raw.push({
          ...row,
          __sourceSheet: sheetName,
          __sourceRow: index + 1,
          __columnG: equipmentHeader ? "" : (values[6] ?? ""),
        });
      }
    }
    if (!raw.length)
      throw new Error(
        `${file.name}: não foi encontrada uma tabela mensal com OS e nome/categoria. Confira os cabeçalhos da planilha.`,
      );

    const fileRows: RawRow[] = [];
    const catCount = new Map<Categoria, number>();
    const validRows = raw.filter((row) => normalizeOsKey(pick(row, ...OS_HEADERS)));
    const activityCounts = new Map<Categoria, number>();
    for (const row of validRows) {
      const category = activityCategory(
        pick(row, ...NAME_HEADERS),
        pick(row, "DESCRIÇÃO OS", "DESCRIÇÃO"),
        pick(row, "EQUIPAMENTO", "EQUIP"),
      );
      if (category !== "OUTROS")
        activityCounts.set(category, (activityCounts.get(category) || 0) + 1);
    }
    const dominant = [...activityCounts].sort((a, b) => b[1] - a[1])[0];
    const dominantCategory = dominant && dominant[1] >= validRows.length * 0.9 ? dominant[0] : null;
    const dateOrders = new Map<string, "DMY" | "MDY">();
    for (const sheet of new Set(validRows.map((row) => String(row.__sourceSheet)))) {
      let american = false,
        brazilian = false;
      for (const row of validRows.filter((row) => String(row.__sourceSheet) === sheet)) {
        const match = pick(row, "TERMINO SLA", "DATA LIMITE").match(
          /^(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}(?:$|\s)/,
        );
        if (match && Number(match[1]) <= 12 && Number(match[2]) > 12) american = true;
        if (match && Number(match[1]) > 12 && Number(match[2]) <= 12) brazilian = true;
      }
      dateOrders.set(sheet, american && !brazilian ? "MDY" : "DMY");
      if (american && brazilian)
        warnings.push(
          `${file.name} • ${sheet}: datas brasileiras e americanas misturadas. Datas ambíguas seguem dia/mês; confira a coluna Término SLA.`,
        );
    }

    for (const r of raw) {
      // Mantém compatibilidade com a planilha mensal usada em campo, na qual
      // o equipamento de Refrigeração fica fisicamente na coluna G.
      const columnG = r.__columnG;
      const os = normalizeOsKey(pick(r, ...OS_HEADERS));
      if (!os) {
        discartadasVazias++;
        rejectedRows.push({ arquivo: file.name, raw: r });
        continue;
      }
      const site = pick(r, "SITE", "UNIDADE");
      // Se não houver SITE ou não contiver DEMARCHI, aceitamos mesmo assim se o resto parecer válido
      // pois o filtro rígido pode estar descartando OSs legítimas.
      const isDemarchi = !site || norm(site).includes("DEMARCHI");

      const categoriaRaw = pick(r, "CATEGORIA", "CATEGORY", "TIPO DE SERVIÇO");
      const explicitCategory = detectCategoria(categoriaRaw);
      const nomeOS = pick(r, ...NAME_HEADERS);
      const descricao = pick(r, "DESCRIÇÃO OS", "DESCRICAO OS", "DESCRIÇÃO", "DESCRICAO");
      const equipamento = pick(r, "EQUIPAMENTO", "EQUIP", "DESCRIÇÃO DO EQUIPAMENTO");
      const activity = activityCategory(nomeOS, descricao, equipamento);
      const categoria =
        explicitCategory !== "OUTROS"
          ? explicitCategory
          : activity !== "OUTROS"
            ? activity
            : dominantCategory ||
              (options.allowFilenameFallback === false ? "OUTROS" : detectCategoria(file.name));
      const terminoSLARaw = pick(r, "TERMINO SLA", "TÉRMINO SLA", "TERMINO_SLA", "DATA LIMITE");
      const tSLA = parseDate(
        terminoSLARaw,
        Boolean(wb.Workbook?.WBProps?.date1904),
        dateOrders.get(String(r.__sourceSheet)),
      );
      if (terminoSLARaw && tSLA.ts === Number.MAX_SAFE_INTEGER)
        warnings.push(
          `${file.name} • OS ${os}: Término SLA inválido (${terminoSLARaw}); mantida na programação sem antecipação automática.`,
        );
      const row: RawRow = {
        arquivo: file.name,
        os,
        chamado: pick(r, "CHAMADO PRISMA", "CHAMADO"),
        tipo: pick(r, "TIPO"),
        nomeOS,
        descricao,
        categoria,
        criticidade: pick(r, "CRITICIDADE"),
        unidadeNegocio: pick(r, "UNIDADE DE NEGOCIO", "UNIDADE DE NEGÓCIO"),
        ativo: pick(r, "ATIVO"),
        solicitante: pick(r, "SOLICITANTE"),
        inicioSLA: pick(r, "INICIO SLA", "INÍCIO SLA"),
        dataLimite: pick(r, "DATA LIMITE"),
        dataPrevistaMaxima: pick(r, "DATA PREVISTA MAXIMA", "DATA PREVISTA MÁXIMA"),
        status: pick(r, "STATUS"),
        dataStatus: pick(r, "DATA STATUS"),
        site: site || "DEMARCHI",
        predio: pick(r, "PRÉDIO", "PREDIO"),
        andar: pick(r, "ANDAR"),
        local: pick(r, "LOCAL"),
        equipamento:
          pick(r, "EQUIPAMENTO", "EQUIP", "DESCRIÇÃO DO EQUIPAMENTO", "DESCRICAO DO EQUIPAMENTO") ||
          (categoria === "CLIMATIZAÇÃO E REFRIGERAÇÃO" ? String(columnG ?? "").trim() : ""),
        terminoSLA: tSLA.iso,
        terminoSLATs: tSLA.ts,
        dataConclusao: pick(r, "DATA CONCLUSÃO", "DATA CONCLUSAO"),
        raw: r,
      };
      fileRows.push(row);
      catCount.set(categoria, (catCount.get(categoria) ?? 0) + 1);
    }

    // Detectar arquivo trocado
    const esperado = guessCategoriaFromFilename(file.name);
    if (esperado && fileRows.length > 0) {
      const real = [...catCount.entries()].sort((a, b) => b[1] - a[1])[0];
      if (real && real[0] !== esperado) {
        const pct = real[1] / fileRows.length;
        if (pct >= 0.9) {
          alerts.push({
            arquivo: file.name,
            esperado,
            real: real[0],
            percentual: pct,
          });
        }
      }
    }

    rows.push(...fileRows);

    // Aba "Ativos e Equipamentos"
    const ativosSheetName = wb.SheetNames.find(
      (n) => norm(n).includes("ATIVOS") && norm(n).includes("EQUIP"),
    );
    if (ativosSheetName) {
      const ativosRaw = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        wb.Sheets[ativosSheetName],
        { defval: "" },
      );
      for (const a of ativosRaw) {
        const predio = pick(a, "PRÉDIO", "PREDIO");
        const andar = pick(a, "ANDAR");
        const local = pick(a, "LOCAL");
        const ativo = pick(a, "ATIVO", "TAG");
        const equipamento = pick(a, "EQUIPAMENTO", "EQUIP");
        if (!predio && !ativo && !equipamento) continue;
        const key = ativoKey(predio, andar, local);
        if (!ativoIndex.has(key)) {
          ativoIndex.set(key, { ativo, equipamento });
        }
      }
    }
  }

  const porCategoria: Record<Categoria, number> = {
    CIVIL: 0,
    "CLIMATIZAÇÃO E REFRIGERAÇÃO": 0,
    ELÉTRICA: 0,
    ABASTECIMENTO: 0,
    LIMPEZA: 0,
    "JARDINAGEM E PAISAGISMO": 0,
    OUTROS: 0,
  };
  for (const r of rows) porCategoria[r.categoria]++;

  return {
    rejectedRows,
    rows,
    discartadasSite,
    discartadasVazias,
    alerts,
    warnings,
    ativoIndex,
    porCategoria,
  };
}

export function lookupAtivo(
  index: Map<string, AtivoIndexEntry>,
  predio: string,
  andar: string,
  local: string,
): string {
  const hit = index.get(ativoKey(predio, andar, local));
  if (hit) return hit.ativo || hit.equipamento || "";
  // fallback: só prédio+local
  for (const [k, v] of index) {
    if (k.startsWith(`${norm(predio)}|`) && k.endsWith(`|${norm(local)}`)) {
      return v.ativo || v.equipamento || "";
    }
  }
  return "";
}

export function lookupAtivoEntry(
  index: Map<string, AtivoIndexEntry>,
  predio: string,
  andar: string,
  local: string,
): AtivoIndexEntry | null {
  const hit = index.get(ativoKey(predio, andar, local));
  if (hit) return hit;
  for (const [k, v] of index) {
    if (k.startsWith(`${norm(predio)}|`) && k.endsWith(`|${norm(local)}`)) {
      return v;
    }
  }
  return null;
}

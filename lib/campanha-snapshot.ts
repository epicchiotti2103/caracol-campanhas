import type { Campanha } from "@/types";

/**
 * Snapshot normalizado do CONTEUDO editavel de uma campanha (o que o form
 * manda no PATCH), ignorando updated_at, ids gerados, ordem de insercao e
 * metadados de pausa (data/motivo/registro). Usado no 409 `campanha_alterada`
 * pra decidir se o servidor mudou DE VERDADE desde que o form carregou.
 */

type Snap = Record<string, unknown>;

const CAMPOS: (keyof Campanha)[] = [
  "name",
  "status",
  "inicio",
  "fim",
  "app",
  "af_prt",
  "plataforma",
  "budget",
  "moeda",
  "fluxo",
  "tipo",
  "budget_mode",
  "timezone",
  "external_id",
  "mes_referencia",
  "mmp",
  "parceria_wave",
  "coleta_manual",
  "criativo",
  "obs"
];
const CAMPOS_DATA = new Set<string>(["inicio", "fim", "mes_referencia"]);
const CAMPOS_BOOL = new Set<string>(["parceria_wave", "coleta_manual"]);

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}
function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function dia(v: unknown): string | null {
  const s = str(v);
  return s ? s.slice(0, 10) : null;
}
function cap(c: any): Snap | null {
  if (!c || !c.tipo || c.tipo === "nenhum") return null;
  return {
    tipo: c.tipo,
    unidade: c.unidade || "eventos",
    valor: num(c.valor),
    vigencia_inicio: dia(c.vigencia_inicio),
    vigencia_fim: dia(c.vigencia_fim)
  };
}
function byKey<T>(arr: T[], key: (t: T) => string): T[] {
  return [...arr].sort((a, b) => key(a).localeCompare(key(b)));
}

export function snapshotCampanha(c: Campanha | null | undefined): Snap {
  if (!c) return {};
  const out: Snap = {};
  for (const k of CAMPOS) {
    const v = (c as any)[k];
    out[k] = CAMPOS_DATA.has(k)
      ? dia(v)
      : CAMPOS_BOOL.has(k)
        ? !!v
        : k === "budget"
          ? num(v)
          : str(v);
  }
  out.eventos_pagos = byKey(
    (c.eventos_pagos ?? []).map((e) => ({
      nome: str(e.nome) ?? "",
      target_cpa: num(e.target_cpa),
      budget_monthly: num(e.budget_monthly),
      cap: cap(e.cap)
    })),
    (e) => e.nome.toLowerCase()
  );
  out.apps = byKey(
    (c.apps ?? []).map((a) => ({
      name: str(a.name),
      app_id: str(a.app_id) ?? "",
      platform: str(a.platform),
      p360_enabled: !!a.p360_enabled,
      only_primary_attribution: a.only_primary_attribution !== false,
      budget_monthly: num(a.budget_monthly)
    })),
    (a) => `${a.app_id}|${a.platform}`
  );
  out.publishers = byKey(
    (c.publishers ?? []).map((p) => ({
      key: p.supplier_id ? `sid:${p.supplier_id}` : `nome:${(p.nome ?? "").trim().toLowerCase()}`,
      nome: str(p.nome),
      moeda: p.moeda === "BRL" ? "BRL" : "USD",
      media_sources: byKey(
        (p.media_sources ?? [])
          .filter((ms) => str(ms?.name))
          .map((ms) => ({
            name: str(ms.name) ?? "",
            active: ms.active !== false,
            link_ios: str(ms.link_ios),
            link_android: str(ms.link_android),
            link_view_ios: str(ms.link_view_ios),
            link_view_android: str(ms.link_view_android)
          })),
        (ms) => ms.name.toLowerCase()
      ),
      payouts: byKey(
        (p.payouts ?? [])
          .filter((po) => str(po.evento_nome))
          .map((po) => ({ evento_nome: str(po.evento_nome) ?? "", payout: num(po.payout) })),
        (po) => po.evento_nome.toLowerCase()
      ),
      cap: cap(p.cap),
      caps_por_evento: byKey(
        (p.caps_por_evento ?? [])
          .map((ce) => ({ evento_nome: str(ce.evento_nome) ?? "", cap: cap(ce.cap) }))
          .filter((ce) => ce.evento_nome && ce.cap),
        (ce) => ce.evento_nome.toLowerCase()
      )
    })),
    (p) => p.key
  );
  return out;
}

const LABELS: Record<string, string> = {
  name: "Nome",
  status: "Status",
  inicio: "Inicio",
  fim: "Fim",
  app: "App",
  af_prt: "af_prt",
  plataforma: "Plataforma",
  budget: "Budget",
  moeda: "Moeda",
  fluxo: "Fluxo",
  tipo: "Tipo",
  budget_mode: "Modo de budget",
  timezone: "Timezone",
  external_id: "External ID",
  mes_referencia: "Mes de referencia",
  mmp: "MMP",
  parceria_wave: "Parceria Wave",
  coleta_manual: "Coleta manual",
  criativo: "Criativo",
  obs: "Observacoes",
  eventos_pagos: "Eventos pagos",
  apps: "Apps"
};

const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Lista curta (legivel) do que difere entre o snapshot base (o que o form
 * carregou) e o atual do servidor. [] = mesmo conteudo.
 */
export function diffCampanhas(base: Snap, atual: Snap, meuPayload?: Snap): string[] {
  const out: string[] = [];
  for (const k of Object.keys(LABELS)) {
    if (eq(base[k], atual[k])) continue;
    // Servidor ja tem exatamente o que eu quero gravar (ex: 400 anterior que
    // gravou parte do meu PATCH) -> nao e mudanca de outra pessoa.
    if (meuPayload && eq(meuPayload[k], atual[k])) continue;
    out.push(LABELS[k]);
  }
  type P = { key: string; nome: string | null; media_sources: { name: string; active: boolean }[] } & Snap;
  const bp = (base.publishers as P[] | undefined) ?? [];
  const ap = (atual.publishers as P[] | undefined) ?? [];
  const bMap = new Map(bp.map((p) => [p.key, p]));
  const aMap = new Map(ap.map((p) => [p.key, p]));
  for (const [k, a] of Array.from(aMap.entries())) {
    const b = bMap.get(k);
    const nome = a.nome || "(sem nome)";
    if (!b) {
      out.push(`Publisher "${nome}" adicionado`);
      continue;
    }
    if (eq(a, b)) continue;
    const partes: string[] = [];
    const bMs = new Map(b.media_sources.map((m) => [m.name.toLowerCase(), m]));
    const aMs = new Map(a.media_sources.map((m) => [m.name.toLowerCase(), m]));
    const add = a.media_sources.filter((m) => !bMs.has(m.name.toLowerCase())).map((m) => m.name);
    const rem = b.media_sources.filter((m) => !aMs.has(m.name.toLowerCase())).map((m) => m.name);
    const tog = a.media_sources
      .filter((m) => {
        const o = bMs.get(m.name.toLowerCase());
        return o && o.active !== m.active;
      })
      .map((m) => `${m.name} ${m.active ? "reativado" : "pausado"}`);
    if (add.length) partes.push(`PIDs +${add.join(", ")}`);
    if (rem.length) partes.push(`PIDs -${rem.join(", ")}`);
    if (tog.length) partes.push(tog.join(", "));
    const msLinksMudou =
      !add.length && !rem.length && !tog.length && !eq(a.media_sources, b.media_sources);
    if (msLinksMudou) partes.push("links dos PIDs");
    if (!eq(a.payouts, b.payouts)) partes.push("PO");
    if (!eq(a.cap, b.cap) || !eq(a.caps_por_evento, b.caps_por_evento)) partes.push("cap");
    if (a.moeda !== b.moeda) partes.push("moeda");
    out.push(`Publisher "${nome}": ${partes.join("; ") || "alterado"}`);
  }
  for (const [k, b] of Array.from(bMap.entries())) {
    if (!aMap.has(k)) out.push(`Publisher "${b.nome || "(sem nome)"}" removido`);
  }
  return out;
}

import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, FileDown, RotateCcw } from "lucide-react";
import logo from "@/assets/nutrimilho-logo.png";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "Programação de Milho" },
      {
        name: "description",
        content:
          "Programação semanal de consumo de milho com cálculo automático de germén, canjica e necessidade de compra.",
      },
    ],
  }),
});

type RowKey =
  | "PREGEL"
  | "EXPORTACAO"
  | "MINERACAO"
  | "MERCADO_INTERNO"
  | "NT"
  | "FUBA_VALE"
  | "PRECOZIDO"
  | "CONSUMO_MILHO_OUTROS";

const INPUT_ROWS: { key: RowKey; label: string; hint?: string }[] = [
  { key: "PREGEL", label: "PREGEL", hint: "gera 30% germén" },
  { key: "EXPORTACAO", label: "EXPORTAÇÃO", hint: "gera 30% germén" },
  { key: "MINERACAO", label: "MINERAÇÃO", hint: "gera 30% germén" },
  { key: "MERCADO_INTERNO", label: "MERCADO INTERNO", hint: "gera 30% germén" },
  { key: "NT", label: "NT", hint: "não gera germén" },
  { key: "FUBA_VALE", label: "FUBÁ VALE", hint: "gera 30% germén" },
  { key: "PRECOZIDO", label: "PRECOZIDO", hint: "gera 30% germén" },
  { key: "CONSUMO_MILHO_OUTROS", label: "OUTROS", hint: "gera 30% germén" },
];

const NO_GERMEN_KEYS: RowKey[] = ["NT"];

const DAY_NAMES = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
const DAYS = Array.from({ length: 8 });

type DayStatus = "normal" | "reprocesso" | "manutencao" | "normal_reprocesso" | "parado";
const STATUS_OPTIONS: { value: DayStatus; label: string; bg: string; text: string; pdf: [number, number, number] }[] = [
  { value: "normal", label: "Produção Normal", bg: "bg-[#0a6b35] hover:bg-[#0a6b35]", text: "text-white", pdf: [10, 107, 53] },
  { value: "reprocesso", label: "Reprocesso", bg: "bg-[#b8860b] hover:bg-[#b8860b]", text: "text-white", pdf: [184, 134, 11] },
  { value: "manutencao", label: "Manutenção", bg: "bg-[#991b1b] hover:bg-[#991b1b]", text: "text-white", pdf: [153, 27, 27] },
  { value: "normal_reprocesso", label: "Produção e Reprocesso", bg: "bg-gray-500 hover:bg-gray-500", text: "text-white", pdf: [107, 114, 128] },
  { value: "parado", label: "Parado", bg: "bg-[#dc2626] hover:bg-[#dc2626]", text: "text-white", pdf: [220, 38, 38] },
];
const getStatus = (v: DayStatus) => STATUS_OPTIONS.find((s) => s.value === v)!;

function formatNumber(n: number) {
  if (!isFinite(n)) return "0";
  return new Intl.NumberFormat("pt-BR").format(Math.round(n));
}

function startOfWeekSaturday(d: Date) {
  const date = new Date(d);
  const day = date.getDay(); // 0=Dom..6=Sáb
  const diff = (day + 1) % 7; // dias desde sábado
  date.setDate(date.getDate() - diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function Index() {
  const [startDate, setStartDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [estoqueInicial, setEstoqueInicial] = useState<number>(0);
  const [values, setValues] = useState<Record<RowKey, number[]>>(() => {
    const init = {} as Record<RowKey, number[]>;
    INPUT_ROWS.forEach((r) => (init[r.key] = Array(8).fill(0)));
    return init;
  });

  const [dayStatus, setDayStatus] = useState<DayStatus[]>(() => Array(8).fill("normal"));

  const dates = useMemo(() => {
    return DAYS.map((_, i) => {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [startDate]);

  const setCell = (key: RowKey, idx: number, raw: string) => {
    const num = Number(raw.replace(/\./g, "").replace(",", ".")) || 0;
    setValues((prev) => {
      const next = { ...prev, [key]: [...prev[key]] };
      next[key][idx] = num;
      return next;
    });
  };

  // Cálculos
  const germen = useMemo(() => {
    return DAYS.map((_, i) => {
      let base = 0;
      INPUT_ROWS.forEach((r) => {
        if (!NO_GERMEN_KEYS.includes(r.key)) base += values[r.key][i];
      });
      return Math.round(base * 0.3);
    });
  }, [values]);

  const consumoMilho = useMemo(() => {
    return DAYS.map((_, i) => {
      let total = 0;
      INPUT_ROWS.forEach((r) => (total += values[r.key][i]));
      total += germen[i];
      return total;
    });
  }, [values, germen]);

  const estoque = useMemo(() => {
    const arr: number[] = [];
    let prev = estoqueInicial;
    DAYS.forEach((_, i) => {
      const e = prev - consumoMilho[i];
      arr.push(e);
      prev = e;
    });
    return arr;
  }, [estoqueInicial, consumoMilho]);

  const necessidade = useMemo(
    () => estoque.map((e) => (e < 0 ? -e : 0)),
    [estoque],
  );

  const totalSemana = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

  const exportPDF = () => {
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const periodo = `${dates[0].toLocaleDateString("pt-BR")} a ${dates[7].toLocaleDateString("pt-BR")}`;

    doc.setFontSize(16);
    doc.setTextColor(217, 119, 6);
    doc.text("Programação de Milho - Nutrimilho", 14, 14);
    doc.setFontSize(10);
    doc.setTextColor(80);
    doc.text(`Período: ${periodo}`, 14, 20);
    doc.text(`Estoque inicial: ${formatNumber(estoqueInicial)}`, 14, 25);

    const head = [
      [
        "Produto",
        ...dates.map(
          (d) =>
            `${DAY_NAMES[d.getDay()].slice(0, 3)}\n${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`,
        ),
        "Total",
      ],
    ];

    const body: (string | number)[][] = [];
    INPUT_ROWS.forEach((r) => {
      body.push([
        r.label,
        ...values[r.key].map((v) => formatNumber(v)),
        formatNumber(totalSemana(values[r.key])),
      ]);
    });
    body.push(["GERMÉN (30%)", ...germen.map((v) => formatNumber(v)), formatNumber(totalSemana(germen))]);
    body.push([
      "CONSUMO MILHO",
      ...consumoMilho.map((v) => formatNumber(v)),
      formatNumber(totalSemana(consumoMilho)),
    ]);
    body.push([
      "ESTOQUE MILHO",
      ...estoque.map((v) => formatNumber(v)),
      formatNumber(estoque[estoque.length - 1] ?? 0),
    ]);
    body.push([
      "NECESSIDADE DE COMPRA",
      ...necessidade.map((v) => formatNumber(v)),
      formatNumber(totalSemana(necessidade)),
    ]);

    const inputCount = INPUT_ROWS.length;
    autoTable(doc, {
      head,
      body,
      startY: 30,
      styles: { fontSize: 8, halign: "right", cellPadding: 1.5 },
      headStyles: { fillColor: [217, 119, 6], textColor: 255, halign: "center", fontSize: 8 },
      columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 45 } },
      didParseCell: (data) => {
        if (data.section === "head" && data.column.index >= 1 && data.column.index <= 8) {
          const st = getStatus(dayStatus[data.column.index - 1]);
          data.cell.styles.fillColor = st.pdf;
          data.cell.styles.textColor = 255;
        }
        if (data.section === "body") {
          const r = data.row.index;
          if (r === inputCount) data.cell.styles.fillColor = [254, 243, 199];
          else if (r === inputCount + 1) {
            data.cell.styles.fillColor = [253, 230, 138];
            data.cell.styles.fontStyle = "bold";
          } else if (r === inputCount + 3) {
            data.cell.styles.fillColor = [217, 119, 6];
            data.cell.styles.textColor = 255;
            data.cell.styles.fontStyle = "bold";
          }
        }
      },
    });

    // Legenda no PDF
    const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    doc.setFontSize(9);
    doc.setTextColor(60);
    doc.text("Legenda:", 14, finalY);
    let lx = 30;
    STATUS_OPTIONS.forEach((opt) => {
      doc.setFillColor(opt.pdf[0], opt.pdf[1], opt.pdf[2]);
      doc.rect(lx, finalY - 3.5, 4, 4, "F");
      doc.setTextColor(60);
      doc.text(opt.label, lx + 5.5, finalY);
      lx += doc.getTextWidth(opt.label) + 14;
    });

    doc.save(`programacao-milho-${dates[0].toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background p-3 sm:p-4 md:p-8">
      <div className="mx-auto w-full max-w-[1400px] flex-1 space-y-6">
          <header className="flex flex-col items-start gap-3 border-b border-primary/20 pb-4 md:flex-row md:items-center md:justify-between">
          <img src={logo} alt="Nutrimilho" className="h-12 w-auto sm:h-14" />
          <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row md:items-center md:gap-4">
            <div className="md:text-right">
              <h1 className="text-xl font-bold tracking-tight text-primary sm:text-2xl md:text-3xl">
                Programação de Milho
              </h1>
              <p className="text-sm text-muted-foreground">
                Germén = 30% do consumo total do dia. Apenas <strong>NT</strong> não gera germén.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                onClick={() => {
                  if (!confirm("Tem certeza que deseja limpar toda a programação? Essa ação não pode ser desfeita.")) return;
                  const d = new Date();
                  d.setHours(0, 0, 0, 0);
                  setStartDate(d);
                  setEstoqueInicial(0);
                  const init = {} as Record<RowKey, number[]>;
                  INPUT_ROWS.forEach((r) => (init[r.key] = Array(8).fill(0)));
                  setValues(init);
                  setDayStatus(Array(8).fill("normal"));
                }}
                variant="outline"
                className="w-full gap-2 sm:w-auto"
              >
                <RotateCcw className="h-4 w-4" /> Limpar
              </Button>
              <Button onClick={exportPDF} className="w-full gap-2 sm:w-auto">
                <FileDown className="h-4 w-4" /> Exportar PDF
              </Button>
            </div>
          </div>
        </header>

        <Card className="p-4 md:p-6 space-y-4">
          <div className="flex flex-col flex-wrap items-stretch gap-4 sm:flex-row sm:items-end">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Início da semana
              </label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    const d = new Date(startDate);
                    d.setDate(d.getDate() - 7);
                    setStartDate(d);
                  }}
                  aria-label="Semana anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Input
                  type="date"
                  value={startDate.toISOString().slice(0, 10)}
                  onChange={(e) => {
                    const d = e.target.value ? new Date(e.target.value + "T00:00:00") : new Date();
                    setStartDate(d);
                  }}
                  className="w-full sm:w-44"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    const d = new Date(startDate);
                    d.setDate(d.getDate() + 7);
                    setStartDate(d);
                  }}
                  aria-label="Próxima semana"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Estoque inicial de milho
              </label>
              <Input
                type="text"
                inputMode="numeric"
                value={estoqueInicial === 0 ? "" : formatNumber(estoqueInicial)}
                placeholder="0"
                onChange={(e) => {
                  const num = Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0;
                  setEstoqueInicial(num);
                }}
                className="w-full sm:w-44"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-border">
            <span className="text-xs font-medium text-muted-foreground">Legenda:</span>
            {STATUS_OPTIONS.map((opt) => (
              <div key={opt.value} className="flex items-center gap-2">
                <span className={`inline-block h-4 w-4 rounded ${opt.bg}`} />
                <span className="text-xs font-medium">{opt.label}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-primary text-primary-foreground">
                <th className="sticky left-0 z-10 bg-primary px-3 py-2 text-left font-semibold border border-border min-w-[200px]">
                  Produto
                </th>
                {DAYS.map((_, i) => {
                  const st = getStatus(dayStatus[i]);
                  return (
                    <th
                      key={i}
                      className={`px-2 py-2 text-center font-semibold border border-border min-w-[110px] ${st.bg} ${st.text}`}
                    >
                      <div>{DAY_NAMES[dates[i].getDay()]}</div>
                      <div className="text-xs font-normal opacity-90">
                        {dates[i].toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
                      </div>
                      <select
                        value={dayStatus[i]}
                        onChange={(e) => {
                          const v = e.target.value as DayStatus;
                          setDayStatus((prev) => {
                            const next = [...prev];
                            next[i] = v;
                            return next;
                          });
                        }}
                        className={`mt-1 w-full rounded px-1 py-0.5 text-[10px] font-medium ${st.bg} ${st.text} border border-white/30 cursor-pointer`}
                        title="Status do dia"
                      >
                        {STATUS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value} className="bg-white text-black">
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </th>
                  );
                })}
                <th className="px-3 py-2 text-center font-semibold border border-border min-w-[120px]">
                  Total Semana
                </th>
              </tr>
            </thead>
            <tbody>
              {INPUT_ROWS.map((row) => (
                <tr key={row.key} className="hover:bg-muted/40">
                  <td className="sticky left-0 z-10 bg-card px-3 py-2 font-semibold border border-border">
                    <div>{row.label}</div>
                    {row.hint && (
                      <div className="text-[10px] font-normal text-muted-foreground">
                        {row.hint}
                      </div>
                    )}
                  </td>
                  {DAYS.map((_, i) => (
                    <td key={i} className="border border-border p-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={values[row.key][i] === 0 ? "" : formatNumber(values[row.key][i])}
                        onChange={(e) => setCell(row.key, i, e.target.value)}
                        placeholder="0"
                        className="w-full bg-transparent px-2 py-1 text-right outline-none focus:bg-accent rounded"
                      />
                    </td>
                  ))}
                  <td className="border border-border px-3 py-2 text-right font-medium bg-muted/30">
                    {formatNumber(totalSemana(values[row.key]))}
                  </td>
                </tr>
              ))}

              {/* Germén calculado */}
              <tr className="bg-secondary/60">
                <td className="sticky left-0 z-10 bg-secondary px-3 py-2 font-semibold border border-border">
                  <div>GERMÉN</div>
                  <div className="text-[10px] font-normal text-muted-foreground">
                    30% da canjica (auto)
                  </div>
                </td>
                {germen.map((v, i) => (
                  <td
                    key={i}
                    className="border border-border px-2 py-2 text-right font-medium"
                  >
                    {formatNumber(v)}
                  </td>
                ))}
                <td className="border border-border px-3 py-2 text-right font-semibold">
                  {formatNumber(totalSemana(germen))}
                </td>
              </tr>

              {/* Consumo total de milho */}
              <tr className="bg-primary/10">
                <td className="sticky left-0 z-10 bg-primary/10 px-3 py-2 font-bold border border-border">
                  CONSUMO MILHO
                </td>
                {consumoMilho.map((v, i) => (
                  <td
                    key={i}
                    className="border border-border px-2 py-2 text-right font-bold"
                  >
                    {formatNumber(v)}
                  </td>
                ))}
                <td className="border border-border px-3 py-2 text-right font-bold">
                  {formatNumber(totalSemana(consumoMilho))}
                </td>
              </tr>

              {/* Estoque */}
              <tr>
                <td className="sticky left-0 z-10 bg-card px-3 py-2 font-semibold border border-border">
                  ESTOQUE MILHO
                </td>
                {estoque.map((v, i) => (
                  <td
                    key={i}
                    className={`border border-border px-2 py-2 text-right font-medium ${
                      v < 0 ? "text-destructive" : ""
                    }`}
                  >
                    {formatNumber(v)}
                  </td>
                ))}
                <td className="border border-border px-3 py-2 text-right font-medium bg-muted/30">
                  {formatNumber(estoque[estoque.length - 1] ?? 0)}
                </td>
              </tr>

              {/* Necessidade de compra */}
              <tr className="bg-primary text-primary-foreground">
                <td className="sticky left-0 z-10 bg-primary px-3 py-2 font-bold border border-border">
                  NECESSIDADE DE COMPRA
                </td>
                {necessidade.map((v, i) => (
                  <td
                    key={i}
                    className="border border-border px-2 py-2 text-right font-bold"
                  >
                    {formatNumber(v)}
                  </td>
                ))}
                <td className="border border-border px-3 py-2 text-right font-bold">
                  {formatNumber(totalSemana(necessidade))}
                </td>
              </tr>
            </tbody>
          </table>
        </Card>

        <Card className="p-4 md:p-6 space-y-2 text-sm text-muted-foreground">
          <p className="font-semibold text-foreground">Como os cálculos funcionam</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Germén</strong> = 30% × (soma de todos os produtos do dia, exceto NT).
            </li>
            <li>
              <strong>NT</strong> é o único produto que não gera germén.
            </li>
            <li>
              <strong>Consumo Milho</strong> = soma de todos os produtos do dia + germén.
            </li>
            <li>
              <strong>Estoque</strong> = estoque do dia anterior − consumo milho do dia.
            </li>
            <li>
              <strong>Necessidade de Compra</strong> = quanto falta quando o estoque fica negativo.
            </li>
          </ul>
        </Card>
      </div>

      <footer className="mt-8 border-t border-primary/20 py-4 text-center text-xs text-muted-foreground">
        © 2026 Nutrimilho - (Novaes Tech) | Todos os direitos reservados
      </footer>
    </div>
  );
}

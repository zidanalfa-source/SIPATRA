import { formatDateId, formatNumber } from "./calc.js";
import {
  buildCurveAreaPath,
  buildCurvePolyline,
  buildLoadCurveGeometry,
  formatWeekRangeLabel,
} from "./periodization.js";

const charts = new Map();

function ensureChartJs() {
  if (typeof Chart === "undefined") {
    throw new Error("Chart.js belum termuat. Periksa koneksi internet/CDN.");
  }
}

function getKey(canvas) {
  if (!canvas) return null;
  return canvas.id || canvas;
}

export function destroyTrendChart(canvasOrId = null) {
  if (!canvasOrId) {
    for (const chart of charts.values()) {
      try { chart.destroy(); } catch {}
    }
    charts.clear();
    return;
  }
  const key = typeof canvasOrId === "string" ? canvasOrId : getKey(canvasOrId);
  const existing = charts.get(key);
  if (existing) {
    try { existing.destroy(); } catch {}
    charts.delete(key);
  }
}

function makeGradient(ctx, colorTop, colorBottom) {
  const g = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height || 320);
  g.addColorStop(0, colorTop);
  g.addColorStop(1, colorBottom);
  return g;
}

export function renderTrendChart(canvas, { labels, values, label, unit, direction, band = null, labelFormatter = null }) {
  ensureChartJs();
  if (!canvas) return null;
  destroyTrendChart(canvas);

  const isLowerBetter = direction === "lower_better";
  const line = "#38BDF8";
  const point = "#7DD3FC";
  const grid = "rgba(148,163,184,0.12)";
  const tick = "#94A3B8";

  const ctx = canvas.getContext("2d");
  const bg = makeGradient(ctx, "rgba(56,189,248,0.28)", "rgba(56,189,248,0.01)");
  const bandColor = "rgba(56,189,248,0.16)";

  const datasets = [];
  if (band && Array.isArray(band.min) && Array.isArray(band.max)) {
    datasets.push({
      label: "Rentang maksimum",
      data: band.max,
      borderColor: "transparent",
      backgroundColor: bandColor,
      pointRadius: 0,
      pointHoverRadius: 0,
      borderWidth: 0,
      fill: "+1",
      tension: 0.34,
      order: 3,
    });
    datasets.push({
      label: "Rentang minimum",
      data: band.min,
      borderColor: "transparent",
      backgroundColor: "transparent",
      pointRadius: 0,
      pointHoverRadius: 0,
      borderWidth: 0,
      fill: false,
      tension: 0.34,
      order: 2,
    });
  }
  datasets.push({
    label: label || "Nilai",
    data: values,
    borderColor: line,
    backgroundColor: band ? "rgba(56,189,248,0.10)" : bg,
    pointBackgroundColor: point,
    pointBorderColor: "#0B1120",
    pointBorderWidth: 2,
    pointRadius: 4,
    pointHoverRadius: 6,
    tension: 0.38,
    fill: true,
    borderWidth: 3,
    order: 1,
  });

  const chart = new Chart(canvas, {
    type: "line",
    data: {
      labels: labels.map((d) => (typeof labelFormatter === "function" ? labelFormatter(d) : formatDateId(d))),
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#111827",
          borderColor: "#1E293B",
          borderWidth: 1,
          titleColor: "#F8FAFC",
          bodyColor: "#CBD5E1",
          filter(item) {
            return item.datasetIndex === datasets.length - 1;
          },
          callbacks: {
            label(context) {
              const v = context.parsed.y;
              const dir = isLowerBetter ? " (makin kecil makin baik)" : " (makin besar makin baik)";
              return `${context.dataset.label}: ${formatNumber(v, 2)} ${unit || ""}`.trim() + dir;
            },
            afterBody(context) {
              if (!band) return "";
              const idx = context[0]?.dataIndex;
              if (idx == null) return "";
              const lo = band.min?.[idx];
              const hi = band.max?.[idx];
              if (!Number.isFinite(Number(lo)) || !Number.isFinite(Number(hi))) return "";
              return `Rentang: ${formatNumber(lo, 2)} - ${formatNumber(hi, 2)} ${unit || ""}`.trim();
            },
          },
        },
      },
      scales: {
        x: {
          ticks: { color: tick, maxRotation: 0, autoSkip: true, maxTicksLimit: 14 },
          grid: { color: grid },
          border: { color: "rgba(148,163,184,0.18)" },
        },
        y: {
          ticks: {
            color: tick,
            callback(value) { return formatNumber(value, 2); },
          },
          grid: { color: grid },
          border: { color: "rgba(148,163,184,0.18)" },
        },
      },
    },
  });

  charts.set(getKey(canvas), chart);
  return chart;
}

// Inline SVG load curve for the Annual Plan matrix. Every point sits at the
// horizontal centre of its week column so it lines up with the grid above.
export function renderLoadCurveSvg({ weeks, weekWidth, height = 170 }) {
  const geo = buildLoadCurveGeometry(weeks, weekWidth, { height });
  const { width, points, padding, baseY } = geo;
  if (!width || !points.length) return "";

  const volumeLine = buildCurvePolyline(points, "volumeY");
  const intensityLine = buildCurvePolyline(points, "intensityY");
  const volumeArea = buildCurveAreaPath(points, "volumeY", baseY);
  const intensityArea = buildCurveAreaPath(points, "intensityY", baseY);

  const gridLines = [0, 25, 50, 75, 100].map((value) => {
    const y = padding + (1 - value / 100) * (height - padding * 2);
    return `<line x1="0" y1="${y.toFixed(2)}" x2="${width}" y2="${y.toFixed(2)}" class="plc-grid" />`;
  }).join("");

  const dots = points.map((point) => {
    const week = weeks[point.weekIndex - 1] || {};
    const range = formatWeekRangeLabel(week.start_date, week.end_date);
    return `
      <circle cx="${point.x.toFixed(2)}" cy="${point.volumeY.toFixed(2)}" r="4" class="plc-dot plc-dot-volume">
        <title>M${point.weekIndex} · ${range} · Volume ${point.volume}%</title>
      </circle>
      <circle cx="${point.x.toFixed(2)}" cy="${point.intensityY.toFixed(2)}" r="4" class="plc-dot plc-dot-intensity">
        <title>M${point.weekIndex} · ${range} · Intensitas ${point.intensity}%</title>
      </circle>
    `;
  }).join("");

  const hits = points.map((point) => (
    `<rect x="${(point.x - weekWidth / 2).toFixed(2)}" y="0" width="${weekWidth}" height="${height}" class="plc-hit" data-week-index="${point.weekIndex}" />`
  )).join("");

  return `
    <svg class="period-load-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Kurva volume dan intensitas mingguan">
      <defs>
        <linearGradient id="plcVolumeGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3B82F6" stop-opacity="0.34" />
          <stop offset="100%" stop-color="#3B82F6" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="plcIntensityGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F43F5E" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#F43F5E" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${gridLines}
      <path d="${volumeArea}" fill="url(#plcVolumeGradient)" />
      <path d="${intensityArea}" fill="url(#plcIntensityGradient)" />
      <polyline points="${volumeLine}" class="plc-line plc-line-volume" />
      <polyline points="${intensityLine}" class="plc-line plc-line-intensity" />
      ${dots}
      ${hits}
    </svg>
  `;
}

export function renderEmptyChart(canvas, message = "Belum ada data untuk ditampilkan.") {
  ensureChartJs();
  if (!canvas) return null;
  destroyTrendChart(canvas);
  const chart = new Chart(canvas, {
    type: "line",
    data: { labels: [message], datasets: [{ label: "Data", data: [0], borderColor: "#334155", backgroundColor: "rgba(51,65,85,0.15)", pointRadius: 0, borderWidth: 2 }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        y: { display: false, grid: { display: false } },
        x: { ticks: { color: "#94A3B8" }, grid: { display: false }, border: { display: false } },
      },
    },
  });
  charts.set(getKey(canvas), chart);
  return chart;
}

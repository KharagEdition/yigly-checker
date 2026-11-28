import { useEffect, useRef } from "react";
import {
  CategoryScale,
  Chart,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { cssVar, useTheme, withAlpha } from "../lib/theme";

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Filler);

interface Props {
  /** Names the series for screen readers and the tooltip. */
  label: string;
  labels: string[];
  values: number[];
  format: (v: number) => string;
}

/** One series over time, Yigly blue, hover crosshair + tooltip. A table of the same data sits under it for screen readers. */
export function LineChart({ label, labels, values, format }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { resolved } = useTheme();
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const blue = cssVar("--blue") || "#1155cc";
    const line = cssVar("--line") || "#e3e6ea";
    const mute = cssVar("--mute") || "#5f6670";
    const paper = cssVar("--paper") || "#ffffff";
    const ink = cssVar("--ink") || "#111418";
    const chart = new Chart(canvas, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label,
            data: values,
            borderColor: blue,
            backgroundColor: withAlpha(blue, 0.12),
            borderWidth: 2,
            fill: "origin",
            tension: 0.25,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBorderColor: paper,
            pointHoverBorderWidth: 2,
            pointHoverBackgroundColor: blue,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: paper,
            titleColor: ink,
            bodyColor: ink,
            borderColor: line,
            borderWidth: 1,
            displayColors: false,
            callbacks: { label: (c) => `${label}: ${format(c.parsed.y ?? 0)}` },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: mute, maxRotation: 0, autoSkipPadding: 16 }, border: { color: line } },
          y: { beginAtZero: true, grid: { color: line }, border: { display: false }, ticks: { color: mute, callback: (v) => format(Number(v)) } },
        },
      },
    });
    return () => chart.destroy();
  }, [labels, values, label, format, resolved]);

  return (
    <div>
      <div className="chart-box">
        <canvas ref={ref} role="img" aria-label={`${label} chart`} />
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {labels.map((l, i) => (
            <tr key={l}>
              <th scope="row">{l}</th>
              <td>{format(values[i] ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

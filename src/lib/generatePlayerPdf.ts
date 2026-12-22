import { PlayerProfile } from '@/lib/mock-data';
import { EstadoObjetivo, EvaluacionHistorial, ObjetivoIDP } from '@/types/database';

interface TareaItem {
  id?: string;
  text: string;
  completed?: boolean;
  date?: string;
}

function escapeHtml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSemaforoMeta(estado?: EstadoObjetivo | null) {
  if (estado === 'completado') {
    return {
      label: 'Óptimo',
      color: '#22c55e',
      bg: 'rgba(34, 197, 94, 0.14)',
      border: 'rgba(34, 197, 94, 0.35)',
      text: '#4ade80',
      evalLabel: 'Verde · Avance bueno, programado o mejor',
    };
  }
  if (estado === 'en_desarrollo') {
    return {
      label: 'Optimizar',
      color: '#facc15',
      bg: 'rgba(250, 204, 21, 0.14)',
      border: 'rgba(250, 204, 21, 0.35)',
      text: '#fde047',
      evalLabel: 'Amarillo · Avance muy poco o no esperado',
    };
  }
  return {
    label: 'En proceso',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.35)',
    text: '#f87171',
    evalLabel: 'Rojo · Sin avance o regresión',
  };
}

function parseTareas(raw: string | null | undefined): TareaItem[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseEvaluaciones(raw: string | null | undefined): EvaluacionHistorial[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getLatestEvaluation(obj: ObjetivoIDP): {
  date?: string;
  nota: number;
  semaforo?: EstadoObjetivo;
  feedback?: string;
} | null {
  const history = parseEvaluaciones(obj.historial_evaluaciones);
  if (history.length > 0) {
    const sorted = [...history].sort((a, b) => {
      const ta = a.date ? new Date(a.date).getTime() : 0;
      const tb = b.date ? new Date(b.date).getTime() : 0;
      return tb - ta;
    });
    const latest = sorted[0];
    return {
      date: latest.date,
      nota: Number(latest.nota) || 0,
      semaforo: latest.semaforo,
      feedback: latest.feedback,
    };
  }
  if (obj.nota_evaluacion || obj.feedback_evaluacion) {
    return {
      date: obj.updated_at ? new Date(obj.updated_at).toISOString().split('T')[0] : undefined,
      nota: Number(obj.nota_evaluacion) || 0,
      feedback: obj.feedback_evaluacion || undefined,
    };
  }
  return null;
}

function renderStars(nota: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(nota)));
  return Array.from({ length: 5 }, (_, idx) => {
    const filled = idx < clamped;
    return `<span style="color:${filled ? '#facc15' : '#334155'};font-size:11px;line-height:1;">★</span>`;
  }).join('');
}

function getInitials(nombre: string, apellidos?: string | null): string {
  const parts = `${nombre} ${apellidos || ''}`.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}

function isMobileOrTabletDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isIPadOS = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const isAndroid = /Android/i.test(ua);
  return isIOS || isIPadOS || isAndroid;
}

function buildPlayerPdfHtml(
  player: PlayerProfile,
  options: { includeToolbar: boolean; autoPrint: boolean }
): string {
  const origin = window.location.origin;
  const logoUrl = `${origin}/logo.png`;
  const fullName = `${player.nombre} ${player.apellidos || ''}`.trim();
  const todayFormatted = new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const photoHtml = player.fotografia
    ? `<img src="${escapeHtml(player.fotografia)}" alt="${escapeHtml(fullName)}" class="avatar-img" />`
    : `<div class="avatar-fallback">${escapeHtml(getInitials(player.nombre, player.apellidos))}</div>`;

  const activeObjectives = player.objetivos.filter(
    (obj) => (obj.fase || '').toUpperCase() !== 'TERMINADO'
  );

  const dotsHtml =
    activeObjectives.length > 0
      ? activeObjectives
          .map((obj) => {
            const meta = getSemaforoMeta(obj.estado);
            return `<span class="summary-dot" style="background:${meta.color};"></span>`;
          })
          .join('')
      : `<span class="summary-dot" style="background:#475569;"></span>`;

  const totalObjetivos = activeObjectives.length;
  const isCompactMode = totalObjetivos >= 4;

  const objectivesHtml =
    totalObjetivos === 0
      ? `<div class="empty-state">No hay objetivos activos en curso para este jugador.</div>`
      : activeObjectives
          .map((obj) => {
            const status = getSemaforoMeta(obj.estado);
            const tareas = parseTareas(obj.tareas_desarrollo);
            const completadas = tareas.filter((t) => t.completed).length;
            const totalTareas = tareas.length;
            const pct = totalTareas === 0 ? 0 : Math.round((completadas / totalTareas) * 100);
            const proximasTareas = tareas.filter((t) => !t.completed).slice(0, 2);
            const latestEval = getLatestEvaluation(obj);

            const tasksHtml =
              proximasTareas.length > 0
                ? proximasTareas
                    .map(
                      (t) => `
                  <li class="task-item">
                    <span class="task-bullet"></span>
                    <div class="task-text-wrap">
                      <span class="task-text">${escapeHtml(t.text)}</span>
                      ${t.date ? `<span class="task-date">${escapeHtml(t.date)}</span>` : ''}
                    </div>
                  </li>`
                    )
                    .join('')
                : totalTareas > 0
                ? `<li class="task-empty">Todas las tareas registradas están completadas.</li>`
                : `<li class="task-empty">Sin tareas pendientes registradas.</li>`;

            const evalSemaforo = latestEval?.semaforo ? getSemaforoMeta(latestEval.semaforo) : null;
            const evalHtml = latestEval
              ? `
                <div class="eval-top">
                  <div class="eval-score">
                    <span class="stars">${renderStars(latestEval.nota)}</span>
                    <span class="nota-num">${latestEval.nota}/5</span>
                  </div>
                  ${latestEval.date ? `<span class="eval-date">${escapeHtml(latestEval.date)}</span>` : ''}
                </div>
                ${
                  evalSemaforo
                    ? `<div class="eval-semaforo">
                        <span class="dot-sm" style="background:${evalSemaforo.color};"></span>
                        <span>${escapeHtml(evalSemaforo.evalLabel)}</span>
                      </div>`
                    : ''
                }
                <p class="eval-feedback">${
                  latestEval.feedback
                    ? escapeHtml(latestEval.feedback)
                    : '<em>Sin comentarios adicionales.</em>'
                }</p>
              `
              : `<p class="eval-empty">Sin evaluaciones registradas aún.</p>`;

            return `
              <article class="obj-card">
                <div class="obj-accent" style="background:${status.color};"></div>
                <div class="obj-header">
                  <div class="obj-meta-left">
                    <span class="chip chip-cat">${escapeHtml(obj.categoria)}</span>
                    ${obj.proposito ? `<span class="chip chip-neutral">${escapeHtml(obj.proposito)}</span>` : ''}
                    ${obj.fase ? `<span class="chip chip-sky">${escapeHtml(obj.fase)}</span>` : ''}
                  </div>
                  <span class="status-badge" style="color:${status.text};background:${status.bg};border-color:${status.border};">
                    <span class="dot-sm" style="background:${status.color};"></span>
                    ${escapeHtml(status.label)}
                  </span>
                </div>

                <h3 class="obj-title">${escapeHtml(obj.titulo)}</h3>
                <p class="obj-desc">${
                  obj.descripcion_meta
                    ? escapeHtml(obj.descripcion_meta)
                    : '<em>Sin descripción registrada.</em>'
                }</p>

                <div class="obj-grid">
                  <section class="sub-box">
                    <div class="sub-box-head">
                      <span class="sub-label">PRÓXIMAS TAREAS</span>
                      <span class="sub-count">${completadas}/${totalTareas} (${pct}%)</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill" style="width:${pct}%;"></div>
                    </div>
                    <ul class="task-list">${tasksHtml}</ul>
                  </section>

                  <section class="sub-box">
                    <div class="sub-box-head">
                      <span class="sub-label">ÚLTIMA EVALUACIÓN</span>
                    </div>
                    ${evalHtml}
                  </section>
                </div>
              </article>
            `;
          })
          .join('');

  const toolbarHtml = options.includeToolbar
    ? `
  <div class="toolbar no-print">
    <div class="toolbar-info">
      <div class="toolbar-title">Vista previa PDF · ${escapeHtml(fullName)}</div>
      <div class="toolbar-hint">Toca &quot;Guardar / Imprimir PDF&quot; y elige &quot;Guardar como PDF&quot;.</div>
    </div>
    <div class="toolbar-actions">
      <button type="button" class="btn" onclick="if (window.history.length > 1 && !window.opener) { window.history.back(); } else { window.close(); }">Cerrar</button>
      <button type="button" class="btn btn-primary" onclick="window.print()">Guardar / Imprimir PDF</button>
    </div>
  </div>`
    : '';

  const autoPrintScript = options.autoPrint
    ? `
  <script>
    window.addEventListener('load', function() {
      const imgs = Array.from(document.images);
      const waitImages = imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => {
        img.addEventListener('load', res, { once: true });
        img.addEventListener('error', res, { once: true });
      }));
      Promise.all(waitImages).then(() => {
        setTimeout(() => {
          try { window.print(); } catch (e) {}
        }, 250);
      });
    });
  </script>`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>IDP - ${escapeHtml(fullName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: letter portrait;
      margin: 0;
      background: #0b0f19;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      font-family: "Inter", system-ui, -apple-system, sans-serif;
      background: #0b0f19;
      color: #f8fafc;
      font-size: ${isCompactMode ? '10px' : '11px'};
      line-height: 1.4;
      -webkit-text-size-adjust: 100%;
    }

    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      padding: 10px 16px;
      padding-top: max(10px, env(safe-area-inset-top));
      background: #0f172a;
      border-bottom: 1px solid rgba(56, 189, 248, 0.25);
    }

    .toolbar-info {
      min-width: 0;
    }

    .toolbar-title {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: #f1f5f9;
      text-transform: uppercase;
    }

    .toolbar-hint {
      font-size: 11px;
      color: #94a3b8;
      margin-top: 2px;
    }

    .toolbar-actions {
      display: flex;
      gap: 8px;
      flex-shrink: 0;
    }

    .btn {
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: #131828;
      color: #e2e8f0;
      font-size: 12px;
      font-weight: 700;
      padding: 10px 14px;
      min-height: 40px;
      border-radius: 8px;
      cursor: pointer;
      touch-action: manipulation;
      white-space: nowrap;
    }

    .btn-primary {
      background: #d44063;
      border-color: #d44063;
      color: #ffffff;
    }

    .page {
      width: 100%;
      max-width: 790px;
      margin: 0 auto;
      padding: 18px 20px 14px;
      background: #0b0f19;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      gap: ${isCompactMode ? '10px' : '14px'};
    }

    .brand-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 8px;
      border-bottom: 1px solid rgba(56, 189, 248, 0.25);
    }

    .brand-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .brand-logo {
      width: 30px;
      height: 30px;
      object-fit: contain;
    }

    .brand-name {
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: #f8fafc;
      text-transform: uppercase;
    }

    .brand-sub {
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.12em;
      color: #38bdf8;
      text-transform: uppercase;
    }

    .brand-date {
      text-align: right;
      font-size: 9px;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .brand-date strong {
      display: block;
      color: #e2e8f0;
      font-size: 10px;
      text-transform: capitalize;
      letter-spacing: 0;
      margin-top: 1px;
    }

    .player-header {
      background: linear-gradient(135deg, #131828 0%, #171e33 100%);
      border: 1px solid rgba(56, 189, 248, 0.28);
      border-radius: 14px;
      padding: ${isCompactMode ? '12px 14px' : '14px 16px'};
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .avatar-wrap {
      position: relative;
      flex-shrink: 0;
    }

    .avatar-img,
    .avatar-fallback {
      width: ${isCompactMode ? '64px' : '74px'};
      height: ${isCompactMode ? '64px' : '74px'};
      border-radius: 50%;
      object-fit: cover;
      border: 3px solid rgba(255, 255, 255, 0.12);
      background: #1e293b;
    }

    .avatar-fallback {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 22px;
      font-weight: 800;
      color: #f8fafc;
    }

    .dorsal-badge {
      position: absolute;
      right: -3px;
      bottom: -3px;
      background: #b92445;
      color: #ffffff;
      font-size: 10px;
      font-weight: 800;
      min-width: 24px;
      height: 24px;
      padding: 0 5px;
      border-radius: 999px;
      border: 2px solid #131828;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .player-info {
      flex: 1;
      min-width: 0;
    }

    .player-title-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .player-name {
      font-size: ${isCompactMode ? '18px' : '21px'};
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: -0.01em;
      color: #ffffff;
      line-height: 1.1;
    }

    .dots-row {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .summary-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      display: inline-block;
      flex-shrink: 0;
      box-shadow: none !important;
    }

    .player-team {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #94a3b8;
      margin: 2px 0 8px;
    }

    .chips-group {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 3px 7px;
      border-radius: 6px;
      border: 1px solid transparent;
    }

    .chip-primary {
      background: rgba(212, 64, 99, 0.16);
      color: #f48ca3;
      border-color: rgba(212, 64, 99, 0.35);
    }

    .chip-indigo {
      background: rgba(99, 102, 241, 0.16);
      color: #a5b4fc;
      border-color: rgba(99, 102, 241, 0.35);
    }

    .chip-neutral {
      background: rgba(255, 255, 255, 0.06);
      color: #cbd5e1;
      border-color: rgba(148, 163, 184, 0.22);
    }

    .chip-cat {
      background: rgba(212, 64, 99, 0.14);
      color: #f48ca3;
      border-color: rgba(212, 64, 99, 0.28);
    }

    .chip-sky {
      background: rgba(56, 189, 248, 0.12);
      color: #7dd3fc;
      border-color: rgba(56, 189, 248, 0.28);
    }

    .section-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 4px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
      padding-bottom: 5px;
      margin-bottom: 2px;
    }

    .section-heading h2 {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #cbd5e1;
    }

    .section-heading span {
      font-size: 9px;
      color: #64748b;
      font-weight: 600;
    }

    .objectives-list {
      display: flex;
      flex-direction: column;
      gap: ${isCompactMode ? '8px' : '11px'};
    }

    .obj-card {
      position: relative;
      background: #131828;
      border: 1px solid rgba(56, 189, 248, 0.22);
      border-radius: 12px;
      padding: ${isCompactMode ? '10px 12px 10px 16px' : '12px 14px 12px 18px'};
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .obj-accent {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 4px;
    }

    .obj-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 5px;
    }

    .obj-meta-left {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }

    .status-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid;
      white-space: nowrap;
    }

    .dot-sm {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      display: inline-block;
      flex-shrink: 0;
    }

    .obj-title {
      font-size: ${isCompactMode ? '12px' : '13px'};
      font-weight: 800;
      text-transform: uppercase;
      color: #ffffff;
      margin-bottom: 3px;
      line-height: 1.25;
    }

    .obj-desc {
      font-size: ${isCompactMode ? '9.5px' : '10.5px'};
      color: #cbd5e1;
      margin-bottom: ${isCompactMode ? '7px' : '9px'};
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .obj-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .sub-box {
      background: #0b0f19;
      border: 1px solid rgba(148, 163, 184, 0.16);
      border-radius: 8px;
      padding: 7px 9px;
    }

    .sub-box-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 5px;
    }

    .sub-label {
      font-size: 8.5px;
      font-weight: 800;
      letter-spacing: 0.09em;
      color: #38bdf8;
      text-transform: uppercase;
    }

    .sub-count {
      font-size: 8.5px;
      font-weight: 700;
      color: #94a3b8;
    }

    .progress-track {
      height: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
      overflow: hidden;
      margin-bottom: 6px;
    }

    .progress-fill {
      height: 100%;
      background: #d44063;
      border-radius: 999px;
    }

    .task-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .task-item {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      font-size: 9.5px;
      color: #e2e8f0;
    }

    .task-bullet {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #d44063;
      margin-top: 4px;
      flex-shrink: 0;
    }

    .task-text-wrap {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }

    .task-text {
      line-height: 1.3;
    }

    .task-date {
      font-size: 8px;
      color: #64748b;
    }

    .task-empty,
    .eval-empty {
      font-size: 9.5px;
      color: #64748b;
      font-style: italic;
    }

    .eval-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
    }

    .eval-score {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .nota-num {
      font-size: 10px;
      font-weight: 800;
      color: #f8fafc;
    }

    .eval-date {
      font-size: 8.5px;
      font-weight: 600;
      color: #94a3b8;
    }

    .eval-semaforo {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 8.5px;
      font-weight: 700;
      color: #e2e8f0;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(148, 163, 184, 0.16);
      border-radius: 6px;
      padding: 2px 6px;
      margin-bottom: 5px;
      max-width: 100%;
    }

    .eval-feedback {
      font-size: 9.5px;
      color: #cbd5e1;
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .empty-state {
      text-align: center;
      padding: 28px;
      border: 1px dashed rgba(148, 163, 184, 0.3);
      border-radius: 12px;
      color: #94a3b8;
    }

    .footer {
      margin-top: auto;
      padding-top: 8px;
      border-top: 1px solid rgba(148, 163, 184, 0.18);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 8.5px;
      color: #64748b;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .footer strong {
      color: #d44063;
    }

    /* Vista previa cómoda en celular y tablet (sin afectar el PDF impreso) */
    @media screen and (max-width: 600px) {
      .toolbar-actions {
        width: 100%;
      }
      .toolbar-actions .btn {
        flex: 1;
        text-align: center;
      }
      .page {
        padding: 14px 12px 24px;
      }
      .obj-grid {
        grid-template-columns: 1fr;
      }
    }

    @media screen and (max-width: 480px) {
      .player-header {
        flex-direction: column;
        text-align: center;
        padding: 14px 12px;
      }
      .player-title-row,
      .chips-group {
        justify-content: center;
      }
      .brand-bar {
        flex-direction: column;
        align-items: flex-start;
      }
      .brand-date {
        text-align: left;
      }
    }

    @media print {
      .no-print {
        display: none !important;
      }
      html, body {
        width: 100% !important;
        height: 100% !important;
        background: #0b0f19 !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      .page {
        max-width: none !important;
        width: 100% !important;
        min-height: 100vh !important;
        padding: 10mm 11mm 9mm !important;
        margin: 0 !important;
        background: #0b0f19 !important;
      }
      .obj-grid {
        grid-template-columns: 1fr 1fr !important;
      }
    }
  </style>
</head>
<body>
  ${toolbarHtml}

  <main class="page">
    <header class="brand-bar">
      <div class="brand-left">
        <img src="${escapeHtml(logoUrl)}" alt="Mineros" class="brand-logo" onerror="this.style.display='none'" />
        <div>
          <div class="brand-name">IDP Mineros</div>
          <div class="brand-sub">Plan de Desarrollo Individual</div>
        </div>
      </div>
      <div class="brand-date">
        Fecha de emisión
        <strong>${escapeHtml(todayFormatted)}</strong>
      </div>
    </header>

    <section class="player-header">
      <div class="avatar-wrap">
        ${photoHtml}
        ${player.plantilla.dorsal ? `<div class="dorsal-badge">${escapeHtml(player.plantilla.dorsal)}</div>` : ''}
      </div>
      <div class="player-info">
        <div class="player-title-row">
          <h1 class="player-name">${escapeHtml(fullName)}</h1>
          <div class="dots-row">${dotsHtml}</div>
        </div>
        <div class="player-team">${escapeHtml(player.plantilla.equipo || 'Sin equipo asignado')}</div>
        <div class="chips-group">
          <span class="chip chip-primary">${escapeHtml(player.plantilla.posicion || player.plantilla.demarcacion || '-')}</span>
          ${
            player.plantilla.rol_funcional_primario
              ? `<span class="chip chip-indigo">1º Rol: ${escapeHtml(player.plantilla.rol_funcional_primario)}</span>`
              : ''
          }
          ${
            player.plantilla.rol_funcional_secundario
              ? `<span class="chip chip-neutral">2º Rol: ${escapeHtml(player.plantilla.rol_funcional_secundario)}</span>`
              : ''
          }
          ${
            player.plantilla.categoria
              ? `<span class="chip chip-neutral">Cat: ${escapeHtml(player.plantilla.categoria)}</span>`
              : ''
          }
          ${
            player.plantilla.pierna_habil
              ? `<span class="chip chip-neutral">Pie: ${escapeHtml(player.plantilla.pierna_habil)}</span>`
              : ''
          }
          ${
            player.plantilla.altura_cm
              ? `<span class="chip chip-neutral">${escapeHtml(player.plantilla.altura_cm)} cm</span>`
              : ''
          }
          ${
            player.plantilla.peso_kg
              ? `<span class="chip chip-neutral">${escapeHtml(player.plantilla.peso_kg)} kg</span>`
              : ''
          }
        </div>
      </div>
    </section>

    <div class="section-heading">
      <h2>Objetivos Individuales (${totalObjetivos})</h2>
      <span>Resumen de descripción, 2 próximas tareas y última evaluación</span>
    </div>

    <section class="objectives-list">
      ${objectivesHtml}
    </section>

    <footer class="footer">
      <span><strong>IDP Mineros</strong> · Reporte Técnico Individual</span>
      <span>Documento generado el ${escapeHtml(todayFormatted)}</span>
    </footer>
  </main>
  ${autoPrintScript}
</body>
</html>`;
}

function openInlinePdfOverlay(player: PlayerProfile): void {
  const existing = document.getElementById('idp-pdf-overlay');
  if (existing) existing.remove();

  const fullName = `${player.nombre} ${player.apellidos || ''}`.trim();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const overlay = document.createElement('div');
  overlay.id = 'idp-pdf-overlay';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;background:#0b0f19;';

  const bar = document.createElement('div');
  bar.style.cssText =
    'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;padding-top:max(10px,env(safe-area-inset-top));background:#0f172a;border-bottom:1px solid rgba(56,189,248,0.28);flex-shrink:0;';

  const info = document.createElement('div');
  info.style.cssText = 'min-width:0;';
  info.innerHTML = `
    <div style="font-family:Inter,system-ui,sans-serif;font-size:12px;font-weight:700;color:#f1f5f9;text-transform:uppercase;letter-spacing:0.04em;">Vista previa PDF · ${escapeHtml(fullName)}</div>
    <div style="font-family:Inter,system-ui,sans-serif;font-size:11px;color:#94a3b8;margin-top:2px;">Toca &quot;Guardar / Imprimir PDF&quot; y elige &quot;Guardar como PDF&quot;.</div>
  `;

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;flex:1 1 auto;justify-content:flex-end;';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = 'Cerrar';
  closeBtn.style.cssText =
    'border:1px solid rgba(148,163,184,0.35);background:#131828;color:#e2e8f0;font-family:Inter,system-ui,sans-serif;font-size:12px;font-weight:700;padding:10px 14px;min-height:42px;border-radius:8px;cursor:pointer;touch-action:manipulation;';

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.textContent = 'Guardar / Imprimir PDF';
  printBtn.style.cssText =
    'border:1px solid #d44063;background:#d44063;color:#ffffff;font-family:Inter,system-ui,sans-serif;font-size:12px;font-weight:700;padding:10px 14px;min-height:42px;border-radius:8px;cursor:pointer;touch-action:manipulation;';

  const iframe = document.createElement('iframe');
  iframe.title = `PDF ${fullName}`;
  iframe.style.cssText =
    'flex:1;width:100%;border:0;background:#0b0f19;-webkit-overflow-scrolling:touch;';
  iframe.srcdoc = buildPlayerPdfHtml(player, { includeToolbar: false, autoPrint: false });

  closeBtn.onclick = () => {
    document.body.style.overflow = prevOverflow;
    overlay.remove();
  };

  printBtn.onclick = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      alert('No se pudo abrir el diálogo de impresión en este navegador. Intenta abrir la página en Safari o Chrome.');
    }
  };

  actions.appendChild(closeBtn);
  actions.appendChild(printBtn);
  bar.appendChild(info);
  bar.appendChild(actions);
  overlay.appendChild(bar);
  overlay.appendChild(iframe);
  document.body.appendChild(overlay);
}

export function generatePlayerPdf(player: PlayerProfile): void {
  const isTouchDevice = isMobileOrTabletDevice();

  // Intentamos abrir nueva pestaña sin dimensiones fijas (mejor compatibilidad móvil/tablet)
  let printWindow: Window | null = null;
  try {
    printWindow = window.open('', '_blank');
  } catch {
    printWindow = null;
  }

  // Fallback automático si el navegador móvil/tablet bloquea popups (ej. iOS Safari / WebView)
  if (!printWindow) {
    openInlinePdfOverlay(player);
    return;
  }

  try {
    const html = buildPlayerPdfHtml(player, {
      includeToolbar: true,
      autoPrint: !isTouchDevice,
    });
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  } catch {
    try {
      printWindow.close();
    } catch {
      // ignorar
    }
    openInlinePdfOverlay(player);
  }
}

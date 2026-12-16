// ============================================================
// MOBILE.JS — Simplified mobile controller for BRMP
// Reuses engine.js + data.js (the single source of truth that
// mirrors the REV05 Excel). This file ONLY collects inputs in a
// mobile-friendly way and renders results — it never re-implements
// any calculation formula.
// ============================================================

const M = {
    step: 1,
    maxStepReached: 1,
    blade: '',
    region: 'Middle',
    length: null,     // mm  (spanwise, = |rend - rstart|)
    width: null,      // mm  (chordwise, = |x2 - x1|)
    days: 5,
    daysManual: false,   // true quando o usuário ajusta a duração à mão
    isExternal: false, // internal repair by default; external adds a painting day
    // Esquema de pintura: base (cor única) + faixa opcional. Padrão = o que o
    // app emitia fixo antes de a escolha existir (cinza + faixa vermelha).
    paint: { base: 'RAL7035', stripe: 'RAL3020' },
    estimatedDays: null,
    so: '',
    cir: '',
    title: '',
    docRef: null,     // selected BLADE_DOCUMENT_REFERENCES entry (optional)
    layers: [],       // [{ layerName, materialType, gsm }]
    steps: {          // sensible defaults mirroring desktop
        Cleaning: 0, Grinding: 1, Bonding: 1, Bonding7818: 0, Lamination: 0,
        HLU: 1, Infusion: 1, Weighing: 0, Painting: 1, LEP: 0,
    },
    lastBOM: null,
    editedBOM: null,
    editMode: false,
};

// Steps that commonly need a quantity > 1 (show a stepper when ON).
const QTY_STEPS = ['Lamination', 'HLU', 'Infusion', 'Weighing', 'Bonding', 'Bonding7818', 'Painting', 'LEP', 'Cleaning', 'Grinding'];
const STEP_LABELS = {
    Cleaning: 'Cleaning', Grinding: 'Grinding',
    // Dois adesivos, duas etapas: cada uma puxa o seu cartucho.
    Bonding: 'Bonding (SikaPower 1200)', Bonding7818: 'Bonding (SikaForce 7818)',
    Lamination: 'Lamination', HLU: 'HLU', Infusion: 'Infusion',
    Weighing: 'Weighing', Painting: 'Painting', LEP: 'LEP',
};
const STEP_ORDER = ['Cleaning', 'Grinding', 'Bonding', 'Bonding7818', 'Lamination', 'HLU', 'Infusion', 'Weighing', 'Painting', 'LEP'];
const STEP_LABEL_NAMES = ['Damage', 'Layers', 'Repair steps', 'Bill of materials'];

// ============================================================
// NAVIGATION
// ============================================================
function startApp() {
    document.getElementById('m-landing').classList.add('hidden');
    document.getElementById('m-app').classList.remove('hidden');
    goStep(1);
}

function goHome() {
    if (confirm('Return to start? All entered data will be cleared.')) {
        location.reload();
    }
}

function goStep(n) {
    // Forward-validation gates
    if (n >= 2 && !validateStep1(true)) return;
    if (n >= 3 && M.layers.length === 0) { toast('Add at least one layer first.', 'err'); return; }
    if (n >= 4) { if (!doCalculate()) return; }

    const from = M.step;
    M.step = n;
    M.maxStepReached = Math.max(M.maxStepReached, n);

    ['s1', 's2', 's3', 's4'].forEach((id, i) => {
        document.getElementById(id).classList.toggle('hidden', (i + 1) !== n);
    });
    renderProgress();
    renderActionBar();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (n === 2) { renderLayers(); if (from === 1) warnCarriedInputs(); }
    if (n === 3) renderSteps();
    if (n === 4) { renderResults(); updateEditButtons(); }
}

function renderProgress() {
    const bars = document.querySelectorAll('.m-progress-bars .pbar');
    bars.forEach((b, i) => {
        b.classList.remove('done', 'active');
        if (i + 1 < M.step) b.classList.add('done');
        else if (i + 1 === M.step) b.classList.add('active');
    });
    document.getElementById('m-step-name').textContent = STEP_LABEL_NAMES[M.step - 1];
    document.getElementById('m-step-count').textContent = `Step ${M.step} of 4`;
}

// ============================================================
// STEP 1 — DAMAGE
// ============================================================
function renderStep1() {
    // blade select
    const sel = document.getElementById('m-blade');
    sel.innerHTML = '<option value="">Select blade model…</option>' +
        BLADE_MODELS.map(m => `<option value="${m}"${M.blade === m ? ' selected' : ''}>${m}</option>`).join('');
    // region segmented
    renderRegionSeg();
    // numeric fields
    document.getElementById('m-length').value = M.length ?? '';
    document.getElementById('m-width').value = M.width ?? '';
    renderDays();
    document.getElementById('m-so').value = M.so;
    document.getElementById('m-cir').value = M.cir;
    const t = document.getElementById('m-title'); if (t) t.value = M.title;
    renderDocRefSelect();
}

function renderDocRefSelect() {
    const sel = document.getElementById('m-docref');
    if (!sel || typeof BLADE_DOCUMENT_REFERENCES === 'undefined') return;
    const cur = M.docRef ? M.docRef.version : '';
    sel.innerHTML = '<option value="">None</option>' +
        BLADE_DOCUMENT_REFERENCES.map(d => `<option value="${d.version}"${cur === d.version ? ' selected' : ''}>${d.version}</option>`).join('');
    renderDocRefDetail();
}
function onDocRefChange(version) {
    M.docRef = version ? BLADE_DOCUMENT_REFERENCES.find(d => d.version === version) || null : null;
    renderDocRefDetail();
}
function renderDocRefDetail() {
    const wrap = document.getElementById('m-docref-detail');
    if (!wrap) return;
    if (!M.docRef) { wrap.innerHTML = ''; return; }
    const d = M.docRef;
    const rowsDef = [
        ['Blade Final', d.final], ['Blade Finish', d.finish], ['Blade Bonding', d.bonding],
        ['Blade Assembled', d.assembled], ['Shell Layup WW', d.shellWW], ['Shell Layup LW', d.shellLW], ['Web', d.web],
    ];
    wrap.innerHTML = `<div class="doc-ref-grid">` +
        rowsDef.map(([k, v]) => `<div class="dr"><span class="k">${k}</span><span class="v">${v || '—'}</span></div>`).join('') +
        `</div>`;
}

function renderRegionSeg() {
    const wrap = document.getElementById('m-region');
    wrap.innerHTML = BLADE_REGIONS.map(r =>
        `<div class="seg${M.region === r ? ' active' : ''}" onclick="setRegion('${r}')">${r}</div>`
    ).join('');
}
function setRegion(r) { M.region = r; renderRegionSeg(); }

function onBladeChange(v) {
    if (M.blade && v !== M.blade && M.layers.length) {
        // Blade changed after layers were defined → clear (materials differ per blade)
        M.layers = [];
        toast('Blade changed — layers reset.', 'err');
    }
    M.blade = v;
}

// Mexer no stepper marca a duração como manual: a partir daí ela para de
// seguir a estimativa do motor (out/2026 — o relatório passou a ter uma linha
// só de duração, e ela precisa ser ajustável antes do download).
function changeDays(delta) {
    M.days = Math.max(1, Math.min(60, M.days + delta));
    M.daysManual = true;
    renderDays();
}

/** Mostra a duração efetiva no stepper e explica de onde ela veio. */
function renderDays() {
    const dv = document.getElementById('m-days-val');
    if (dv) dv.textContent = M.days;
    const src = document.getElementById('m-days-source');
    if (src) {
        src.textContent = M.daysManual
            ? `Set manually.${M.estimatedDays ? ` Calculated from the layup: ${M.estimatedDays} day${M.estimatedDays > 1 ? 's' : ''}.` : ''}`
            : 'Calculated from the layup — change it if the job needs another duration.';
    }
    const note = document.getElementById('m-days-estimate-note');
    if (note) {
        note.textContent = M.daysManual
            ? `Using ${M.days} day${M.days > 1 ? 's' : ''} — set manually, not the calculated value.`
            : '';
    }
    const reset = document.getElementById('m-days-reset');
    if (reset) reset.style.display = M.daysManual ? 'flex' : 'none';
}

function captureStep1() {
    M.length = parseFloat(document.getElementById('m-length').value);
    M.width = parseFloat(document.getElementById('m-width').value);
    M.so = document.getElementById('m-so').value.trim();
    M.cir = document.getElementById('m-cir').value.trim();
    const t = document.getElementById('m-title'); if (t) M.title = t.value.trim();
}

function validateStep1(showMsg) {
    captureStep1();
    if (!M.blade) { if (showMsg) toast('Select a blade model.', 'err'); return false; }
    if (!(M.length > 0)) { if (showMsg) toast('Enter a valid damage length (> 0).', 'err'); return false; }
    if (!(M.width > 0)) { if (showMsg) toast('Enter a valid damage width (> 0).', 'err'); return false; }
    return true;
}

// ============================================================
// STEP 2 — LAYERS
// ============================================================
function renderLayers() {
    const wrap = document.getElementById('m-layers-list');
    if (M.layers.length === 0) {
        wrap.innerHTML = `<div style="text-align:center;color:var(--text-faint);padding:24px 0;font-size:0.85rem">No layers yet. Tap “Add layer” to build the lamination stack.</div>`;
    } else {
        wrap.innerHTML = M.layers.map((l, i) => {
            const ov = overlapFor(l);
            const ovTxt = ov ? `overlap ${ov.span}/${ov.chord} mm` : 'no overlap data';
            const gsm = l.gsm ? `${l.gsm} g/m²` : 'panel';
            // CORE/SPL/CFM50/BALSA não são laminados: não levam a caixa.
            const isPly = !['CORE', 'SPL', 'CFM50', 'BALSA'].includes(l.materialType);
            const inf = isPly ? `
                    <button class="l-inf${l.infusion ? ' on' : ''}" onclick="toggleLayerInfusion(${i})"
                            aria-pressed="${!!l.infusion}" title="Mark this ply as laminated by infusion">
                        <i class="bi ${l.infusion ? 'bi-check-square-fill' : 'bi-square'}"></i> Infusion
                    </button>` : '';
            return `
            <div class="m-layer">
                <div class="l-num">${i + 1}</div>
                <div class="l-info" onclick="openLayerSheet(${i})" style="cursor:pointer" title="Tap to replace this layer's material">
                    <div class="l-name">${labelFor(l)} <i class="bi bi-arrow-repeat" style="font-size:0.72rem;color:var(--text-faint)"></i></div>
                    <div class="l-sub">${gsm} · ${ovTxt}</div>
                    ${inf}
                </div>
                <div class="l-actions">
                    <button class="l-act" onclick="moveLayer(${i},-1)" ${i === 0 ? 'disabled' : ''} aria-label="Move up"><i class="bi bi-chevron-up"></i></button>
                    <button class="l-act" onclick="moveLayer(${i},1)" ${i === M.layers.length - 1 ? 'disabled' : ''} aria-label="Move down"><i class="bi bi-chevron-down"></i></button>
                    <button class="l-act del" onclick="removeLayer(${i})" aria-label="Remove"><i class="bi bi-trash3"></i></button>
                </div>
            </div>`;
        }).join('');
    }
    renderInfusionSummary();
    renderRefFabrics();
}

// Marca/desmarca uma tela como laminada por infusão.
function toggleLayerInfusion(i) {
    const l = M.layers[i];
    if (!l) return;
    l.infusion = !l.infusion;
    renderLayers();
}

// Resumo de quantas telas vão por infusão — é o que decide qual resina molha
// cada parte da pilha (out/2026).
function renderInfusionSummary() {
    const el = document.getElementById('m-infusion-summary');
    if (!el) return;
    const plies = M.layers.filter(l => l.materialType && !['CORE', 'SPL', 'CFM50', 'BALSA'].includes(l.materialType));
    if (plies.length === 0) { el.innerHTML = ''; return; }
    const n = plies.filter(l => l.infusion).length;
    const txt = n === 0
        ? `No ply marked for infusion — all ${plies.length} will use hand lay-up resin (AMPREG 30).`
        : `${n} of ${plies.length} plies by infusion (PRIME 37); the other ${plies.length - n} by hand lay-up (AMPREG 30).`;
    el.innerHTML = `<div class="m-info-box"><i class="bi bi-droplet-half"></i><span>${txt}</span></div>`;
}

function labelFor(l) {
    const allowed = BLADE_MATERIAL_MAP[M.blade] || [];
    const found = allowed.find(m => m.materialType === l.materialType && String(m.gsm) === String(l.gsm));
    const base = found ? found.label : (l.materialType + (l.gsm ? ' ' + l.gsm : ''));
    const alias = (typeof fabricAlias === 'function') ? fabricAlias(l.materialType, l.gsm) : '';
    return alias ? `${base} · ${alias}` : base;
}

// Subtítulo da opção de material. O campo de variante guarda o gsm dos tecidos
// e o grade dos cores (PET/PVC) — só o número leva "g/m²".
// Marca no seletor o material que não tem número de item e vai virar outro.
function subHint(m) {
    const sub = (typeof fabricSubstitutionFor === 'function') ? fabricSubstitutionFor(m.materialType, m.gsm) : null;
    return sub ? ` \u00b7 no item no. \u2192 ${sub.summary}` : '';
}

function gsmLabel(gsm) {
    const v = String(gsm || '');
    if (!v) return 'core / panel';
    return isNaN(v) ? v : v + ' g/m²';
}

function overlapFor(l) {
    let key;
    if (['CORE', 'SPL', 'CFM50', 'BALSA'].includes(l.materialType)) key = l.materialType;
    else key = l.materialType + (l.gsm || '');
    return STANDARD_OVERLAPS[key] || null;
}

function renderRefFabrics() {
    const wrap = document.getElementById('m-ref-fabrics');
    const refs = (typeof BLADE_REFERENCE_FABRICS !== 'undefined') && BLADE_REFERENCE_FABRICS[M.blade];
    if (!refs || refs.length === 0) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = `
        <div class="m-ref-note">
            <div class="rn-title"><i class="bi bi-bookmark-check"></i> Reference only (not yet calculable — REV06)</div>
            <ul>${refs.map(f => `<li>${f.label} <span style="opacity:0.7">— SAP not assigned</span></li>`).join('')}</ul>
        </div>`;
}

let _layerQty = 1;      // how many copies the layer sheet adds per tap (1-20)
let _replaceIdx = null; // when set, the sheet REPLACES that layer's material in place

// Sem argumento: adicionar camadas. Com índice: trocar o material da camada
// naquela posição — evita apagar/recriar e re-subir a pilha quando o layup é
// quase igual a um anterior.
function openLayerSheet(replaceIdx) {
    if (!M.blade) { toast('Select a blade model first.', 'err'); return; }
    _layerQty = 1;
    _replaceIdx = (typeof replaceIdx === 'number') ? replaceIdx : null;
    const allowed = BLADE_MATERIAL_MAP[M.blade] || [];
    const opts = allowed.map((m, i) => {
        const alias = (typeof fabricAlias === 'function') ? fabricAlias(m.materialType, m.gsm) : '';
        return `
        <div class="mat-opt" onclick="addLayer(${i})">
            <div>
                <div class="mo-name">${m.label}${alias ? ` <span class="mo-alias">${alias}</span>` : ''}</div>
                <div class="mo-gsm">${gsmLabel(m.gsm)}${subHint(m)}</div>
            </div>
            <i class="bi bi-plus-circle" style="color:var(--vestas-blue);font-size:1.2rem"></i>
        </div>`;
    }).join('');
    const sheet = document.createElement('div');
    sheet.className = 'm-sheet-backdrop';
    sheet.id = 'm-layer-sheet';
    sheet.onclick = (e) => { if (e.target === sheet) closeLayerSheet(); };
    sheet.innerHTML = `
        <div class="m-sheet">
            <h3>${_replaceIdx !== null ? `Replace layer ${_replaceIdx + 1}` : `Add layer — ${M.blade}`}</h3>
            <div class="sheet-sub">${_replaceIdx !== null
                ? `Pick the new material — the layer keeps position ${_replaceIdx + 1} in the stack.`
                : 'Materials filtered for this blade model (REV05).'}</div>
            <div class="m-row-between" style="margin:4px 0 10px;padding:8px 10px;background:#f1f5f9;border-radius:10px${_replaceIdx !== null ? ';display:none' : ''}">
                <span style="font-size:0.84rem;font-weight:600">Quantity <span class="hint">(layers per tap)</span></span>
                <div class="m-stepper">
                    <button class="s-btn" onclick="changeLayerQty(-1)" aria-label="decrease">−</button>
                    <span class="s-val" id="m-layer-qty">1</span>
                    <button class="s-btn" onclick="changeLayerQty(1)" aria-label="increase">+</button>
                </div>
            </div>
            ${opts}
            <button class="sheet-cancel" onclick="closeLayerSheet()">Cancel</button>
        </div>`;
    document.body.appendChild(sheet);
}
function changeLayerQty(delta) {
    _layerQty = Math.max(1, Math.min(20, _layerQty + delta));
    const el = document.getElementById('m-layer-qty');
    if (el) el.textContent = _layerQty;
}
function closeLayerSheet() {
    const s = document.getElementById('m-layer-sheet');
    if (s) s.remove();
}
function addLayer(allowedIdx) {
    const allowed = BLADE_MATERIAL_MAP[M.blade] || [];
    const m = allowed[allowedIdx];
    if (!m) return;
    // Material sem número de item (UD 1140, depois do phase-out out/2026):
    // avisa e, se o usuário confirmar, entram as telas da substituição.
    const sub = (typeof fabricSubstitutionFor === 'function') ? fabricSubstitutionFor(m.materialType, m.gsm) : null;
    let picks = [{ materialType: m.materialType, gsm: m.gsm }];
    if (sub) {
        if (!confirm(sub.message)) { _replaceIdx = null; closeLayerSheet(); return; }
        picks = sub.replaceWith.map(x => ({ materialType: x.materialType, gsm: x.gsm }));
    }
    // Toda camada nova nasce com o método definido (false = laminação manual).
    // É a presença desse booleano que faz o cálculo usar a marcação da pilha
    // em vez da proporção dos ciclos de vácuo.
    picks = picks.map(p => ({ ...p, infusion: false }));
    const what = sub ? sub.summary : m.label;
    if (_replaceIdx !== null) {
        const at = _replaceIdx;
        const layer = M.layers[at];
        if (layer) {
            // Mantém posição, nome e overrides de geometria (posições absolutas
            // que o usuário escolheu); só o material muda.
            layer.materialType = picks[0].materialType;
            layer.gsm = picks[0].gsm;
            if (typeof layer.infusion !== 'boolean') layer.infusion = false;
            // Substituição com mais de uma tela: as demais entram logo abaixo,
            // sem overrides (a geometria herdada era da camada trocada).
            if (picks.length > 1) {
                M.layers.splice(at + 1, 0, ...picks.slice(1).map((p, i) => ({
                    layerName: `${layer.layerName || `Layer ${at + 1}`} (${i + 2})`,
                    materialType: p.materialType, gsm: p.gsm, infusion: !!p.infusion,
                })));
            }
            toast(`Layer ${at + 1} → ${what}.`, 'ok');
        }
        _replaceIdx = null;
        closeLayerSheet();
        renderLayers();
        return;
    }
    const n = _layerQty;
    for (let k = 0; k < n; k++) {
        for (const p of picks) {
            M.layers.push({ layerName: `Layer ${M.layers.length + 1}`, materialType: p.materialType, gsm: p.gsm, infusion: !!p.infusion });
        }
    }
    closeLayerSheet();
    renderLayers();
    if (n > 1 || picks.length > 1) toast(`${n * picks.length} layers of ${what} added.`, 'ok');
}
function removeLayer(i) {
    M.layers.splice(i, 1);
    M.layers.forEach((l, idx) => { l.layerName = `Layer ${idx + 1}`; });
    renderLayers();
}
function moveLayer(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= M.layers.length) return;
    [M.layers[i], M.layers[j]] = [M.layers[j], M.layers[i]];
    M.layers.forEach((l, idx) => { l.layerName = `Layer ${idx + 1}`; });
    renderLayers();
}

// ── Layup geometry override (manual per-layer R1/R2/X1/X2) ──────────────────
// Automation expands the chord symmetrically; edge-referenced (TE/LE) repairs
// need drawing-specific X1/X2. Overrides feed back into the engine so later
// layers rebuild on the corrected geometry.
function openLayupAdjustSheet() {
    const stack = M.layers.filter(l => l.materialType);
    if (stack.length === 0) { toast('Add at least one layer first.', 'err'); return; }
    if (!(M.length > 0) || !(M.width > 0)) { toast('Enter valid damage size (Step 1) first.', 'err'); return; }

    const damageData = { rstart: 0, rend: M.length, x1: 0, x2: M.width, chordRef: 'LE' };
    const rows = computeLayup(damageData, stack).layupRows.filter(r => !r.isBod);

    const rowHtml = rows.map((row, i) => {
        const ov = row.overridden || {};
        const cell = (field, val, isOv) =>
            `<input type="number" step="any" id="adj-${i}-${field}" class="adj-input${isOv ? ' ov' : ''}" value="${Math.round(val)}"
                onchange="setLayupOverride(${i},'${field}',this.value)">`;
        return `
        <div class="adj-row">
            <div class="adj-name">${labelFor(stack[i])}</div>
            <div class="adj-grid">
                <label>R1${cell('ovR1', row.r1, ov.r1)}</label>
                <label>R2${cell('ovR2', row.r2, ov.r2)}</label>
                <label>X1${cell('ovX1', row.h1, ov.x1)}</label>
                <label>X2${cell('ovX2', row.h2, ov.x2)}</label>
                <div class="adj-derived" id="adj-${i}-der">L ${Math.round(row.length)} · W ${Math.round(row.width)} mm</div>
            </div>
        </div>`;
    }).join('');

    const sheet = document.createElement('div');
    sheet.className = 'm-sheet-backdrop';
    sheet.id = 'm-adjust-sheet';
    sheet.onclick = (e) => { if (e.target === sheet) closeLayupAdjustSheet(); };
    sheet.innerHTML = `
        <div class="m-sheet" style="max-height:88vh;overflow:auto">
            <h3>Adjust layup geometry</h3>
            <div class="sheet-sub">Spanwise (R1/R2) is automatic. For edge-referenced damages, set X1/X2 from the drawing. Overrides feed the accumulation.</div>
            ${rowHtml}
            <button class="btn btn-ghost" style="margin-top:8px" onclick="resetLayupOverridesMobile()"><i class="bi bi-arrow-counterclockwise"></i> Reset overrides</button>
            <button class="sheet-cancel" onclick="closeLayupAdjustSheet()">Done</button>
        </div>`;
    document.body.appendChild(sheet);
}
function closeLayupAdjustSheet() {
    const s = document.getElementById('m-adjust-sheet');
    if (s) s.remove();
}
function setLayupOverride(stackIdx, field, value) {
    const stack = M.layers.filter(l => l.materialType);
    const layer = stack[stackIdx];
    if (!layer) return;
    layer[field] = (value === '' || value === null || isNaN(value)) ? undefined : Number(value);
    refreshLayupAdjustSheet();
}

// In-place refresh: recompute the layup and patch only the affected DOM —
// derived L/W texts, override highlights, and the values of NON-focused
// inputs on downstream rows. No sheet rebuild, focus preserved (fast even
// with many layers).
function refreshLayupAdjustSheet() {
    const sheet = document.getElementById('m-adjust-sheet');
    if (!sheet) return;
    const stack = M.layers.filter(l => l.materialType);
    const damageData = { rstart: 0, rend: M.length, x1: 0, x2: M.width, chordRef: 'LE' };
    const rows = computeLayup(damageData, stack).layupRows.filter(r => !r.isBod);
    const focused = document.activeElement;
    rows.forEach((row, i) => {
        const vals = { ovR1: row.r1, ovR2: row.r2, ovX1: row.h1, ovX2: row.h2 };
        const ovFlags = { ovR1: row.overridden.r1, ovR2: row.overridden.r2, ovX1: row.overridden.x1, ovX2: row.overridden.x2 };
        for (const f of ['ovR1', 'ovR2', 'ovX1', 'ovX2']) {
            const inp = document.getElementById(`adj-${i}-${f}`);
            if (!inp) continue;
            if (inp !== focused) inp.value = Math.round(vals[f]);
            inp.classList.toggle('ov', !!ovFlags[f]);
        }
        const der = document.getElementById(`adj-${i}-der`);
        if (der) der.textContent = `L ${Math.round(row.length)} · W ${Math.round(row.width)} mm`;
    });
}

function resetLayupOverridesMobile() {
    M.layers.forEach(l => { delete l.ovR1; delete l.ovR2; delete l.ovX1; delete l.ovX2; });
    refreshLayupAdjustSheet();
    toast('Overrides reset.', 'ok');
}

// ============================================================
// STEP 3 — REPAIR STEPS
// ============================================================
function renderRepairType() {
    const wrap = document.getElementById('m-repair-type');
    if (!wrap) return;
    const types = [
        { key: false, label: 'Internal' },
        { key: true, label: 'External' },
    ];
    wrap.innerHTML = types.map(t =>
        `<div class="seg${M.isExternal === t.key ? ' active' : ''}" onclick="setRepairType(${t.key})">${t.label}</div>`
    ).join('');
}

// ── Esquema de pintura ──────────────────────────────────────────────────────
// A pá é de cor única (cinza ou branco) ou cor única com faixas coloridas
// (vermelho ou laranja). Antes o BOM saía sempre com cinza + vermelho.
function renderPaintScheme() {
    const base = document.getElementById('m-paint-base');
    const stripe = document.getElementById('m-paint-stripe');
    if (!base || !stripe) return;
    const opts = (role, sel, fn) => Object.entries(TOPCOAT_COLORS)
        .filter(([, c]) => c.role === role)
        .map(([ral, c]) => `<div class="seg${sel === ral ? ' active' : ''}" onclick="${fn}('${ral}')">${c.label}</div>`)
        .join('');
    base.innerHTML = opts('base', M.paint.base, 'setPaintBase');
    stripe.innerHTML =
        `<div class="seg${!M.paint.stripe ? ' active' : ''}" onclick="setPaintStripe('')">No stripe</div>` +
        opts('stripe', M.paint.stripe, 'setPaintStripe');
}
function setPaintBase(ral) { M.paint.base = ral; renderPaintScheme(); }
function setPaintStripe(ral) { M.paint.stripe = ral || null; renderPaintScheme(); }
function setRepairType(isExternal) {
    M.isExternal = isExternal;
    renderRepairType();
    renderPaintScheme();
    updateDaysEstimate();
}

// Compute + display the estimated repair schedule (total days only).
// Enquanto o usuário não mexe no stepper, a duração efetiva ACOMPANHA a
// estimativa — é o que faz o rótulo "Estimated Duration of Repair" ser
// verdadeiro no app e no relatório.
function updateDaysEstimate() {
    const el = document.getElementById('m-days-estimate');
    if (!el) return;
    const est = computeRepairDays(M.layers.filter(l => l.materialType), M.isExternal);
    M.estimatedDays = est.totalDays;
    if (!M.daysManual && est.totalDays > 0) M.days = Math.max(1, Math.min(60, est.totalDays));
    el.textContent = `${M.days} day${M.days > 1 ? 's' : ''}`;
    renderDays();
}
// Volta a duração para a estimativa do motor.
function resetDaysToEstimate() {
    M.daysManual = false;
    updateDaysEstimate();
    toast(`Duration back to the calculated ${M.days} day${M.days > 1 ? 's' : ''}.`, 'ok');
}

function renderSteps() {
    renderRepairType();
    renderPaintScheme();
    updateDaysEstimate();
    const wrap = document.getElementById('m-steps-list');
    wrap.innerHTML = STEP_ORDER.map(key => {
        const qty = M.steps[key];
        const on = qty > 0;
        const stepper = on ? `
            <div class="si-stepper">
                <button class="s-btn" onclick="changeStepQty('${key}',-1)" aria-label="decrease">−</button>
                <span class="s-val">${qty}</span>
                <button class="s-btn" onclick="changeStepQty('${key}',1)" aria-label="increase">+</button>
            </div>` : '';
        return `
        <div class="m-step-item${on ? ' on' : ''}" id="step-${key}">
            <div class="si-left" onclick="toggleStep('${key}')">
                <div class="si-check">${on ? '<i class="bi bi-check-lg"></i>' : ''}</div>
                <span class="si-name">${STEP_LABELS[key]}</span>
            </div>
            ${stepper}
        </div>`;
    }).join('');
    updateVacuumInfo();
}

function toggleStep(key) {
    M.steps[key] = M.steps[key] > 0 ? 0 : 1;
    renderSteps();
}
function changeStepQty(key, delta) {
    M.steps[key] = Math.max(0, Math.min(99, (M.steps[key] || 0) + delta));
    renderSteps();
}
function updateVacuumInfo() {
    const vac = (M.steps.HLU || 0) + (M.steps.Infusion || 0);
    document.getElementById('m-vacuum-info').textContent =
        `Vacuum is calculated automatically: HLU + Infusion = ${vac}`;
    const box = document.getElementById('m-steps-warning');
    if (box) box.innerHTML = renderInputWarnings(checkRepairInputs(M.layers, M.steps).warnings);
}

// Avisos do checkRepairInputs (engine.js) — mesmo bloco nos passos e no resultado.
function renderInputWarnings(warnings) {
    return (warnings || []).map(w =>
        `<div class="m-info-box warn"><i class="bi bi-exclamation-triangle-fill"></i><span>${w.message}</span></div>`
    ).join('');
}

// Camadas e etapas ficam na sessão entre uma lesão e outra (de propósito —
// lesões parecidas repetem o empilhamento). Quando a lesão muda depois de um
// cálculo, lembra o usuário do que está carregado antes de recalcular.
function warnCarriedInputs() {
    const prev = M.lastCalcInputs;
    if (!prev || !M.lastBOM) return;
    if (prev.length === M.length && prev.width === M.width && prev.blade === M.blade) return;
    const chk = checkRepairInputs(M.layers, M.steps);
    toast(`New damage — the stack (${describeStack(M.layers)}) and repair steps (Vacuum ×${chk.vacuum}) ` +
        `of the previous damage were kept. Review them before calculating.`, 'err', 6000);
}

// ============================================================
// STEP 4 — CALCULATE + RESULTS
// ============================================================
function doCalculate() {
    if (!validateStep1(true)) { goStep(1); return false; }
    if (M.layers.filter(l => l.materialType).length === 0) { toast('Add at least one layer.', 'err'); goStep(2); return false; }

    // Map simplified inputs → engine's damageData shape.
    // length = |rend - rstart| ; width = |x2 - x1|. Using 0-based origins.
    const damageData = { rstart: 0, rend: M.length, x1: 0, x2: M.width, chordRef: 'LE' };
    try {
        M.lastBOM = computeFullBOM(
            damageData,
            M.layers.filter(l => l.materialType),
            M.steps,
            M.blade,
            M.region,
            M.days,
            M.paint,
            M.isExternal
        );
    } catch (e) {
        console.error(e);
        toast('Calculation error: ' + e.message, 'err');
        return false;
    }
    M.lastCalcInputs = { length: M.length, width: M.width, blade: M.blade };
    M.editedBOM = null;
    M.editMode = false;
    return true;
}

const BOM_GROUPS = [
    { key: 'ppeItems', title: 'Protection Equipment (PPE)', icon: 'bi-shield-check', phase: 'Consumable Protection Equipment' },
    { key: 'chemItems', title: 'Chemicals', icon: 'bi-droplet', phase: 'Chemicals' },
    { key: 'fabricItems', title: 'Fabrics', icon: 'bi-layers', phase: 'Fabrics' },
    { key: 'consumItems', title: 'Consumables', icon: 'bi-box-seam', phase: 'Consumables' },
    { key: 'consumToolItems', title: 'Consumable Tools', icon: 'bi-wrench', phase: 'Consumable Tools' },
    { key: 'toolItems', title: 'Tools', icon: 'bi-tools', phase: 'Tools' },
];

function renderResults() {
    const bom = M.editedBOM || M.lastBOM;
    if (!bom) return;
    const s = bom.summary;

    // chips
    const est = computeRepairDays(M.layers.filter(l => l.materialType), M.isExternal);
    M.estimatedDays = est.totalDays;
    document.getElementById('m-result-chips').innerHTML = `
        <span class="m-chip primary">${M.blade}</span>
        <span class="m-chip">${M.region}</span>
        <span class="m-chip">${fmt(M.length)}×${fmt(M.width)} mm</span>
        <span class="m-chip">${M.isExternal ? 'External' : 'Internal'}</span>
        <span class="m-chip accent"><i class="bi bi-calendar-week"></i> ${est.totalDays} day${est.totalDays > 1 ? 's' : ''} estimated</span>`;

    // stats
    document.getElementById('m-result-stats').innerHTML = `
        <div class="m-stat"><div class="st-label">Total items</div><div class="st-value">${s.totalItems}</div></div>
        <div class="m-stat"><div class="st-label">Fabric weight</div><div class="st-value">${s.totalFabricWeight.toFixed(2)}<span class="st-unit"> kg</span></div></div>
        <div class="m-stat"><div class="st-label">Max layup</div><div class="st-value">${fmt(s.maxLayupLength)}<span class="st-unit"> ×${fmt(s.maxLayupWidth)} mm</span></div></div>
        <div class="m-stat"><div class="st-label">Max area</div><div class="st-value">${s.maxAreaM2.toFixed(2)}<span class="st-unit"> m²</span></div></div>`;

    // Recap of what multiplied this list — the reader must see "Vacuum ×6"
    // next to the totals, not discover it item by item.
    const st = bom.steps;
    const stepBits = [`Vacuum ×${st.Vacuum} (HLU ${st.HLU} + Infusion ${st.Infusion})`];
    for (const k of ['Weighing', 'Painting', 'Bonding', 'Bonding7818', 'LEP', 'Grinding', 'Cleaning']) if (st[k]) stepBits.push(`${k === 'Bonding7818' ? 'Bonding 7818' : k} ×${st[k]}`);
    document.getElementById('m-input-recap').innerHTML =
        `<b>Stack:</b> ${describeStack(M.layers)}<br><b>Steps:</b> ${stepBits.join(' · ')}`;
    document.getElementById('m-result-warnings').innerHTML = renderInputWarnings(bom.warnings);

    // groups
    const wrap = document.getElementById('m-bom-groups');
    wrap.innerHTML = BOM_GROUPS.map(g => {
        const items = bom[g.key] || [];
        const rows = items.length ? items.map((it, idx) => {
            const mismatch = it.sap === 'CATALOG MISMATCH';
            const qtyCell = M.editMode
                ? `<input type="number" class="br-qty-edit" min="0" step="any" value="${it.qty}" data-group="${g.key}" data-idx="${idx}" onchange="onEditQty(this)">`
                : `<div class="br-qty">${fmtQty(it.qty)}<span class="q-unit">${it.unit || ''}</span></div>`;
            const matAlias = (it.material && typeof FABRIC_ALIASES !== 'undefined' && FABRIC_ALIASES[it.material]) ? ` (${FABRIC_ALIASES[it.material]})` : '';
            return `
            <div class="m-bom-row${mismatch ? ' mismatch' : ''}">
                <div class="br-info">
                    <div class="br-desc">${it.material ? '<strong>' + it.material + matAlias + '</strong> · ' : ''}${it.desc}</div>
                    <div class="br-sap">SAP ${it.sap || '—'}</div>
                </div>
                ${qtyCell}
            </div>`;
        }).join('') : `<div style="padding:14px;text-align:center;color:var(--text-faint);font-size:0.8rem">No items for this category.</div>`;
        return `
        <div class="m-bom-group${items.length === 0 ? ' collapsed' : ''}">
            <div class="m-bom-head" onclick="this.parentElement.classList.toggle('collapsed')">
                <div class="bh-title"><i class="bi ${g.icon}"></i> ${g.title}</div>
                <div style="display:flex;align-items:center;gap:8px">
                    <span class="bh-count">${items.length}</span>
                    <i class="bi bi-chevron-down bh-chevron"></i>
                </div>
            </div>
            <div class="m-bom-body">${rows}</div>
        </div>`;
    }).join('');
}

// Edit mode — adjust quantities before export
function onEditQty(input) {
    if (!M.editedBOM) M.editedBOM = deepCloneBOM(M.lastBOM);
    const g = input.getAttribute('data-group');
    const idx = parseInt(input.getAttribute('data-idx'));
    const val = parseFloat(input.value);
    if (M.editedBOM[g] && M.editedBOM[g][idx]) {
        M.editedBOM[g][idx].qty = isNaN(val) ? 0 : val;
    }
}
function toggleEdit() {
    if (M.editMode) {
        // turning off = keep edits (already synced via onchange)
        M.editMode = false;
    } else {
        M.editMode = true;
        if (!M.editedBOM) M.editedBOM = deepCloneBOM(M.lastBOM);
    }
    renderResults();
    updateEditButtons();
}
function resetEdits() {
    M.editedBOM = null;
    M.editMode = false;
    renderResults();
    updateEditButtons();
    toast('Quantities reset to calculated values.', 'ok');
}
function updateEditButtons() {
    const editBtn = document.getElementById('m-edit-btn');
    const resetBtn = document.getElementById('m-reset-btn');
    if (!editBtn || !resetBtn) return;
    editBtn.innerHTML = M.editMode
        ? '<i class="bi bi-check-lg"></i> Done'
        : '<i class="bi bi-pencil"></i> Edit';
    resetBtn.style.display = (M.editMode || M.editedBOM) ? 'flex' : 'none';
}
function deepCloneBOM(bom) {
    const clone = {};
    BOM_GROUPS.forEach(g => { clone[g.key] = (bom[g.key] || []).map(i => ({ ...i })); });
    clone.summary = { ...bom.summary };
    clone.layupResult = bom.layupResult ? { ...bom.layupResult } : null;
    return clone;
}

// ============================================================
// EXPORT — PDF + EXCEL
// ============================================================
function buildPayload() {
    const bom = M.editedBOM || M.lastBOM;
    const allItems = BOM_GROUPS.flatMap(g =>
        (bom[g.key] || []).map(i => ({
            sap: i.sap || '-', desc: i.desc, qty: i.qty, unit: i.unit,
            phase: g.phase, material: i.material || null, cost_brl: 0,
        }))
    );
    const lr = M.lastBOM.layupResult || {};
    return {
        turbine_model: M.blade,
        blade_type: '',
        damage_cat: 'General Shell Laminate',
        blade_zone: M.region,
        rstart: 0,
        rend: M.length,
        length: M.length,
        width: M.width,
        days: M.days,
        estimated_days: (typeof M.estimatedDays === 'number') ? M.estimatedDays : null,
        is_external: M.isExternal,
        report_title: M.title || '',
        doc_refs: M.docRef || null,
        include_field_rules: !!(document.getElementById('m-field-rules') && document.getElementById('m-field-rules').checked),
        total_brl: 0, total_eur: 0,
        blade_sn: '',
        service_order: M.so,
        cir_number: M.cir,
        damage_description: '',
        chord_ref: 'LE',
        x1: 0,
        items: allItems,
        audit_inputs: {
            repair_steps: M.steps,
            paint: M.paint,
            layers: M.layers.filter(l => l.materialType).map((l, idx) => ({
                order: idx + 1, layerName: l.layerName || '',
                materialType: l.materialType, gsm: l.gsm || '',
                infusion: (typeof l.infusion === 'boolean') ? l.infusion : undefined,
                ovR1: l.ovR1 ?? null, ovR2: l.ovR2 ?? null,
                ovX1: l.ovX1 ?? null, ovX2: l.ovX2 ?? null,
            })),
        },
        audit_outputs: {
            layup_summary: {
                maxLength: lr.maxLength, maxWidth: lr.maxWidth, maxAreaM2: lr.maxAreaM2,
                totalFabricWeightKg: lr.totalFabricWeightKg, coreAreaM2: lr.coreAreaM2,
                coreWeightKg: lr.coreWeightKg, splAreaM2: lr.splAreaM2, perimeter: lr.perimeter,
            },
            totals: M.lastBOM.summary || {},
        },
    };
}

async function exportFile(kind) {
    if (!M.lastBOM) { toast('Calculate the BOM first.', 'err'); return; }
    const btn = document.getElementById(kind === 'pdf' ? 'm-btn-pdf' : 'm-btn-excel');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="m-spin"></span> Generating…';
    try {
        const endpoint = kind === 'pdf' ? '/api/generate-pdf' : '/api/generate-excel';
        const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildPayload()),
        });
        if (!resp.ok) throw new Error('Server returned ' + resp.status);
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const so = M.so || 'UNKNOWN';
        const ext = kind === 'pdf' ? 'pdf' : 'xlsx';
        const safeTitle = (M.title || '').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_');
        a.download = safeTitle ? `${safeTitle}.${ext}` : `BOM_Report_${M.blade}_${so}_${dateStr}.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast(`${kind.toUpperCase()} downloaded.`, 'ok');
    } catch (e) {
        console.error(e);
        toast('Export failed: ' + e.message, 'err');
    } finally {
        btn.disabled = false;
        btn.innerHTML = orig;
    }
}

// ============================================================
// ACTION BAR (bottom)
// ============================================================
function renderActionBar() {
    const bar = document.getElementById('m-actionbar');
    if (M.step === 1) {
        bar.innerHTML = `<button class="btn btn-primary" onclick="goStep(2)">Next: Layers <i class="bi bi-arrow-right"></i></button>`;
    } else if (M.step === 2) {
        bar.innerHTML = `
            <button class="btn btn-ghost" onclick="goStep(1)"><i class="bi bi-arrow-left"></i></button>
            <button class="btn btn-primary" onclick="goStep(3)">Next: Steps <i class="bi bi-arrow-right"></i></button>`;
    } else if (M.step === 3) {
        bar.innerHTML = `
            <button class="btn btn-ghost" onclick="goStep(2)"><i class="bi bi-arrow-left"></i></button>
            <button class="btn btn-primary" onclick="goStep(4)"><i class="bi bi-calculator"></i> Calculate BOM</button>`;
    } else if (M.step === 4) {
        bar.innerHTML = `
            <button class="btn btn-ghost" onclick="goStep(3)"><i class="bi bi-arrow-left"></i></button>
            <button class="btn btn-accent btn-half" id="m-btn-excel" onclick="exportFile('excel')"><i class="bi bi-file-earmark-spreadsheet"></i> Excel</button>
            <button class="btn btn-primary btn-half" id="m-btn-pdf" onclick="exportFile('pdf')"><i class="bi bi-file-earmark-pdf"></i> PDF</button>`;
    }
}

// ============================================================
// HELPERS
// ============================================================
function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) return '--';
    return Number(n).toLocaleString();
}
function fmtQty(n) {
    if (n === null || n === undefined || isNaN(n)) return '0';
    // integers without decimals; otherwise up to 2 decimals trimmed
    return Number.isInteger(n) ? String(n) : parseFloat(n.toFixed(2)).toString();
}
let _toastTimer = null;
function toast(msg, kind, ms) {
    const existing = document.getElementById('m-toast');
    if (existing) existing.remove();
    const t = document.createElement('div');
    t.id = 'm-toast';
    t.className = 'm-toast' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    document.body.appendChild(t);
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => t.remove(), ms || 2800);
}

// Initialize landing/step-1 content on load
document.addEventListener('DOMContentLoaded', () => {
    renderStep1();
    renderActionBar();
});


// ============================================================
// REABRIR DE EXCEL — lê a aba INPUTS (BRMP_REEDIT_V1) de um Excel
// gerado pelo app e reconstrói o estado para reedição.
// ============================================================
function openImportPicker() {
    const inp = document.getElementById('m-import-file');
    if (inp) { inp.value = ''; inp.click(); }
}
async function importFromExcel(fileInput) {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    try {
        const res = await fetch('/api/import-bom-excel', { method: 'POST', body: f });
        const data = await res.json();
        if (!res.ok) { toast(data.error || ('Import failed (HTTP ' + res.status + ')'), 'err'); return; }
        if (!BLADE_MODELS.includes(data.blade)) { toast('Blade "' + data.blade + '" does not exist in the app.', 'err'); return; }

        M.blade = data.blade;
        M.region = BLADE_REGIONS.includes(data.region) ? data.region : 'Middle';
        M.length = data.length || null;
        M.width = data.width || null;
        M.days = data.days || 5;
        M.daysManual = true;   // duração que veio do Excel é decisão já tomada
        M.isExternal = !!data.isExternal;
        M.paint = {
            base: (typeof TOPCOAT_COLORS !== 'undefined' && TOPCOAT_COLORS[data.paint?.base]) ? data.paint.base : 'RAL7035',
            stripe: (typeof TOPCOAT_COLORS !== 'undefined' && TOPCOAT_COLORS[data.paint?.stripe]) ? data.paint.stripe : null,
        };
        M.so = data.so || ''; M.cir = data.cir || ''; M.title = data.title || '';
        M.layers = (data.layers || []).map((l, i) => {
            const layer = { layerName: 'Layer ' + (i + 1), materialType: l.materialType, gsm: l.gsm || '' };
            // Excel sem a coluna Infusion (anterior a out/2026) volta sem a
            // marcação — a resina cai na divisão por ciclos, como antes.
            if (typeof l.infusion === 'boolean') layer.infusion = l.infusion;
            for (const k of ['ovR1', 'ovR2', 'ovX1', 'ovX2']) {
                if (l[k] !== null && l[k] !== undefined) layer[k] = l[k];
            }
            return layer;
        });
        if (data.steps && Object.keys(data.steps).length) {
            for (const k of Object.keys(M.steps)) M.steps[k] = data.steps[k] ?? 0;
        }
        startApp();
        renderStep1();
        toast('Excel imported — ' + M.layers.length + ' layers. Review and recalculate.', 'ok');
    } catch (e) {
        toast('Import failed: ' + e.message, 'err');
    }
}

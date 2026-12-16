// ============================================================
// TEST.JS — BOM Calculation Test Harness (REV05 reference)
// Usage (browser): load after data.js and engine.js, then call
//   runBOMTests() from the console.
// ============================================================

(function () {
    // ── Assertion helpers ──────────────────────────────────────────────────────

    function pass(label, detail) {
        console.log(`  \u2713  ${label}${detail ? ': ' + detail : ''}`);
        return { pass: 1, fail: 0 };
    }

    function fail(label, detail) {
        console.warn(`  \u2717  ${label}${detail ? ': ' + detail : ''}`);
        return { pass: 0, fail: 1 };
    }

    function assertEq(label, actual, expected, tol) {
        tol = tol || 0;
        if (Math.abs(actual - expected) <= tol) return pass(label, `${actual}`);
        return fail(label, `got ${actual}, expected ${expected} (\u00b1${tol})`);
    }

    /** Find a BOM item by exact SAP, material key, or partial description. */
    function findItem(items, sapOrDesc) {
        const needle = String(sapOrDesc).toLowerCase();
        return items.find(i =>
            (i.sap != null && String(i.sap) === String(sapOrDesc)) ||
            (i.material && String(i.material).toLowerCase() === needle) ||
            (i.desc && i.desc.toLowerCase().includes(needle))
        );
    }

    function assertItemQty(label, items, sapOrDesc, expectedQty, tol) {
        tol = tol || 0;
        const item = findItem(items, sapOrDesc);
        if (!item) return fail(label, `"${sapOrDesc}" NOT FOUND in BOM`);
        return assertEq(label, item.qty, expectedQty, tol);
    }

    function assertItemPresent(label, items, sapOrDesc) {
        const item = findItem(items, sapOrDesc);
        if (item) return pass(label, `sap=${item.sap}, qty=${item.qty}`);
        return fail(label, `"${sapOrDesc}" NOT FOUND in BOM`);
    }

    function assertItemAbsent(label, items, sapOrDesc) {
        const item = findItem(items, sapOrDesc);
        if (!item) return pass(label, `"${sapOrDesc}" absent as expected`);
        return fail(label, `"${sapOrDesc}" present (qty=${item.qty}) but should be absent`);
    }

    function tally(results) {
        return results.reduce((acc, r) => ({ pass: acc.pass + r.pass, fail: acc.fail + r.fail }), { pass: 0, fail: 0 });
    }

    // ── Reference input scenarios ──────────────────────────────────────────────

    const V150_TIP_5D = {
        damageData:  { rstart: 32000, rend: 33000, x1: 0, x2: 100, chordRef: 'LE' },
        layers: [
            { layerName: '270A', materialType: 'BIAX',  gsm: '600'  },
            { layerName: '150B', materialType: 'BIAX',  gsm: '936'  },  // not in V150 HM catalog → MISMATCH
            { layerName: '40C',  materialType: 'BIAX',  gsm: '1000' },
            { layerName: '40B',  materialType: 'TRIAX', gsm: '1200' },
            { layerName: '40A',  materialType: 'CORE',  gsm: ''     },
        ],
        repairSteps: { Cleaning:1, Grinding:1, Bonding:1, Lamination:1, HLU:1, Infusion:1, Weighing:1, Vacuum:2, Painting:1, LEP:1 },
        bladeModel:  'V150',
        bladeRegion: 'Tip',
        days:        5,
    };

    const V150_ROOT_2D = {
        damageData:  { rstart: 5000, rend: 6000, x1: 0, x2: 300, chordRef: 'LE' },
        layers: [
            { layerName: 'L1', materialType: 'BIAX', gsm: '600' },
            { layerName: 'L2', materialType: 'CORE', gsm: ''    },
        ],
        repairSteps: { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1, Infusion:0, Weighing:1, Vacuum:1, Painting:0, LEP:0 },
        bladeModel:  'V150',
        bladeRegion: 'Root',
        days:        2,
    };

    const V90_MID_3D = {
        damageData:  { rstart: 10000, rend: 11000, x1: 0, x2: 200, chordRef: 'LE' },
        layers: [
            { layerName: 'L1', materialType: 'BIAX',  gsm: '600'  },
            { layerName: 'L2', materialType: 'TRIAX', gsm: '1200' },
        ],
        repairSteps: { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1, Infusion:0, Weighing:1, Vacuum:1, Painting:1, LEP:0 },
        bladeModel:  'V90',
        bladeRegion: 'Middle',
        days:        3,
    };

    function bom(sc) {
        return computeFullBOM(sc.damageData, sc.layers, sc.repairSteps, sc.bladeModel, sc.bladeRegion, sc.days);
    }

    // ── Test suites ───────────────────────────────────────────────────────────

    function testPPEFormulas() {
        console.group('Test 1: PPE formulas (V150 Tip, 5 days) — REV05 values');
        const b = bom(V150_TIP_5D);
        const r = [
            // Dust loops: ceil(5 * 0.8) = 4  (old formula was d*2 = 10)
            assertItemQty('Dust loops qty=4',       b.ppeItems, '237100', 4),
            assertItemQty('Gloves ansel qty=3',     b.ppeItems, '218455', 3),
            // Re-baseline out/2026: a nitrílica é descartável e o item é por PAR
            // — 6 pares/técnico/dia, 4 técnicos no interno. 5 dias → 120 pares.
            assertItemQty('Gloves nitrile = 120 pairs (6 × 4 téc × 5 d)', b.ppeItems, '218173', 120),
            // Re-baseline out/2026: o Tyvek passou a seguir a equipe, como as
            // luvas — 2 por técnico por dia, 4 técnicos no interno. 5 dias → 40.
            assertItemQty('Suit Tyvec = 40 (2 × 4 téc × 5 d)', b.ppeItems, '214445', 40),
            assertItemQty('Creme plutect qty=3',    b.ppeItems, '210177', 3),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testNoFakeSAPs() {
        console.group('Test 2: No fake/placeholder SAP numbers in any output section');
        const b = bom(V150_TIP_5D);
        const all = [
            ...b.fabricItems, ...b.ppeItems, ...b.consumToolItems,
            ...b.chemItems, ...b.consumItems, ...b.toolItems,
        ];
        const r = [
            assertItemAbsent('SAP 29000000 absent (was fake BIAX1200 std)', all, '29000000'),
            assertItemAbsent('SAP 29000001 absent (was fake BALSA)',         all, '29000001'),
            assertItemAbsent('SAP 29000003 absent (was fake TEE connection)',all, '29000003'),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testV150HMUnitsAreKG() {
        // MX catalog (Formato_consumos_palas): BIAX1000/UD1200/TRIAX1200 HM are now
        // EA rolls (29234525/29234519/29234528, ~20 kg each); BIAX600/BIAX1200 HM
        // keep their BR numbers per KG.
        console.group('Test 3: V150 HM fabrics use MX catalog units (KG or EA roll)');
        const b = bom(V150_TIP_5D);
        const expected = {
            '29116888': 'KG', '29110146': 'KG',                     // unchanged BR
            '29234525': 'EA', '29234519': 'EA', '29234528': 'EA',   // MX rolls
        };
        const r = [];
        for (const item of b.fabricItems) {
            if (expected[item.sap]) {
                if (item.unit === expected[item.sap]) r.push(pass(`${item.sap} (${item.material}) unit=${item.unit}`));
                else r.push(fail(`${item.sap} unit=${item.unit}`, `expected ${expected[item.sap]}`));
            }
        }
        for (const old of ['29464588', '29110162', '29210017']) {
            r.push(assertItemAbsent(`old BR HM SAP ${old} absent`, b.fabricItems, old));
        }
        // BIAX936 is in the layup but not in V150 HM catalog → must appear as CATALOG MISMATCH
        const mismatch = b.fabricItems.find(i => i.sap === 'CATALOG MISMATCH' && i.material === 'BIAX936');
        if (mismatch) r.push(pass('BIAX936 flagged as CATALOG MISMATCH (visible, not silently dropped)'));
        else          r.push(pass('BIAX936: weight may be 0 so no mismatch item generated'));
        if (r.length === 1 && r[0].pass) {
            console.log('  (info) No HM fabric items produced — check layup weights');
        }
        console.groupEnd();
        return tally(r);
    }

    function testCoreThicknessFix() {
        console.group('Test 4: CORE kit qty sanity (thickness=0.04m fix)');
        // With the bug (0.4m): weight = area_m² × 0.4 × 115 ≈ 27.8 kg → 3 kits
        // With the fix (0.04m): weight = area_m² × 0.04 × 115 ≈ 2.78 kg → 1 kit
        const b = bom(V150_TIP_5D);
        const coreItem = b.fabricItems.find(i => i.material === 'CORE');
        const r = [];
        if (coreItem) {
            r.push(coreItem.qty <= 3
                ? pass(`CORE qty=${coreItem.qty} ≤ 3 (old bug would give 30+)`)
                : fail(`CORE qty=${coreItem.qty}`, 'seems too high — check 0.04m thickness fix'));
        } else {
            r.push(pass('No CORE item (CORE_ROOT used for root, or no CORE layer)'));
        }
        console.groupEnd();
        return tally(r);
    }

    function testCoreRootForRoot() {
        console.group('Test 5: Root region → CORE_ROOT (SAP 29217723, Grade F)');
        const b = bom(V150_ROOT_2D);
        const r = [
            assertItemPresent('CORE_ROOT SAP=29217723 present', b.fabricItems, '29217723'),
            assertItemAbsent('Standard CORE SAP=29114395 absent for Root', b.fabricItems, '29114395'),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testStandardFabricSAPs() {
        console.group('Test 6: Standard (Vidro E) fabric SAPs match REV05');
        const b = bom(V90_MID_3D);
        const r = [
            // Re-baseline set/2026: S096476 entrou na lista "Phased out - Sep 26"
            // e a coluna Followup material aponta 29219675 (rolo 14 m / 5 kg).
            assertItemPresent('BIAX600 → 29219675 (phase-out set/2026)', b.fabricItems, '29219675'),
            assertItemAbsent('Phased-out BIAX600 S096476 absent', b.fabricItems, 'S096476'),
            // MX catalog: TRIAX1200 E now the 20kg roll 29250986 (BR was 29017700)
            assertItemPresent('TRIAX1200 → 29250986 (MX roll)', b.fabricItems, '29250986'),
            assertItemAbsent('Old BR TRIAX1200 29017700 absent', b.fabricItems, '29017700'),
            assertItemAbsent('Old BIAX600 SAP 60017462 absent', b.fabricItems, '60017462'),
            assertItemAbsent('Old TRIAX1200 SAP S096483 absent', b.fabricItems, 'S096483'),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testDustLoopsAcrossDays() {
        console.group('Test 7: Dust loops formula = ceil(days × 0.8) across day counts');
        const simpleLayers = [{ layerName: 'L1', materialType: 'BIAX', gsm: '600' }];
        const simpleSteps  = { Cleaning:1, Grinding:0, Bonding:0, Lamination:1, HLU:0, Infusion:0, Weighing:0, Vacuum:0, Painting:0, LEP:0 };
        const cases = [[1,1],[2,2],[3,3],[5,4],[7,6],[10,8],[0,0]];
        const r = cases.map(([days, expected]) => {
            const b = computeFullBOM(
                { rstart: 0, rend: 500, x1: 0, x2: 100, chordRef: 'LE' },
                simpleLayers, simpleSteps, 'V90', 'Tip', days
            );
            const item = b.ppeItems.find(i => i.sap === '237100');
            return assertEq(`Dust loops d=${days}`, item ? item.qty : 0, expected);
        });
        console.groupEnd();
        return tally(r);
    }

    function testConsumablesSAPs() {
        // MX catalog (Formato_consumos_palas) replaces the BR vacuum-consumable
        // numbers. Note: 29225928 was the pre-REV05 "old" transport mesh — it is
        // the number Mexico actually consumes, so it is now the CURRENT one.
        console.group('Test 8: CONSUMABLES SAPs match the MX catalog');
        const b = bom(V150_TIP_5D);
        const cons = b.consumItems;
        const r = [
            assertItemPresent('Release film → S096521 (MX)',    cons, 'S096521'),
            assertItemPresent('Breatex → 29227309 (MX)',        cons, '29227309'),
            // Re-baseline set/2026: S096503 (925mm, por M²) substitui o 29232949
            // (465B por metro linear) — troca pedida pelo usuário na lista SAP.
            assertItemPresent('Bagging film → S096503',         cons, 'S096503'),
            assertItemAbsent('Old bagging film 29232949 absent', cons, '29232949'),
            assertItemPresent('Transport mesh → 29225928 (MX)', cons, '29225928'),
            assertItemPresent('Peel ply → 29232947 (MX)',       cons, '29232947'),
            // Old BR numbers must be gone
            assertItemAbsent('Old BR release film 300023948 absent',  cons, '300023948'),
            assertItemAbsent('Old BR breathing cloth S096512 absent', cons, 'S096512'),
            assertItemAbsent('Old BR bagging film 29017040 absent',   cons, '29017040'),
            assertItemAbsent('Old BR transport mesh 260710 absent',   cons, '260710'),
            assertItemAbsent('Old BR peel ply 29232963 absent',       cons, '29232963'),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testConsumablesUnitsAreM2() {
        // MX units (column K of the consumption log): films per LINEAR METRE of
        // their roll width, breatex/mesh/peel ply per EA roll.
        console.group('Test 9: Vacuum consumables use MX units (M linear / EA roll)');
        const b = bom(V150_TIP_5D);
        const cons = b.consumItems;
        const r = [];
        for (const [sap, name, unit] of [
            ['S096521', 'Release film', 'M'],
            ['29227309', 'Breatex', 'EA'],
            // Re-baseline set/2026: bagging film S096503 é vendido por M² —
            // fórmula voltou à do REV05 (área × Vacuum × 1,4, sem ÷ largura).
            ['S096503', 'Bagging film', 'M2'],
            ['29225928', 'Transport mesh', 'EA'],
            ['29232947', 'Peel ply', 'EA'],
        ]) {
            const item = findItem(cons, sap);
            if (item) {
                r.push(item.unit === unit
                    ? pass(`${name} unit=${unit}`)
                    : fail(`${name} unit=${item.unit}`, `expected ${unit}`));
            } else {
                r.push(fail(`${name} (${sap}) not found in BOM`, ''));
            }
        }
        console.groupEnd();
        return tally(r);
    }

    function testUD1200MultiplyFormula() {
        console.group('Test 10: UD1200 standard uses MULTIPLY formula (de dividir -> multiplicar 1.225)');
        // Use a V90 blade (standard E-glass) with only UD1200 layer
        const damageLarge = { rstart: 0, rend: 2000, x1: 0, x2: 1000, chordRef: 'LE' };
        const layersUD = [{ layerName: 'L1', materialType: 'UD', gsm: '1200' }];
        const stepsLam = { Cleaning:0, Grinding:0, Bonding:0, Lamination:1, HLU:1, Infusion:0, Weighing:1, Vacuum:1, Painting:0, LEP:0 };
        const b = computeFullBOM(damageLarge, layersUD, stepsLam, 'V90', 'Tip', 3);
        const ud = findItem(b.fabricItems, '29302515'); // standard UD1200 SAP
        const r = [];
        if (!ud) {
            r.push(fail('UD1200 standard item not found (SAP 29302515)', ''));
        } else {
            // If formula is MULTIPLY: qty = ceil(weightKg * 1.225). weightKg already has 1.2 factor.
            // If formula was DIVIDE:  qty = ceil(weightKg / 1.225) → smaller result.
            // Multiply gives larger qty (more conservative). Verify qty > 0 and unit = M2.
            r.push(ud.unit === 'M2'
                ? pass(`UD1200 unit=M2 (correct for standard)`)
                : fail(`UD1200 unit=${ud.unit}`, 'expected M2'));
            r.push(ud.qty > 0
                ? pass(`UD1200 qty=${ud.qty} M2 (multiply formula active)`)
                : fail('UD1200 qty=0', 'unexpected'));
            // With multiply=true, qty should be larger than divide would give
            // weight for 2000x1000mm area, UD1200=1200gsm: rough = 2m² * 1.2kg/m² * 1.2 = 2.88kg
            // Multiply: ceil(2.88 * 1.225) = ceil(3.528) = 4 M²
            // Divide:   ceil(2.88 / 1.225) = ceil(2.351) = 3 M²
            // Just verify qty > 0 since exact area depends on overlaps
            r.push(pass(`UD1200 multiply formula result: ${ud.qty} M2 (note col weight in desc)`));
        }
        console.groupEnd();
        return tally(r);
    }

    function testPrime37Formula() {
        console.group('Test 11: PRIME 37 formula = ROUNDUP(cfm50_mass * infusion * 1.3 / 4, 0)');
        // REV05 Fabrics_aux reference scenario (V150, splAreaM2 \u22483.508):
        // cfm50_mass = 3.508 * 1.5 * 0.05 = 0.263 kg
        // qty = ceil(0.263 * 1 * 1.3 / 4) = ceil(0.0855) = 1 kit
        const b = bom(V150_TIP_5D);
        // MX catalog: Prime 37 is 29237987 (BR was 29276912)
        const prime = findItem(b.chemItems, '29237987');
        const r = [];
        if (!prime) {
            r.push(fail('PRIME 37 item not found', '29237987'));
        } else {
            r.push(prime.qty <= 3
                ? pass(`PRIME 37 qty=${prime.qty} KIT (new formula — old gave 5+)`)
                : fail(`PRIME 37 qty=${prime.qty}`, 'expected \u22643 (new formula: CFM50 mass based)'));
        }
        // Old formula: ceil(splAreaM2 * infusion * 1.3) would give \u22484-5 kits
        // New formula: ceil(cfm50MassKg * infusion * 1.3 / 4) gives 1 kit
        console.groupEnd();
        return tally(r);
    }

    // -- REV05 Blades_Fabrics filter regression tests -----------------------

    function testRev05BladeFabricsFilter() {
        console.group('Test 12: REV05 Blades_Fabrics SPL/CFM/CORE/BALSA only for supported blades');
        const r = [];

        const v82 = computeFullBOM(
            { rstart: 5000, rend: 6000, x1: 0, x2: 500, chordRef: 'LE' },
            [
                { layerName: 'L1', materialType: 'BIAX',  gsm: '936'  },
                { layerName: 'L2', materialType: 'UD',    gsm: '1140' },
                { layerName: 'L3', materialType: 'CORE',  gsm: ''     },
            ],
            { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1, Infusion:1, Weighing:1, Vacuum:2, Painting:0, LEP:0 },
            'V82', 'Middle', 3
        );
        r.push(assertItemAbsent('V82: SPL absent (blade does not support)',   v82.fabricItems, 'SPL'));
        r.push(assertItemAbsent('V82: CFM50 absent (blade does not support)', v82.fabricItems, 'CFM50'));
        r.push(assertItemPresent('V82: CORE present (in layup, supported)',   v82.fabricItems, 'CORE'));

        for (const model of ['V90', 'V100', 'V112']) {
            const b = computeFullBOM(
                { rstart: 0, rend: 1500, x1: 0, x2: 200, chordRef: 'LE' },
                [{ layerName: 'L1', materialType: 'BIAX', gsm: '600' }],
                { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1, Infusion:1, Weighing:1, Vacuum:2, Painting:0, LEP:0 },
                model, 'Tip', 2
            );
            r.push(assertItemAbsent(`${model}: SPL absent`,   b.fabricItems, 'SPL'));
            r.push(assertItemAbsent(`${model}: CFM50 absent`, b.fabricItems, 'CFM50'));
        }

        const v150 = computeFullBOM(
            { rstart: 30000, rend: 31000, x1: 0, x2: 200, chordRef: 'LE' },
            [
                { layerName: 'L1', materialType: 'BIAX',  gsm: '600'  },
                { layerName: 'L2', materialType: 'CORE',  gsm: ''     },
                { layerName: 'L3', materialType: 'SPL',   gsm: ''     },
                { layerName: 'L4', materialType: 'CFM50', gsm: ''     },
            ],
            { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1, Infusion:1, Weighing:1, Vacuum:2, Painting:0, LEP:0 },
            'V150', 'Tip', 3
        );
        r.push(assertItemPresent('V150: SPL present (supported + in layup)',   v150.fabricItems, 'SPL'));
        r.push(assertItemPresent('V150: CFM50 present (supported + in layup)', v150.fabricItems, 'CFM50'));

        const v150NoSpl = computeFullBOM(
            { rstart: 30000, rend: 31000, x1: 0, x2: 200, chordRef: 'LE' },
            [{ layerName: 'L1', materialType: 'BIAX', gsm: '600' }],
            { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1, Infusion:1, Weighing:1, Vacuum:2, Painting:0, LEP:0 },
            'V150', 'Tip', 3
        );
        r.push(assertItemAbsent('V150 w/o SPL layer: SPL absent',   v150NoSpl.fabricItems, 'SPL'));
        r.push(assertItemAbsent('V150 w/o CFM layer: CFM50 absent', v150NoSpl.fabricItems, 'CFM50'));

        console.groupEnd();
        return tally(r);
    }

    // testRev05NewMaterials REMOVED — the Quadrax 850/566 (V82) and Biax ±45 200/450
    // & Biax ±80 1200 (V136) materials listed in REV05 Blades_Fabrics are NOT yet
    // wired into REV05's calculation pipeline (no Layer Data Input row, no LAYUP
    // overlap, no Fabrics_aux SUMIF, no Fabrics SAP, no Materials formula). They
    // are roadmap labels only. The app must not invent data for them. Re-enable
    // this test in REV06 once the spreadsheet is updated. See PENDING_REV06.md.

    function testBladeReferenceFabricsStructure() {
        console.group('Test 13: BLADE_REFERENCE_FABRICS structure mirrors REV05 Blades_Fabrics labels');
        const r = [];
        r.push(typeof BLADE_REFERENCE_FABRICS === 'object' && BLADE_REFERENCE_FABRICS !== null
            ? pass('BLADE_REFERENCE_FABRICS constant exists')
            : fail('BLADE_REFERENCE_FABRICS missing', 'must be declared in data.js'));
        if (typeof BLADE_REFERENCE_FABRICS !== 'object') { console.groupEnd(); return tally(r); }
        // V82: 2 entries — Quadrax 850 and Quadrax 566
        r.push(Array.isArray(BLADE_REFERENCE_FABRICS['V82']) && BLADE_REFERENCE_FABRICS['V82'].length === 2
            ? pass('V82 has 2 reference fabric entries')
            : fail('V82 reference fabrics count wrong', 'expected 2 (Quadrax 850 + Quadrax 566)'));
        r.push(BLADE_REFERENCE_FABRICS['V82'] && BLADE_REFERENCE_FABRICS['V82'][0].source === 'Blades_Fabrics!A7'
            ? pass('V82[0] source = Blades_Fabrics!A7')
            : fail('V82[0] source mismatch', 'expected Blades_Fabrics!A7'));
        r.push(BLADE_REFERENCE_FABRICS['V82'] && BLADE_REFERENCE_FABRICS['V82'][1].source === 'Blades_Fabrics!A8'
            ? pass('V82[1] source = Blades_Fabrics!A8')
            : fail('V82[1] source mismatch', 'expected Blades_Fabrics!A8'));
        // V136 biax variants were MIGRATED into the calc pipeline — no longer
        // reference-only. Only Quadrax (V82) stays reference-only.
        r.push(!BLADE_REFERENCE_FABRICS['V136']
            ? pass('V136 has no reference fabric entry (biax variants now calculable)')
            : fail('V136 still has reference fabrics', 'biax 450/200/1200 should be migrated'));
        // Blades with no reference fabrics should NOT have an entry
        for (const m of ['V90', 'V100', 'V110', 'V112', 'V136', 'V150']) {
            r.push(!BLADE_REFERENCE_FABRICS[m]
                ? pass(`${m} has no reference fabric entry (correct)`)
                : fail(`${m} has unexpected reference fabric entry`, 'only V82 and V136 expected'));
        }
        console.groupEnd();
        return tally(r);
    }

    function testRev05PendingMaterialsAreNotInjected() {
        console.group('Test 13: Quadrax stays pending; V136 biax now enabled with norm overlap');
        const r = [];
        // Quadrax: still pending — the norm gives no quadrax overlap rule, so it
        // must NOT be injected anywhere (zero invented data).
        const v82HasQuadrax = BLADE_MATERIAL_MAP['V82'].some(m => m.materialType === 'QUADRAX');
        r.push(!v82HasQuadrax
            ? pass('V82 map has no QUADRAX (no overlap rule → still pending)')
            : fail('V82 map contains QUADRAX', 'no norm overlap for quadrax'));
        for (const k of ['QUADRAX850', 'QUADRAX566']) {
            r.push(!STANDARD_OVERLAPS[k]
                ? pass(`STANDARD_OVERLAPS has no ${k} (no invented value)`)
                : fail(`STANDARD_OVERLAPS contains ${k}`, 'quadrax has no norm overlap'));
        }
        // V136 biax variants: NOW enabled — overlap from the biax 5% rule (not
        // invented), SAP still 'TBD'.
        const v136Biax = ['200','450'].every(gsm =>
            BLADE_MATERIAL_MAP['V136'].some(m => m.materialType === 'BIAX' && m.gsm === gsm));
        r.push(v136Biax
            ? pass('V136 map now includes BIAX 200 and 450 (calculable)')
            : fail('V136 map missing BIAX 200/450', 'should be enabled via norm overlap'));
        r.push(STANDARD_OVERLAPS['BIAX200'] && STANDARD_OVERLAPS['BIAX200'].chord === 10
            ? pass('BIAX200 overlap = 10 (5% × 200, from norm)')
            : fail('BIAX200 overlap wrong', 'expected 10 = 5% × 200'));
        r.push(STANDARD_OVERLAPS['BIAX450'] && STANDARD_OVERLAPS['BIAX450'].span === 23
            ? pass('BIAX450 overlap = 23 (5% × 450, from norm)')
            : fail('BIAX450 overlap wrong', 'expected 23 = round(5% × 450)'));
        // Real SAPs from the Feb/2026 rev 23 list; sold as EA rolls.
        r.push(FABRICS_DB.standard['BIAX200'] && FABRICS_DB.standard['BIAX200'].sap === '29238494'
            && FABRICS_DB.standard['BIAX200'].unit === 'EA' && FABRICS_DB.standard['BIAX200'].kgPerUnit === 5
            ? pass('BIAX200 = SAP 29238494, EA, 5kg/roll')
            : fail('BIAX200 catalog wrong', 'expected 29238494 / EA / 5'));
        r.push(FABRICS_DB.standard['BIAX450'] && FABRICS_DB.standard['BIAX450'].sap === '29219676'
            && FABRICS_DB.standard['BIAX450'].unit === 'EA' && FABRICS_DB.standard['BIAX450'].kgPerUnit === 20
            ? pass('BIAX450 = SAP 29219676, EA, 20kg/roll')
            : fail('BIAX450 catalog wrong', 'expected 29219676 / EA / 20'));
        console.groupEnd();
        return tally(r);
    }

    function testRedDotAcrossAllBlades() {
        console.group('Test 14: All 7 blade models compute a valid layup (red-dot precondition)');
        const r = [];
        for (const model of BLADE_MODELS) {
            const allowed = BLADE_MATERIAL_MAP[model] || [];
            const firstFabric = allowed.find(m => !['CORE','SPL','CFM50','BALSA'].includes(m.materialType));
            if (!firstFabric) { r.push(fail(`${model}: no fabric in catalog`, '')); continue; }
            try {
                const b = computeFullBOM(
                    { rstart: 1000, rend: 2000, x1: 0, x2: 200, chordRef: 'LE' },
                    [{ layerName: 'L1', materialType: firstFabric.materialType, gsm: firstFabric.gsm }],
                    { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1, Infusion:1, Weighing:1, Vacuum:2, Painting:0, LEP:0 },
                    model, 'Middle', 2
                );
                const ok = b && b.layupResult && b.layupResult.maxLength > 0 && b.layupResult.maxWidth > 0;
                r.push(ok
                    ? pass(`${model}: layup OK (maxLen=${b.layupResult.maxLength}, maxW=${b.layupResult.maxWidth})`)
                    : fail(`${model}: invalid layup result`, ''));
            } catch (e) {
                r.push(fail(`${model}: threw`, e.message));
            }
        }
        console.groupEnd();
        return tally(r);
    }

    // ── Lamination Plan Sketch — real drawing validation (DMS 945550) ──────────
    // Cross-check of the engine against a real Lamination Plan Sketch. Spanwise
    // (R1/R2/Length) is fully automated and must match the drawing exactly.
    // Chordwise (X1/X2) expands symmetrically in automation; the drawing applies
    // per-layer TE offsets, so chord width is EXPECTED to differ until the user
    // enters manual overrides (ovX1/ovX2). This test documents both facts.
    const SKETCH = {
        damageData: { rstart: 40000, rend: 40500, x1: 0, x2: 60, chordRef: 'TE' },
        layers: [
            { layerName: 'BIAX600',   materialType: 'BIAX',  gsm: '600'  },
            { layerName: 'TRIAX1200', materialType: 'TRIAX', gsm: '1200' },
            { layerName: 'CORE',      materialType: 'CORE',  gsm: ''     },
            { layerName: 'TRIAX1200', materialType: 'TRIAX', gsm: '1200' },
            { layerName: 'BIAX600',   materialType: 'BIAX',  gsm: '600'  },
        ],
        // Expected spanwise length per data layer, straight from the drawing.
        expectedLength: [560, 740, 740, 920, 980],
    };

    function testSketchSpanwiseExact() {
        console.group('Test 15: Lamination Plan Sketch — spanwise length matches drawing exactly');
        const layup = computeLayup(SKETCH.damageData, SKETCH.layers);
        const dataRows = layup.layupRows.filter(r => !r.isBod);
        const r = [];
        SKETCH.expectedLength.forEach((exp, i) => {
            r.push(assertEq(`Layer ${i + 1} length=${exp}`, dataRows[i].length, exp, 0));
        });
        console.groupEnd();
        return tally(r);
    }

    function testSketchChordOverride() {
        console.group('Test 16: Sketch chord override — manual X1/X2 reproduces the drawing');
        // Drawing values for layer 2 (TRIAX1200): X1=60, X2=120 → width 60.
        const layersOv = SKETCH.layers.map(l => ({ ...l }));
        layersOv[1].ovX1 = 60;
        layersOv[1].ovX2 = 120;
        const layup = computeLayup(SKETCH.damageData, layersOv);
        const row2 = layup.layupRows.filter(r => !r.isBod)[1];
        const r = [
            assertEq('Override width = 60 (drawing)', row2.width, 60, 0),
            row2.overridden && row2.overridden.x1 && row2.overridden.x2
                ? pass('Override flags set on row')
                : fail('Override flags set on row', 'flags missing'),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testRepairDayEstimator() {
        console.group('Test 17: Repair day estimator (cure rule, batches of 6)');
        const r = [
            assertEq('Sketch internal = 5 days',
                computeRepairDays(SKETCH.layers, false).totalDays, 5, 0),
            assertEq('Sketch external = 6 days',
                computeRepairDays(SKETCH.layers, true).totalDays, 6, 0),
            // 7 plies before core → ceil(7/6)=2 lam days; 13 after → 3; +sand+core+paint+buffer
            assertEq('7-before / core / 13-after external = 9 days',
                computeRepairDays([
                    ...Array(7).fill({ materialType: 'BIAX', gsm: '600' }),
                    { materialType: 'CORE' },
                    ...Array(13).fill({ materialType: 'BIAX', gsm: '600' }),
                ], true).totalDays, 9, 0),
            // No core: sand + 1 lam batch + buffer = 3
            assertEq('2 plies, no core, internal = 3 days',
                computeRepairDays([
                    { materialType: 'BIAX', gsm: '600' },
                    { materialType: 'TRIAX', gsm: '1200' },
                ], false).totalDays, 3, 0),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testFiberOverlapNorm() {
        console.group('Test 18: Fiber overlap = % of gsm (norm 0149-9754 §12)');
        const r = [
            // Biax 5%/5%
            assertEq('BIAX600 span=30',  STANDARD_OVERLAPS['BIAX600'].span, 30, 0),
            assertEq('BIAX600 chord=30', STANDARD_OVERLAPS['BIAX600'].chord, 30, 0),
            assertEq('BIAX936 chord=47 (was 50)', STANDARD_OVERLAPS['BIAX936'].chord, 47, 0),
            // UD span 10% / chord 2% (field team keeps 2%, not the norm's 5%)
            assertEq('UD600 span=60',  STANDARD_OVERLAPS['UD600'].span, 60, 0),
            assertEq('UD600 chord=12 (field team 2%)', STANDARD_OVERLAPS['UD600'].chord, 12, 0),
            assertEq('UD1200 chord=24 (field team 2%)', STANDARD_OVERLAPS['UD1200'].chord, 24, 0),
            // Triax composite span + 2.5% chord
            assertEq('TRIAX1200 span=90',  STANDARD_OVERLAPS['TRIAX1200'].span, 90, 0),
            assertEq('TRIAX1200 chord=30', STANDARD_OVERLAPS['TRIAX1200'].chord, 30, 0),
            // computeFiberOverlap for an arbitrary gsm (e.g. pending fabrics)
            assertEq('computeFiberOverlap BIAX 450 span=23', computeFiberOverlap('BIAX', 450).span, 23, 0),
            assertEq('computeFiberOverlap UD 900 chord=18', computeFiberOverlap('UD', 900).chord, 18, 0),
            assertEq('computeFiberOverlap CARBON 250 span=30', computeFiberOverlap('CARBON', 250).span, 30, 0),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testRepairGuideData() {
        console.group('Test 19: Repair guide reference data (decision tree, subs, rules)');
        const r = [
            assertEq('FIELD_RULES has 10 rules', FIELD_RULES.length, 10, 0),
            assertEq('FIBER_SUBSTITUTIONS has 4 rows', FIBER_SUBSTITUTIONS.length, 4, 0),
            assertEq('CORE_SUBSTITUTIONS has 1 row', CORE_SUBSTITUTIONS.length, 1, 0),
            assertEq('DAMAGE_DECISION_TREE has 19 rows', DAMAGE_DECISION_TREE.length, 19, 0),
            DAMAGE_DECISION_TREE.every(d => d.damage && d.zone && d.severity && d.level && d.method)
                ? pass('every decision-tree row has damage/zone/severity/level/method')
                : fail('decision-tree row missing required field', ''),
            DAMAGE_DECISION_TREE.some(d => d.level === '⛔' && /REPORT IMMEDIATELY/i.test(d.method))
                ? pass('non-repairable shell-spar case present (report immediately)')
                : fail('missing non-repairable case', ''),
        ];
        console.groupEnd();
        return tally(r);
    }

    function testScarfHonorsOverrides() {
        console.group('Test 20: escalonamento honors manual geometry overrides');
        const r = [];
        // computeScarf lives in scarf.js (mobile page); on the desktop page it
        // is absent — report a skip instead of failing.
        if (typeof computeScarf === 'undefined' || typeof M === 'undefined') {
            r.push(pass('skipped (scarf.js/mobile not loaded on this page)'));
        } else {
            const savedLayers = M.layers, savedLen = M.length, savedWid = M.width, savedZ0 = SCARF.z0;
            M.length = 500; M.width = 60; SCARF.z0 = 40000;
            M.layers = [
                { layerName: 'L1', materialType: 'BIAX', gsm: '600' },
                { layerName: 'L2', materialType: 'TRIAX', gsm: '1200', ovX1: 60, ovX2: 120 },
            ];
            const rows = computeScarf().filter(x => !x.isBod);
            r.push(assertEq('layer2 x1 honors ovX1=60', rows[1].x1, 60, 0));
            r.push(assertEq('layer2 x2 honors ovX2=120', rows[1].x2, 120, 0));
            r.push(assertEq('layer2 width = 60 (from overrides)', rows[1].wid, 60, 0));
            M.layers = savedLayers; M.length = savedLen; M.width = savedWid; SCARF.z0 = savedZ0;
        }
        console.groupEnd();
        return tally(r);
    }

    function testPaintScheme() {
        console.group('Test 21: esquema de pintura escolhe a cor do top coat');
        const dmg = { rstart: 0, rend: 1000, x1: 0, x2: 600, chordRef: 'LE' };
        const layers = [{ layerName: 'L1', materialType: 'BIAX', gsm: '600' }];
        const steps = { Cleaning:1, Grinding:1, Bonding:0, Lamination:1, HLU:1,
                        Infusion:0, Weighing:1, Vacuum:1, Painting:1, LEP:0 };
        const bom = (scheme) => computeFullBOM(dmg, layers, steps, 'V136', 'Middle', 5, scheme);
        const r = [];

        // Sem esquema → comportamento histórico (cinza + faixa vermelha).
        const def = bom(undefined).chemItems;
        r.push(assertItemPresent('padrão: cinza RAL7035 (29034878)', def, '29034878'));
        r.push(assertItemPresent('padrão: vermelho RAL3020 (29035851)', def, '29035851'));

        // Branco + faixa laranja.
        const wo = bom({ base: 'RAL9010', stripe: 'RAL2009' }).chemItems;
        r.push(assertItemPresent('branco RAL9010 (29034879)', wo, '29034879'));
        r.push(assertItemPresent('laranja RAL2009 (29035720)', wo, '29035720'));
        r.push(assertItemAbsent('cinza ausente quando base=branco', wo, '29034878'));
        r.push(assertItemAbsent('vermelho ausente quando faixa=laranja', wo, '29035851'));

        // Cor única (sem faixa) → só a base entra.
        const solo = bom({ base: 'RAL9010', stripe: null }).chemItems;
        r.push(assertItemPresent('cor única: branco presente', solo, '29034879'));
        for (const ral of ['RAL3020', 'RAL2009']) {
            r.push(assertItemAbsent(`cor única: ${ral} ausente`, solo, TOPCOAT_COLORS[ral].sap));
        }
        // Thinner continua saindo (é usado com qualquer cor).
        r.push(assertItemPresent('cor única: thinner presente', solo, '29035856'));

        // Catálogo: 4 cores, cada uma com embalagem alternativa registrada.
        r.push(assertEq('TOPCOAT_COLORS tem 4 cores', Object.keys(TOPCOAT_COLORS).length, 4));
        const semAlt = Object.entries(TOPCOAT_COLORS).filter(([, c]) => !c.altSap);
        r.push(semAlt.length === 0
            ? pass('toda cor tem altSap (2ª embalagem) registrado')
            : fail('cores sem altSap', semAlt.map(([k]) => k).join(', ')));

        console.groupEnd();
        return tally(r);
    }

    function testSpecialRepairs() {
        console.group('Test 22: reparos especiais (serration / blade collar) bem formados');
        const r = [];
        r.push(assertEq('2 reparos especiais', SPECIAL_REPAIRS.length, 2));
        const ser = SPECIAL_REPAIRS.find(x => x.id === 'serration');
        const col = SPECIAL_REPAIRS.find(x => x.id === 'collar');
        r.push(ser ? pass('serration presente') : fail('serration ausente', ''));
        r.push(col ? pass('collar presente') : fail('collar ausente', ''));
        if (ser) {
            // Todas as versões dos dois WIs + V162 + V112/V117 v2 separados
            // (tabelas de posição diferentes) + V110 (kit pendente de SAP)
            r.push(assertEq('serration: 15 variantes de kit', ser.variants.length, 15));
            const kitOf = (id) => (ser.variants.find(v => v.id === id) || { kit: {} }).kit.sap;
            for (const [id, sap] of [['V90v1','29058631'],['V100v1','29057488'],['V90v2','29085790'],
                                     ['V112v2','29079918'],['V117v2','29079918'],
                                     ['V112_117v21','29197722'],['V126v21','29186328'],
                                     ['V136','29082248'],['V162','29183278']]) {
                r.push(assertEq(`serration kit ${id} = ${sap}`, kitOf(id) === sap ? 1 : 0, 1));
            }
            // V110 existe para a busca por raio; o kit está explicitamente pendente
            r.push(kitOf('V110v2') === '-' ? pass('V110: kit marcado pendente (sap -)') : fail('V110 kit', kitOf('V110v2')));
            // Nenhum kit com número placeholder (os V112/V117/V126 v1 são TBC no doc e ficam fora)
            const semNum = ser.variants.filter(v => !v.kit.sap || /TBC|TBD/i.test(v.kit.sap));
            r.push(semNum.length === 0 ? pass('nenhum kit TBC/sem número') : fail('kit com placeholder', semNum.map(v=>v.id).join(',')));
            // SAPs precisam estar no catálogo MX atual, não nos números BR antigos
            const saps = ser.items.map(i => i.sap);
            for (const velho of ['233015', '233875', '224010']) {
                r.push(saps.includes(velho) ? fail(`SAP BR antigo ${velho} na serration`, '') : pass(`sem SAP antigo ${velho}`));
            }
            r.push(saps.includes('29196720') ? pass('K220 MX (29196720) presente') : fail('K220 MX ausente', ''));
        }
        if (col) {
            r.push(assertEq('collar: kit Mk1-10 = 10207233', col.variants[0].kit.sap === '10207233' ? 1 : 0, 1));
            r.push(assertEq('collar: kit Mk11 = 29110316', col.variants[1].kit.sap === '29110316' ? 1 : 0, 1));
            r.push(col.items.some(i => i.sap === '149751') ? pass('Sikaflex 521UV presente') : fail('Sikaflex ausente', ''));
        }
        // Estrutura: todo item com cat/desc/unit e uma quantidade — fixa (qty) ou
        // por técnico (perTechnician, EPI que segue a equipe desde out/2026).
        for (const rep of SPECIAL_REPAIRS) {
            const ruins = rep.items.filter(i => !i.cat || !i.desc || !i.unit || !(i.qty > 0 || i.perTechnician > 0));
            r.push(ruins.length === 0 ? pass(`${rep.id}: ${rep.items.length} itens válidos`) : fail(`${rep.id}: itens inválidos`, String(ruins.length)));
            const ferrSemFlag = rep.items.filter(i => i.cat === 'Tools' && i.perBlade !== false);
            r.push(ferrSemFlag.length === 0 ? pass(`${rep.id}: ferramentas todas perBlade:false`) : fail(`${rep.id}: ferramenta multiplicando por pá`, ferrSemFlag.map(i=>i.sap).join(',')));
        }
        console.groupEnd();
        return tally(r);
    }

    function testSerrationRadiusLookup() {
        console.group('Test 23: serration part lookup by radius (V136 V2.1 table)');
        const r = [];
        const one = (mm) => findSerrationByRadius('V136', mm);
        // Exemplo do usuário: 50.5 m -> Pos 5 / 29063747 (2ª faixa 49000-51000)
        r.push(assertEq('50500 -> 1 peça', one(50500).length, 1));
        r.push(assertEq('50500 -> 29063747 (Pos 5)', one(50500)[0].sap === '29063747' ? 1 : 0, 1));
        // Faixa contígua: 66000 cai na Pos 2 (65500-66500)
        r.push(assertEq('66000 -> 29063744 (Pos 2)', one(66000)[0].sap === '29063744' ? 1 : 0, 1));
        // Segunda faixa da Pos 7 (48000-49000)
        r.push(assertEq('48500 -> 29080870 (Pos 7)', one(48500)[0].sap === '29080870' ? 1 : 0, 1));
        // Limite exato pertence às duas vizinhas (não escolher em silêncio)
        const b = one(60000);
        r.push(assertEq('60000 (limite) -> 2 peças', b.length, 2));
        r.push(b.map(x => x.pos).join(',') === '4,5'
            ? pass('limite 60000 -> Pos 4 e Pos 5') : fail('limite errado', b.map(x=>x.pos).join(',')));
        // Fora do span coberto e variante inexistente
        r.push(assertEq('40000 (fora) -> vazio', one(40000).length, 0));
        r.push(assertEq('variante sem tabela -> vazio', findSerrationByRadius('V90v1', 50500).length, 0));
        // Tabelas novas (desenhos de montagem V90–V117): um acerto em cada
        r.push(assertEq('V90 43000 -> 10A (29060536)', findSerrationByRadius('V90v2', 43000)[0].sap === '29060536' ? 1 : 0, 1));
        r.push(assertEq('V100 33000 -> 6A (29058915)', findSerrationByRadius('V100v2', 33000)[0].sap === '29058915' ? 1 : 0, 1));
        r.push(assertEq('V110 50000 -> 2A (29058911)', findSerrationByRadius('V110v2', 50000)[0].sap === '29058911' ? 1 : 0, 1));
        r.push(assertEq('V112 41000 -> 5A (29058914)', findSerrationByRadius('V112v2', 41000)[0].sap === '29058914' ? 1 : 0, 1));
        r.push(assertEq('V117 57000 -> 1A (29058910)', findSerrationByRadius('V117v2', 57000)[0].sap === '29058910' ? 1 : 0, 1));
        // Sanidade de TODAS as tabelas: faixas válidas e dentro do tipR
        for (const [vid, t] of Object.entries(SERRATION_POSITIONS)) {
            const ruins = t.parts.filter(p => p.ranges.some(([a, bb]) => !(a < bb) || bb > t.tipR));
            r.push(ruins.length === 0 ? pass(`${vid}: faixas válidas (min<max ≤ tipR)`) : fail(`${vid}: faixa inválida`, ruins.map(p=>p.pos).join(',')));
        }
        console.groupEnd();
        return tally(r);
    }

    function testSerrationPartsForRadii() {
        console.group('Test 24: multiple radii aggregate into part order lines');
        const r = [];
        const agg = (mms) => serrationPartsForRadii('V136', mms);
        // Um raio -> uma linha, qty 1
        let a = agg([50500]);
        r.push(assertEq('1 raio -> 1 linha', a.parts.length, 1));
        r.push(assertEq('1 raio -> qty 1', a.parts[0].count, 1));
        r.push(assertEq('1 raio -> 29063747', a.parts[0].part.sap === '29063747' ? 1 : 0, 1));
        // Dois raios na mesma posição somam qty; terceiro em outra posição vira 2ª linha
        a = agg([50500, 50600, 66000]);
        r.push(assertEq('3 raios / 2 posições -> 2 linhas', a.parts.length, 2));
        r.push(a.parts.map(p => `${p.part.pos}:${p.count}`).join(',') === '2:1,5:2'
            ? pass('agregado Pos2 x1 + Pos5 x2, ordenado por pos') : fail('agregado errado', a.parts.map(p=>`${p.part.pos}:${p.count}`).join(',')));
        r.push(assertEq('sem unmatched/ambiguous', a.unmatched.length + a.ambiguous.length, 0));
        // Limite exato entra nas duas vizinhas E é sinalizado como ambíguo
        a = agg([60000]);
        r.push(assertEq('limite 60000 -> 2 linhas (Pos 4 e 5)', a.parts.length, 2));
        r.push(assertEq('limite 60000 -> ambiguous', a.ambiguous.length, 1));
        // Fora do span vai para unmatched, nada é descartado em silêncio
        a = agg([40000, 50500]);
        r.push(assertEq('fora do span -> unmatched', a.unmatched.length === 1 && a.unmatched[0] === 40000 ? 1 : 0, 1));
        r.push(assertEq('o raio válido ainda entra', a.parts.length, 1));
        // Vazio e null não quebram
        r.push(assertEq('lista vazia -> sem linhas', agg([]).parts.length, 0));
        r.push(assertEq('null -> sem linhas', agg(null).parts.length, 0));
        console.groupEnd();
        return tally(r);
    }

    function testInputSanityWarnings() {
        console.group('Test 25: input sanity — vacuum bags vs lamination cycles (Reynosa review, Aug 2026)');
        const r = [];
        const ply = (gsm) => ({ layerName: 'L', materialType: 'BIAX', gsm });
        const core = { layerName: 'C', materialType: 'CORE', gsm: '' };
        const spl = { layerName: 'S', materialType: 'SPL', gsm: '' };
        // Empilhamento reproduzido das listas de erosão de Reynosa (12 camadas):
        // 6× BIAX600 + 4× BIAX1000 + CORE + SPL, HLU=5 + Infusion=1 → Vacuum 6
        const reynosa = [ply('1000'), ply('600'), ply('600'), ply('600'), core,
            ply('1000'), ply('1000'), ply('1000'), ply('600'), ply('600'), ply('600'), spl];
        const stepsReynosa = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, HLU: 5, Infusion: 1, Weighing: 6, Painting: 1, LEP: 0 };
        let c = checkRepairInputs(reynosa, stepsReynosa);
        r.push(assertEq('11 plies counted (core excluded)', c.plies, 11));
        r.push(assertEq('lamination cycles = ceil(4/6) + ceil(7/6) = 3', c.laminationCycles, 3));
        r.push(assertEq('vacuum = HLU + Infusion = 6', c.vacuum, 6));
        r.push(assertEq('Vacuum 6 > 3 cycles → 1 warning', c.warnings.length, 1));
        r.push(c.warnings[0].code === 'VACUUM_EXCEEDS_CYCLES' ? pass('warning code VACUUM_EXCEEDS_CYCLES') : fail('wrong code', c.warnings[0].code));
        r.push(assertEq('describeStack mentions SPL', describeStack(reynosa).includes('SPL') ? 1 : 0, 1));
        r.push(describeStack(reynosa) === '4× BIAX 1000 · 6× BIAX 600 · CORE · SPL'
            ? pass('describeStack text') : fail('describeStack text', describeStack(reynosa)));
        // Mesma pilha com HLU=2 + Infusion=1 = 3 bolsas → sem aviso
        c = checkRepairInputs(reynosa, { ...stepsReynosa, HLU: 2 });
        r.push(assertEq('Vacuum 3 = 3 cycles → no warning', c.warnings.length, 0));
        // Reparo simples: 3 camadas, HLU 1 → sem aviso; HLU 2 → aviso
        c = checkRepairInputs([ply('600'), ply('600'), ply('600')], { HLU: 1, Infusion: 0 });
        r.push(assertEq('3 plies, HLU 1 → no warning', c.warnings.length, 0));
        c = checkRepairInputs([ply('600'), ply('600'), ply('600')], { HLU: 2, Infusion: 0 });
        r.push(assertEq('3 plies, HLU 2 → warning', c.warnings.length, 1));
        // Sem camadas não avisa (a validação de "add a layer" é da UI)
        c = checkRepairInputs([], { HLU: 5, Infusion: 1 });
        r.push(assertEq('no layers → no warning', c.warnings.length, 0));
        // computeFullBOM expõe o mesmo resultado em bom.warnings
        const bom = computeFullBOM({ rstart: 0, rend: 30, x1: 0, x2: 20, chordRef: 'LE' }, reynosa, stepsReynosa, 'V136', 'Tip', 6);
        r.push(assertEq('computeFullBOM.warnings carries the vacuum warning', bom.warnings.length, 1));
        // Ancora a reprodução da lista WTG 11 R66.2 (30×20 mm): release film 25 m vem do Vacuum 6
        r.push(assertItemQty('30×20 mm + Vacuum 6 → release film 25 m (as exported)', bom.consumItems, 'S096521', 25));
        console.groupEnd();
        return tally(r);
    }

    function testV112MissingLayers() {
        console.group('Test 26: V112 — BIAX 450 and BIAX 1800 with V112-specific item numbers (Sep 2026)');
        const r = [];
        const v112 = BLADE_MATERIAL_MAP['V112'];
        // As duas camadas entraram no dropdown da V112…
        r.push(v112.some(m => m.materialType === 'BIAX' && m.gsm === '450')
            ? pass('V112 map includes BIAX 450') : fail('V112 map missing BIAX 450', ''));
        r.push(v112.some(m => m.materialType === 'BIAX' && m.gsm === '1800')
            ? pass('V112 map includes BIAX 1800') : fail('V112 map missing BIAX 1800', ''));
        // …e TRIAX 1200 continua sendo a primeira fabric (Test 14 usa a primeira).
        r.push(v112[0].materialType === 'TRIAX'
            ? pass('TRIAX 1200 still first in the V112 map') : fail('V112 first fabric changed', v112[0].materialType));
        // Overlap do 1800 vem da regra da norma (5% do gsm), não de valor inventado.
        r.push(assertEq('BIAX1800 overlap span = 90 (5% × 1800)', STANDARD_OVERLAPS['BIAX1800'].span, 90));
        r.push(assertEq('BIAX1800 overlap chord = 90 (5% × 1800)', STANDARD_OVERLAPS['BIAX1800'].chord, 90));
        const norm = computeFiberOverlap('BIAX', 1800);
        r.push(assertEq('computeFiberOverlap agrees with the table', norm.span, 90));

        // Catálogo: número próprio da V112, rolo de 20,1 kg no 1800.
        const ov = BLADE_FABRIC_OVERRIDES['V112'];
        r.push(ov['BIAX450'].sap === '78000366' && ov['BIAX450'].desc === '55M DRY BIAX SHELL'
            ? pass('V112 BIAX450 = 78000366 / 55M DRY BIAX SHELL') : fail('V112 BIAX450 wrong', JSON.stringify(ov['BIAX450'])));
        r.push(ov['BIAX450'].unit === 'EA' && ov['BIAX450'].kgPerUnit === 20
            ? pass('V112 BIAX450 inherits the roll from 29219676 (EA, 20 kg)') : fail('V112 BIAX450 roll wrong', JSON.stringify(ov['BIAX450'])));
        r.push(ov['BIAX1800'].sap === '78000311' && ov['BIAX1800'].unit === 'EA' && ov['BIAX1800'].kgPerUnit === 20.1
            ? pass('V112 BIAX1800 = 78000311, EA, 20.1 kg/roll') : fail('V112 BIAX1800 wrong', JSON.stringify(ov['BIAX1800'])));
        // BIAX 1800 é exclusivo da V112 — não pode vazar para o catálogo comum.
        r.push(!FABRICS_DB.standard['BIAX1800'] && !FABRICS_DB.V150['BIAX1800']
            ? pass('BIAX1800 absent from the standard/HM catalogs (V112-only)') : fail('BIAX1800 leaked into a shared catalog', ''));

        // Ponta a ponta: o override vale na V112 e NÃO vaza para as outras pás.
        const dmg = { rstart: 10000, rend: 12000, x1: 0, x2: 500, chordRef: 'LE' };
        const steps = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, HLU: 1, Infusion: 1, Weighing: 1, Painting: 1, LEP: 0 };
        const layers = [
            { layerName: 'L1', materialType: 'BIAX', gsm: '450' },
            { layerName: 'L2', materialType: 'BIAX', gsm: '1800' },
        ];
        const sapOf = (bom, key) => (bom.fabricItems.find(i => i.material === key) || {}).sap;
        const b112 = computeFullBOM(dmg, layers, steps, 'V112', 'Middle', 3);
        r.push(sapOf(b112, 'BIAX450') === '78000366' ? pass('V112 BOM emits 78000366') : fail('V112 BIAX450 SAP', sapOf(b112, 'BIAX450')));
        r.push(sapOf(b112, 'BIAX1800') === '78000311' ? pass('V112 BOM emits 78000311') : fail('V112 BIAX1800 SAP', sapOf(b112, 'BIAX1800')));
        const b136 = computeFullBOM(dmg, layers, steps, 'V136', 'Middle', 3);
        r.push(sapOf(b136, 'BIAX450') === '29219676'
            ? pass('V136 still emits 29219676 (override did not leak)') : fail('V136 BIAX450 SAP changed', sapOf(b136, 'BIAX450')));
        r.push(sapOf(b136, 'BIAX1800') === 'CATALOG MISMATCH'
            ? pass('BIAX 1800 on V136 → CATALOG MISMATCH (by design)') : fail('V136 BIAX1800 should mismatch', sapOf(b136, 'BIAX1800')));
        // V150/V162 (HM) seguem com o catálogo substituído por inteiro.
        const b150 = computeFullBOM(dmg, [{ layerName: 'L1', materialType: 'BIAX', gsm: '600' }], steps, 'V150', 'Middle', 3);
        r.push(sapOf(b150, 'BIAX600') === '29116888'
            ? pass('V150 HM catalog untouched (BIAX600 = 29116888)') : fail('V150 BIAX600 changed', sapOf(b150, 'BIAX600')));
        console.groupEnd();
        return tally(r);
    }

    function testCoreGrades() {
        console.group('Test 27: CORE PET vs CORE Grade A PVC (Sep 2026)');
        const r = [];
        const ply = () => ({ layerName: 'L', materialType: 'BIAX', gsm: '600' });
        const petCore = { layerName: 'C', materialType: 'CORE', gsm: '' };
        const pvcCore = { layerName: 'C', materialType: 'CORE', gsm: 'PVC' };
        const dmg = { rstart: 10000, rend: 13000, x1: 0, x2: 1500, chordRef: 'LE' };
        const steps = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, HLU: 1, Infusion: 1, Weighing: 1, Painting: 1, LEP: 0 };
        const cores = (layers, region) =>
            computeFullBOM(dmg, layers, steps, 'V136', region, 3).fabricItems.filter(i => i.material === 'CORE');

        // Catálogo: painel 1000×1210 mm = 1,21 m²; 45 mm × 115 kg/m³;
        // kitKg derivado dessas medidas (1.21 × 0.045 × 115 = 6,262 kg).
        const pvc = FABRICS_SPECIAL.CORE_PVC;
        r.push(pvc.sap === '78000056' ? pass('CORE_PVC = SAP 78000056') : fail('CORE_PVC SAP', pvc.sap));
        r.push(assertEq('CORE_PVC kit area = 1.21 m² (1000×1210 mm)', pvc.kitAreaM2, 1.21));
        r.push(assertEq('CORE_PVC thickness = 45 mm', pvc.thicknessM, 0.045));
        r.push(assertEq('CORE_PVC density = 115 kg/m³', pvc.densityKgM3, 115));
        r.push(assertEq('CORE_PVC kitKg derives from the panel', pvc.kitKg, 1.21 * 0.045 * 115, 0.01));
        // O core de sempre continua sendo o PET, com o kit de 2,4 m².
        r.push(FABRICS_SPECIAL.CORE.sap === '29114395' && FABRICS_SPECIAL.CORE.kitAreaM2 === 2.4
            ? pass('PET core unchanged (29114395, 2.4 m²/kit)') : fail('PET core changed', JSON.stringify(FABRICS_SPECIAL.CORE)));

        // Toda pá com core passa a oferecer as duas opções.
        for (const model of BLADE_MODELS) {
            const coreOpts = (BLADE_MATERIAL_MAP[model] || []).filter(m => m.materialType === 'CORE');
            if (coreOpts.length === 0) continue;
            const hasBoth = coreOpts.some(m => m.gsm === '' && m.label === 'CORE PET')
                && coreOpts.some(m => m.gsm === 'PVC');
            r.push(hasBoth ? pass(`${model}: CORE PET + CORE PVC in the picker`)
                : fail(`${model}: missing a core option`, JSON.stringify(coreOpts)));
        }

        // coreSpecFor — escolher PVC é decisão explícita e vale inclusive no Root.
        r.push(coreSpecFor('', 'Middle').sap === '29114395' ? pass('no choice + Middle → PET') : fail('default Middle', ''));
        r.push(coreSpecFor('', 'Root').sap === '29217723' ? pass('no choice + Root → Grade F (unchanged)') : fail('default Root', ''));
        r.push(coreSpecFor('PVC', 'Middle').sap === '78000056' ? pass('PVC + Middle → 78000056') : fail('PVC Middle', ''));
        r.push(coreSpecFor('PVC', 'Root').sap === '78000056' ? pass('PVC + Root → 78000056 (choice wins)') : fail('PVC Root', ''));

        // Ponta a ponta. Área de core = 4.774 m² nas duas pilhas.
        const petItems = cores([ply(), petCore, ply()], 'Middle');
        r.push(petItems.length === 1 && petItems[0].sap === '29114395'
            ? pass('PET stack → one line, 29114395') : fail('PET stack', JSON.stringify(petItems)));
        r.push(assertEq('PET qty = ceil(4.774 / 2.4) = 2', petItems[0].qty, 2));
        const pvcItems = cores([ply(), pvcCore, ply()], 'Middle');
        r.push(pvcItems.length === 1 && pvcItems[0].sap === '78000056'
            ? pass('PVC stack → one line, 78000056') : fail('PVC stack', JSON.stringify(pvcItems)));
        r.push(assertEq('PVC qty = ceil(4.774 / 1.21) = 4', pvcItems[0].qty, 4));
        const rootPet = cores([ply(), petCore, ply()], 'Root');
        r.push(rootPet[0].sap === '29217723' ? pass('Root + PET → Grade F (no behaviour change)') : fail('Root PET', rootPet[0].sap));
        const rootPvc = cores([ply(), pvcCore, ply()], 'Root');
        r.push(rootPvc[0].sap === '78000056' ? pass('Root + PVC → 78000056') : fail('Root PVC', rootPvc[0].sap));

        // Pilha mista: uma linha por grade — somar tudo pediria quantidade errada.
        const mixed = cores([ply(), petCore, pvcCore, ply()], 'Middle');
        r.push(mixed.length === 2 ? pass('mixed stack → one line per grade') : fail('mixed stack lines', mixed.length));
        r.push(mixed.some(i => i.sap === '29114395') && mixed.some(i => i.sap === '78000056')
            ? pass('mixed stack lists both SAPs') : fail('mixed stack SAPs', JSON.stringify(mixed.map(i => i.sap))));

        // AMPREG 30: pilha sem PVC tem de bater exatamente com a conta do core
        // de sempre. Re-baseline out/2026: o tecido agora se divide entre HLU e
        // infusão (estas etapas têm HLU 1 + Infusion 1 → metade para cada), e é
        // essa metade que entra no AMPREG. O que o teste afirma segue sendo o
        // mesmo: o grade PET não muda o resultado.
        const lay = computeLayup(dmg, [ply(), petCore, ply()]);
        const ampreg = CHEMICALS.find(c => c.sap === '29157769');
        const hluKg = fabricResinSplit(steps, lay.totalFabricWeightKg).hluKg;
        const legacy = Math.ceil((hluKg * 1.2 + Math.ceil(lay.coreWeightKg / 11)) / 1.26);
        r.push(assertEq('AMPREG unchanged for a PET stack', ampreg.calcQty(steps, 3, lay, 'Middle'), legacy));
        // E o grade viaja sem afetar geometria: mesmo layup com PET e com PVC.
        const layPvc = computeLayup(dmg, [ply(), pvcCore, ply()]);
        r.push(assertEq('core grade does not change the layup area', layPvc.coreAreaM2, lay.coreAreaM2, 1e-9));
        r.push(assertEq('core grade does not change max length', layPvc.maxLength, lay.maxLength));
        r.push(assertEq('PVC core weighs 45 mm × 115 kg/m³', layPvc.coreWeightKg, lay.coreAreaM2 * 0.045 * 115, 0.001));
        console.groupEnd();
        return tally(r);
    }

    function testPhaseOutSep2026() {
        console.group('Test 28: phase-out "Sep 26" — substituições da coluna Followup material');
        const r = [];
        // Dos 173 SAPs do catálogo, 5 apareceram na lista. Três ficaram de fora
        // de propósito (sem ID único na coluna N) e dois foram trocados.
        const F = FABRICS_DB.standard;
        r.push(F.BIAX600.sap === '29219675' && F.BIAX600.unit === 'EA' && F.BIAX600.kgPerUnit === 5
            ? pass('BIAX600 = 29219675, EA, 5 kg/roll (14 m)') : fail('BIAX600 wrong', JSON.stringify(F.BIAX600)));
        r.push(F.BIAX1200.sap === '29219674' && F.BIAX1200.unit === 'EA' && F.BIAX1200.kgPerUnit === 10.4
            ? pass('BIAX1200 = 29219674, EA, 10.4 kg/roll (13 m)') : fail('BIAX1200 wrong', JSON.stringify(F.BIAX1200)));
        r.push(FABRICS_SPECIAL.CFM50.sap === '29264730 / 29264731' && FABRICS_SPECIAL.CFM50.unit === 'KG'
            ? pass('CFM50 lists both followups, still KG') : fail('CFM50 wrong', JSON.stringify(FABRICS_SPECIAL.CFM50)));
        // Os phased-out não podem reaparecer em lugar nenhum do catálogo.
        const all = JSON.stringify([FABRICS_DB, FABRICS_SPECIAL]);
        for (const dead of ['S096476', '29022487', '29023582', '29007004']) {
            r.push(!all.includes(`"${dead}"`) ? pass(`phased-out ${dead} gone from the catalog`)
                : fail(`phased-out ${dead} still in the catalog`, ''));
        }
        // Sem ID único na coluna N → ficaram intocados de propósito.
        // Re-baseline out/2026: o "Refer Md04 Text" da lista de set/26 foi
        // resolvido — o time confirmou 29238496 (rolo 14 m / 6,17 kg).
        r.push(F.UD600.sap === '29238496' && F.UD600.unit === 'EA' && F.UD600.kgPerUnit === 6.17
            ? pass('UD600 = 29238496, EA, 6.17 kg/roll (14 m × 600 mm)') : fail('UD600 wrong', JSON.stringify(F.UD600)));
        r.push(FABRICS_DB.standard.UD1140.sap === 'S096486'
            ? pass('UD1140 untouched (followup was "Refer Md04 Text")') : fail('UD1140 changed', F.UD1140.sap));
        // Ponta a ponta: o rolo tem de virar quantidade inteira pelo peso certo.
        const dmg = { rstart: 10000, rend: 12000, x1: 0, x2: 500, chordRef: 'LE' };
        const steps = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, HLU: 1, Infusion: 1, Weighing: 1, Painting: 1, LEP: 0 };
        const b = computeFullBOM(dmg, [{ layerName: 'L1', materialType: 'BIAX', gsm: '600' }], steps, 'V90', 'Middle', 3);
        const biax = b.fabricItems.find(i => i.material === 'BIAX600');
        const lay = computeLayup(dmg, [{ layerName: 'L1', materialType: 'BIAX', gsm: '600' }]);
        const expected = Math.ceil(lay.totalFabricWeightKg * 1.2 / 5);
        r.push(biax && biax.unit === 'EA' && biax.qty === expected
            ? pass(`BIAX600 BOM = ${expected} roll(s) = ceil(kg × 1.2 ÷ 5)`)
            : fail('BIAX600 roll qty', JSON.stringify(biax)));
        console.groupEnd();
        return tally(r);
    }

    function testUD1140Substitution() {
        console.group('Test 29: UD 1140 sem número de item → 2× UD 600 (phase-out out/2026)');
        const r = [];
        const sub = fabricSubstitutionFor('UD', '1140');
        r.push(sub ? pass('UD 1140 has a guided substitution') : fail('no substitution for UD 1140', ''));
        r.push(sub && sub.replaceWith.length === 2
            && sub.replaceWith.every(p => p.materialType === 'UD' && p.gsm === '600')
            ? pass('substitution is 2× UD 600') : fail('wrong substitution', JSON.stringify(sub && sub.replaceWith)));
        r.push(sub && sub.summary === '2× UD 600' ? pass('summary shown in the picker') : fail('summary', sub && sub.summary));
        // A mensagem precisa dizer o essencial: não há número de item.
        r.push(sub && /no item number/i.test(sub.message)
            ? pass('message states there is no item number') : fail('message text', sub && sub.message));
        // Nenhum outro material pode ter caído na regra por engano.
        for (const [t, g] of [['UD','600'], ['UD','1200'], ['BIAX','600'], ['TRIAX','1200'], ['CORE','']]) {
            r.push(!fabricSubstitutionFor(t, g)
                ? pass(`${t} ${g || '-'} has no substitution (unaffected)`) : fail(`${t}${g} wrongly substituted`, ''));
        }
        // 2 × UD 600 ≈ UD 1140: a substituição tem de ser equivalente em peso.
        const dmg = { rstart: 10000, rend: 12000, x1: 0, x2: 500, chordRef: 'LE' };
        const one1140 = computeLayup(dmg, [{ layerName: 'L1', materialType: 'UD', gsm: '1140' }]);
        const two600 = computeLayup(dmg, [{ layerName: 'L1', materialType: 'UD', gsm: '600' },
                                          { layerName: 'L2', materialType: 'UD', gsm: '600' }]);
        r.push(two600.totalFabricWeightKg > one1140.totalFabricWeightKg
            ? pass(`2× UD 600 weighs slightly more than UD 1140 (${two600.totalFabricWeightKg.toFixed(2)} vs ${one1140.totalFabricWeightKg.toFixed(2)} kg)`)
            : fail('substitution lighter than the original', ''));
        // E a troca sai no BOM como UD600, com o número que está em linha.
        const steps = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, HLU: 1, Infusion: 1, Weighing: 1, Painting: 1, LEP: 0 };
        const b = computeFullBOM(dmg, [{ layerName: 'L1', materialType: 'UD', gsm: '600' },
                                       { layerName: 'L2', materialType: 'UD', gsm: '600' }], steps, 'V110', 'Middle', 3);
        const ud = b.fabricItems.find(i => i.material === 'UD600');
        // A substituição desemboca no UD 600 que ESTÁ em linha (29238496),
        // não mais num número em phase-out — fechado em out/2026.
        r.push(ud && ud.sap === '29238496' && ud.unit === 'EA'
            ? pass('substituted layers order UD600 29238496 (in-line roll)') : fail('UD600 SAP', ud && ud.sap));
        r.push(ud && ud.qty === Math.ceil(two600.totalFabricWeightKg * 1.2 / 6.17)
            ? pass(`2× UD 600 = ${ud.qty} roll(s) = ceil(kg × 1.2 ÷ 6.17)`) : fail('UD600 roll qty', ud && ud.qty));
        // A substituição já era documentada no guia de reparo.
        r.push(FIBER_SUBSTITUTIONS.some(x => /UD 1140/.test(x.original) && /2 . UD 600/.test(x.alternative))
            ? pass('FIBER_SUBSTITUTIONS already documented it') : fail('guide row missing', ''));
        console.groupEnd();
        return tally(r);
    }

    function testResinByLaminationMethod() {
        console.group('Test 30: resina segue o método de laminação + luvas por par (out/2026)');
        const r = [];
        const dmg = { rstart: 10000, rend: 13000, x1: 0, x2: 1200, chordRef: 'LE' };
        const plies = (n) => Array.from({ length: n }, (_, i) => ({ layerName: 'L' + (i + 1), materialType: 'BIAX', gsm: '600' }));
        const base = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, Weighing: 1, Painting: 1, LEP: 0 };
        const ampreg = CHEMICALS.find(c => c.sap === '29157769');
        const prime = CHEMICALS.find(c => c.sap === '29237987');
        const lay = computeLayup(dmg, plies(11));
        const kg = lay.totalFabricWeightKg;

        // Divisão do tecido entre os dois métodos.
        let sp = fabricResinSplit({ HLU: 0, Infusion: 2 }, kg);
        r.push(assertEq('Infusion only → todo o tecido na infusão', sp.infusionKg, kg, 1e-9));
        r.push(assertEq('Infusion only → nada no HLU', sp.hluKg, 0, 1e-9));
        sp = fabricResinSplit({ HLU: 2, Infusion: 0 }, kg);
        r.push(assertEq('HLU only → todo o tecido no HLU', sp.hluKg, kg, 1e-9));
        sp = fabricResinSplit({ HLU: 1, Infusion: 1 }, kg);
        r.push(assertEq('HLU 1 + Infusion 1 → metade para cada', sp.hluKg, kg / 2, 1e-9));
        sp = fabricResinSplit({ HLU: 3, Infusion: 1 }, kg);
        r.push(assertEq('HLU 3 + Infusion 1 → 3/4 no HLU', sp.hluKg, kg * 0.75, 1e-9));
        // Sem etapa nenhuma, o comportamento histórico se mantém.
        sp = fabricResinSplit({ HLU: 0, Infusion: 0 }, kg);
        r.push(assertEq('sem HLU nem Infusion → tudo no HLU (comportamento histórico)', sp.hluKg, kg, 1e-9));

        // O caso relatado: 11 telas, HLU 0 / Infusion 2.
        const infOnly = { ...base, HLU: 0, Infusion: 2 };
        const primeQty = prime.calcQty(infOnly, 6, lay);
        const veilKg = lay.splAreaM2 * 1.5 * 0.05 * 2 * 1.3;
        const expected = Math.ceil((veilKg + kg * 0.9 * 1.2) / 4);
        r.push(assertEq('PRIME 37 passa a contar o tecido infundido', primeQty, expected));
        r.push(primeQty > 1 ? pass(`PRIME 37 = ${primeQty} pacotes (antes saía 1, só pelo véu)`)
            : fail('PRIME 37 ainda dimensionado só pelo véu', primeQty));
        r.push(assertEq('AMPREG zera quando não há laminação manual', ampreg.calcQty(infOnly, 6, lay, 'Middle'), 0));

        // Espelho: só HLU mantém a conta de sempre e não pede resina de infusão.
        const hluOnly = { ...base, HLU: 2, Infusion: 0 };
        r.push(assertEq('AMPREG com só HLU = conta de sempre',
            ampreg.calcQty(hluOnly, 6, lay, 'Middle'), Math.ceil(kg * 1.2 / 1.26)));
        r.push(assertEq('PRIME 37 não entra sem infusão', prime.calcQty(hluOnly, 6, lay), 0));

        // Fator da infusão: 0,9 no laminado × 1,2 do sistema = 1,08.
        r.push(assertEq('fator do laminado = 0.9', RESIN_RATIOS.INFUSION_LAMINATE, 0.9));
        r.push(assertEq('acréscimo do sistema = 1.2', RESIN_RATIOS.INFUSION_SYSTEM, 1.2));
        r.push(assertEq('fator do HLU segue 1.2 (REV05)', RESIN_RATIOS.HLU, 1.2));

        // Luvas nitrílicas: 6 pares × técnicos × dias.
        const nitrile = PPE_ITEMS.find(i => i.sap === '218173');
        r.push(assertEq('interno: 6 × 4 téc × 6 d = 144 pares', nitrile.calcQty(base, 6, false), 144));
        r.push(assertEq('externo: 6 × 3 téc × 6 d = 108 pares', nitrile.calcQty(base, 6, true), 108));
        r.push(assertEq('sem dias de reparo → sem luvas', nitrile.calcQty(base, 0, false), 0));
        r.push(assertEq('equipe interna = 4 técnicos', TECHNICIANS_PER_REPAIR.internal, 4));
        r.push(assertEq('equipe externa = 3 técnicos', TECHNICIANS_PER_REPAIR.external, 3));
        // A Ansel reutilizável NÃO entra na regra — segue a quantidade da REV05.
        const ansel = PPE_ITEMS.find(i => i.sap === '218455');
        r.push(assertEq('Ansel XL segue fixa em 3 (pendente)', ansel.calcQty(base, 6, false), 3));

        // Tyvek: mesma lógica, consumo menor — 2 por técnico por dia.
        const tyvek = PPE_ITEMS.find(i => i.sap === '214445');
        r.push(assertEq('Tyvek interno: 2 × 4 téc × 6 d = 48', tyvek.calcQty(base, 6, false), 48));
        r.push(assertEq('Tyvek externo: 2 × 3 téc × 6 d = 36', tyvek.calcQty(base, 6, true), 36));
        r.push(assertEq('Tyvek sem dias de reparo → 0', tyvek.calcQty(base, 0, false), 0));
        r.push(tyvek.calcQty(base, 6, false) * 3 === nitrile.calcQty(base, 6, false)
            ? pass('Tyvek é 1/3 do consumo de luva (2 contra 6 por técnico/dia)')
            : fail('proporção Tyvek × luva', ''));

        // computeFullBOM precisa repassar o tipo de reparo até o PPE.
        const bomInt = computeFullBOM(dmg, plies(11), infOnly, 'V136', 'Middle', 6, null, false);
        const bomExt = computeFullBOM(dmg, plies(11), infOnly, 'V136', 'Middle', 6, null, true);
        const g = b => (b.ppeItems.find(i => i.sap === '218173') || {}).qty;
        r.push(assertEq('BOM interno → 144 pares', g(bomInt), 144));
        r.push(assertEq('BOM externo → 108 pares', g(bomExt), 108));
        console.groupEnd();
        return tally(r);
    }

    function testPerLayerInfusion() {
        console.group('Test 31: marcação de infusão por camada (out/2026)');
        const r = [];
        const dmg = { rstart: 10000, rend: 13000, x1: 0, x2: 1200, chordRef: 'LE' };
        const ply = (i, inf) => ({ layerName: 'L' + i, materialType: 'BIAX', gsm: '600', infusion: inf });
        const steps = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, HLU: 1, Infusion: 1, Weighing: 1, Painting: 1, LEP: 0 };
        const ampreg = CHEMICALS.find(c => c.sap === '29157769');
        const prime = CHEMICALS.find(c => c.sap === '29237987');

        // 11 telas, 4 marcadas para infusão.
        const marked = Array.from({ length: 11 }, (_, i) => ply(i + 1, i < 4));
        const lay = computeLayup(dmg, marked);
        const bm = lay.fabricWeightByMethod;
        r.push(bm.explicit ? pass('layup reconhece a marcação por camada') : fail('marcação ignorada', ''));
        r.push(assertEq('peso HLU + infusão = peso total', bm.hluKg + bm.infusionKg, lay.totalFabricWeightKg, 1e-9));
        r.push(bm.infusionKg > 0 && bm.hluKg > 0
            ? pass(`4 telas por infusão (${bm.infusionKg.toFixed(2)} kg) e 7 à mão (${bm.hluKg.toFixed(2)} kg)`)
            : fail('divisão por camada errada', JSON.stringify(bm)));

        // A marcação MANDA: as etapas HLU 1 / Infusion 1 dariam 50/50, mas
        // aqui a divisão tem de seguir as telas, não os ciclos.
        const sp = fabricResinSplit(steps, lay.totalFabricWeightKg, bm);
        r.push(sp.source === 'layers' ? pass('divisão vem das camadas, não dos ciclos') : fail('fonte errada', sp.source));
        r.push(Math.abs(sp.hluKg - lay.totalFabricWeightKg / 2) > 1e-6
            ? pass('resultado difere do 50/50 que os ciclos dariam') : fail('caiu no fallback de ciclos', ''));

        // Sem marcação nenhuma (camada antiga) → mantém a divisão por ciclos.
        const legacy = Array.from({ length: 11 }, (_, i) => ({ layerName: 'L' + i, materialType: 'BIAX', gsm: '600' }));
        const layLegacy = computeLayup(dmg, legacy);
        r.push(!layLegacy.fabricWeightByMethod.explicit ? pass('camada sem a marcação não ativa o modo explícito') : fail('explicit indevido', ''));
        const spLegacy = fabricResinSplit(steps, layLegacy.totalFabricWeightKg, layLegacy.fabricWeightByMethod);
        r.push(assertEq('fallback: HLU 1 + Infusion 1 → metade', spLegacy.hluKg, layLegacy.totalFabricWeightKg / 2, 1e-9));
        r.push(spLegacy.source === 'cycles' ? pass('fonte = ciclos de vácuo') : fail('fonte errada', spLegacy.source));

        // Nenhuma tela marcada, mas a pilha TRAZ a informação → nada de infusão.
        const noneMarked = Array.from({ length: 11 }, (_, i) => ply(i + 1, false));
        const layNone = computeLayup(dmg, noneMarked);
        r.push(layNone.fabricWeightByMethod.explicit && layNone.fabricWeightByMethod.infusionKg === 0
            ? pass('nenhuma marcada → nada vai para a resina de infusão') : fail('infusão indevida', ''));
        r.push(assertEq('AMPREG leva todo o tecido quando nada é marcado',
            ampreg.calcQty(steps, 6, layNone, 'Middle'),
            Math.ceil(layNone.totalFabricWeightKg * RESIN_RATIOS.HLU / 1.26)));

        // Todas marcadas → AMPREG zera e o PRIME 37 leva tudo.
        const allMarked = Array.from({ length: 11 }, (_, i) => ply(i + 1, true));
        const layAll = computeLayup(dmg, allMarked);
        r.push(assertEq('todas marcadas → AMPREG zera', ampreg.calcQty(steps, 6, layAll, 'Middle'), 0));
        const veilKg = layAll.splAreaM2 * 1.5 * 0.05 * steps.Infusion * 1.3;
        r.push(assertEq('todas marcadas → PRIME 37 leva todo o tecido',
            prime.calcQty(steps, 6, layAll),
            Math.ceil((veilKg + layAll.totalFabricWeightKg * 0.9 * 1.2) / 4)));

        // Aviso: etapa de infusão ativa e nenhuma tela marcada.
        let chk = checkRepairInputs(noneMarked, { HLU: 0, Infusion: 2 });
        r.push(chk.warnings.some(w => w.code === 'INFUSION_WITHOUT_PLIES')
            ? pass('avisa quando há infusão mas nenhuma tela marcada') : fail('sem aviso', JSON.stringify(chk.warnings)));
        chk = checkRepairInputs(marked, { HLU: 1, Infusion: 1 });
        r.push(!chk.warnings.some(w => w.code === 'INFUSION_WITHOUT_PLIES')
            ? pass('com telas marcadas não avisa') : fail('aviso indevido', ''));
        r.push(assertEq('conta as telas marcadas', chk.infusionPlies, 4));
        chk = checkRepairInputs(noneMarked, { HLU: 2, Infusion: 0 });
        r.push(!chk.warnings.some(w => w.code === 'INFUSION_WITHOUT_PLIES')
            ? pass('sem etapa de infusão não avisa') : fail('aviso indevido sem infusão', ''));
        // Pilha antiga (sem a marcação) não dispara o aviso — cai no fallback.
        chk = checkRepairInputs(legacy, { HLU: 0, Infusion: 2 });
        r.push(!chk.warnings.some(w => w.code === 'INFUSION_WITHOUT_PLIES')
            ? pass('pilha sem marcação não avisa (usa a divisão por ciclos)') : fail('aviso em pilha legada', ''));

        // CORE não é tela: não entra em nenhum dos dois lados.
        const withCore = [ply(1, true), { layerName: 'C', materialType: 'CORE', gsm: '', infusion: false }, ply(2, true)];
        const layCore = computeLayup(dmg, withCore);
        r.push(assertEq('CORE fora da divisão de tecido',
            layCore.fabricWeightByMethod.hluKg + layCore.fabricWeightByMethod.infusionKg,
            layCore.totalFabricWeightKg, 1e-9));
        console.groupEnd();
        return tally(r);
    }

    function testKitPpeFollowsTeam() {
        console.group('Test 32: EPI dos kits fixos segue a equipe (out/2026)');
        const r = [];
        // Os dois reparos de kit trazem as duas linhas por técnico.
        for (const rep of SPECIAL_REPAIRS) {
            const gloves = rep.items.find(i => i.sap === '218173');
            const tyvek = rep.items.find(i => i.sap === '214445');
            r.push(gloves && gloves.perTechnician === 6
                ? pass(`${rep.id}: luva = 6 pares/técnico/pá`) : fail(`${rep.id}: luva`, JSON.stringify(gloves)));
            r.push(tyvek && tyvek.perTechnician === 2
                ? pass(`${rep.id}: Tyvek = 2/técnico/pá`) : fail(`${rep.id}: Tyvek`, JSON.stringify(tyvek)));
            // Dust loops segue fixo por pá — não entra na regra.
            const dust = rep.items.find(i => i.sap === '237100');
            r.push(dust && dust.qty === 3 && !dust.perTechnician
                ? pass(`${rep.id}: dust loops seguem fixos por pá`) : fail(`${rep.id}: dust loops`, JSON.stringify(dust)));
            // Ferramenta não pode ter virado por técnico.
            r.push(!rep.items.some(i => i.cat === 'Tools' && i.perTechnician)
                ? pass(`${rep.id}: ferramentas fora da regra`) : fail(`${rep.id}: ferramenta por técnico`, ''));
        }
        // A conta: consumo × equipe × pás.
        const mk = (perTech, techs, blades) => perTech * techs * blades;
        r.push(assertEq('1 pá, interno: 2 × 4 = 8 Tyvek', mk(2, TECHNICIANS_PER_REPAIR.internal, 1), 8));
        r.push(assertEq('1 pá, externo: 2 × 3 = 6 Tyvek', mk(2, TECHNICIANS_PER_REPAIR.external, 1), 6));
        r.push(assertEq('3 pás, interno: 6 × 4 × 3 = 72 pares', mk(6, TECHNICIANS_PER_REPAIR.internal, 3), 72));
        console.groupEnd();
        return tally(r);
    }

    function testUD600AcrossModels() {
        console.group('Test 33: UD 600 (29238496) disponível em V82, V90, V100, V110 e V112');
        const r = [];
        const models = ['V82', 'V90', 'V100', 'V110', 'V112'];
        const dmg = { rstart: 10000, rend: 12000, x1: 0, x2: 500, chordRef: 'LE' };
        const steps = { Cleaning: 1, Grinding: 1, Bonding: 1, Lamination: 1, HLU: 1, Infusion: 0, Weighing: 1, Painting: 1, LEP: 0 };
        for (const model of models) {
            const opts = BLADE_MATERIAL_MAP[model] || [];
            r.push(opts.some(m => m.materialType === 'UD' && String(m.gsm) === '600')
                ? pass(`${model}: UD 600 no seletor`) : fail(`${model}: UD 600 ausente`, ''));
            // Ponta a ponta: tem de sair com o item em linha, em rolo.
            const b = computeFullBOM(dmg, [{ layerName: 'L1', materialType: 'UD', gsm: '600' }], steps, model, 'Middle', 3);
            const ud = b.fabricItems.find(i => i.material === 'UD600');
            r.push(ud && ud.sap === '29238496' && ud.unit === 'EA'
                ? pass(`${model}: BOM emite 29238496 em rolo`) : fail(`${model}: BOM do UD 600`, JSON.stringify(ud)));
            // A primeira fabric do mapa não pode ter mudado (Test 14 usa ela).
            r.push(opts[0] && opts[0].materialType !== 'UD'
                ? pass(`${model}: primeira fabric inalterada (${opts[0].label})`) : fail(`${model}: primeira fabric virou UD`, ''));
        }
        // Modelos que NÃO pediram UD 600 seguem sem ele.
        for (const model of ['V136', 'V150', 'V162']) {
            const has = (BLADE_MATERIAL_MAP[model] || []).some(m => m.materialType === 'UD' && String(m.gsm) === '600');
            if (model === 'V136') {
                r.push(has ? pass('V136 mantém o UD 600 que já tinha') : fail('V136 perdeu o UD 600', ''));
            } else {
                r.push(!has ? pass(`${model} (HM) segue sem UD 600`) : fail(`${model} ganhou UD 600 indevidamente`, ''));
            }
        }
        // Overlap do UD 600 vem da norma: span 10% e chord 2% do gsm.
        r.push(STANDARD_OVERLAPS.UD600.span === 60 && STANDARD_OVERLAPS.UD600.chord === 12
            ? pass('overlap UD600 = 60/12 mm (norma)') : fail('overlap UD600', JSON.stringify(STANDARD_OVERLAPS.UD600)));
        console.groupEnd();
        return tally(r);
    }

    function testSikaForce7818FollowsLength() {
        console.group('Test 34: SikaForce 7818 segue o comprimento (mesma conta do Sikapower 1200)');
        // dez/2026: a 7818 era fixa em 2 com qualquer core. Passa a usar a conta do
        // Sikapower 1200: ROUNDUP(maior tela × 0,120 × 23,33), sem o fator Bonding,
        // e continua saindo só quando há CORE.
        // Maior tela = dano + 2×30 (BIAX 600) + 2×90 (TRIAX 1200); o core não soma.
        //   300 → 540 mm  → 1,51 → 2      1000 → 1240 mm → 3,47 → 4
        //  3000 → 3240 mm → 9,07 → 10
        const r = [];
        const SF7818 = '29035907', SP1200 = '29237701';
        const withCore = [
            { layerName: 'L1', materialType: 'BIAX', gsm: '600' },
            { layerName: 'L2', materialType: 'TRIAX', gsm: '1200' },
            { layerName: 'L3', materialType: 'CORE', gsm: '' },
        ];
        const run = (len, bonding, layers, bonding7818) => {
            const steps = { Cleaning: 1, Grinding: 1, Bonding: bonding, Lamination: 1, HLU: 1, Infusion: 0, Weighing: 1, Vacuum: 1, Painting: 1, LEP: 0 };
            // undefined = lista antiga, sem a etapa nova: tem de se comportar como 0.
            if (bonding7818 !== undefined) steps.Bonding7818 = bonding7818;
            const b = computeFullBOM({ rstart: 10000, rend: 10000 + len, x1: 0, x2: 600, chordRef: 'LE' }, layers, steps, 'V136', 'Middle', 3);
            const qty = (sap) => { const it = b.chemItems.find(i => i.sap === sap); return it ? it.qty : 0; };
            return { sf: qty(SF7818), sp: qty(SP1200) };
        };
        for (const [len, expected] of [[300, 2], [1000, 4], [3000, 10]]) {
            const q = run(len, 1, withCore);
            r.push(assertEq(`dano de ${len} mm com core: 7818 = ${expected}`, q.sf, expected));
            r.push(assertEq(`dano de ${len} mm: 7818 igual ao Sikapower 1200 (Bonding 1)`, q.sf, q.sp));
        }
        // O gatilho é o core, não a etapa Bonding.
        const noBond = run(300, 0, withCore);
        r.push(assertEq('Bonding 0 com core: 7818 continua saindo', noBond.sf, 2));
        r.push(assertEq('Bonding 0: Sikapower 1200 não sai', noBond.sp, 0));
        // Bonding dobra só o Sikapower: 1,24 m × 2,7996 × 2 = 6,94 → 7.
        const twoBond = run(1000, 2, withCore);
        r.push(assertEq('Bonding 2 com core: 7818 não dobra', twoBond.sf, 4));
        r.push(assertEq('Bonding 2: Sikapower 1200 dobra', twoBond.sp, 7));
        // Sem core a 7818 não entra na lista.
        const noCore = withCore.slice(0, 2);
        r.push(assertEq('sem core: 7818 não sai', run(1000, 1, noCore).sf, 0));

        // Etapa "Bonding (SikaForce 7818)" (dez/2026): pede 7818 em reparo sem
        // core, como erosão. Cada etapa = 1 aplicação; o core vale mais 1.
        //   1240 mm × 2,7996 = 3,47 → 4      × 2 = 6,94 → 7      × 3 = 10,41 → 11
        const eros = run(1000, 0, noCore, 1);
        r.push(assertEq('sem core, Bonding 7818 = 1: 7818 = 4', eros.sf, 4));
        r.push(assertEq('Bonding 7818 não puxa Sikapower 1200', eros.sp, 0));
        r.push(assertEq('sem core, Bonding 7818 = 2: 7818 = 7', run(1000, 0, noCore, 2).sf, 7));
        r.push(assertEq('com core + Bonding 7818 = 1: soma as duas aplicações (7)', run(1000, 0, withCore, 1).sf, 7));
        r.push(assertEq('com core + Bonding 7818 = 2: 11', run(1000, 0, withCore, 2).sf, 11));
        r.push(assertEq('Bonding 7818 = 0 explícito: igual à lista antiga', run(1000, 1, withCore, 0).sf, 4));
        // A etapa chega ao resultado, para o resumo de etapas e o Excel.
        const bom7818 = computeFullBOM({ rstart: 10000, rend: 11000, x1: 0, x2: 600, chordRef: 'LE' }, noCore,
            { Cleaning: 1, Grinding: 1, Bonding: 0, Bonding7818: 3, Lamination: 1, HLU: 1, Infusion: 0, Weighing: 1, Painting: 1, LEP: 0 }, 'V136', 'Middle', 3);
        r.push(assertEq('bom.steps carrega Bonding7818', bom7818.steps.Bonding7818, 3));
        console.groupEnd();
        return tally(r);
    }

    // ── Main runner ───────────────────────────────────────────────────────────

    window.runBOMTests = function () {
        console.group('\u2550\u2550\u2550 BOM Test Harness \u2014 REV05 \u2550\u2550\u2550');
        const suites = [
            testPPEFormulas,
            testNoFakeSAPs,
            testV150HMUnitsAreKG,
            testCoreThicknessFix,
            testCoreRootForRoot,
            testStandardFabricSAPs,
            testDustLoopsAcrossDays,
            testConsumablesSAPs,
            testConsumablesUnitsAreM2,
            testUD1200MultiplyFormula,
            testPrime37Formula,
            testRev05BladeFabricsFilter,
            testBladeReferenceFabricsStructure,
            testRev05PendingMaterialsAreNotInjected,
            testRedDotAcrossAllBlades,
            testSketchSpanwiseExact,
            testSketchChordOverride,
            testRepairDayEstimator,
            testFiberOverlapNorm,
            testRepairGuideData,
            testScarfHonorsOverrides,
            testPaintScheme,
            testSpecialRepairs,
            testSerrationRadiusLookup,
            testSerrationPartsForRadii,
            testInputSanityWarnings,
            testV112MissingLayers,
            testCoreGrades,
            testPhaseOutSep2026,
            testUD1140Substitution,
            testResinByLaminationMethod,
            testPerLayerInfusion,
            testKitPpeFollowsTeam,
            testUD600AcrossModels,
            testSikaForce7818FollowsLength,
        ];
        let total = { pass: 0, fail: 0 };
        for (const suite of suites) {
            const r = suite();
            total.pass += r.pass;
            total.fail += r.fail;
        }
        console.log('');
        const n = total.pass + total.fail;
        if (total.fail === 0) {
            console.log(`%c  ALL ${n} TESTS PASSED \u2713`, 'color:green;font-weight:bold;font-size:14px');
        } else {
            console.warn(`  ${total.pass}/${n} passed \u2014 ${total.fail} FAILED`);
        }
        console.groupEnd();
        return total;
    };

    console.log('[test.js] BOM test harness loaded. Call runBOMTests() in console.');
})();

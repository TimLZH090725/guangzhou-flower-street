// Metres in the film world. Positive X points north, positive Z points east.
window.createNavigation = function () {
    const outlines = decodeOutlines();
    // Mobile tea service shares the pavement and pedestrian clearance field.
    outlines.push([[26.56,88.14],[26.95,88.14],[26.95,88.41],[26.56,88.41]]);
    const bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (const ring of outlines) {
        for (const [x, z] of ring) {
            bounds.minX = Math.min(bounds.minX, x);
            bounds.maxX = Math.max(bounds.maxX, x);
            bounds.minZ = Math.min(bounds.minZ, z);
            bounds.maxZ = Math.max(bounds.maxZ, z);
        }
    }
    // Keep one cell of solid margin so that a path cannot wrap across the map.
    const x0 = Math.floor(bounds.minX) - 1, z0 = Math.floor(bounds.minZ) - 1;
    const width = (Math.ceil(bounds.maxX) - x0 + 1) * 4;
    const height = (Math.ceil(bounds.maxZ) - z0 + 1) * 4;
    const stride = 2 * width;
    const field = buildClearance();

    function stop(label, x, z, lookX, lookZ, radius = 1.35) {
        return { label, x, z, lookX, lookZ, radius };
    }
    const pois = {
        gate: stop('西湖花市牌楼', 2.7, 40.75, 0, 30, 2.8),
        goats: stop('五羊献穗', -1.1, 67.9, 0, 59.86, 1.36),
        water: stop('铜壶滴漏', 1.35, 77, 6.85, 77, 1.95),
        heritage: stop('千年古道遗址', 44.5, 81, 44.5, 77, 2.2),
        tea: stop('莲香楼', 26, 87.35, 26, 88.85),
        sweet: stop('糖水铺', 18.7, 87.45, 18, 88.8),
        herbal: stop('凉茶铺', 34.7, 87.45, 34, 88.8),
        orchid: stop('蝴蝶兰档', 3.1, 19.375, 1.27, 19.375),
        citrus: stop('年桔档', 3.1, 2.125, 1.27, 2.125),
        windmill: stop('挥春风车档', 3.1, -3.125, 1.27, -3.125),
        garden: stop('木棉灯亭', 0, -36.6, 0, -43, 2.3),
        temple: stop('大佛古寺', -10.3, 49.45, -15.25, 49.45, 2),
        sign: stop('北京路口', -8.5, 69.75, -10.12, 68.91, 1.65),
        peach: stop('桃花档', -3.1, -13.45, -1.18, -13.45),
        chrysanthemum: stop('菊花档', 3.1, 16, 1.27, 16),
        narcissus: stop('水仙档', 3.1, 7.375, 1.27, 7.375),
        dimsum: stop('点心档', 22.7, 87.45, 22, 88.8),
        foundation: stop('拱北楼遗址', 19, 81, 19, 77, 2),
    };

    function ground(x, z) {
        if (z > 87.59) return x >= 16 && x <= 36 ? .02 : .016;
        if (z < 66.14 && z > 49 && (x < -33.8 || x > 38.9)) return .016;
        if (Math.abs(x) > 10.38 && z < 4.32 && Math.abs(z + 43) > 9.17) return .016;
        return 0;
    }

    // Fill every contour in one even-odd pass, then measure distance to nearby
    // boundary segments. The 12.5 cm samples retain sub-centimetre distances.
    function buildClearance() {
        const bytes = new Uint8Array(stride * height * 2);
        const rows = Array.from({ length: height * 2 }, () => []);
        const edges = [];
        for (const ring of outlines) {
            let [x, z] = ring[ring.length - 1];
            let a = 8 * (x - x0), b = 8 * (z - z0);
            for (const [px, pz] of ring) {
                const c = 8 * (px - x0), d = 8 * (pz - z0);
                if (a === c && b === d) continue;
                for (let j = Math.ceil(Math.min(b, d)); j < Math.max(b, d); j++) {
                    rows[j].push(a + (c - a) * (j - b) / (d - b));
                }
                edges.push([a, b, c, d]);
                a = c;
                b = d;
            }
        }
        rows.forEach((row, j) => {
            row.sort((a, b) => a - b);
            for (let i = 0; i < row.length; i += 2) {
                bytes.fill(255, j * stride + Math.ceil(row[i]), j * stride + Math.ceil(row[i + 1]));
            }
        });
        // Only the first two metres around a boundary matter for pedestrians.
        for (const [a, b, c, d] of edges) {
            const dx = c - a, dz = d - b, inv = 1 / (dx * dx + dz * dz);
            const left = Math.max(0, Math.ceil(Math.min(a, c) - 16));
            const right = Math.min(stride - 1, Math.floor(Math.max(a, c) + 16));
            const top = Math.max(0, Math.ceil(Math.min(b, d) - 16));
            const bottom = Math.min(height * 2 - 1, Math.floor(Math.max(b, d) + 16));
            for (let j = top; j <= bottom; j++) {
                for (let i = left; i <= right; i++) {
                    const k = j * stride + i;
                    if (!bytes[k]) continue;
                    const t = Math.max(0, Math.min(1, ((i - a) * dx + (j - b) * dz) * inv));
                    const u = i - a - dx * t, v = j - b - dz * t;
                    const distance = 16 * Math.sqrt(u * u + v * v);
                    if (distance < bytes[k]) bytes[k] = distance;
                }
            }
        }
        return bytes;
    }

    function clearance(x, z) {
        const u = (x - x0) * 8, v = (z - z0) * 8;
        if (!(u >= 0 && v >= 0 && u < stride - 1 && v < 2 * height - 1)) return 0;
        const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * stride + i;
        return ((field[k] * (1 - f) + field[k + 1] * f) * (1 - g) +
            (field[k + stride] * (1 - f) + field[k + stride + 1] * f) * g) / 128;
    }
    function clear(x, z, r = .28) {
        return clearance(x, z) >= r + .015;
    }
    function visible(x, z, tx, tz, r = .28) {
        const dx = tx - x, dz = tz - z, length = Math.hypot(dx, dz);
        if (!clear(tx, tz, r)) return false;
        for (let s = 0; s < length;) {
            const free = clearance(x + dx * (s / length), z + dz * (s / length)) - r;
            if (free < .015) return false;
            s += Math.max(.012, (free - .015) * .85);
        }
        return true;
    }
    function move(x, z, dx, dz, r = .28) {
        const steps = Math.ceil(Math.hypot(dx, dz) / .075);
        if (!steps) return { x, z };
        dx /= steps;
        dz /= steps;
        for (let i = 0; i < steps; i++) {
            if (clear(x + dx, z + dz, r)) {
                x += dx;
                z += dz;
                continue;
            }
            // Slide along the true local tangent, including rounded planters.
            const nx = clearance(x + .04, z) - clearance(x - .04, z);
            const nz = clearance(x, z + .04) - clearance(x, z - .04);
            const t = Math.min(0, nx * dx + nz * dz) / (nx * nx + nz * nz || 1);
            const sx = dx - t * nx, sz = dz - t * nz;
            if (clear(x + sx, z + sz, r)) {
                x += sx;
                z += sz;
            } else if (clear(x + dx, z, r)) x += dx;
            else if (clear(x, z + dz, r)) z += dz;
            else break;
        }
        return { x, z };
    }

    // Keep the 25 cm search grid, but sample a nearby subcell where a shop's
    // opening falls between lattice points. This preserves the narrow doors.
    const samples = new Int32Array(width * height);
    for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
            let k = 2 * (i + j * stride);
            if (field[k] < 40) {
                const right = k + 1, below = k + stride;
                if (field[right] > field[k]) k = right;
                if (field[below] > field[k]) k = below;
                if (field[below + 1] > field[k]) k = below + 1;
            }
            samples[i + j * width] = k;
        }
    }

    function cellPoint(i) {
        const k = samples[i];
        return { x: x0 + (k % stride) * .125, z: z0 + Math.floor(k / stride) * .125 };
    }
    function nearestCell(x, z, r, connected) {
        const a = Math.max(0, Math.min(width - 1, Math.round((x - x0) * 4)));
        const b = Math.max(0, Math.min(height - 1, Math.round((z - z0) * 4)));
        let best = -1, distance = Infinity;
        function check(i, j) {
            if (i < 0 || j < 0 || i >= width || j >= height) return;
            const index = samples[j * width + i];
            if (field[index] < (r + .025) * 128) return;
            const px = x0 + (index % stride) * .125, pz = z0 + Math.floor(index / stride) * .125;
            const d = (px - x) ** 2 + (pz - z) ** 2;
            if (d >= distance || (connected && !visible(x, z, px, pz, r))) return;
            best = j * width + i;
            distance = d;
        }
        check(a, b);
        for (let k = 1; k < (connected ? 8 : Math.max(width, height)); k++) {
            if (distance <= ((k - 1) * .25) ** 2) break;
            for (let d = -k; d < k; d++) {
                check(a + d, b - k);
                check(a - d, b + k);
                check(a + k, b + d);
                check(a - k, b - d);
            }
        }
        return best;
    }
    function nearest(x, z, r = .28) {
        if (clear(x, z, r)) return { x, z };
        const cell = nearestCell(x, z, r + .115, false);
        if (cell < 0) return null;
        const p = cellPoint(cell);
        // Refine the point between the closest grid sample and the wall.
        let a = 0, b = 1;
        for (let i = 0; i < 10; i++) {
            const t = (a + b) / 2;
            if (clear(p.x + (x - p.x) * t, p.z + (z - p.z) * t, r + .01)) a = t;
            else b = t;
        }
        return { x: p.x + (x - p.x) * a, z: p.z + (z - p.z) * a };
    }

    // Reuse a single A* workspace. The heap keeps one entry per discovered cell.
    const count = width * height;
    const prev = new Int32Array(count), heap = new Int32Array(count + 1);
    const pos = new Int32Array(count), cost = new Float32Array(count), rank = new Float32Array(count);
    function route(x, z, tx, tz, r = .28) {
        const start = nearest(x, z, r), end = nearest(tx, tz, r);
        if (!start || !end) return [];
        if (start.x === end.x && start.z === end.z) return [start];
        // Give smoothed segments a small reserve so sampling at a different
        // frame rate never nudges a walker sideways at a grazing corner.
        const sees = (a, b) => {
            const safe = Math.min(r + .006, clearance(a.x, a.z) - .016, clearance(b.x, b.z) - .016);
            return visible(a.x, a.z, b.x, b.z, Math.max(r, safe));
        };
        if (sees(start, end)) return [start, end];
        const src = nearestCell(start.x, start.z, r, true);
        const dst = nearestCell(end.x, end.z, r, true);
        if (src < 0 || dst < 0) return [];
        const gx = dst % width, gz = Math.floor(dst / width);
        let size = 0;
        pos.fill(0);
        function place(i, p) {
            heap[p] = i;
            pos[i] = p;
        }
        function add(i, parent, g) {
            const dx = Math.abs(i % width - gx), dz = Math.abs(Math.floor(i / width) - gz);
            cost[i] = g;
            prev[i] = parent;
            rank[i] = g + 10 * Math.max(dx, dz) + 4 * Math.min(dx, dz);
            let p = pos[i] || ++size;
            while (p > 1 && rank[heap[p >> 1]] > rank[i]) {
                place(heap[p >> 1], p);
                p >>= 1;
            }
            place(i, p);
        }
        function pop() {
            const i = heap[1], tail = heap[size--];
            pos[i] = -1;
            if (!size) return i;
            let p = 1;
            while (2 * p <= size) {
                let next = 2 * p;
                if (next < size && rank[heap[next + 1]] < rank[heap[next]]) next++;
                if (rank[heap[next]] >= rank[tail]) break;
                place(heap[next], p);
                p = next;
            }
            place(tail, p);
            return i;
        }
        add(src, -1, 0);
        const limit = (r + .025) * 128;
        while (size) {
            const i = pop();
            if (i === dst) {
                const path = [end];
                for (let j = dst; j >= 0; j = prev[j]) path.push(cellPoint(j));
                const result = [start];
                let current = start;
                for (let last = path.length; last > 0;) {
                    let j = 0;
                    while (j < last && !sees(current, path[j])) j++;
                    if (j === last) return [];
                    current = path[j];
                    result.push(current);
                    last = j;
                }
                return result;
            }
            const point = samples[i];
            for (let dz = -1; dz <= 1; dz++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const j = i + dz * width + dx;
                    if (pos[j] < 0) continue;
                    const g = cost[i] + (dx && dz ? 14 : 10);
                    if (pos[j] && g >= cost[j]) continue;
                    const neighbor = samples[j];
                    if (field[neighbor] < limit) continue;
                    if (neighbor - point === 2 * (dx + dz * stride)) {
                        if (field[(neighbor + point) >> 1] < limit) continue;
                    } else if (field[neighbor] + field[point] < 2 * limit + 72 &&
                        !sees(cellPoint(i), cellPoint(j))) continue;
                    add(j, i, g);
                }
            }
        }
        return [];
    }
    return { move, clear, route, pois, ground, nearest, bounds, outlines, visible, clearance };

    function decodeOutlines() {
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
        let offset = 0;
        function read() {
            let n = 0, shift = 0, c;
            do {
                c = alphabet.indexOf(contours[offset++]);
                n |= (c & 31) << shift;
                shift += 5;
            } while (c & 32);
            return n;
        }
        function delta() {
            const v = read();
            return (v >>> 1) ^ -(v & 1);
        }
        // Generated from the unmerged street by game/tools/navmesh.py.
        const contours = 'roD63CyhDGJBlBDDnBABRCBoBAGJA_DBFDDpBABREHFJzBAFKEIBS_BABREHFJrCAPXADEBIOGGGAEEWAIDsGAGJBjDDDHAFGHCNBHTCBBDGHSDMKIAGJA9SFJJCJNGJFJNAtBMDFCFBLFJvDAFDLADEFAFGFODCBBAFOV6BBGJDHCRgCCCeEEKAEDCFAnBBBChFFJvKAFKAwGGMDEJAFHpEAHDVADEHAHQFEBFOXqCAQXqBNKKHOCKEEiBAEDCFAjGFJVAFKCEBSlCABBCTFJ3BAFKCEBSlCABbDDVAFKAkGGKkBAOcBCFDHPHADDVAHIB4BGKICAQRCDJAlDFJEJAzBCBAhFFJEJCvEFJTAFGVCnBBFCFKA2CGKFKCEBCCIBCCIBCCIBCCIBCAoFGMFKCEBCCIBCCIBCCIBCCIBCAqDDKRBAPGBGJApBFJnDAHDTCDEFQDCDBQb2BAGJFJCPgCAEEIAEDCFBJCjEFJHAFKlCABTGJFJjBADEBGGKBUlCABTGJFJjBADEBGGKBUlCAFJHAFKAwFGOFCHM7DAFDNADEFAPWBHOV6BBGJBFCRgCBCQFKCGEEOAEDCFA1GBFDDzKAFKA2GCGEEUAGJBFCRgCBCQFKGK0BCOWAGDCHPFFFADDNAFE_DAFKCKBWGKUACSRCFHJADEB-BDICEBONINJHAVeDDLCHHFVGJFJ9CADEHDTAFKEMJKLHENFJlFAJIBGEMGGTWHBNJBHGXFJNAFKCGBGFGHCJJCJFJzCAHELFAJFJHAFKtBDnBLfPXPdbZhBVvBJrBARHPLADEBULKJBJJBHCHIDGJBFLLALKPNVCBBFMLKAMKIAGJA3EDHELAbFJHAHIHCJDFHCNKHCHLRANKNBFHFDNGJMFKEGIIAEDC9BFJLCJHGRBFTNCJBDMJCFNTAJMRBFJFDLEJIFOCIIIAEDCpBFJHANILFFHCNIDGJNTAJMRBFJJBHCFQLCFBLGHIAGGBQGKoCAEDGAGHuBAGJA5BFJzDAJJHBGLAdBFHFCDBZIFCFAdFJCDBFGJAdBFHFCDBZIFCFAdFJCDBDGJAfBFHFCBBZIFCFAfFJCBBFGJAdBFHFCDBZIFCFAdFJCDBDGJAfBFHFCJBRIFCFAfFJCDBDGJAdBFHFCDBZIFCFAdFLQJGPA1DEHALDJJHFADFGBYOAqBGKIAEDQCEgCRCFJHAFKASGK-BACB4FCGJAvGFJ3HAFKAUXOFBEFMDGHCNDHAJiBBIJCFFPNHFFCBGAWOASGK0FAEDCFFJAjCSBEEIAGJAVFJHADERBAlCGJBFDDhCABCvDBFGDAJLfABRDDLBCFB7BDDZBCRYAEDCFFLCBcOBaEIBmCGKuFAGJBBAlCSBCCAmCBCCGEEuBAGJAlIBFDDtBADEBGCCAmCRCBBAlCCBFJpBABChEBFKCGAgCDICaXQDABDUNELDNDDLBCDB9BDDXABPKF-BAGFEEyBACCkDAGFEEwDCGJALFJBVCnBHLvBADEFDJCtEBFEDDJCrDBHDBPOBGJAzCFJNBANFJHANURCFHDNINCNBNEJDPJFDTQXBFJHCLEBKIGMUBMK4GAOVEEBIGKQAGJBDCHOW0FAGJAfBFJFAPSBEKA4BGKFMCEBCCIBCCIBCCIBCCIBCA-CGKFMCEBCCIBCCIBCCIBCCIBCA4BGKSAGFSBoBCIFCFAnBDHEJAvEDJEHAxDGJQCAQFCFKCMEEwDCKBIPEDECNcnBAFKCKJKvBAFJEJBFDDLADEBGA6BCCBsDCGEEIAEDmCACCBSlCADDHAFKAoBGKoJAEDCrBFJJClCABBCRwCCEDCFBnBC9DBFDDJAFKCKJKxBADJEJBFDDnBAPXCFGEEKGGIC8DBCaGKiEAKGSAEDIAGHCJGDCGNYhCAFKGOAILE1BCDRGJFJdADEBGAsGGKYAGJFJCTmCACUFKGK6BAGJFJCTmCACUFKCGEEYAGJA9CBBCrDFJhBANbCBGECKGIIAEESAOHClBFJxBADFB5BDDHADEdCHJCFFLGJEAIHGAEDSSIAGJAjNNTHAPILFBPKNIAKEKOIAGJCrCCByBAGJARFJtEAFDZADEHANWBHOVyCBGJBTMD0BDEGAMFKCGEEaAEDCFAtBBBClFFJ7MAFKA2GCGEEgBAGJDNCHgCFESFKGKsCCOWDIHPFFHADDXAFEpEAFKAgBGKICBSPAFJA5BDHEJAvEDHEJAnDFJPAFGRCnBBFCFKAmBGKDKBuEGMDIByDDKRBAPIBGJBLDDvDBJCHQFEBBOboBAGJBJKJwBAEKDKCGEEMAEDCFAlFBFDDJClCABBCRwCCGJAlBFJ5IADEBqBGKkCACCBSjCADEBGAqECGEEIAEDwBAEKDKCGEEqBAOYBGFDHPJBNCrLBBBAJEHBNDDJCNBApBFJJBEFGAGJAtBFJNBAfOBGJA_BMBQLCFBdCBGCAmBGKsFAIPQAIQsBAGJA5EFJ5HADEHAFHPAHOPABRKF-BAEDGE4EAEDGEwDAEDCLFJAzBFJxBADEFDJCtEBFEDDJCrDBJFCRQAIO2BAIHIGwBACBkFCGJARFJHAFKTBAlCUBGKIAGJB9BDDHAFKTBAjCUBGKIAGJBXDDzGAFKAcVOFABDWPELALHNbAFDArDENBFHHJDDFGBYOCoBEEKAMMGuBJGFFLAFKCMEE-BACBwDCGJDHAlCCBSCAmCDICGEEwBAGJA1HBFDDrBAFKAiBRCBjBFJtEAFKEYJGDDNADEBsBFGVKBDOHGFEJDNAvBFJ1CAFKGMBECETUJDNLBHCLHNrOAFKGMBECETUJDNLBHCLHNxCAFKA8BDIAMIOOGCEFCXNBvBDDHADEPBBnBHLlEAFKAoBBCRBAnBFJrBAFKAmFGK0DACBiECGJATcPCCDIJCHKBOEIAKhBCHKBGGQUMBEFAVNARFJxFADEBGEIAmCRCDDHAFKAWGKIAEDSCAmCFKCGEEiCACBwDCGFEAKMgBACSEEMCBGC8BEEYACSZCFKGKBEbNCZDHClCFJtFAFKCCAmCBCRBAlCCBBFDDtBAFKAmICGEEuBAEDCFBBAlCSBCCAmCBCGKqBACBiECGJBFA_BEHBZGFWJCETODMEOEEMCBEC-BEEYACQJG9BAFGDD7BAFEFFvCAFGDD7BAFEFFnBAFKAMGKCWBkBGKoKAGGOECQNCFKA0CGKOCAQNCFKA0CGKOCAQRCBNFJpBAFKCCBM3HABNFJ3DAFKAgBCGKGAQRCDJA3BFJGLBDCBBHChBFJGJAnCFJGLBDCBBHChBFJGJAhBFJRAFGRCnBBHGBGAoBEIDKAyBGKFKAqCEIDKAyBGKFKAsBFKPBAPGBGJBLDDvDBHCNUDBOboBAGJBJKJwBAGKDKCGEEMAEDCFA5BBBCrDBFDDHADElCABBCRmCAEEIAGJAnBFJnJADEBsBGKKBmCACCBSvCBDEBGCoBB-DCGEEKAGJBJKJyBAEKDKCGEEoBAQYBGFDDJFFHB7DCBZFJhEAJFRADEFAFGDMFEBFOXiCAGJFNAHMD2BBESFKGKeAEDCFArGFJXAFKGKBUlCABTGJFJ5BAFKGKBUlCABTGJBFDDXAFKA-CCCBsDGKiBAOcBCFDDLFFFADDRANIBkBGK0BAEGCgCEEIAEDODKCQWHSTEJHNAFKAiNGKIAYNSQEGBECGHGDKHEVFLAFKB4BBCzBAFKAUGKuEAGEaAEDIAOVCINWxCCFKCULEzBEDDANGJBFDDZADEBGAuBCCBmFGK8MAGJA1GBFDDfAFKEOBI_BGDRGJFJrCBNVEHIQGGIAEEYAGDqEAGJAfFJHBCRQAGKA6BEIDKA0BEIDIAsCEIDKA0BEIDIAkBGKQAGFSBoBCGBGJAlBFJEJAzBDHGJAnCFJEJAzBDHGJArBEJSCAQHCFKCMEEwDCKBIPGDCCNcnBAFKCKJKvBADJEJBFDDLADEBGAmFCGEEKBmCACCBSvCBFKAmBGK6IAEDCpBFJjCABBCRkCAEDCFApEBFDDHADEvBADJEJBFDDpBANXCFGEIQKC6DBCQGKwFAIJKKMAIJKKYCGKQAIJWAMLUCKPGDECCMJIBGCGMMCIBGNMBGCGBMEIBMCQDIIOJQLDLLIRAjBEHBHILBHLPFADDZEFKAsBGKKCDGFAFKAqBGKOCAeNCDEB6BZQDKCUBIFBCnBFJtFADEDSPADRDDrBAFKA0EGK0DACBkECGFEAIIQAILQACQJG9BADEHD1EADEHDtDAFKCKEEAwBGKyBAEDGE4EAGDEE2DAKGBQPAHL1BAHIHFvBABCjFBFKAQGKIAGJUCAgCTCFJHAFKC6BEEIAGJUCAgCTCFJHAFKCWEE0GAGJAZWLGACCDEJEHIDUEKGGgBCAkDDOKOKCEGFCXNBjBDDJALLFnBKFEEOAGJBJDD9BABCtDBFKCGAiCBCRBAhCCBBJDDtBADEBGAqIGKuBAEDCFBlCCBSCBmCGKiFAGJBFNNFnBKFEEOAGJAjBaNECDGJEJOEOAiDEIAyIIMAMHMAkBGKICCIBEHAFKCMEEKCBKHCFKA4BIMAOHMAuDGKICCIBEHAFKCMEEIACEHSAKHMAoBJQAOIMAMEIAGFKGSDKPMBGCGLIBGCEFGFADEBGCCDEHADEDQLITAHKHEBGA8CCGIGAIHGBGAeCGIGAKHGBGAeCGIGAKHGBGAeCGIGCMEEcAGJDLGLMFMCIOBMRMBMHGBGAgNCGIGCMGGICGMBMLKBGGKWAEECKEEIAKJCFHLALIHKAIICILUCIIKAMNMBGCGMKCOFKPALTHADEBkBEMDICaBaEIAMDMNQNIbBjBEvBAVDCR6CAGJAxGaBGJBFLJDHGNBFDDdADEBOHGBGAeCGIGAIHGBGAgBCGIGAIHGBGAeCGIGAKHGDaLAFFxCAFKAedCFKBYlIABBApBILAJFJ7JCHDLADEHAHQFGBBAFOV-BBGJFJCPgCCCeEEKAEDCFA1GFJ1KAFKA2GCGEEYAEDCFFJCPgCCCCBWGKwBCOWAGBCFFHPHADDLAHExDAFKAgBGKICAQRCDJAlDFJEJAzBCBAhFFJEJCvEFJTAFGXCnBBFCFKA2CEIDMCEBCCIBCCIBCCIBCCIBCAqFEKDICGBCCIBCCIBCCIBCCIBCAqDFKRBAPIBGJAzBHLGNBnBC9EFJJADEBclCABBCTFJfAFKCEBSlCABBCTFJfAFKCEBSlCABbDDJAFKA6CCCBqDGOJIBQBC9EAFDfAJCNWDBCBBBIHIP-CAIJsBAIKqBAEDCFAvBBBCnFBFDDjMAFKCyBEEsBACCDEpBAFKAqECGEEiBAIKgDAOcBCDBFNFFHBfAHE1CAFKA0YGKuCAIEcAIBGFIPECJWFGzCAFKEIBSjBADEBGAgECGEEsBACCBSrBADEBGCgBEEqLAEDCFAlHBFDDjBAFKEIBS_BABREHFJpCAPXADEBIQGGICcAID2EACCCWKGFOAuGGKOAEDCFFJCTmCACUFKGKmBAGJFJCTkCACUFKGKmBAGJFJCTmCACUFKCGEEOAGJAtGFNOBGGwDAIEKAEDIAMTECAEPYzBAFKEMBKrBGTAFJHADEBGAoFCGEEKAEDCbmCACCBUGKeAGJBDCRkCACCBUGKeAGJBDCRmCACcEEKAGJAjGBFDDRADEBGEOBI_BGDPMBEDCFBFDD3BAFFJVEBIOGGGAEEKAIDsDAGJAxBFJHBAPSBEKAmDGKDKA0BBCAiFGKDKBwEGKUAGFUBoBCGBGJAzCFJEJAzBCBAhFFLEHC5EEJSCAQHCFKAuBGKsEAIEYAEDIAGFIPECAGNWrCCFKESJE3BIDRIBGJFJrBADEBGAoGGKcAEDCFDHCRmCACSDIGKgCAGJDHCRmCACCAQDICGEEcAGJApGFJnBANVAFCBECGOGGGAEEaAKHEJyDAGEIAEDIAOVCINWvBCFKEOBE9BOFFHADEBGAkECGEEIAEDmCACCBSlCADDHAFKCUEE0JAGJANFJHADElCABRCBmCAEEIAEDCFAnFBFDDPAFKEQFE5BMFPUJCFBFDD3BBNVAFEBIQGGGAEEIAGDqDAIPuEAIEWAKBOVECAEPYjCAFKGOAILE1BCDRGJFJfADEBGAmHGKkIAEDCFAlHFJjBANXCFGEEMGGgBCEDKACYGKuDAIEKAEDIAIPEDECJWFGzBAFKEIBS_BAFJHADEBGAqFGKKAEDCbmCACCBUGKeAGJBDCRkCACCBUGKeAGJBDCRmCACcEEKAGJAjGBFDDTADEBGEIBS_BABBAPEHBFDDpBAFFJVEBIOGGGAEEKAIDuDAEDENKAEEWDOVCINWXAFKA4GCGEE0GAGJA1GBFDDNALYvBMHJIPFJ3BBNVCHECGOGGIAEEIAID2DACGMISBGHCJGDECPcTAFKAoFGKIAEDmCAEEIAGJAnFFJTADDJTCFGECKIIICWBIQyBACCAUHGBGCWXCDEBMGKgDAGJB1BNNLCFBCDQDoCCCWHGBGEaEESCaBUCGJBjBLNPCBDSFWCINQAKMLGBIHGBGA2BEIDKAsBGKOEGMJUGKgEAGJBFHHPABPQBKHOAMOMEAIHOGKkBAGJBhDDDRAFGDMJAFDBJFFNBANQBOJKCKKQAEDClBBFHFBHDDFABDKJQAIO2BACCAUHGBGCWhBCFKCKEE-CAGJA3BFJNCBDSFOAEDCFBlBDDHADE7CADZeDkCCGJAJFLCHIHGAIECIBEC8DEIDMCEBCCIBCCIBCCIBCCIBCAqFEIDKCGBCCIBCCIBCCIBCCIBCAgDGKUAGFWBoBCGBGJA1CDHELA3GDJEHA5EGJSCAQHCFKAgBGKsDAGEKAEDIAIPGFCCAGNW1BCFKEIBM9BKFJHADEBGAwEGKFKAUGKiKAEDCFA1GBFDDRAFKEKBK_BKDRMFCFBFDDzBBFFJTEDGGCKGGIAEEKAGD2DAEOEEqDAGEIAEDIAIPGDCCNcvBAFKEMBKrBGTADDHAFKCGAqBBCCgDEEIAGJkCACCBUGKaAGJBDCRmCACCBUGKaAGJBDCRmCAEEIAEDCFAnFBFDDPADEBGEMBK_BGDPMBEDCFBFDDzBANXCFGEIQIAEEIAGDuDAED6DAIEMAEDGAGFGNEBCINW5BCFKEQFE5BMFRDDHADEBGCUBgFCGEEOAEDCFDHCRmCACSDIGKmBAGJDHCRmCACSDIGKmBAGJDHCRmCACCAQDICGEEMAGJArGFLKHCFAXCBsEAIEWAEDIAMTECAEPYhCAFKEIBS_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-O80CDKCKBKHCJKRHNPGLBHKBMJGEOAOq7B-0CAYHEDBpBABCLHRCJJMLIEIAGF8BANh5B-0CAYFEDBtBCLHRCJJOLECMAED8BANpwBulCFCFIDAFILEFBRTCDBFOZGDcMNtlB-0CAYFEDBtBCJJTEJJOLIEIAGF6BAN1jBzyBBSLSDBNCNPCNDHIHOAEDKAEINnY-0CAYHEBBtBCLHRCJJMLIEIAGF8BANrUklCBKFCLOLAFFJBLHKbKFOBEDSUN9K20BBEEIBECEHGNERLCDBDEHKJSCNzIhFNFHJAHINFTKNOCGGBICEFKIYN-Eo1CFGBMLEFGPHLNGNBFKBKHGEOAN0IoNLVITFNAHGHIDOICODKCGIGDON4kB_yBCcDEBKDEJCRLCDBHEJBDIJIBNqqC-0CAYFEDBtBCJJTEJJOLIEIAGF6BAN8sCskCEIIGBGCEDEBKHIVFFJCDFLaRMjeuhCASJOHDvCAHEDDbBAPOBIJyDAM9IrDGGDSGKBOCODGPABjBGJDNEFMlHtuCBCCGFGDKJGZHBJCPUPEAOKMWibIEEyBAwCDyBFEtBAHDDxBAvCExBGDM6ItuCBCCGFGDKJGZHBJCPUPEAOKMiJrDIIDOGKBkBPADFCLBPGJDRGFMgb04CBQNAJILAJHPBCPQAKHIAKIMgf04CBQNAJILAJHPBCPQAKHIAKIMqwB-0CAYHEBBtBCLHRCJJMLSCED8BAM-gC21CRMLCHFADHHCFBDSVWMCGBGLjvB-0CDaHGJCFGRNFJCJOPIBEEL3f80CBcXQLFRRCJIFEJKFGEWELpZq3CFMCCBShBBAPMBEDCLGFICLxUpyBFGDMHAJGHDJNBHKNQDOEL2JiOCIBMPONHFHCBBDGFEJGBLmM5sCGAWOAqBBCDBCXDLHHJDDDLgWxyBBECOFILADEFALLBHOXOAL6au9CBIHELBLIVBFLUVOCIIOALi4B-kCFKjBADDTBFHAFIJKBOMiBALg-Bq3CFMCCBShBBAPMBEDCLGFICLi_B0kCCYTSDDFARNCBBFGFELKDLglCy6ClBCNVAFCBECGOGGIAEEUBLu2CmlCDKFCJKJAXRCJKPUBEDKKKhiColCRSTNCDBRKFQBIGCKEEKh5BwkCBa7BADDTCJJKJSCGH8BAKtlBwkCBa5BAFFTEJJKJUEGJ6BAKnYwkCBa7BADDTCJJKJSCGH8BAKnMzvCCCFGNIFQCMFCBBCdWNKlMhKFAVLCnBECBUEMIIICGGKnHzlCBECQFKFERCJFHVCFULKyC-1BKKA2HLS_EAFHA9BFJA5FKHK4IzlCBECQFKFERCJFHVCFULKyJvNPKRJCBBHKLCCMBGGAIKkNhHCCBeVOFABBGFOHGPBLKiW1jBBILMJETRERBDKFSBIIKgY-2CKKDIEIAQTCBFENFJEJK2zBi1CBSNKLCNJCHDJIFEJIBKi4Bq1CFKlBALIHBFJAHIH0BBGEKq7BwkCBa7BADDTCJJKJSCGH8BAKqqCwkCBa5BAFFTEJJKJUEGJ6BAJzgC40CEaVWLDTNCBBHMVaBJ73B25CNcjBBCFKCUBGFELEDJh3BigCBCFDHPHADDRCBFiBBJx1Bw6CjBCNbEBEEEMGGICWBJ30Bo_BBGRBDEHAHQFEBBObJzhB2lCJGTCJFLbYRSIIAEOJrc_xBDGHEHALLDJILIDMKJ1UzjBJORGLHDRKNIFEESGJrN5xBJGJAHFHRMPGBQQEMJjN1jBBGLMFCNDFHCVMHQGJ1IqSDKCEHGRBFJAHOPMCJ7Hg2CHETDHHCFFTcJWQAGJkOlkBCSJQNBFHCDBDGNIDJkQykCBCCIJKNDFJCJIFOCJiQ-2CKKDIEYhBCBRIBEDCNJ0dvyBBSJINEHBHHFNQLUDJilBtjBNMJCFBLNAHMRKAOIJmmBq1CBCCELKJBDDALGHKAJw3BqgCBCFDDLFFHBTCBFiBBJynCq7CAGFE1BMHDBLGD2BNGCJsuC41CdMHFBJFHMRMHUOBMJqvCsgCDCNVHADDTCBDkBBGGI3jB7jBDKCETORPERMFOAIzRwkCAKJKNBHJCJMHKCI7Jg-BCIBIRQHBNLSbOCI3IgIAGFGFAFFAFGFIAI3IkFBSHELCPNGNIHSEI7IzREGAIFGFAFFAFGFIrI-QAGDEHADFADGFEAIrI8CAGDEHADFADGFEAInGo1CBKFILAFDBLMLICInG0kCBIJIHBFHAJKHICIkGykCBKHGLAHJCJMHKEIqJ0kCBIFGJCJHCPOFIGIqJgIAGFGFAFFAHEDIAIqJrRAGFGFAFFAHEFICIsJq1CBKLIHANLGLKFOEIqO5yBEYRSPHHHCPKNQAIwbw_CHMHATJDFGLGBUKIyd3jBJYJCRDFHCXQJKBIqgBq4CTBBlBGDGAIGBKGWIo0Cm1CAIFGHAFFAHIHEAHp8Bq1CFKjBBAPEDcAGEHrxBm3CBiBhBCBRMBKTIBH1oBq1CFKjBBAPGDaAGEHvbq1CFKlBBAPGDcAGEHpMq1CHKHAFFAHKHGCHpLy3BAIFGHAHJCFIFHpL4sBAGJIFBFHILIAHpL2iBBCRJBFIJIAEEH5J-kCFIHADDAHGFEAHxJ1wBFIFADDAHEDICHrInEAIFEDAFFEJIAH-Bm1CAIFGHAFFAJIFHkFm3CBiBhBCBRMBKTIBHiGu1CHMJAJNIJKAGEHgI01CFKHADDAHEDIAH8I-QDKHADDAFGFEAH8I-JDKHADDAHGDEAH8I8CDKHADDAFGFEAHiKtlBAIDEHBDFGHGAH8J9wBGEAIDEFAFHGHHqK03BRMNLBFINEBOEH2O4kCAGJIFBFHILIAHyTu4CDa7CABBBTCFkCBHyXu4CDa7CABBBTCFkCBHitBq1CFKlBBAPGDcAGEHszBm3CBiBhBCBRMBKTIBHinCq1CFKjBBAPGDaAGEHqtCu-BAKDIfAhBDERoBAHq0CglCHIHAFFAHGFIAG7iCy_CBSjCABBCRkCAGxiCw6BDE7BABBCD-BAGr-By_CBSlCABBCRmCAG59Bw6BDE7BABBCD-BAG75Bm6CDO_BADHERgCAGh5Bs_BDS_BADREHgCAG7yBm6CDO_BADHERgCAG_xBs_BDS_BADREHgCAGnrBzZBSlCABBCRmCAGlqBu5BBSlCABBCRmCAG5mBzZBSlCABBCRmCAGvmBu5BBSlCABBCRmCAG5iBu5BBSlCABBCRmCAGtiBzZBSlCABBCRmCAG7fh8BBSlCABBCRmCAGxXtaBSlCABBCRmCAGzTigDBSjCABBCRkCAG3R9DCCAgCRCBBA_BG3RzVCCAiCRCBBAhCG3RlnCCCAmCRCBBAlCG3Rj1CCCAmCRCBBAlCG1N3rCPBF9BEDOCG0BGtMtOCCA8BVCBBA7BG9Ly_CBSlCABBCRmCAGnLvVCCA8BXCBBA7BGxJplBFIJDAHEDGAGtI6JCKDEHADJGFGvItSEEAILGDLEFGnIthBGKDGHEDLEFGhI70BBGFEHFEJIAG3Hy_CBSlCABBCRmCAG2HigDBSlCABBCRmCAGyI70BBGFEHFEJIAG6IpECIFGJDAHEDG6IpLCIFGJDAHEDG6IrSCIDILFAHEDGkLigDBSlCABBCRmCAG-LziCCCAiCXCBBAhCGiNnqCCCAiCVCBBAhCGoOrHNBFnBCZQCG-BGoSkBCCAmCRCBBAlCGoStCCCAmCRCBBAlCGoSrQCCAmCRCBBAlCGoS1iCCCAmCRCBBAlCGoS11CCCAmCRCBBAlCG8Zh8BBSlCABBCRmCAGmiBtaBSlCABBCRmCAG4kB78BBSlCABBCRmCAGkpB78BBSlCABBCRmCAGoqBu5BBSlCABBCRmCAG-qBigDBSlCAFJGJmCAGytB78BBSlCABBCRmCAG8tBu5BBSjCABBCRkCAGuuBigDBSlCABBCRmCAGyxBu5BBSlCABBCRmCAG8xBigDBSjCABBCRkCAG21Bs-BBQ_BABBCPgCAGmsCs_CBSlCABBCRmCAGmtCk5BBUjCABBCTkCAGuwCs_CBSlCABBCRmCAG6wCk5BBUlCABBCTmCAGu0Ck5BBUlCABBCTmCAG00Cs_CBSlCABBCRmCAGy1CwhCCOHKRCBRMHFp8B-kCFKjBBCRiBAF1oB-kCFKjBBCRiBAFvb-kCFKlBBCRkBAFnKnrCCiBTCBBCfFyIlhBDKLFCHGDF6KjLCCBgBRCBhBFqU43CCMBGVBERFitB-kCFKlBBCRkBAFinC-kCFKjBBCRiBAE_lC23CCSRCBRE3lC2hCCSRCBREvhC23CCSRCBRE_gC2hCCSRCBREt8B43CBShBBCREz7B4hCBSjBBCRE_4B23CCSRCBREl4B2hCCSRCBREv1B23CCSRCBREz0B2hCCSRCBRE_tB23CCSRCBREvqB23CCSRCBRElqBz0BCSRCBRE9pB_hBCSRCBREnpB2hCCSRCBRExlB2hCCSRCBRExlB_hBCSPCBREvlBx0BBShBBCREllBvkBCCBCBBEriBz0BCSPCBRElfz0BCSPCBREve23CCSRCBREha_hBCSRCBRE7W_hBCSRCBRElW23CCSRCBRE1Tz0BCSRCBREjT9hBBShBBCRE5S23CCSRCBREjQviBCGFCBFEjQ3zBCGFCBFEpPz0BCSPCBREhP_hBCSPCBRE9O43CBShBBCRE7K_hBCSRCBRE7Kz0BCSRCBRE3K23CCSRCBRE3Ks9BCCBCBBEzK09BCCBCBBErKlVCEFEBFEnKoBCSRCBREnK1BCQRCBPEnK1ECSRCBREnKjICgBRCBfEnK7LCSRCBREnK1WCQRCBPElK5kCBQTBEPEnKzuCCSRCBREnKvyCCiBRCBhBEnKh2CCSRCBREvI5gBCCBEBBE9F43CBShBBCREvC23CCSRCBREgB23CCSRCBREwI23CCSRCBREsKhhCGCBGFDE4K4DCSRCBRE4KGCSRCBRE4K7DCiBRCBhBE4KnHCSRCBRE4Kj2BCSRCBRE4K5_BCSRCBRE4KvrCCSRCBRE4KhwCCkBRCBjBE4KnzCCSRCBRE4Kt2CCSRCBRE8K7QDQRBCPEsL_hBCSRCBREsLz0BCSRCBREyM43CBShBBCREwPz0BCSPCBRE4P_hBCSPCBREoQviBCGFCBFEoQ3zBCGFCBFEsQo4CCCBCBBEuQq4CCCBCBBEyTq4CCCBCBBE0To4CCCBCBBEmU_hBCSRCBREoUx0BBShBBCREsUo4CCCBCBBEuUq4CCCBCBBEsXz0BCSRCBREyXq4CCCBCBBE0Xo4CCCBCBBEyaz0BCSRCBREoc23CCSRCBRE0f_hBCSPCBREsgBo4CCCBCBBEugBq4CCCBCBBE6iB_hBCSPCBREgmBz0BCSPCBRE0mB9hBBShBBCREuqBz0BCSRCBRE2qB_hBCSRCBREmrB2hCCSRCBRE4rB23CCSPCBRE6uB2hCCSRCBREovB23CCSRCBREizB4hCBShBBCREu2B2hCCSRCBRE02B23CCSRCBRE85B2hCCSRCBRE-5B23CCSRCBREuhC23CCSRCBREilC23CCSRCBRE2lC2hCCSRCBREopC43CBShBBCREyqC4hCBShBBCREstC23CCSPCBREkuC2hCCSRCBRE0xC23CCSRCBRE4xC2hCCSRCBRE61C23CCSRCBR';
        const result = [];
        while (offset < contours.length) {
            let x = 0, z = 0;
            const ring = [];
            for (let i = read(); i > 0; i--) {
                x += delta();
                z += delta();
                ring.push([x / 16, z / 16]);
            }
            result.push(ring);
        }
        return result;
    }
};

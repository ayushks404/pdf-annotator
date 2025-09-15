
import React, { useEffect, useState, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { Document, Page, pdfjs } from "react-pdf";

import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

import api from "../api/axios";
import HighlightOverlay from "../components/HighlightOverlay";


pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
   import.meta.url,
 ).toString();

export default function Annotator() {
  const [drawMode, setDrawMode] = useState(false);
  const { uuid } = useParams();
  const [pdfFile, setPdfFile] = useState(null); // Will hold the blob URL
  const [numPages, setNumPages] = useState(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1.5);
  const [highlights, setHighlights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  
  const postedFingerprints = useRef(new Map());


  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      for (const [k, t] of postedFingerprints.current.entries()) {
        if (now - t > 5000) postedFingerprints.current.delete(k);
      }
    }, 2000);
    return () => clearInterval(id);
  }, []);


  const makeFingerprint = (payload) => {
    try {
      const page = payload.page ?? "";
      const text = (payload.text ?? "").trim().slice(0, 200); // limit length

      const bbox = payload.bbox || {};
      const bboxSig = [
        (bbox.xPct || 0).toFixed(3),
        (bbox.yPct || 0).toFixed(3),
        (bbox.wPct || 0).toFixed(3),
        (bbox.hPct || 0).toFixed(3),
      ].join(',');

      const q = Array.isArray(payload.quads) ? payload.quads : [];
      const q0 = q[0] || {};
      const quadSig = [q.length, (q0.xPct||0).toFixed(3), (q0.yPct||0).toFixed(3)].join(',');
      return `${payload.pdfUUID}::${page}::${text}::${bboxSig}::${quadSig}`;
    } catch (e) {
      return JSON.stringify({ p: payload.page, t: payload.text?.slice(0,50) });
    }
  };


  const postHighlightDedup = async (payload) => {
    const fp = makeFingerprint(payload);
    const now = Date.now();

    // cleanup any stale entries
    for (const [k, t] of postedFingerprints.current.entries()) {
      if (now - t > 5000) postedFingerprints.current.delete(k);
    }

    if (postedFingerprints.current.has(fp)) {
      const prev = postedFingerprints.current.get(fp);
      if (now - prev < 3000) {
        console.debug("[postHighlightDedup] duplicate detected — skipping post", fp);
        return null; // skip duplicate
      }
    }

    // mark as posted preemptively (prevents races)
    postedFingerprints.current.set(fp, now);

    try {
      const res = await api.post('/highlights', payload);
      const saved = res.data?.highlight ?? res.data;
      // if server didn't return saved object, still keep fingerprint for short time
      return saved ?? null;
    } catch (err) {
      // remove fingerprint on failure so future attempts can retry
      postedFingerprints.current.delete(fp);
      throw err;
    }
  };

  // Fetch PDF blob and highlights when uuid changes
  useEffect(() => {
    if (!uuid) return;

    let objectUrl = null;

    const fetchPdfAndHighlights = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await api.get(`/pdfs/${uuid}/download`, {
          responseType: 'blob',
        });

        const pdfBlob = new Blob([response.data], { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(pdfBlob);
        setPdfFile(objectUrl);

        const hres = await api.get(`/highlights/${uuid}`);
        setHighlights(hres.data || []);
      } catch (err) {
        console.error("Error loading PDF or highlights:", err);
        const errMsg = err.response?.data?.message || "Failed to load PDF. It might not exist or you may not have permission.";
        setError(errMsg);
      } finally {
        setLoading(false);
      }
    };

    fetchPdfAndHighlights();

    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [uuid]);

  // Helper: given rects and page element, try to reconstruct highlighted text
  // by finding text-layer spans whose bounding boxes intersect the rects.
  const extractTextFromRects = (rects, pageEl) => {
    try {
      if (!rects || rects.length === 0 || !pageEl) return "";
      const textLayer = pageEl.querySelector('.react-pdf__Page__textContent');
      if (!textLayer) return "";

      const selectionRects = rects.map(r => ({
        left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height
      }));

      const hits = [];

      const spans = Array.from(textLayer.querySelectorAll('span'));
      const CHUNK = 4; // chars per measured chunk — tweak if needed for perf/accuracy

      for (const span of spans) {
        // iterate only text nodes inside the span
        for (const node of Array.from(span.childNodes)) {
          if (node.nodeType !== Node.TEXT_NODE) continue;
          const txt = node.textContent || "";
          if (!txt.trim()) continue;

          // measure in small chunks to avoid measuring each char (perf)
          let i = 0;
          let currentRun = null; // {start, end, top, left}
          while (i < txt.length) {
            const start = i;
            const end = Math.min(txt.length, i + CHUNK);
            const range = document.createRange();
            try {
              range.setStart(node, start);
              range.setEnd(node, end);
            } catch (e) {
              range.detach?.();
              i = end;
              continue;
            }

            const rect = range.getBoundingClientRect();
            range.detach?.();

            if (!rect || rect.width === 0 || rect.height === 0) {
              i = end;
              continue;
            }

            // test overlap between this chunk rect and any selection rect
            const chunkRect = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
            let intersects = false;
            for (const s of selectionRects) {
              const overlapX = Math.max(0, Math.min(chunkRect.right, s.right) - Math.max(chunkRect.left, s.left));
              const overlapY = Math.max(0, Math.min(chunkRect.bottom, s.bottom) - Math.max(chunkRect.top, s.top));
              if (overlapX > 0 && overlapY > 0) { intersects = true; break; }
            }

            if (intersects) {
              // extend current run
              if (!currentRun) {
                currentRun = { start, end, top: rect.top, left: rect.left };
              } else {
                // if chunk is contiguous with current run, extend end
                if (start <= currentRun.end + 1) {
                  currentRun.end = end;
                  // update top/left to the earliest visual position
                  if (rect.top < currentRun.top || (Math.abs(rect.top - currentRun.top) < 3 && rect.left < currentRun.left)) {
                    currentRun.top = rect.top; currentRun.left = rect.left;
                  }
                } else {
                  // flush and start new
                  const substr = txt.slice(currentRun.start, currentRun.end);
                  if (substr.trim()) hits.push({ text: substr, top: currentRun.top, left: currentRun.left });
                  currentRun = { start, end, top: rect.top, left: rect.left };
                }
              }
            } else {
              // if chunk doesn't intersect and there's an active run, flush it
              if (currentRun) {
                const substr = txt.slice(currentRun.start, currentRun.end);
                if (substr.trim()) hits.push({ text: substr, top: currentRun.top, left: currentRun.left });
                currentRun = null;
              }
            }

            i = end;
          } // end while over chunks

          // flush any remaining run
          if (currentRun) {
            const substr = txt.slice(currentRun.start, currentRun.end);
            if (substr.trim()) hits.push({ text: substr, top: currentRun.top, left: currentRun.left });
            currentRun = null;
          }
        } // end node
      } // end spans

      if (hits.length === 0) return "";

      // sort by visual order
      hits.sort((a, b) => {
        if (Math.abs(a.top - b.top) > 3) return a.top - b.top;
        return a.left - b.left;
      });

      // merge pieces that are adjacent (small gap) into single tokens to avoid excess spaces
      const merged = [];
      for (const h of hits) {
        if (merged.length === 0) { merged.push(h); continue; }
        const last = merged[merged.length - 1];
        // heuristic: if same line (top difference < 4) and left is near after last, join
        if (Math.abs(h.top - last.top) < 4 && h.left - last.left < 200) {
          last.text = `${last.text} ${h.text}`;
        } else {
          merged.push(h);
        }
      }

      const joined = merged.map(m => m.text).join(' ');
      return joined.replace(/\s+/g, ' ').trim();
    } catch (e) {
      console.warn("extractTextFromRects (per-char) failed:", e);
      return "";
    }
  };

  // Helper: given a bbox/quads in percentages and a page element, produce client-space rects
  const clientRectsFromGeometry = (pageEl, { quads = [], bbox = {}, position = {} } = {}) => {
    try {
      const pageRect = pageEl.getBoundingClientRect();
      // quads (preferred) -> client rects
      if (Array.isArray(quads) && quads.length > 0) {
        return quads.map(q => ({
          left: pageRect.left + (q.xPct || 0) * pageRect.width,
          top: pageRect.top + (q.yPct || 0) * pageRect.height,
          width: (q.wPct || 0) * pageRect.width,
          height: (q.hPct || 0) * pageRect.height,
        }));
      }
      // fallback to bbox (xPct,yPct,wPct,hPct)
      if (bbox && typeof bbox.xPct === 'number' && typeof bbox.yPct === 'number') {
        return [{
          left: pageRect.left + bbox.xPct * pageRect.width,
          top: pageRect.top + bbox.yPct * pageRect.height,
          width: (bbox.wPct || 0) * pageRect.width,
          height: (bbox.hPct || 0) * pageRect.height,
        }];
      }
      // fallback to position (maybe stored as xPct,yPct,wPct,hPct)
      if (position && typeof position.xPct === 'number') {
        return [{
          left: pageRect.left + position.xPct * pageRect.width,
          top: pageRect.top + position.yPct * pageRect.height,
          width: (position.wPct || 0) * pageRect.width,
          height: (position.hPct || 0) * pageRect.height,
        }];
      }
      return [];
    } catch (e) {
      console.warn("clientRectsFromGeometry failed:", e);
      return [];
    }
  };

  
  useEffect(() => {
    if (!uuid) return;

    let selectionSnapshot = null;

    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        selectionSnapshot = null;
        return;
      }
      try {
        const range = sel.getRangeAt(0).cloneRange(); // clone for safety
        const rawText = sel.toString();
        const text = rawText ? rawText.trim().replace(/\s+/g, ' ') : '';
        const rects = Array.from(range.getClientRects()).map(r => ({
          left: r.left, top: r.top, width: r.width, height: r.height
        }));
        selectionSnapshot = { text, rects, range };
        console.debug('[Highlight] snapshot', { text, rectsCount: rects.length });
      } catch (e) {
        selectionSnapshot = null;
      }
    };

    const handleSelectionEnd = async () => {
      try {
        // do not save selection highlights while in draw mode
        if (drawMode) {
          selectionSnapshot = null;
          const sel = window.getSelection();
          if (sel) sel.removeAllRanges();
          return;
        }

        const snap = selectionSnapshot;
        if (!snap || !snap.rects || snap.rects.length === 0) {
          // nothing to save
          selectionSnapshot = null;
          const sel = window.getSelection();
          if (sel) sel.removeAllRanges();
          return;
        }

        // pick a rect to identify the page (your UI renders a single page at a time)
        const r = snap.rects[0];
        const midX = r.left + r.width / 2;
        const midY = r.top + r.height / 2;
        const el = document.elementFromPoint(midX, midY);
        const pageEl = el?.closest?.(".pdf-page");
        if (!pageEl) {
          console.warn("[Highlight] Could not detect PDF page element for selection");
          selectionSnapshot = null;
          const sel = window.getSelection();
          if (sel) sel.removeAllRanges();
          return;
        }

        const pageNum = Number(pageEl.dataset.pageNumber) || pageNumber;
        const pageRect = pageEl.getBoundingClientRect();

        const quads = snap.rects.map(rr => ({
          xPct: (rr.left - pageRect.left) / pageRect.width,
          yPct: (rr.top - pageRect.top) / pageRect.height,
          wPct: rr.width / pageRect.width,
          hPct: rr.height / pageRect.height,
        }));

        const minX = Math.min(...quads.map(q => q.xPct));
        const minY = Math.min(...quads.map(q => q.yPct));
        const maxX = Math.max(...quads.map(q => q.xPct + q.wPct));
        const maxY = Math.max(...quads.map(q => q.yPct + q.hPct));
        const bbox = { xPct: minX, yPct: minY, wPct: maxX - minX, hPct: maxY - minY };

        const payload = {
          pdfUUID: uuid,
          page: pageNum,
          text: snap.text,
          quads,
          bbox,
          color: "#FFEB3B",
          note: "",
        };

        console.debug("[Highlight] Final payload (selection):", payload);

        // Use deduped poster
        const saved = await postHighlightDedup(payload);
        if (saved) {
          // refresh highlights list (server is source of truth)
          const res = await api.get(`/highlights/${uuid}`);
          setHighlights(res.data || []);
        }

        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
        selectionSnapshot = null;
      } catch (err) {
        console.error("Highlight save failed:", err?.response?.data || err?.message || err);
      }
    };

    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("mouseup", handleSelectionEnd);

    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("mouseup", handleSelectionEnd);
      selectionSnapshot = null;
    };
  }, [uuid, pageNumber, scale, drawMode]);
  // ------------------ end selection handler ------------------

  function onDocumentLoadSuccess({ numPages: nextNumPages }) {
    setNumPages(nextNumPages);
  }

  // ---------- Updated: attempt to reconstruct text for draw/highlight creations ----------
  async function handleNewHighlight(highlight) {
    try {
      // Build the payload in the shape your backend expects
      const payload = {
        pdfUUID: uuid,                 // PDF identifier
        page: highlight.page,          // page number
        text: highlight.text || "",    // optional text
        bbox: highlight.position || highlight.bbox || {}, // normalized box (xPct,yPct,wPct,hPct)
        quads: highlight.quads || [],  // optional quads (for text selections)
        color: highlight.color || "#FFEB3B",
        note: highlight.note || ""
      };

      // If text is empty, try to reconstruct from the page's text layer using quads or bbox
      if (!payload.text || payload.text.trim().length === 0) {
        try {
          const pageEl = document.querySelector(`.pdf-page[data-page-number="${payload.page}"]`);
          if (pageEl) {
            // convert geometry to client rects and try to extract text
            const rects = clientRectsFromGeometry(pageEl, { quads: payload.quads, bbox: payload.bbox, position: highlight.position });
            const reconstructed = extractTextFromRects(rects, pageEl);
            if (reconstructed && reconstructed.length > 0) {
              payload.text = reconstructed;
              console.debug("[handleNewHighlight] reconstructed text:", payload.text);
            }
          } else {
            console.warn("[handleNewHighlight] page element not found for reconstruction");
          }
        } catch (e) {
          console.warn("[handleNewHighlight] reconstruction failed:", e);
        }
      }

      // If still no text, do not save an empty highlight (avoid empty DB rows)
      if (!payload.text || payload.text.trim().length === 0) {
        console.warn("[handleNewHighlight] No text found; aborting highlight save to avoid empty DB row.");
        // Optionally: you can still save non-text annotations if desired.
        return;
      }

      // Use deduped poster (prevents double inserts)
      const saved = await postHighlightDedup(payload);
      if (!saved) {
        console.debug("[handleNewHighlight] Post skipped as duplicate or failed");
        return;
      }

      // server returns created highlight either in res.data.highlight or res.data
      // we already returned saved above; refresh highlights from server
      const res = await api.get(`/highlights/${uuid}`);
      setHighlights(res.data || []);
    } catch (err) {
      console.error("Failed to save highlight:", err);
      // optional: show user-facing error
    }
  }
  // ------------------ end handleNewHighlight ------------------

  if (loading) return <div style={{ padding: 20 }}>Loading PDF viewer...</div>;
  if (error) return <div style={{ padding: 20, color: 'red' }}>Error: {error}</div>;

  return (
    <div style={{ padding: 20 }}>
      <div style={{ marginBottom: 12 }}>
        <Link to="/dashboard">⟵ Back to library</Link>
      </div>

      {pdfFile ? (
        <div>
          <div style={{ marginBottom: 12, background: '#333', padding: '8px', borderRadius: '8px', display: 'inline-block' }}>
            <button disabled={pageNumber <= 1} onClick={() => setPageNumber(p => p - 1)}>Prev</button>
            <span style={{ margin: "0 12px" }}>Page {pageNumber} of {numPages || "?"}</span>
            <button disabled={pageNumber >= numPages} onClick={() => setPageNumber(p => p + 1)}>Next</button>
            <span style={{ marginLeft: 20 }}>
              Zoom:
              <button onClick={() => setScale(s => Math.max(0.5, s - 0.25))} style={{ marginLeft: 8 }}>-</button>
              <span style={{ margin: "0 8px" }}>{Math.round(scale * 100)}%</span>
              <button onClick={() => setScale(s => s + 0.25)} style={{ marginLeft: 4 }}>+</button>
            </span>

            <span style={{ marginLeft: 12 }}>
              <button onClick={() => setDrawMode(d => !d)}>
                {drawMode ? "Disable Draw" : "Enable Draw"}
              </button>
            </span>

          </div>

          <div style={{ position: "relative", display: "inline-block", border: "1px solid #555", marginTop: '1rem' }}>
            <Document
              file={pdfFile}
              onLoadSuccess={onDocumentLoadSuccess}
              onLoadError={(err) => setError(`React-PDF Load Error: ${err.message}`)}
              loading={<div style={{ padding: 40 }}>Loading PDF…</div>}
            >
              <div
                className="pdf-page"
                data-page-number={pageNumber}
                style={{ position: 'relative', width: 'fit-content' }}
              >
                <Page pageNumber={pageNumber} scale={scale} renderTextLayer={true} />
              </div>
            </Document>

            <HighlightOverlay
              pageNumber={pageNumber}
              scale={scale}
              pdfUUID={uuid}
              drawMode={drawMode}
              highlights={highlights.filter(h => Number(h.page) === Number(pageNumber))}
              onCreate={handleNewHighlight}
            />

          </div>
        </div>
      ) : (
        <div>PDF could not be loaded.</div>
      )}
    </div>
  );
}

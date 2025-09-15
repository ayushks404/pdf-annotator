
import React, { useEffect, useRef, useState } from "react";
import api from "../api/axios";


export default function HighlightOverlay({
  pageNumber,
  scale,
  pdfUUID,
  highlights = [],
  onCreate,
  drawMode = false,
}) {
  const overlayRef = useRef(null);
  const [pageRect, setPageRect] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState(null);
  const [currentRect, setCurrentRect] = useState(null);

  const MIN_AREA_PCT = 0.0001; // minimal area (relative) to accept a rectangle

  useEffect(() => {
    const node = overlayRef.current;
    if (!node) return;

    const measure = () => {
      const r = node.getBoundingClientRect();
      setPageRect({ width: r.width, height: r.height, left: r.left, top: r.top });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);

    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);

    const onWinMouseUp = (e) => {
      if (isDrawing) {
        // emulate mouseup handler body
        finishDrawing();
      }
    };
    window.addEventListener("mouseup", onWinMouseUp);
    window.addEventListener("touchend", onWinMouseUp);

    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
      window.removeEventListener("mouseup", onWinMouseUp);
      window.removeEventListener("touchend", onWinMouseUp);
    };
  }, [pageNumber, scale, isDrawing]);

  const clientToPct = (clientX, clientY) => {
    if (!pageRect) return null;
    const x = clientX - pageRect.left;
    const y = clientY - pageRect.top;
    const xPct = Math.max(0, Math.min(1, x / pageRect.width));
    const yPct = Math.max(0, Math.min(1, y / pageRect.height));
    return { xPct, yPct };
  };

  const startDrawing = (clientX, clientY) => {
    if (!pageRect) return;
    const p = clientToPct(clientX, clientY);
    if (!p) return;
    setIsDrawing(true);
    setDrawStart(p);
    setCurrentRect(null);
  };

  const updateDrawing = (clientX, clientY) => {
    if (!isDrawing || !drawStart || !pageRect) return;
    const p = clientToPct(clientX, clientY);
    if (!p) return;
    const x0 = drawStart.xPct, y0 = drawStart.yPct;
    const x1 = p.xPct, y1 = p.yPct;
    const x = Math.min(x0, x1);
    const y = Math.min(y0, y1);
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    setCurrentRect({ xPct: x, yPct: y, wPct: w, hPct: h });
  };

  const finishDrawing = async () => {
    if (!isDrawing) return;
    setIsDrawing(false);

    // guard: ignore tiny selections
    if (!currentRect || (currentRect.wPct * currentRect.hPct) < MIN_AREA_PCT) {
      setCurrentRect(null);
      setDrawStart(null);
      return;
    }

    const payload = {
      pdfUUID,
      page: pageNumber,
      text: "", 
      bbox: currentRect,
      quads: [],
      color: "#FFEB3B",
      note: ""
    };

    try {
      // server registers highlights under /api/highlights
      const res = await api.post("/highlights", payload);
      const saved = res.data.highlight || res.data;
      onCreate && onCreate(saved);
    } catch (err) {
      console.error("Failed to save highlight", err.response?.data || err.message || err);
      alert(err.response?.data?.message || "Failed to save highlight (console for details)");
    } finally {
      setCurrentRect(null);
      setDrawStart(null);
    }
  };

  // event handlers - pointer-friendly
  const onPointerDown = (e) => {
    if (!drawMode) return;
    if (e.button && e.button !== 0) return; // only left button for mouse
    e.preventDefault();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    startDrawing(clientX, clientY);
  };

  const onPointerMove = (e) => {
    if (!drawMode) return;
    if (!isDrawing) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    updateDrawing(clientX, clientY);
  };

  // render saved highlight boxes
  const renderBoxes = () => {
    if (!pageRect) return null;
    return highlights.map(h => {
      const bbox = h.bbox || {};
      let xPct = bbox.xPct ?? bbox.x ?? null;
      let yPct = bbox.yPct ?? bbox.y ?? null;
      let wPct = bbox.wPct ?? bbox.w ?? null;
      let hPct = bbox.hPct ?? bbox.h ?? null;

      // if bbox fields are absolute pixels (x,y,w,h) try to normalize
      if (xPct !== null && xPct > 1) xPct = xPct / pageRect.width;
      if (yPct !== null && yPct > 1) yPct = yPct / pageRect.height;
      if (wPct !== null && wPct > 1) wPct = wPct / pageRect.width;
      if (hPct !== null && hPct > 1) hPct = hPct / pageRect.height;

      if (xPct == null || yPct == null || wPct == null || hPct == null) return null;

      const style = {
        position: "absolute",
        left: `${xPct * 100}%`,
        top: `${yPct * 100}%`,
        width: `${wPct * 100}%`,
        height: `${hPct * 100}%`,
        background: "rgba(255, 235, 59, 0.35)",
        border: "2px solid rgba(255, 235, 59,0.8)",
        boxSizing: "border-box",
        pointerEvents: "auto"
      };

      const key = h.highlightId || h._id;
      return <div key={key} style={style} title={h.note || h.text || ''} />;
    });
  };

  return (
    <div
      ref={overlayRef}
      onMouseDown={drawMode ? onPointerDown : undefined}
      onMouseMove={drawMode ? onPointerMove : undefined}
      onTouchStart={drawMode ? onPointerDown : undefined}
      onTouchMove={drawMode ? onPointerMove : undefined}
      onMouseUp={drawMode ? finishDrawing : undefined} // small fallback
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        pointerEvents: drawMode ? "auto" : "none",
        width: "100%",
        height: "100%",
        zIndex: 20,
      }}
    >
      {renderBoxes()}

      {drawMode && currentRect && pageRect && (
        <div style={{
          position: "absolute",
          left: `${currentRect.xPct * 100}%`,
          top: `${currentRect.yPct * 100}%`,
          width: `${currentRect.wPct * 100}%`,
          height: `${currentRect.hPct * 100}%`,
          background: "rgba(255, 235, 59, 0.25)",
          border: "2px dashed rgba(255,235,59,0.9)",
          boxSizing: "border-box",
          pointerEvents: "none"
        }} />
      )}
    </div>
  );
}

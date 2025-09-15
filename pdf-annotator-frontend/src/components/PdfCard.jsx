import React, { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";

import api from "../api/axios";

export default function PdfCard({ pdf, onDeleted }) {
  // visible name shown on the card
  const [name, setName] = useState(pdf.originalName);

  // editing state and input value
  const [isEditing, setIsEditing] = useState(false);
  const [editedName, setEditedName] = useState(pdf.originalName);

  const inputRef = useRef(null);

  // autofocus input when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // Delete handler - kept unchanged logically (only used as-is)
  const handleDelete = async () => {
    if (!window.confirm("Are you sure you want to delete this PDF?")) return;

    try {
      await api.delete(`/pdfs/${pdf.uuid}`);
      if (onDeleted) onDeleted(pdf.uuid);
    } catch (err) {
      console.error(err);
      window.alert((err && err.response && err.response.data && err.response.data.message) || "Delete failed");
    }
  };

  // Enter edit mode
  const startEditing = () => {
    setEditedName(name);
    setIsEditing(true);
  };

  // Cancel editing
  const handleCancel = () => {
    setEditedName(name);
    setIsEditing(false);
  };

  // Save new name (persist to backend using existing PATCH route)
  const handleSave = async () => {
    const trimmed = (editedName || "").trim();
    if (!trimmed) {
      window.alert("Name cannot be empty");
      return;
    }

    // No-op if unchanged
    if (trimmed === name) {
      setIsEditing(false);
      return;
    }

    try {
      await api.patch(`/pdfs/${pdf.uuid}`, { name: trimmed });
      // update visible name on success
      setName(trimmed);
      setIsEditing(false);
    } catch (err) {
      console.error(err);
      window.alert((err && err.response && err.response.data && err.response.data.message) || "Rename failed");
    }
  };

  // keyboard support: Enter = save, Escape = cancel
  const onInputKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave();
    } else if (e.key === "Escape") {
      e.preventDefault();
      handleCancel();
    }
  };

  return (
    <div
      style={{
        border: "1px solid rgba(255,255,255,0.06)",
        padding: 16,
        marginBottom: 12,
        borderRadius: 8,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
      }}
    >
      <div>
        <div style={{ fontWeight: "600" }}>
          {!isEditing ? (
            name
          ) : (
            <input
              ref={inputRef}
              value={editedName}
              onChange={(e) => setEditedName(e.target.value)}
              onKeyDown={onInputKeyDown}
              onBlur={() => {
                /* do not auto-save on blur to avoid accidental changes; user should Save or press Enter */
              }}
              style={{
                padding: "6px 10px",
                fontSize: "1rem",
                borderRadius: 6,
                border: "1px solid rgba(255,255,255,0.12)",
                background: "transparent",
                color: "inherit",
              }}
            />
          )}
        </div>

        <div style={{ fontSize: 12, color: "#aaa" }}>
          {new Date(pdf.createdAt).toLocaleString()}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <Link to={`/annotator/${pdf.uuid}`}>
          <button>Open</button>
        </Link>

        {/* Rename button / Save / Cancel */}
        {!isEditing ? (
          <button onClick={startEditing}>Rename</button>
        ) : (
          <>
            <button onClick={handleSave}>Save</button>
            <button onClick={handleCancel}>Cancel</button>
          </>
        )}

        <button onClick={handleDelete} style={{ background: "#cc4444", color: "white" }}>
          Delete
        </button>
      </div>
    </div>
  );
}

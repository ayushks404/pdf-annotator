import { useState } from "react";
import api from "../api/axios";

export default function UploadForm({ onUploaded }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!file) return alert("Please choose a PDF file.");

    const fd = new FormData();
    fd.append("file", file);

    try {
      setLoading(true);
      const res = await api.post("/pdfs/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      alert("Upload successful");
      setFile(null);
      onUploaded && onUploaded(res.data.pdf);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || "Upload failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ marginBottom: 20 }}>
      <input
        type="file"
        accept="application/pdf"
        onChange={(e) => setFile(e.target.files?.[0] || null)}
      />
      <button type="submit" disabled={loading} style={{ marginLeft: 8 }}>
        {loading ? "Uploading..." : "Upload PDF"}
      </button>
    </form>
  );
}

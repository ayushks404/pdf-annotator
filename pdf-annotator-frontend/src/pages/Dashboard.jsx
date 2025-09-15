import { useEffect, useState } from "react";
import UploadForm from "../components/UploadForm";
import PdfCard from "../components/PdfCard";
import api from "../api/axios";
import { useNavigate } from "react-router-dom";

export default function Dashboard() {
  const [pdfs, setPdfs] = useState([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchPdfs();
  }, []);

  async function fetchPdfs() {
    setLoading(true);
    try {
      const res = await api.get("/pdfs");
      setPdfs(res.data || []);
    } catch (err) {
      console.error(err);
      if (err.response?.status === 401) {
        alert("Please login first");
        navigate("/login");
      } else {
        alert("Failed to load PDFs");
      }
    } finally {
      setLoading(false);
    }
  }

  function handleUploaded(newPdf) {
    // prepend
    setPdfs(prev => [newPdf, ...prev]);
  }

  function handleDeleted(uuid) {
    setPdfs(prev => prev.filter(p => p.uuid !== uuid));
  }

  return (
    <div style={{ padding: 24 }}>
      <h1>My PDF Library</h1>

      <UploadForm onUploaded={handleUploaded} />

      <div>
        {loading && <div>Loading PDFs...</div>}
        {!loading && pdfs.length === 0 && <div>No PDFs uploaded yet.</div>}
        {pdfs.map(pdf => (
          <PdfCard key={pdf.uuid} pdf={pdf} onDeleted={handleDeleted} />
        ))}
      </div>
    </div>
  );
}

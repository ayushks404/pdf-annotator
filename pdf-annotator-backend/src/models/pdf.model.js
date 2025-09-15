const mongoose = require('mongoose');

const PdfSchema = new mongoose.Schema({
  uuid: { type: String, required: true, index: true, unique: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  originalName: { type: String, required: true },
  savedName: { type: String, required: true },
  path: { type: String, required: true },
  size: { type: Number, default: 0 },
  pages: { type: Number },
}, { timestamps: true });

module.exports = mongoose.model('PDFDocument', PdfSchema);

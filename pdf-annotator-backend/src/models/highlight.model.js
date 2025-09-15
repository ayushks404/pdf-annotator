const mongoose = require('mongoose');

const HighlightSchema = new mongoose.Schema({
  highlightId: { type: String, required: true, unique: true },
  pdfUUID: { type: String, required: true, index: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  page: { type: Number, required: true },
  text: { type: String, default: '' },
  bbox: { type: mongoose.Schema.Types.Mixed, default: {} },
  quads: { type: Array, default: [] }, // allow complex selection
  color: { type: String, default: '#FFEB3B' },
  note: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('Highlight', HighlightSchema);

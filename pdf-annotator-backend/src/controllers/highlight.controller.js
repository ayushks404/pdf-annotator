

const { v4: uuidv4 } = require('uuid');
const Highlight = require('../models/highlight.model');


function computeBBoxFromQuads(quads) {
  if (!Array.isArray(quads) || quads.length === 0) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const q of quads) {
    const x = q.xPct ?? q.x ?? 0;
    const y = q.yPct ?? q.y ?? 0;
    const w = q.wPct ?? q.w ?? 0;
    const h = q.hPct ?? q.h ?? 0;
    if (typeof x !== 'number' || typeof y !== 'number' || typeof w !== 'number' || typeof h !== 'number') continue;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  }

  if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) return null;
  const width = maxX - minX;
  const height = maxY - minY;
  if (width <= 0 || height <= 0) return null;

  const first = quads[0] || {};
  if (first.xPct !== undefined || first.yPct !== undefined || first.wPct !== undefined || first.hPct !== undefined) {
    return { xPct: minX, yPct: minY, wPct: width, hPct: height };
  }
  return { x: minX, y: minY, w: width, h: height };
}


exports.create = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const {
      pdfUUID,
      page,
      text = '',
      bbox = null,
      quads = [],
      color = '#FFEB3B',
      note = ''
    } = req.body;

    // Validate required fields
    if (!pdfUUID || page === undefined || page === null) {
      return res.status(400).json({ message: 'Missing required fields: pdfUUID and page are required' });
    }

    const hasQuads = Array.isArray(quads) && quads.length > 0;
    const hasBBox = bbox && (
      typeof bbox.xPct === 'number' || typeof bbox.yPct === 'number' || typeof bbox.wPct === 'number' || typeof bbox.hPct === 'number' ||
      typeof bbox.x === 'number' || typeof bbox.y === 'number' || typeof bbox.w === 'number' || typeof bbox.h === 'number'
    );

    if (!hasQuads && !hasBBox) {
      return res.status(400).json({ message: 'Missing geometry: provide non-empty "quads" or a valid "bbox"' });
    }

    let finalBBox = bbox;
    if (!hasBBox && hasQuads) {
      const computed = computeBBoxFromQuads(quads);
      if (!computed) {
        return res.status(400).json({ message: 'Could not compute bbox from provided quads; ensure quads contain numeric coordinates' });
      }
      finalBBox = computed;
    }

   const usePct = finalBBox && typeof finalBBox.xPct === 'number';

    const TOL = 0.01; // 1% tolerance for pct-based bbox

    const now = Date.now();
    const recentThreshold = new Date(now - 5000); // 5 seconds window

    const bboxQueryRange = (key) => ({
      $gte: (finalBBox[key] || 0) - TOL,
      $lte: (finalBBox[key] || 0) + TOL
    });

    const bboxMatchClause = usePct
      ? {
          'bbox.xPct': bboxQueryRange('xPct'),
          'bbox.yPct': bboxQueryRange('yPct'),
          'bbox.wPct': bboxQueryRange('wPct'),
          'bbox.hPct': bboxQueryRange('hPct'),
        }
      : {
          'bbox.x': bboxQueryRange('x'),
          'bbox.y': bboxQueryRange('y'),
          'bbox.w': bboxQueryRange('w'),
          'bbox.h': bboxQueryRange('h'),
        };

    // Build filter
    const filter = {
      pdfUUID,
      page,
      createdAt: { $gte: recentThreshold },
      ...bboxMatchClause
    };

  
    const updateFields = {};
    if (text && typeof text === 'string' && text.trim().length > 0) updateFields.text = text.trim();
    if (Array.isArray(quads) && quads.length > 0) updateFields.quads = quads;
    if (color) updateFields.color = color;
    if (note) updateFields.note = note;

    if (finalBBox) updateFields.bbox = finalBBox;

    if (Object.keys(updateFields).length > 0) {
      // try to find and update; return the updated doc if successful.
      const foundAndUpdated = await Highlight.findOneAndUpdate(
        filter,
        { $set: updateFields },
        { new: true }
      ).lean();

      if (foundAndUpdated) {
        return res.status(200).json({ message: 'Merged with recent highlight', highlight: foundAndUpdated });
      }
    } else {
      // If there is nothing to update (unlikely), we still attempt to find a similar highlight and return it.
      const found = await Highlight.findOne(filter).lean();
      if (found) {
        return res.status(200).json({ message: 'Found recent similar highlight', highlight: found });
      }
    }

    // No recent similar highlight — create new one
    const doc = {
      highlightId: uuidv4(),
      pdfUUID,
      page,
      text: (typeof text === 'string') ? text.trim() : '',
      bbox: finalBBox || {},
      quads: Array.isArray(quads) ? quads : [],
      color,
      note
    };
    if (userId) doc.owner = userId;

    const highlight = new Highlight(doc);
    await highlight.save();

    return res.status(201).json({ message: 'Created', highlight });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ message: 'Duplicate highlight', detail: err.keyValue });
    }
    next(err);
  }
};


exports.getByPdf = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const pdfUUID = req.params.pdfUUID;
    const all = req.query.all === 'true';

    if (!pdfUUID) return res.status(400).json({ message: 'Missing pdfUUID param' });

    const filter = { pdfUUID };
    if (!all && userId) filter.owner = userId;
    else if (!all && !userId) return res.json([]);

    const list = await Highlight.find(filter).sort({ createdAt: 1 }).lean();
    return res.json(list);
  } catch (err) {
    next(err);
  }
};


exports.update = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const id = req.params.highlightId;
    if (!id) return res.status(400).json({ message: 'Missing highlightId param' });

    const highlight = await Highlight.findOne({ highlightId: id, owner: userId });
    if (!highlight) return res.status(404).json({ message: 'Highlight not found' });

    const allowed = ['text', 'bbox', 'quads', 'color', 'note', 'page'];
    for (const k of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body, k)) highlight[k] = req.body[k];
    }

    // compute bbox if quads present but bbox empty
    if ((!highlight.bbox || Object.keys(highlight.bbox).length === 0) && Array.isArray(highlight.quads) && highlight.quads.length > 0) {
      const computed = computeBBoxFromQuads(highlight.quads);
      if (computed) highlight.bbox = computed;
    }

    await highlight.save();
    return res.json({ message: 'Updated', highlight });
  } catch (err) {
    next(err);
  }
};


exports.remove = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const id = req.params.highlightId;
    if (!id) return res.status(400).json({ message: 'Missing highlightId param' });

    const deleted = await Highlight.findOneAndDelete({ highlightId: id, owner: userId });
    if (!deleted) return res.status(404).json({ message: 'Highlight not found' });

    return res.json({ message: 'Deleted' });
  } catch (err) {
    next(err);
  }
};

const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const PDF = require('../models/pdf.model');
const User = require('../models/user.model');
const config = require('../config');

exports.upload = async (req, res, next) => {
  try {
    // req.user from auth middleware contains userId/email
    const userId = req.user && req.user.userId;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    if (!req.file) return res.status(400).json({ message: 'File missing' });

    const uuid = path.parse(req.file.filename).name; // filename is uuid.ext
    const pdfDoc = new PDF({
      uuid,
      owner: userId,
      originalName: req.file.originalname,
      savedName: req.file.filename,
      path: req.file.path,
      size: req.file.size
    });
    await pdfDoc.save();

    res.json({ message: 'Uploaded', pdf: pdfDoc });
  } catch (err) {
    next(err);
  }
};

exports.list = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const docs = await PDF.find({ owner: userId }).sort({ createdAt: -1 }).select('-__v');
    res.json(docs);
  } catch (err) {
    next(err);
  }
};

exports.download = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const uuid = req.params.uuid;
    const doc = await PDF.findOne({ uuid, owner: userId });
    if (!doc) return res.status(404).json({ message: 'PDF not found' });

    const fullPath = path.resolve(doc.path);
    if (!fs.existsSync(fullPath)) return res.status(404).json({ message: 'File missing on server' });

    res.download(fullPath, doc.originalName);
  } catch (err) {
    next(err);
  }
};

exports.rename = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const uuid = req.params.uuid;
    const { name } = req.body;
    if (!name) return res.status(400).json({ message: 'Name required' });

    const doc = await PDF.findOne({ uuid, owner: userId });
    if (!doc) return res.status(404).json({ message: 'PDF not found' });

    doc.originalName = name;
    await doc.save();
    res.json({ message: 'Renamed', pdf: doc });
  } catch (err) {
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const userId = req.user && req.user.userId;
    const uuid = req.params.uuid;

    // Find the document first
    const doc = await PDF.findOne({ uuid, owner: userId });
    if (!doc) return res.status(404).json({ message: 'PDF not found' });

    // Remove the file from disk if it exists
    try {
      if (doc.path && fs.existsSync(doc.path)) {
        fs.unlinkSync(doc.path);
      }
    } catch (fsErr) {
      // Log and continue; we still attempt DB deletion
      console.warn('Failed to remove file from disk:', fsErr);
    }

    // Delete DB record (use findOneAndDelete for atomic delete and return)
    const deleted = await PDF.findOneAndDelete({ _id: doc._id, owner: userId });
    if (!deleted) {
      return res.status(500).json({ message: 'Could not delete PDF record' });
    }

    return res.json({ message: 'Deleted' });
  } catch (err) {
    next(err);
  }
};


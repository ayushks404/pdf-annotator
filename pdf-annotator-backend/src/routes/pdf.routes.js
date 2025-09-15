const express = require('express');
const auth = require('../middlewares/auth.middleware');
const upload = require('../middlewares/upload.middleware');
const pdfController = require('../controllers/pdf.controller');

const router = express.Router();

// upload pdf
router.post('/upload', auth, upload.single('file'), pdfController.upload);

// list user's pdfs
router.get('/', auth, pdfController.list);

// download pdf by uuid
router.get('/:uuid/download', auth, pdfController.download);

// rename
router.patch('/:uuid', auth, pdfController.rename);

// delete
router.delete('/:uuid', auth, pdfController.remove);


module.exports = router;

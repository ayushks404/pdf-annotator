const express = require('express');
const auth = require('../middlewares/auth.middleware');
const highlightController = require('../controllers/highlight.controller');
const router = express.Router();


router.post('/', auth, highlightController.create);
router.get('/:pdfUUID', auth, highlightController.getByPdf);
router.patch('/:highlightId', auth, highlightController.update);
router.delete('/:highlightId', auth, highlightController.remove);

module.exports = router;

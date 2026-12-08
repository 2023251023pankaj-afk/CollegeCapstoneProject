'use strict';

const express = require('express');

const auth = require('../controllers/authController');
const profile = require('../controllers/profileController');
const colleges = require('../controllers/collegeController');
const recommend = require('../controllers/recommendController');
const bookmarks = require('../controllers/bookmarkController');
const reminders = require('../controllers/reminderController');

const { requireAuth, optionalAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const db = require('../config/db');
const ml = require('../services/mlClient');
const config = require('../config');

const router = express.Router();

// -- system ------------------------------------------------------------------

router.get(
  '/health',
  asyncHandler(async (req, res) => {
    let mlStatus = 'unreachable';
    let mlDetail = null;
    try {
      const health = await ml.health();
      mlStatus = health.status;
      mlDetail = { colleges: health.colleges, programs: health.programs };
    } catch (error) {
      mlDetail = { error: error.message };
    }

    res.json({
      status: 'ok',
      service: 'findyourcollege-api',
      env: config.env,
      database: db.status(),
      mlService: { url: config.mlServiceUrl, status: mlStatus, ...mlDetail },
      timestamp: new Date().toISOString(),
    });
  })
);

// -- auth --------------------------------------------------------------------

router.post('/auth/register', auth.register);
router.post('/auth/login', auth.login);
router.get('/auth/me', requireAuth, auth.me);

// -- student profile ---------------------------------------------------------

router.get('/profile', requireAuth, profile.getProfile);
router.put('/profile', requireAuth, profile.updateProfile);

// -- college catalogue -------------------------------------------------------
// optionalAuth so a signed-in student sees distances from home while browsing
// still works for someone who has not signed in yet.

router.get('/colleges', optionalAuth, colleges.listColleges);
router.get('/colleges/filters', colleges.getFilters);
router.post('/colleges/compare', optionalAuth, colleges.compareColleges);
router.get('/colleges/:collegeId', optionalAuth, colleges.getCollege);

// -- recommendations ---------------------------------------------------------

router.post('/recommend', requireAuth, recommend.getRecommendations);
router.get('/recommend/similar/:programId', recommend.getSimilar);

// -- shortlist ---------------------------------------------------------------

router.get('/bookmarks', requireAuth, bookmarks.listBookmarks);
router.post('/bookmarks', requireAuth, bookmarks.addBookmark);
router.delete('/bookmarks/:programId', requireAuth, bookmarks.removeBookmark);

// -- counselling calendar ----------------------------------------------------

router.get('/reminders', reminders.listReminders);

module.exports = router;

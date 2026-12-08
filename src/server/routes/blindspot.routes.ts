import { Router } from 'express';
import {
  generateWeeklyDigest,
  getBlindspotOverview,
} from '../services/blindspotService.ts';

export const blindspotRouter = Router();

blindspotRouter.get('/public/overview', async (_req, res, next) => {
  try {
    const [overview, digest] = await Promise.all([
      getBlindspotOverview(),
      generateWeeklyDigest(),
    ]);
    res.json({ ...overview, weeklyDigest: digest });
  } catch (err) {
    next(err);
  }
});

blindspotRouter.get('/blindspot/overview', async (_req, res, next) => {
  try {
    const overview = await getBlindspotOverview();
    res.json(overview);
  } catch (err) {
    next(err);
  }
});

blindspotRouter.get('/blindspot/digest', async (_req, res, next) => {
  try {
    const digest = await generateWeeklyDigest();
    res.json({ digest });
  } catch (err) {
    next(err);
  }
});

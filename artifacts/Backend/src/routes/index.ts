import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import generatorsRouter from "./generators";
import panelsRouter from "./panels";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(generatorsRouter);
router.use(panelsRouter);

export default router;

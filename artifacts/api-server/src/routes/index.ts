import { Router, type IRouter } from "express";
import healthRouter from "./health";
import usersRouter from "./users";
import conversationsRouter from "./conversations";
import notificationsRouter from "./notifications";
import uploadRouter from "./upload";
import marketplaceRouter from "./marketplace";
import authRouter from "./auth";
import supabaseDataRouter from "./supabase-data";
import postsRouter from "./posts";
import followsRouter from "./follows";
import adminRouter from "./admin";
import aiRouter from "./ai";
import liveKitRouter from "./livekit";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/users", usersRouter);
router.use("/conversations", conversationsRouter);
router.use("/notifications", notificationsRouter);
router.use("/upload", uploadRouter);
router.use("/marketplace", marketplaceRouter);
router.use("/auth", authRouter);
router.use("/sb", supabaseDataRouter);
router.use("/posts", postsRouter);
router.use("/follows", followsRouter);
router.use("/admin", adminRouter);
router.use("/ai", aiRouter);
router.use("/live", liveKitRouter);

export default router;

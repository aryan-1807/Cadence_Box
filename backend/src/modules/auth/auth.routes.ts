import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { authController } from "./auth.controller";

export const authRouter = Router();

authRouter.get("/google", authController.redirectToGoogle);
authRouter.get("/google/callback", authController.googleCallback);
authRouter.post("/login", authController.localLogin);
authRouter.post("/logout", authController.logout);
authRouter.get("/me", authenticate, authController.getMe);

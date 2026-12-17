import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import { preloadPagesWhenIdle } from "./lazyPage";
import { loadUserFromCache } from "../features/auth/session";

loadUserFromCache();

export default function AppInit() {
  useEffect(() => preloadPagesWhenIdle(), []);

  return (
    <RouterProvider router={router} />
  );
}

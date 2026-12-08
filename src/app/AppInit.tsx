import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import { preloadPagesWhenIdle } from "./lazyPage";
import { loadUserFromCache } from "../features/auth/session";
import { AuthzProvider } from "../shared/authz/AuthzProvider";

loadUserFromCache();

export default function AppInit() {
  useEffect(() => preloadPagesWhenIdle(), []);

  return (
    <AuthzProvider>
      <RouterProvider router={router} />
    </AuthzProvider>
  );
}

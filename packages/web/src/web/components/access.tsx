import { authClient } from "../lib/auth";
import { Login } from "./login";
import { lazy, Suspense } from "react";
const Dashboard = lazy(() => import("../pages/dashboard"));
export function Access() {
  const { data: session, isPending } = authClient.useSession();
  if (isPending)
    return <div className="session-loading">Validando sessão…</div>;
  if (!session || session.user.email.toLowerCase() !== "c0719820@vale.com")
    return <Login />;
  return (
    <Suspense
      fallback={<div className="session-loading">Carregando painel…</div>}
    >
      <Dashboard />
    </Suspense>
  );
}

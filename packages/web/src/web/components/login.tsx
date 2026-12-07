import { useState, type FormEvent } from "react";
import {
  LockKeyhole,
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  Activity,
} from "lucide-react";
import { authClient } from "../lib/auth";
export function Login() {
  const [password, setPassword] = useState(""),
    [email, setEmail] = useState("c0719820@vale.com"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [show, setShow] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await authClient.signIn.email({ email, password });
      if (result.error) {
        if (result.error.code === "INVALID_ORIGIN") {
          setError("Este endereço de acesso não está autorizado. Reabra a prévia atualizada do Momento 2.");
        } else if (result.error.status === 429) {
          setError("Muitas tentativas de acesso. Aguarde um minuto e tente novamente.");
        } else if (result.error.status === 401 || result.error.code === "INVALID_EMAIL_OR_PASSWORD") {
          setError("E-mail ou senha não conferem. Use a senha definida no formulário seguro do Momento 2.");
        } else {
          setError("Não foi possível iniciar a sessão. Recarregue a página e tente novamente.");
        }
      } else setPassword("");
    } catch {
      setError("Conexão indisponível. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <section className="login-brand">
        <img src="/images/vale-logo.png" alt="Vale" />
        <div>
          <span className="eyebrow">CENTRAL DE OPERAÇÕES</span>
          <h1>
            Barragem{" "}<br />
            Doutor
          </h1>
          <p>Viagens e apontamentos da operação em um só lugar.</p>
          <span className="brand-note">DADOS OPERACIONAIS DO GRM</span>
        </div>
        <small>Projeto independente · America/Sao_Paulo</small>
      </section>
      <section className="login-form">
        <div className="login-inner">
          <div className="lock-icon">
            <LockKeyhole size={24} />
          </div>
          <span className="eyebrow">ÁREA RESTRITA</span>
          <h2>Acesso ao painel</h2>
          <p className="muted">Use seu e-mail corporativo para acessar o painel.</p>
          <form onSubmit={submit}>
            <label>
              E-mail corporativo
              <input
                aria-label="E-mail corporativo"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label>
              Senha
              <div className="password-field">
                <input
                  aria-label="Senha"
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  aria-label={show ? "Ocultar senha" : "Mostrar senha"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <button className="primary enter" disabled={busy}>
              {busy ? "Validando acesso…" : "Entrar no dashboard"}
              <ArrowRight size={18} />
            </button>
          </form>
          <div className="login-security">
            <ShieldCheck size={18} />
            <span>
              Acesso restrito. Sem cadastro público.
              <br />
              Credenciais GRM somente no servidor.
            </span>
          </div>
          <div className="login-foot">
            <Activity size={15} /> Consulta automática a cada 60 segundos com o
            painel aberto.
          </div>
        </div>
      </section>
    </div>
  );
}
